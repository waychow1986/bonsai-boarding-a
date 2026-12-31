// 寄养单、盆栽、通知、结算、暂停、转苗圃、流水、账号、会话的读写，以及出园、续寄、转待处置、记通知、
// 参展暂停、作废、转苗圃这几个事务。改动单子的事务都先 SELECT … FOR UPDATE 锁住单子再判断（计划 RISK-3、ER-4）。

import { validateOrderInput, validateOrderFields } from '../orders.mjs';
import { isCalendarDate, todayIn } from '../domain/dates.mjs';
import { parseDecimal } from '../domain/decimal.mjs';
import { orderStatus } from '../domain/status.mjs';
import { settle, settlementRules } from '../domain/billing.mjs';
import { transferConditions } from '../domain/transfer.mjs';
import { rulesOn } from '../domain/rule-versions.mjs';
import {
  validateNotice, validateCheckOut, validateRenewal, validateVoidReason, validateMoveTarget, voidDenied,
} from '../domain/rules.mjs';
import { validatePause, validateReturnChange, pauseAddDenied, pauseEditDenied } from '../domain/pauses.mjs';
import { formatOrderId, orderYear, MAX_SERIAL } from '../domain/numbering.mjs';
import { checkCustomer } from '../domain/customer.mjs';
import { idsToLookUp, judgeRows } from '../domain/backfill.mjs';
import { formatGroupId, groupOrderProblems } from '../domain/checkout-group.mjs';
import { receiptDenied, reprintDenied } from '../domain/receipt.mjs';

const UNIQUE_VIOLATION = '23505';

export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ---------- 给号（计划 4.4） ----------

export class SerialExhaustedError extends Error {
  constructor(serial) {
    super(`苗圃 ${serial.nursery} ${serial.year} 年的流水已编到 ${serial.lastId}，不能再给号。请联系运维处理。`);
    this.serial = serial;
  }
}

/**
 * 在调用方的事务内给号：锁住“苗圃 + 年份”的流水行，从已用的最大号之后找第一个没有被占用（当前单号或停用单号）的号。
 * 编到 9999 仍没有可用的号时返回 { error: 'serial_exhausted', serial }，不改任何数据。
 */
export async function allocateOrderId(client, nursery, date) {
  const year = orderYear(date);
  await client.query('INSERT INTO order_serials (nursery, year, last_serial) VALUES ($1, $2, 0) ON CONFLICT DO NOTHING', [nursery, year]);
  const { rows } = await client.query('SELECT last_serial FROM order_serials WHERE nursery = $1 AND year = $2 FOR UPDATE', [nursery, year]);
  const prefix = formatOrderId(nursery, year, 0).slice(0, -4);
  const taken = await client.query(
    `SELECT id FROM orders WHERE left(id, $2) = $1 UNION SELECT former_id FROM order_moves WHERE left(former_id, $2) = $1`,
    [prefix, prefix.length],
  );
  const used = new Set(taken.rows.map((r) => r.id));
  for (let serial = rows[0].last_serial + 1; serial <= MAX_SERIAL; serial += 1) {
    const id = formatOrderId(nursery, year, serial);
    if (used.has(id)) continue;
    await client.query('UPDATE order_serials SET last_serial = $3 WHERE nursery = $1 AND year = $2', [nursery, year, serial]);
    return { id };
  }
  return { error: 'serial_exhausted', serial: { nursery, year, lastId: formatOrderId(nursery, year, MAX_SERIAL) } };
}

/** 只供测试造数：把某个苗圃某一年已用到的流水设为 last（计划 7.2）。 */
export async function setSerial(pool, nursery, year, last) {
  await pool.query(
    `INSERT INTO order_serials (nursery, year, last_serial) VALUES ($1, $2, $3)
     ON CONFLICT (nursery, year) DO UPDATE SET last_serial = EXCLUDED.last_serial`,
    [nursery, year, last],
  );
}

// ---------- 登记 ----------

export class OrderInputError extends Error {}

function checkFields(input, withId) {
  try {
    if (withId) validateOrderInput(input);
    else validateOrderFields(input);
  } catch (err) {
    throw new OrderInputError(err.message);
  }
  for (const field of ['orderedOn', 'checkIn', 'pickupDate']) {
    if (!isCalendarDate(input[field])) throw new OrderInputError(`${field} 不是 YYYY-MM-DD 格式`);
  }
  for (const field of withId ? ['id', 'nursery'] : ['nursery']) {
    if (typeof input[field] !== 'string') throw new OrderInputError(`缺少 ${field}`);
  }
  for (const pot of input.pots) {
    if (!parseDecimal(pot.diameterCm) || !parseDecimal(pot.dailyPrice)) throw new OrderInputError('每盆要有大于 0 的盆径和日单价');
  }
  return input.pots.map((pot) => ({ diameterCm: decText(parseDecimal(pot.diameterCm)), dailyPrice: decText(parseDecimal(pot.dailyPrice)) }));
}

