// 月度对账单（005 计划 4.2～4.6；规格 FR-010～FR-066）：条件、月份、逐单拆分、单号分段与断号、合计与概要。
// 纯函数，不连库：库里取出的行交进来，返回页面要显示的结构。对账单不存库、不重算金额、不改变已保存的结算（BR-1）。

import { todayIn } from './dates.mjs';
import { parseSignedDecimal, addDec, mulDec, decText, sumDecimals, subDecimals } from './decimal.mjs';
import { formatOrderId } from './numbering.mjs';
import { orderStatus } from './status.mjs';

// ---------- 月份 ----------

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const monthOf = (date) => String(date).slice(0, 7);

export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${String(Math.floor(k / 12)).padStart(4, '0')}-${String((k % 12) + 1).padStart(2, '0')}`;
}

/** 该月 1 日到月末（含首尾）。 */
export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(last).padStart(2, '0')}` };
}

/** 可选月份：最早有结算的月份（与本月取早者）至本月（R1、A-3）。firstSettlement 为全部苗圃最早的结算日期或 null。 */
export function statementMonths(firstSettlement, today) {
  const to = monthOf(today);
  const first = firstSettlement ? monthOf(firstSettlement) : to;
  return { from: first < to ? first : to, to };
}

/** 缺省月份：上个月；早于可选范围时取最早的可选月份（R2、D-6）。 */
export function defaultStatementMonth(months) {
  const prev = addMonths(months.to, -1);
  return prev < months.from ? months.from : prev;
}

// ---------- 能否查看与条件（计划 4.6） ----------

/** 第 2、3 步：前台 role；没有登记所属苗圃的主管 no_nursery；可以查看时 null。 */
export function statementAccess(account) {
  if (account.role === 'finance') return null;
  if (account.role !== 'supervisor') return { reason: 'role' };
  if (!account.nursery) return { reason: 'no_nursery' };
  return null;
}

const PARAM_ORDER = ['nursery', 'month'];

function readParams(searchParams) {
  const values = {};
  const unknown = [];
  const known = [];
  const seen = new Set();
  for (const name of searchParams.keys()) {
    if (seen.has(name)) continue;
    seen.add(name);
    if (!PARAM_ORDER.includes(name)) { unknown.push({ name, reason: 'unknown' }); continue; }
    const all = searchParams.getAll(name);
    if (all.length > 1) known.push({ name, reason: 'duplicated' });
    else if (all[0] === '') known.push({ name, reason: 'empty' });
    else values[name] = all[0];
  }
  known.sort((a, b) => PARAM_ORDER.indexOf(a.name) - PARAM_ORDER.indexOf(b.name));
  return { values, params: [...unknown, ...known] };
}

/**
 * 第 4～8 步（调用方已确认第 2、3 步通过）。nurseries：现有寄养单中出现过的苗圃代码（已排序）；months：可选月份。
 * 返回 { ok: true, nursery, month, options } 或 { ok: false, status: 400, params, options } 或 { ok: false, status: 403, reason, ownNursery }。
 * 错误中不含参数原值。
 */
export function parseStatementQuery(searchParams, { account, nurseries, months }) {
  const isSupervisor = account.role === 'supervisor';
  const options = { nurseries: isSupervisor ? [account.nursery] : [...nurseries], months: { ...months } };
  const { values, params } = readParams(searchParams);
  if (params.length) return { ok: false, status: 400, params, options };
  if (isSupervisor && values.nursery !== undefined && values.nursery !== account.nursery) {
    return { ok: false, status: 403, reason: 'other_nursery', ownNursery: account.nursery };
  }
  const problems = [];
  if (!isSupervisor && values.nursery !== undefined && !nurseries.includes(values.nursery)) problems.push({ name: 'nursery', reason: 'not_found' });
  if (values.month !== undefined) {
    if (!MONTH.test(values.month)) problems.push({ name: 'month', reason: 'invalid_month' });
    else if (values.month < months.from) problems.push({ name: 'month', reason: 'before_first' });
    else if (values.month > months.to) problems.push({ name: 'month', reason: 'after_current' });
  }
  if (problems.length) return { ok: false, status: 400, params: problems, options };
  const nursery = values.nursery ?? (isSupervisor ? account.nursery : (nurseries[0] ?? null));
  return { ok: true, nursery, month: values.month ?? defaultStatementMonth(months), options };
}

// ---------- 逐单拆分（计划 4.3） ----------

const ZERO = { units: 0n, scale: 0 };
const ONE = { units: 1n, scale: 0 };
const intDec = (n) => ({ units: BigInt(n), scale: 0 });
const isDays = (v) => Number.isInteger(v) && v >= 0;