async function insertOrder(client, order) {
  await client.query(
    `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, renewed_from, id_source, customer_name, customer_phone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [order.id, order.nursery, order.orderedOn, order.checkIn, order.pickupDate, order.renewedFrom ?? null, order.idSource,
      order.customer?.name ?? null, order.customer?.phone ?? null],
  );
  let seq = 0;
  for (const pot of order.pots) {
    seq += 1;
    await client.query('INSERT INTO order_pots (order_id, seq, diameter_cm, daily_price) VALUES ($1, $2, $3, $4)', [
      order.id, seq, String(pot.diameterCm), String(pot.dailyPrice),
    ]);
  }
}

export const ID_NOT_ALLOWED = '单号由系统给出，不能传入单号（请去掉 id）。';

/** 客户资料（004 计划 4.1）：在原有字段之后校验；requireCustomer 为 false 时两项都没有即“没有客户资料”。 */
function customerOf(input, requireCustomer) {
  const r = checkCustomer(input, { required: requireCustomer });
  if (r.message) throw new OrderInputError(r.message);
  return r.customer;
}

/**
 * 登记新寄养单（运维脚本与测试造数共用）：系统给号，年份取下单日期（FR-031、FR-033）。
 * 输入带 id 键时抛 OrderInputError（R12）；不合要求时抛 OrderInputError（现有消息）；流水编满时抛 SerialExhaustedError。
 * requireCustomer（运维脚本为 true）：必须给出客户姓名与 11 位电话（004 FR-002）。
 */
export async function createOrder(pool, input, { requireCustomer = false } = {}) {
  if (Object.hasOwn(input, 'id')) throw new OrderInputError(ID_NOT_ALLOWED);
  const pots = checkFields(input, false);
  const customer = customerOf(input, requireCustomer);
  return withTransaction(pool, async (client) => {
    const given = await allocateOrderId(client, input.nursery, input.orderedOn);
    if (given.error) throw new SerialExhaustedError(given.serial);
    await insertOrder(client, { ...input, id: given.id, pots, idSource: 'system', customer });
    return { id: given.id };
  });
}

/** 只供测试造数：按上线前的规则用给定单号建“上线前已有的单子”（id_source = legacy，计划 7.2）；客户资料可选。 */
export async function createLegacyOrder(pool, input, { requireCustomer = false } = {}) {
  const pots = checkFields(input, true);
  const customer = customerOf(input, requireCustomer);
  try {
    await withTransaction(pool, (client) => insertOrder(client, { ...input, pots, idSource: 'legacy', customer }));
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) throw new OrderInputError(`寄养单 ${input.id} 已存在`);
    throw err;
  }
  return { id: input.id };
}

function decText({ units, scale }) {
  const s = units.toString().padStart(scale + 1, '0');
  return scale ? `${s.slice(0, -scale)}.${s.slice(-scale)}` : s;
}

// ---------- 读取 ----------

const ORDER_COLUMNS = `o.id, o.nursery, o.ordered_on, o.check_in, o.pickup_date, o.check_out, o.renewed_from,
  o.transferred_on, o.transferred_by_name, o.id_source, o.voided_on, o.voided_by_name, o.void_reason,
  o.customer_name, o.customer_phone,
  (SELECT r.id FROM orders r WHERE r.renewed_from = o.id) AS renewed_to,
  (SELECT s.rules_version FROM settlements s WHERE s.order_id = o.id) AS settled_rules_version`;

function toOrder(row) {
  return {
    id: row.id,
    nursery: row.nursery,
    orderedOn: row.ordered_on,
    checkIn: row.check_in,
    pickupDate: row.pickup_date,
    checkOut: row.check_out,
    renewedFrom: row.renewed_from,
    renewedTo: row.renewed_to ?? null,
    transferredOn: row.transferred_on,
    transferredByName: row.transferred_by_name,
    idSource: row.id_source,
    voidedOn: row.voided_on,
    voidedByName: row.voided_by_name,
    voidReason: row.void_reason,
    customer: customerFrom(row),
    // 结算所用的口径版本（006 计划 3）；没有结算或上线前保存的结算为 null
    settledRulesVersion: row.settled_rules_version ?? null,
  };
}

const customerFrom = (row) => (row.customer_name === null || row.customer_name === undefined
  ? null : { name: row.customer_name, phone: row.customer_phone });

function toPause(r) {
  return {
    seq: r.seq,
    startsOn: r.starts_on,
    returnsOn: r.returns_on,
    registeredOn: r.registered_on,
    registeredByName: r.registered_by_name,
    modifiedOn: r.modified_on,
    modifiedByName: r.modified_by_name,
    revokedOn: r.revoked_on,
    revokedByName: r.revoked_by_name,
  };
}

/** 读出单子；pauseRecords 含已撤销，pauses 只含有效暂停 { startsOn, returnsOn }。 */
async function loadOrder(q, id, lock = false) {
  const { rows } = await q.query(`SELECT ${ORDER_COLUMNS} FROM orders o WHERE o.id = $1${lock ? ' FOR UPDATE OF o' : ''}`, [id]);
  if (!rows.length) return null;
  const order = toOrder(rows[0]);
  const pots = await q.query('SELECT seq, diameter_cm, daily_price FROM order_pots WHERE order_id = $1 ORDER BY seq', [id]);
  order.pots = pots.rows.map((p) => ({ seq: p.seq, diameterCm: p.diameter_cm, dailyPrice: p.daily_price }));
  const notices = await q.query(
    'SELECT notice_date, recorded_by_name FROM pickup_notices WHERE order_id = $1 ORDER BY notice_date',
    [id],
  );
  order.notices = notices.rows.map((n) => ({ date: n.notice_date, recordedByName: n.recorded_by_name }));
  const pauses = await q.query('SELECT * FROM order_pauses WHERE order_id = $1 ORDER BY starts_on, seq', [id]);
  order.pauseRecords = pauses.rows.map(toPause);
  order.pauses = order.pauseRecords.filter((p) => !p.revokedOn).map((p) => ({ startsOn: p.startsOn, returnsOn: p.returnsOn }));
  const moves = await q.query(
    'SELECT seq, moved_on, moved_by_name, from_nursery, to_nursery, former_id, new_id FROM order_moves WHERE order_id = $1 ORDER BY seq',
    [id],
  );
  order.moves = moves.rows.map((m) => ({
    seq: m.seq, on: m.moved_on, byName: m.moved_by_name, fromNursery: m.from_nursery, toNursery: m.to_nursery, formerId: m.former_id, newId: m.new_id,
  }));
  return order;
}

export function getOrder(pool, id) {
  return loadOrder(pool, id);
}

export async function orderExists(q, id) {
  const { rowCount } = await q.query('SELECT 1 FROM orders WHERE id = $1', [id]);
  return rowCount > 0;
}

/** 已停用的单号（转苗圃换号前的号）：返回 { currentId, movedOn }，不是时 null。 */
export async function resolveRetiredId(q, id) {
  const { rows } = await q.query('SELECT order_id, moved_on FROM order_moves WHERE former_id = $1', [id]);
  return rows.length ? { currentId: rows[0].order_id, movedOn: rows[0].moved_on } : null;
}

export async function listNurseries(q) {
  const { rows } = await q.query('SELECT DISTINCT nursery FROM orders ORDER BY nursery');
  return rows.map((r) => r.nursery);
}

/**
 * 列表与导出用：按苗圃、单号、电话条件取出寄养单（含盆数、通知、有效暂停、客户资料）；单号与当前单号或任一曾用单号相同即匹配（FR-061）。
 * phone：{ kind: 'full' | 'last4', value } 或 null（004 计划 4.2）。一条语句，即一个快照（A7）。
 */
export async function listOrderRows(pool, { nursery = null, id = null, phone = null } = {}) {
  const { rows } = await pool.query(
    `SELECT o.id, o.nursery, o.check_in, o.pickup_date, o.check_out, o.renewed_from, o.transferred_on, o.transferred_by_name,
       o.id_source, o.voided_on, o.voided_by_name, fm.former_id AS found_former_id, fm.moved_on AS found_moved_on,
       o.customer_name, o.customer_phone,
       (SELECT count(*)::int FROM order_pots p WHERE p.order_id = o.id) AS pot_count,
       (SELECT count(*)::int FROM pickup_notices n WHERE n.order_id = o.id) AS notice_count,
       (SELECT max(n.notice_date) FROM pickup_notices n WHERE n.order_id = o.id) AS last_notice_date,
       (SELECT coalesce(array_agg(n.notice_date::text ORDER BY n.notice_date), '{}') FROM pickup_notices n WHERE n.order_id = o.id) AS notice_dates,
       (SELECT coalesce(json_agg(json_build_object('startsOn', pa.starts_on::text, 'returnsOn', pa.returns_on::text) ORDER BY pa.starts_on), '[]')
          FROM order_pauses pa WHERE pa.order_id = o.id AND pa.revoked_on IS NULL) AS pauses
     FROM orders o
     LEFT JOIN order_moves fm ON $2::text IS NOT NULL AND fm.order_id = o.id AND fm.former_id = $2
     WHERE ($1::text IS NULL OR o.nursery = $1) AND ($2::text IS NULL OR o.id = $2 OR fm.former_id IS NOT NULL)
       AND ($3::text IS NULL OR o.customer_phone = $3) AND ($4::text IS NULL OR right(o.customer_phone, 4) = $4)`,
    [nursery, id, phone?.kind === 'full' ? phone.value : null, phone?.kind === 'last4' ? phone.value : null],
  );
  return rows.map((r) => ({
    id: r.id,
    nursery: r.nursery,
    checkIn: r.check_in,
    pickupDate: r.pickup_date,
    checkOut: r.check_out,
    renewedFrom: r.renewed_from,
    transferredOn: r.transferred_on,
    transferredByName: r.transferred_by_name,
    idSource: r.id_source,
    voidedOn: r.voided_on,
    voidedByName: r.voided_by_name,
    pauses: r.pauses,
    foundBy: r.found_former_id ? { formerId: r.found_former_id, movedOn: r.found_moved_on, currentId: r.id } : null,
    potCount: r.pot_count,
    noticeCount: r.notice_count,
    lastNoticeDate: r.last_notice_date,
    noticeDates: r.notice_dates,
    customer: customerFrom(r),
  }));
}

/** 导出用：与列表同一条 SQL（同样的条件与客户列），不分页（004 计划 5.3）。 */
export const listExportRows = listOrderRows;

export async function getSettlement(pool, id) {
  const { rows } = await pool.query('SELECT detail FROM settlements WHERE order_id = $1', [id]);
  return rows.length ? rows[0].detail : null;
}

/** 已保存的结算：detail 原样，rulesVersion 为所用口径版本（上线前保存的为 null，006 计划 3）。 */
export async function getSavedSettlement(pool, id) {
  const { rows } = await pool.query('SELECT detail, rules_version FROM settlements WHERE order_id = $1', [id]);
  return rows.length ? { detail: rows[0].detail, rulesVersion: rows[0].rules_version } : null;
}

/** 结算摘要；只在有暂停日时多一项 pauseDays（计划 5.4）。 */
export async function getSettlementSummary(pool, id) {
  const { rows } = await pool.query(
    `SELECT care_days, minimum_fill_days, surcharge_days, total::text AS total, (detail->>'pauseDays')::int AS pause_days
     FROM settlements WHERE order_id = $1`,
    [id],
  );
  if (!rows.length) return null;
  const r = rows[0];
  const summary = { careDays: r.care_days, minimumFillDays: r.minimum_fill_days, surchargeDays: r.surcharge_days, total: r.total };
  if (r.pause_days > 0) summary.pauseDays = r.pause_days;
  return summary;
}

// ---------- 改动（事务） ----------
// 返回 { ok: true, … } 或 { error: 'not_found' | 'number_retired' | 'order_voided' | 'order_closed' | 'validation_failed' | …, … }

/** 锁住单子；单号已停用时返回 number_retired（带 currentId），都不是时 not_found（计划 5.3 判断顺序）。 */
async function lockOrder(client, id) {
  const order = await loadOrder(client, id, true);
  if (order) return { order };
  const retired = await resolveRetiredId(client, id);
  if (retired) return { error: { error: 'number_retired', formerId: id, currentId: retired.currentId, movedOn: retired.movedOn } };
  return { error: { error: 'not_found' } };
}

const VOIDED = { error: 'order_voided' };
const CLOSED = { error: 'order_closed' };

/** ctx = { today, now, actor: { login, name } } */
export function addNotice(pool, id, date, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    if (order.voidedOn) return VOIDED;
    if (order.checkOut) return CLOSED;
    const fields = validateNotice({ date, checkIn: order.checkIn, today: ctx.today, existingDates: order.notices.map((n) => n.date) });
    if (fields.length) return { error: 'validation_failed', fields };
    await client.query(
      `INSERT INTO pickup_notices (order_id, notice_date, recorded_by_login, recorded_by_name, recorded_at) VALUES ($1, $2, $3, $4, $5)`,
      [id, date, ctx.actor.login, ctx.actor.name, ctx.now],
    );
    return { ok: true, notice: { date, counted: date >= order.pickupDate, recordedByName: ctx.actor.name } };
  });
}

/**
 * groupId：一起结账的标识（005 计划 4.7）；单张出园与续寄为 null。detail 只存 settle 的结果，不写分组信息。
 * rules_version 记下算这份结算实际用的版本，即结算日期（出园日或续寄日）所在的版本（006 计划 3）。
 */
async function saveSettlement(client, order, settlement, ctx, groupId = null) {
  await client.query('UPDATE orders SET check_out = $2 WHERE id = $1', [order.id, settlement.checkOut]);
  await client.query(
    `INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail,
       settled_at, settled_by_login, settled_by_name, group_id, rules_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [order.id, settlement.kind, settlement.checkOut, settlement.careDays, settlement.minimumFillDays, settlement.surchargeDays,
      settlement.potsSum, settlement.total, JSON.stringify(settlement), ctx.now, ctx.actor.login, ctx.actor.name, groupId,
      rulesOn(settlement.checkOut).version],
  );
}

export function checkoutOrder(pool, id, checkOut, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    if (order.voidedOn) return VOIDED;
    if (order.checkOut) return CLOSED;
    const fields = validateCheckOut({ checkOut, checkIn: order.checkIn, today: ctx.today, pauses: order.pauses });
    if (fields.length) return { error: 'validation_failed', fields };
    const settlement = settle(order, checkOut, 'checkout');
    await saveSettlement(client, order, settlement, ctx);
    // detail 照旧只存 settle 的结果；口径版本只附在响应上（003 计划 D-3）
    return { ok: true, settlement: { ...settlement, rules: settlementRules(order, checkOut) } };
  });
}

/** 续寄：原单按续寄日结算并结束，新单系统给号（苗圃沿用原单，年份取续寄日），任一步失败整体不生效（ER-3）。 */
export function renewOrder(pool, id, input, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    if (order.voidedOn) return VOIDED;
    if (order.checkOut) return CLOSED;
    const fields = validateRenewal({
      renewOn: input.renewOn, checkIn: order.checkIn, today: ctx.today, pauses: order.pauses,
      newOrderIdGiven: !!input.newOrderIdGiven, newPickupDate: input.newPickupDate,
    });
    if (fields.length) return { error: 'validation_failed', fields };
    const given = await allocateOrderId(client, order.nursery, input.renewOn);
    if (given.error) return { error: 'serial_exhausted', serial: given.serial, action: 'renewal' };
    const settlement = settle(order, input.renewOn, 'renewal');
    await saveSettlement(client, order, settlement, ctx);
    await insertOrder(client, {
      id: given.id,
      nursery: order.nursery,
      orderedOn: input.renewOn,
      checkIn: input.renewOn,
      pickupDate: input.newPickupDate,
      renewedFrom: order.id,
      pots: order.pots,
      idSource: 'system',
      customer: order.customer, // 沿用原单客户资料；原单没有时新单同样没有（004 FR-004、A10）
    });
    return { ok: true, settlement: { ...settlement, rules: settlementRules(order, input.renewOn) }, newOrder: { id: given.id } };
  });
}