/**
 * detail：保存的结算（Settlement 形状）；total：保存的应收（一位小数文字）。
 * 五项：普通养护费 Σp(N+C+D)、大盆多出来的 Σp(m−1)(N+C+D)、加价 Σp·m(C+D)、保底补足 Σp·m·F、取整差 = 应收 − 前四项。
 * detail 缺少逐盆数据时返回 null。
 */
export function breakdown(detail, total) {
  if (!detail || !Array.isArray(detail.pots) || !detail.pots.length) return null;
  let normal = ZERO;
  let largeExtra = ZERO;
  let surcharge = ZERO;
  let fill = ZERO;
  for (const pot of detail.pots) {
    const p = parseSignedDecimal(pot?.dailyPrice);
    const m = parseSignedDecimal(pot?.multiplier);
    const N = pot?.normal?.days;
    const C = pot?.custodySurcharge?.days;
    const D = pot?.disposalSurcharge?.days;
    const F = pot?.minimumFill?.days;
    if (!p || !m || ![N, C, D, F].every(isDays)) return null;
    const pm = mulDec(p, m);
    const counted = intDec(N + C + D);
    normal = addDec(normal, mulDec(p, counted));
    largeExtra = addDec(largeExtra, mulDec(mulDec(p, addDec(m, { units: -ONE.units, scale: 0 })), counted));
    surcharge = addDec(surcharge, mulDec(pm, intDec(C + D)));
    fill = addDec(fill, mulDec(pm, intDec(F)));
  }
  const four = [normal, largeExtra, surcharge, fill].map((d) => decText(d, 2));
  return {
    normal: four[0],
    largeExtra: four[1],
    surcharge: four[2],
    minimumFill: { days: Number.isInteger(detail.minimumFillDays) ? detail.minimumFillDays : 0, amount: four[3] },
    rounding: subDecimals(String(total), sumDecimals(four)),
    pauseDays: detail.pauseDays ?? 0,
  };
}

// ---------- 单号与断号（计划 4.4） ----------

/** 系统单号 JY{yy}{nursery}{ssss}：返回 { year, serial }；旧单号或不是本苗圃的写法时 null。 */
export function parseSystemId(id, idSource, nursery) {
  if (idSource !== 'system' || typeof id !== 'string' || !nursery) return null;
  const prefix = 'JY';
  if (!id.startsWith(prefix) || id.length !== 2 + 2 + nursery.length + 4) return null;
  const yy = id.slice(2, 4);
  const code = id.slice(4, 4 + nursery.length);
  const ssss = id.slice(4 + nursery.length);
  if (!/^\d{2}$/.test(yy) || code !== nursery || !/^\d{4}$/.test(ssss)) return null;
  return { year: 2000 + Number(yy), serial: Number(ssss) };
}

/** 按年份分组的系统单号与旧单号（码点顺序，D-7）。 */
function arrange(rows, nursery) {
  const years = new Map();
  const legacy = [];
  for (const r of rows) {
    const parsed = parseSystemId(r.id, r.idSource, nursery);
    if (!parsed) { legacy.push(r); continue; }
    if (!years.has(parsed.year)) years.set(parsed.year, []);
    years.get(parsed.year).push({ row: r, serial: parsed.serial });
  }
  for (const list of years.values()) list.sort((a, b) => a.serial - b.serial);
  legacy.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { years: [...years.entries()].sort((a, b) => a[0] - b[0]), legacy };
}

function missingSerials(list) {
  const have = new Set(list.map((x) => x.serial));
  const out = [];
  for (let s = list[0].serial + 1; s < list.at(-1).serial; s += 1) if (!have.has(s)) out.push(s);
  return out;
}

/** 本对账单中要查原因的断号号码（按段、从小到大）。 */
export function gapIds(rows, nursery) {
  const { years } = arrange(rows, nursery);
  return years.flatMap(([year, list]) => missingSerials(list).map((s) => formatOrderId(nursery, year, s)));
}

/**
 * 一个断号的原因（只取第一个符合的）：作废 → 在其他月份结算 → 尚未结算 → 转苗圃停用 → 号码未使用。
 * orders：按当前单号查到的单子（含 settledOn：结算日期或 undefined）；moves：按停用单号查到的转苗圃记录。
 */
function gapRow(id, orders, moves, today) {
  const o = orders.get(id);
  if (o?.voidedOn) return { type: 'gap', id, reason: 'voided', voided: { on: o.voidedOn, byName: o.voidedByName, reason: o.voidReason } };
  if (o?.settledOn) return { type: 'gap', id, reason: 'other_month', month: monthOf(o.settledOn) };
  if (o) {
    const s = orderStatus(o, today);
    return { type: 'gap', id, reason: 'unsettled', status: { code: s.code, label: s.label } };
  }
  const m = moves.get(id);
  if (m) return { type: 'gap', id, reason: 'moved', moved: { on: m.on, currentId: m.currentId } };
  return { type: 'gap', id, reason: 'unused' };
}