/** 调用方已确认当前账号是主管。 */
export function transferOrder(pool, id, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    if (order.voidedOn) return VOIDED;
    if (orderStatus(order, ctx.today).code !== 'custody') return { error: 'not_in_custody' };
    const transfer = transferConditions(order, order.notices, ctx.today);
    if (!transfer.allMet) return { error: 'transfer_conditions_unmet', transfer: { allMet: false, items: transfer.items } };
    await client.query(
      'UPDATE orders SET transferred_on = $2, transferred_by_login = $3, transferred_by_name = $4 WHERE id = $1',
      [id, ctx.today, ctx.actor.login, ctx.actor.name],
    );
    const updated = { ...order, transferredOn: ctx.today, transferredByName: ctx.actor.name };
    return {
      ok: true,
      order: { id, status: orderStatus(updated, ctx.today), transferInfo: { on: ctx.today, byName: ctx.actor.name } },
    };
  });
}

// ---------- 参展暂停（计划 4.1、5.3） ----------

async function reloadPause(client, id, seq) {
  const { rows } = await client.query('SELECT * FROM order_pauses WHERE order_id = $1 AND seq = $2', [id, seq]);
  return toPause(rows[0]);
}

export function addPause(pool, id, input, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    const status = orderStatus(order, ctx.today);
    const denied = pauseAddDenied(status.code);
    if (denied === 'voided') return VOIDED;
    if (denied) return { error: 'pause_not_allowed', status: status.code, statusLabel: status.label };
    const fields = validatePause({
      startsOn: input.startsOn, returnsOn: input.returnsOn, checkIn: order.checkIn, others: order.pauses, order, today: ctx.today,
    });
    if (fields.length) return { error: 'validation_failed', fields };
    const { rows } = await client.query('SELECT coalesce(max(seq), 0) + 1 AS seq FROM order_pauses WHERE order_id = $1', [id]);
    const seq = rows[0].seq;
    await client.query(
      `INSERT INTO order_pauses (order_id, seq, starts_on, returns_on, registered_on, registered_at, registered_by_login, registered_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, seq, input.startsOn, input.returnsOn, ctx.today, ctx.now, ctx.actor.login, ctx.actor.name],
    );
    return { ok: true, pause: await reloadPause(client, id, seq), order };
  });
}

/** 修改回园日或撤销前的共同判断：404 pause_not_found → 作废 → 已结束 → 已撤销 → 回园日当天及以后。 */
async function lockPause(client, id, seq, today) {
  const { order, error } = await lockOrder(client, id);
  if (error) return { error };
  const pause = Number.isSafeInteger(seq) && seq > 0 ? order.pauseRecords.find((p) => p.seq === seq) : null;
  if (!pause) return { error: { error: 'pause_not_found' } };
  const denied = pauseEditDenied(pause, orderStatus(order, today).code, today);
  const map = { voided: VOIDED, closed: CLOSED, revoked: { error: 'pause_revoked' }, returned: { error: 'pause_locked' } };
  if (denied) return { error: map[denied] };
  return { order, pause };
}

export function changePauseReturn(pool, id, seq, returnsOn, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, pause, error } = await lockPause(client, id, seq, ctx.today);
    if (error) return error;
    const others = order.pauseRecords.filter((p) => !p.revokedOn && p.seq !== seq);
    const fields = validateReturnChange({ pause, newReturnsOn: returnsOn, others, order, today: ctx.today });
    if (fields.length) return { error: 'validation_failed', fields };
    await client.query(
      `UPDATE order_pauses SET returns_on = $3, modified_on = $4, modified_by_login = $5, modified_by_name = $6 WHERE order_id = $1 AND seq = $2`,
      [id, seq, returnsOn, ctx.today, ctx.actor.login, ctx.actor.name],
    );
    return { ok: true, pause: await reloadPause(client, id, seq), order };
  });
}

export function revokePause(pool, id, seq, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockPause(client, id, seq, ctx.today);
    if (error) return error;
    await client.query(
      `UPDATE order_pauses SET revoked_on = $3, revoked_by_login = $4, revoked_by_name = $5 WHERE order_id = $1 AND seq = $2`,
      [id, seq, ctx.today, ctx.actor.login, ctx.actor.name],
    );
    return { ok: true, pause: await reloadPause(client, id, seq), order };
  });
}

// ---------- 作废（计划 5.3、D-16） ----------

/** account = { login, name, role }。判断顺序：已作废 → 已续成新单 → 已结束 → 不是主管 → 原因。 */
export function voidOrder(pool, id, reason, account, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    const denied = voidDenied(order, account.role);
    if (denied?.reason === 'voided') return VOIDED;
    if (denied?.reason === 'renewed' || denied?.reason === 'closed') return { error: 'void_not_allowed', ...denied };
    if (denied?.reason === 'role') return { error: 'forbidden' };
    const { errors, value } = validateVoidReason(reason);
    if (errors.length) return { error: 'validation_failed', fields: errors };
    await client.query(
      'UPDATE orders SET voided_on = $2, voided_by_login = $3, voided_by_name = $4, void_reason = $5 WHERE id = $1',
      [id, ctx.today, ctx.actor.login, ctx.actor.name, value],
    );
    const updated = { ...order, voidedOn: ctx.today, voidedByName: ctx.actor.name };
    return { ok: true, order: { id, status: orderStatus(updated, ctx.today), voidInfo: { on: ctx.today, byName: ctx.actor.name, reason: value } } };
  });
}

// ---------- 转苗圃（计划 5.3） ----------

export function moveOrder(pool, id, toNursery, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    if (order.voidedOn) return VOIDED;
    const status = orderStatus(order, ctx.today);
    if (status.code === 'pending_disposal' || status.code === 'closed') {
      return { error: 'move_not_allowed', status: status.code, statusLabel: status.label };
    }
    const fields = validateMoveTarget(toNursery, order.nursery, await listNurseries(client));
    if (fields.length) return { error: 'validation_failed', fields };
    let newId = order.id;
    let formerId = null;
    if (order.idSource === 'system') {
      const given = await allocateOrderId(client, toNursery, order.orderedOn);
      if (given.error) return { error: 'serial_exhausted', serial: given.serial, action: 'move' };
      newId = given.id;
      formerId = order.id;
    }
    await client.query('UPDATE orders SET id = $2, nursery = $3 WHERE id = $1', [order.id, newId, toNursery]);
    const { rows } = await client.query('SELECT coalesce(max(seq), 0) + 1 AS seq FROM order_moves WHERE order_id = $1', [newId]);
    await client.query(
      `INSERT INTO order_moves (order_id, seq, moved_on, moved_at, moved_by_login, moved_by_name, from_nursery, to_nursery, former_id, new_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [newId, rows[0].seq, ctx.today, ctx.now, ctx.actor.login, ctx.actor.name, order.nursery, toNursery, formerId, formerId ? newId : null],
    );
    return { ok: true, order: { id: newId, nursery: toNursery, formerId } };
  });
}

// ---------- 交接凭条（007 计划 4.2；008 计划 4.2；009 计划 4.1～4.3） ----------

// 不取 copy_html 本身（列表与判断只要“有没有留底”），留底全文只由 readReprintCopy 读出
const RECORD_COLUMNS = 'seq, generated_at, generated_by_login, generated_by_name, kind, reprint_no, handover_at, order_id_at, copy_html IS NOT NULL AS has_copy';

/**
 * kind：'generate' | 'reprint'；重打记录另有 reprintNo（第几次）与 handoverAt（沿用的交接时点），生成记录这两项为 null。
 * idAt：记录发生时的单号（009 之前的记录为 null）；hasCopy：有没有重打留底。
 */
const toReceiptRecord = (r) => ({
  seq: r.seq, at: r.generated_at, byLogin: r.generated_by_login, byName: r.generated_by_name,
  kind: r.kind, reprintNo: r.reprint_no, handoverAt: r.handover_at, idAt: r.order_id_at ?? null, hasCopy: Boolean(r.has_copy),
});

/** 这张单的全部生成与重打记录，最近的在前（009 FR-005、FR-008：不再只留 3 条）。 */
export async function listReceiptRecords(q, orderId) {
  const { rows } = await q.query(
    `SELECT ${RECORD_COLUMNS} FROM receipt_records WHERE order_id = $1 ORDER BY seq DESC`,
    [orderId],
  );
  return rows.map(toReceiptRecord);
}

/** 这张单（当前单号）的第 n 次重打记录；没有时 null（009 计划 4.2 第 4 步）。 */
export async function findReprintRecord(q, orderId, n) {
  const { rows } = await q.query(
    `SELECT ${RECORD_COLUMNS} FROM receipt_records WHERE order_id = $1 AND kind = 'reprint' AND reprint_no = $2 ORDER BY seq DESC LIMIT 1`,
    [orderId, n],
  );
  return rows.length ? toReceiptRecord(rows[0]) : null;
}

/** 读出一条重打记录的留底全文；读不出（没有这一行或为空）时抛出，由调用方按系统出错处理（009 FR-021）。 */
export async function readReprintCopy(q, orderId, seq) {
  const { rows } = await q.query('SELECT copy_html FROM receipt_records WHERE order_id = $1 AND seq = $2', [orderId, seq]);
  const html = rows[0]?.copy_html;
  if (typeof html !== 'string' || !html.length) throw new Error('receipt copy unreadable');
  return html;
}

/** 本功能上线日（009 计划 4.3）：迁移第一次执行的时刻，按苗圃时区取日 YYYY-MM-DD。 */
export async function receiptCopiesSince(q, timeZone) {
  const { rows } = await q.query('SELECT launched_at FROM receipt_copy_launch WHERE id');
  return todayIn(timeZone, rows[0].launched_at);
}

/** 最近一条记录（生成或重打），即“最近一次给出的凭条”；没有时 null。 */
export async function latestReceiptRecord(q, orderId) {
  const { rows } = await q.query(
    `SELECT ${RECORD_COLUMNS} FROM receipt_records WHERE order_id = $1 ORDER BY seq DESC LIMIT 1`,
    [orderId],
  );
  return rows.length ? toReceiptRecord(rows[0]) : null;
}

/** 这张单累计重打次数；没有记过为 0。 */
export async function receiptReprintCount(q, orderId) {
  const { rows } = await q.query('SELECT reprint_count FROM receipt_counters WHERE order_id = $1', [orderId]);
  return rows.length ? rows[0].reprint_count : 0;
}

/**
 * 生成凭条：锁住单子 → 判断能否生成 → 记一条生成记录（带当时单号），同一事务。只写 receipt_records。009 起不再删除旧记录。
 * account = { role, nursery }；ctx = { today, now, actor: { login, name } }。任一语句出错整个回滚并抛出。
 */
export function generateReceipt(pool, id, account, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    const denied = receiptDenied(account, order, ctx.today);
    if (denied) return { error: 'receipt_not_allowed', ...denied };
    const { rows } = await client.query('SELECT coalesce(max(seq), 0) + 1 AS seq FROM receipt_records WHERE order_id = $1', [order.id]);
    const seq = rows[0].seq;
    await client.query(
      `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name, order_id_at)
       VALUES ($1, $2, $3, $4, $5, $1)`,
      [order.id, seq, ctx.now, ctx.actor.login, ctx.actor.name],
    );
    return {
      ok: true, order,
      record: { seq, kind: 'generate', at: ctx.now, byLogin: ctx.actor.login, byName: ctx.actor.name, reprintNo: null, handoverAt: null, idAt: order.id, hasCopy: false },
    };
  });
}

/**
 * 重打凭条（008 计划 4.2；009 计划 4.1）：锁住单子 → 取最新一条记录 → 判断能否重打 → 累计次数加 1
 * → 由 ctx.renderCopy(order, record) 生成这一次的下载文件全文 → 记一条重打记录（沿用交接时点、当时单号与留底在同一条 INSERT），同一事务。
 * 只写 receipt_records 与 receipt_counters。任一步出错（含 renderCopy 抛出）整个回滚并抛出：没有记录，次数不变（R8）。
 */