// ---------- 整张对账单（计划 4.2、4.5） ----------

function orderRow(r, timeZone) {
  const confirmedOn = todayIn(timeZone, r.settledAt instanceof Date ? r.settledAt : new Date(r.settledAt));
  return {
    type: 'order',
    id: r.id,
    idSource: r.idSource,
    formerIds: r.formerIds ?? [],
    kind: r.kind,
    settledOn: r.settledOn,
    confirmedOn,
    late: monthOf(confirmedOn) > monthOf(r.settledOn),
    renewedTo: r.renewedTo ?? null,
    breakdown: breakdown(r.detail, r.total),
    total: r.total,
    group: r.groupId ? { id: r.groupId, size: r.groupSize, total: r.groupTotal } : null,
  };
}

/**
 * rows：该苗圃该月的结算行 { id, idSource, kind, settledOn, settledAt, total, detail, groupId, groupSize, groupTotal, renewedTo, formerIds }；
 * lookups：{ orders: [...], moves: [{ formerId, on, currentId }] }（gapIds 那些号码查到的）。
 */
export function buildStatement({ nursery, month, today, timeZone, options, rows, lookups = { orders: [], moves: [] } }) {
  const orders = new Map(lookups.orders.map((o) => [o.id, o]));
  const moves = new Map(lookups.moves.map((m) => [m.formerId, m]));
  const { years, legacy } = arrange(rows, nursery);
  const sections = [];
  const flat = [];
  for (const [year, list] of years) {
    const have = new Map(list.map((x) => [x.serial, x.row]));
    const out = [];
    for (let s = list[0].serial; s <= list.at(-1).serial; s += 1) {
      const r = have.get(s);
      out.push(r ? orderRow(r, timeZone) : gapRow(formatOrderId(nursery, year, s), orders, moves, today));
    }
    sections.push({ kind: 'system', year, firstId: formatOrderId(nursery, year, 1), minId: list[0].row.id, maxId: list.at(-1).row.id, rows: out });
    flat.push(...out);
  }
  if (legacy.length) {
    const out = legacy.map((r) => orderRow(r, timeZone));
    sections.push({ kind: 'legacy', rows: out });
    flat.push(...out);
  }
  const items = flat.filter((r) => r.type === 'order');
  const gaps = flat.filter((r) => r.type === 'gap');
  const parts = items.map((r) => r.breakdown).filter(Boolean);
  const total = sumDecimals(items.map((r) => r.total), 1);
  const pauseDays = parts.reduce((a, b) => a + b.pauseDays, 0);
  const totals = {
    normal: sumDecimals(parts.map((b) => b.normal)),
    largeExtra: sumDecimals(parts.map((b) => b.largeExtra)),
    surcharge: sumDecimals(parts.map((b) => b.surcharge)),
    minimumFillDays: parts.reduce((a, b) => a + b.minimumFill.days, 0),
    minimumFill: sumDecimals(parts.map((b) => b.minimumFill.amount)),
    rounding: sumDecimals(parts.map((b) => b.rounding)),
    pauseDays,
    total,
  };
  const groupMap = new Map();
  for (const r of items) {
    if (!r.group) continue;
    if (!groupMap.has(r.group.id)) groupMap.set(r.group.id, { id: r.group.id, checkOut: r.settledOn, orders: [] });
    groupMap.get(r.group.id).orders.push({ id: r.id, total: r.total });
  }
  const byText = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const groups = [...groupMap.values()].sort(byText).map((g) => {
    const list = [...g.orders].sort(byText);
    return { ...g, orders: list, total: sumDecimals(list.map((o) => o.total), 1) };
  });
  return {
    today,
    timeZone,
    nursery,
    month,
    isCurrentMonth: month === monthOf(today),
    options,
    summary: {
      total,
      count: items.length,
      checkoutCount: items.filter((r) => r.kind === 'checkout').length,
      renewalCount: items.filter((r) => r.kind === 'renewal').length,
      gapCount: gaps.length,
      voidGapCount: gaps.filter((r) => r.reason === 'voided').length,
      groupCount: groups.length,
      groupOrderCount: groups.reduce((a, g) => a + g.orders.length, 0),
      pauseDays,
    },
    totals,
    lateEntries: items.filter((r) => r.late).map((r) => ({ id: r.id, kind: r.kind, settledOn: r.settledOn, confirmedOn: r.confirmedOn })),
    sections,
    groups,
  };
}