export function reprintReceipt(pool, id, account, ctx) {
  return withTransaction(pool, async (client) => {
    const { order, error } = await lockOrder(client, id);
    if (error) return error;
    const latest = await latestReceiptRecord(client, order.id);
    const denied = reprintDenied(account, order, ctx.today, latest);
    if (denied?.reason === 'not_generated') return { error: 'receipt_not_generated' };
    if (denied) return { error: 'receipt_not_allowed', ...denied };
    const counted = await client.query(
      `INSERT INTO receipt_counters (order_id, reprint_count) VALUES ($1, 1)
       ON CONFLICT (order_id) DO UPDATE SET reprint_count = receipt_counters.reprint_count + 1
       RETURNING reprint_count`,
      [order.id],
    );
    const reprintNo = counted.rows[0].reprint_count;
    const handoverAt = latest.kind === 'reprint' ? latest.handoverAt : latest.at;
    const seq = latest.seq + 1;
    const record = { seq, kind: 'reprint', at: ctx.now, byLogin: ctx.actor.login, byName: ctx.actor.name, reprintNo, handoverAt };
    const html = await ctx.renderCopy(order, record);
    await client.query(
      `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name, kind, reprint_no, handover_at, order_id_at, copy_html)
       VALUES ($1, $2, $3, $4, $5, 'reprint', $6, $7, $1, $8)`,
      [order.id, seq, ctx.now, ctx.actor.login, ctx.actor.name, reprintNo, handoverAt, html],
    );
    return { ok: true, order, record: { ...record, idAt: order.id, hasCopy: true } };
  });
}

/**
 * 只供测试入口（009 计划 7.6）：给测试苗圃的单子补“上线前”的生成与重打记录（没有留底、没有当时单号）。
 * items = [{ kind, at: Date, handoverAt: Date|null }]，已校验过形状。allowNursery(n) 判断是否测试苗圃。
 * 返回 { ok, records, reprintCount } 或 { error: message }（整个不写）。
 */
export function seedLegacyReceiptRecords(pool, orderId, items, { allowNursery, timeZone }) {
  return withTransaction(pool, async (client) => {
    const { rows: found } = await client.query('SELECT id, nursery FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!found.length || !allowNursery(found[0].nursery)) return { error: '只能为测试苗圃中的寄养单补记录。' };
    const { rows: newer } = await client.query('SELECT 1 FROM receipt_records WHERE order_id = $1 AND order_id_at IS NOT NULL LIMIT 1', [orderId]);
    if (newer.length) return { error: '这张单已有上线后的凭条记录，不能再补上线前的记录。' };
    const since = await receiptCopiesSince(client, timeZone);
    const early = (d) => todayIn(timeZone, d) < since;
    if (!items.every((it) => early(it.at) && (!it.handoverAt || early(it.handoverAt)))) {
      const [y, m, d] = since.split('-').map(Number);
      return { error: `补的上线前记录，时刻须早于上线日 ${y} 年 ${m} 月 ${d} 日。` };
    }
    let latest = await latestReceiptRecord(client, orderId);
    let prev = latest ? new Date(latest.at) : null;
    for (const it of items) {
      if (prev && it.at < prev) return { error: '补的记录时刻须按先后排列，且不早于已有的记录。' };
      prev = it.at;
    }
    const out = [];
    let reprintCount = await receiptReprintCount(client, orderId);
    for (const it of items) {
      const seq = (latest?.seq ?? 0) + 1;
      let reprintNo = null;
      let handoverAt = null;
      if (it.kind === 'reprint') {
        handoverAt = it.handoverAt ?? (latest ? (latest.kind === 'reprint' ? latest.handoverAt : latest.at) : null);
        if (!handoverAt) throw new LegacySeedError('没有可沿用的交接时点，请给出 handoverAt。');
        const counted = await client.query(
          `INSERT INTO receipt_counters (order_id, reprint_count) VALUES ($1, 1)
           ON CONFLICT (order_id) DO UPDATE SET reprint_count = receipt_counters.reprint_count + 1
           RETURNING reprint_count`,
          [orderId],
        );
        reprintNo = counted.rows[0].reprint_count;
        reprintCount = reprintNo;
      }
      await client.query(
        `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name, kind, reprint_no, handover_at)
         VALUES ($1, $2, $3, 'test-legacy', '上线前记录', $4, $5, $6)`,
        [orderId, seq, it.at, it.kind, reprintNo, handoverAt],
      );
      latest = { seq, kind: it.kind, at: it.at, reprintNo, handoverAt };
      out.push({ seq, kind: it.kind, reprintNo });
    }
    return { ok: true, records: out, reprintCount };
  }).catch((err) => {
    if (err instanceof LegacySeedError) return { error: err.message };
    throw err;
  });
}

/** 补记录中途发现不合要求：抛出以回滚已写入的部分。 */
class LegacySeedError extends Error {}

// ---------- 账号与会话 ----------

export async function getAccount(pool, login) {
  const { rows } = await pool.query('SELECT login, name, role, nursery, password_hash, failed_count, locked_until FROM accounts WHERE login = $1', [login]);
  return rows[0] ?? null;
}

/**
 * 新建或更新账号（姓名、角色、密码、主管所属苗圃）；不改连续输错次数与锁定。返回 { inserted, nursery }（保存后的所属苗圃）。
 * nursery（005 计划 4.1）：角色不是主管时一律写 NULL；主管时 undefined 保留原值（新建为 NULL）、null 清除、字符串设定。
 */
/** 前台与主管可以有所属苗圃（007 计划 4.7）：不带 nursery 时保留原值（原来也是前台或主管时），改为财务时清除。 */
export async function upsertAccount(pool, { login, name, role, passwordHash, nursery }) {
  const nurseryRole = role === 'front' || role === 'supervisor';
  const keep = nurseryRole && nursery === undefined;
  const value = nurseryRole && typeof nursery === 'string' ? nursery : null;
  const { rows } = await pool.query(
    `INSERT INTO accounts (login, name, role, password_hash, nursery) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (login) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash,
       nursery = CASE WHEN $6::boolean AND accounts.role IN ('front', 'supervisor') THEN accounts.nursery ELSE EXCLUDED.nursery END
     RETURNING (xmax = 0) AS inserted, nursery`,
    [login, name, role, passwordHash, value, keep],
  );
  return { inserted: rows[0].inserted, nursery: rows[0].nursery };
}

export async function deleteAccount(pool, login) {
  await pool.query('DELETE FROM accounts WHERE login = $1', [login]);
}

/**
 * 记一次密码错误：一条 UPDATE 原子地把连续输错次数加 1，达到 maxFailures 时同一语句里锁定到 lockUntil 并清零次数。
 * 账号仍在锁定中（并发请求里别的请求已锁定）时不计数、不延长锁定。并发下不会丢失计数（ai-review 反馈）。
 */
export async function recordLoginFailure(pool, login, now, maxFailures, lockUntil) {
  await pool.query(
    `UPDATE accounts SET
       failed_count = CASE WHEN failed_count + 1 >= $3 THEN 0 ELSE failed_count + 1 END,
       locked_until = CASE WHEN failed_count + 1 >= $3 THEN $4::timestamptz ELSE NULL END
     WHERE login = $1 AND (locked_until IS NULL OR locked_until <= $2::timestamptz)`,
    [login, now, maxFailures, lockUntil],
  );
}

/** 登录成功时清零次数；账号此刻已被并发的错误尝试锁定时不清除锁定，返回 false。 */
export async function recordLoginSuccess(pool, login, now) {
  const { rowCount } = await pool.query(
    `UPDATE accounts SET failed_count = 0, locked_until = NULL
     WHERE login = $1 AND (locked_until IS NULL OR locked_until <= $2::timestamptz)`,
    [login, now],
  );
  return rowCount > 0;
}

export async function insertSession(pool, tokenHash, login, now) {
  await pool.query('INSERT INTO sessions (token_hash, login, created_at, last_seen_at) VALUES ($1, $2, $3, $3)', [tokenHash, login, now]);
}

export async function getSession(pool, tokenHash) {
  const { rows } = await pool.query(
    `SELECT s.token_hash, s.last_seen_at, a.login, a.name, a.role, a.nursery FROM sessions s JOIN accounts a ON a.login = s.login WHERE s.token_hash = $1`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function touchSession(pool, tokenHash, now) {
  await pool.query('UPDATE sessions SET last_seen_at = $2 WHERE token_hash = $1', [tokenHash, now]);
}

export async function deleteSession(pool, tokenHash) {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

// ---------- 测试苗圃清理（只供测试入口，计划 7.2） ----------

/**
 * 删一个测试苗圃的全部单子，连同沿续寄关系续出去的单子（可能已转到别的测试苗圃）；集合中有非测试苗圃的单子时整个不删。
 * 返回 { deleted } 或 { blockedCount }。
 */
export async function deleteNurseryOrders(pool, code, isTestNursery) {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query(
      `WITH RECURSIVE doomed AS (
         SELECT id, nursery FROM orders WHERE nursery = $1
         UNION
         SELECT o.id, o.nursery FROM orders o JOIN doomed d ON o.renewed_from = d.id
       ) SELECT id, nursery FROM doomed`,
      [code],
    );
    const blockedCount = rows.filter((r) => !isTestNursery(r.nursery)).length;
    if (blockedCount) return { blockedCount };
    const { rowCount } = await client.query('DELETE FROM orders WHERE id = ANY($1)', [rows.map((r) => r.id)]);
    await client.query('DELETE FROM order_serials WHERE nursery = $1', [code]);
    // 005：连带删除该苗圃的一起结账标识（结算已随单子删除）；仍被别的结算引用的不删
    await client.query(
      'DELETE FROM checkout_groups g WHERE g.nursery = $1 AND NOT EXISTS (SELECT 1 FROM settlements s WHERE s.group_id = g.id)', [code],
    );
    return { deleted: rowCount };
  });
}

// ---------- 一次性补录客户资料（004 计划 4.5） ----------

/**
 * 一个事务：锁住表格中出现的当前单号，认出停用单号，按 judgeRows 判断后只给还没有客户资料的单子写入。
 * allowOrder(nursery)：只供测试入口用，任一行碰到不允许的苗圃时整个回滚并返回 { forbidden: true }。
 * 返回 { written, problems }。
 */
export function applyCustomerBackfill(pool, rows, { allowOrder = null } = {}) {
  const ids = idsToLookUp(rows);
  return withTransaction(pool, async (client) => {
    const current = await client.query(
      'SELECT id, nursery, customer_name IS NOT NULL AS has_customer FROM orders WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids],
    );
    const retired = await client.query(
      'SELECT m.former_id, m.order_id, o.nursery FROM order_moves m JOIN orders o ON o.id = m.order_id WHERE m.former_id = ANY($1)', [ids],
    );
    if (allowOrder && [...current.rows, ...retired.rows].some((r) => !allowOrder(r.nursery))) return { forbidden: true };
    const lookup = new Map();
    for (const r of current.rows) lookup.set(r.id, { kind: 'current', hasCustomer: r.has_customer });
    for (const r of retired.rows) if (!lookup.has(r.former_id)) lookup.set(r.former_id, { kind: 'retired', currentId: r.order_id });
    const { writes, problems } = judgeRows(rows, lookup);
    let written = 0;
    for (const w of writes) {
      const { rowCount } = await client.query(
        'UPDATE orders SET customer_name = $2, customer_phone = $3 WHERE id = $1 AND customer_name IS NULL', [w.id, w.name, w.phone],
      );
      written += rowCount;
    }
    return { written, problems };
  });
}

// ---------- 批量造数（只供测试入口，004 计划 5.6、D-8） ----------

/** 一个事务内建 count 张 legacy 单：单号 {nursery}-00001 起；每单一盆（盆径 25、日单价 4.00）。已有同号时返回 { conflict: true }。 */
export async function createOrderBatch(pool, { nursery, count, checkIn, pickupDate, customer = null }) {
  return withTransaction(pool, async (client) => {
    const ids = await client.query(
      `SELECT 1 FROM orders WHERE id IN (SELECT $1 || '-' || lpad(g::text, 5, '0') FROM generate_series(1, $2) g) LIMIT 1`, [nursery, count],
    );
    if (ids.rowCount) return { conflict: true };
    await client.query(
      `INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, id_source, customer_name, customer_phone)
       SELECT $1 || '-' || lpad(g::text, 5, '0'), $1, $3, $3, $4, 'legacy', $5, $6 FROM generate_series(1, $2) g`,
      [nursery, count, checkIn, pickupDate, customer?.name ?? null, customer?.phone ?? null],
    );
    await client.query(
      `INSERT INTO order_pots (order_id, seq, diameter_cm, daily_price)
       SELECT $1 || '-' || lpad(g::text, 5, '0'), 1, 25, 4.00 FROM generate_series(1, $2) g`,
      [nursery, count],
    );
    return { count, firstId: `${nursery}-00001`, lastId: `${nursery}-${String(count).padStart(5, '0')}` };
  });
}

// ---------- 一起结账（005 计划 4.7、4.8） ----------

/**
 * 一个事务：按单号顺序逐张锁住，逐张重新校验；任一张不满足整次不写，返回 { error: 'group_checkout_rejected', orders }。
 * 全部满足时给标识、插入 checkout_groups，然后按请求顺序对每张单调用单张出园同一个 settle 并保存。
 * input：{ orderIds（第一个为本单）, checkOut }；ctx：{ today, now, actor }。返回 { ok: true, group }。
 */
export function checkoutTogether(pool, { orderIds, checkOut }, ctx) {
  return withTransaction(pool, async (client) => {
    const loaded = new Map();
    for (const id of [...orderIds].sort()) {
      const order = await loadOrder(client, id, true);
      loaded.set(id, { id, order, retired: order ? null : await resolveRetiredId(client, id) });
    }
    const entries = orderIds.map((id) => loaded.get(id));
    const problems = groupOrderProblems(entries, { checkOut, today: ctx.today });
    if (problems.length) return { error: 'group_checkout_rejected', orders: problems };
    const nursery = entries[0].order.nursery;
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`checkout_group:${nursery}:${checkOut}`]);
    const { rows } = await client.query(
      'SELECT coalesce(max(seq), 0) + 1 AS seq FROM checkout_groups WHERE nursery = $1 AND check_out = $2', [nursery, checkOut],
    );
    const seq = rows[0].seq;
    const groupId = formatGroupId(checkOut, nursery, seq);
    await client.query(
      `INSERT INTO checkout_groups (id, nursery, check_out, seq, created_at, created_by_login, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [groupId, nursery, checkOut, seq, ctx.now, ctx.actor.login, ctx.actor.name],
    );
    for (const { order } of entries) {
      await saveSettlement(client, order, settle(order, checkOut, 'checkout'), ctx, groupId);
    }
    return { ok: true, group: await readGroup(client, groupId, orderIds) };
  });
}

/** 一组：{ id, nursery, checkOut, total, orders: [{ id, customerName, careDays, total }] }；order 为单号顺序（缺省按单号排列）。 */
async function readGroup(q, groupId, order = null) {
  const g = await q.query('SELECT id, nursery, check_out FROM checkout_groups WHERE id = $1', [groupId]);
  if (!g.rows.length) return null;
  const { rows } = await q.query(
    `SELECT s.order_id, s.care_days, s.total::text AS total, o.customer_name
     FROM settlements s JOIN orders o ON o.id = s.order_id WHERE s.group_id = $1`, [groupId],
  );
  const list = rows.map((r) => ({ id: r.order_id, customerName: r.customer_name, careDays: r.care_days, total: r.total }));
  if (order) list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  else list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const sum = await q.query('SELECT coalesce(sum(total), 0)::numeric(12,1)::text AS total FROM settlements WHERE group_id = $1', [groupId]);
  return { id: groupId, nursery: g.rows[0].nursery, checkOut: g.rows[0].check_out, total: sum.rows[0].total, orders: list };
}

export function getCheckoutGroup(pool, groupId) {
  return readGroup(pool, groupId);
}

/** 这张单所在的一起结账：{ id, total, orderIds（按单号排列） }；单独结账、续寄或未结算时 null。 */
export async function groupOfOrder(pool, orderId) {
  const { rows } = await pool.query(
    `SELECT g.group_id AS id, array_agg(g.order_id ORDER BY g.order_id COLLATE "C") AS order_ids, sum(g.total)::numeric(12,1)::text AS total
     FROM settlements s JOIN settlements g ON g.group_id = s.group_id
     WHERE s.order_id = $1 AND s.group_id IS NOT NULL GROUP BY g.group_id`, [orderId],
  );
  return rows.length ? { id: rows[0].id, total: rows[0].total, orderIds: rows[0].order_ids } : null;
}

// ---------- 对账单（005 计划 4.2、4.4） ----------

/** 现在属于该苗圃、结算日期在 [first, last] 的全部结算（一条语句，即一个快照）。 */
export async function listStatementRows(pool, nursery, first, last) {
  const { rows } = await pool.query(
    `SELECT o.id, o.id_source, s.kind, s.check_out, s.settled_at, s.total::text AS total, s.detail, s.group_id,
       (SELECT r.id FROM orders r WHERE r.renewed_from = o.id) AS renewed_to,
       (SELECT coalesce(json_agg(json_build_object('id', m.former_id, 'movedOn', m.moved_on::text) ORDER BY m.seq), '[]')
          FROM order_moves m WHERE m.order_id = o.id AND m.former_id IS NOT NULL) AS former_ids,
       (SELECT count(*)::int FROM settlements g WHERE s.group_id IS NOT NULL AND g.group_id = s.group_id) AS group_size,
       (SELECT sum(g.total)::numeric(12,1)::text FROM settlements g WHERE s.group_id IS NOT NULL AND g.group_id = s.group_id) AS group_total
     FROM settlements s JOIN orders o ON o.id = s.order_id
     WHERE o.nursery = $1 AND s.check_out BETWEEN $2 AND $3`,
    [nursery, first, last],
  );
  return rows.map((r) => ({
    id: r.id, idSource: r.id_source, kind: r.kind, settledOn: r.check_out, settledAt: r.settled_at, total: r.total, detail: r.detail,
    groupId: r.group_id, groupSize: r.group_size, groupTotal: r.group_total, renewedTo: r.renewed_to, formerIds: r.former_ids,
  }));
}

/** 断号号码的原因所需的数据：按当前单号查单子（含结算日期、有效暂停），按停用单号查转苗圃记录。 */
export async function lookUpGapNumbers(pool, ids) {
  if (!ids.length) return { orders: [], moves: [] };
  const o = await pool.query(
    `SELECT o.id, o.check_in, o.pickup_date, o.check_out, o.transferred_on, o.voided_on, o.voided_by_name, o.void_reason,
       s.check_out AS settled_on,
       (SELECT coalesce(json_agg(json_build_object('startsOn', pa.starts_on::text, 'returnsOn', pa.returns_on::text) ORDER BY pa.starts_on), '[]')
          FROM order_pauses pa WHERE pa.order_id = o.id AND pa.revoked_on IS NULL) AS pauses
     FROM orders o LEFT JOIN settlements s ON s.order_id = o.id WHERE o.id = ANY($1)`, [ids],
  );
  const m = await pool.query('SELECT former_id, moved_on, order_id FROM order_moves WHERE former_id = ANY($1)', [ids]);
  return {
    orders: o.rows.map((r) => ({
      id: r.id, checkIn: r.check_in, pickupDate: r.pickup_date, checkOut: r.check_out, transferredOn: r.transferred_on,
      voidedOn: r.voided_on, voidedByName: r.voided_by_name, voidReason: r.void_reason, settledOn: r.settled_on, pauses: r.pauses,
    })),
    moves: m.rows.map((r) => ({ formerId: r.former_id, on: r.moved_on, currentId: r.order_id })),
  };
}

/** 全部苗圃中最早的结算日期；还没有任何结算时 null。 */
export async function firstSettlementDate(pool) {
  const { rows } = await pool.query('SELECT min(check_out) AS first FROM settlements');
  return rows[0].first ?? null;
}
