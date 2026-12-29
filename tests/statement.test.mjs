// 005 计划 4.2～4.6、8.2：对账单的纯函数（AC1、AC3～AC6、AC-101、AC-107、AC-108、AC-111、AC-112）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../src/domain/billing.mjs';
import { sumDecimals, subDecimals } from '../src/domain/decimal.mjs';
import {
  breakdown, parseSystemId, parseStatementQuery, statementAccess, statementMonths, defaultStatementMonth,
  monthRange, addMonths, gapIds, buildStatement,
} from '../src/domain/statement.mjs';

const order = (checkIn, pickupDate, pots, extra = {}) => ({
  id: 'JY27QS0001', checkIn, pickupDate, checkOut: null, transferredOn: null,
  pots: pots.map(([diameterCm, dailyPrice], i) => ({ seq: i + 1, diameterCm, dailyPrice })), ...extra,
});

// ---------- 十进制 ----------

test('sumDecimals、subDecimals：负数、不同位数', () => {
  assert.equal(sumDecimals(['66.50', '22.225', '0.00']), '88.725');
  assert.equal(sumDecimals(['1.5', '-0.025']), '1.475');
  assert.equal(sumDecimals([]), '0.00');
  assert.equal(sumDecimals(['88.7', '60.0'], 1), '148.7');
  assert.equal(sumDecimals([], 1), '0.0');
  assert.equal(subDecimals('88.7', '88.725'), '-0.025');
  assert.equal(subDecimals('9.5', '9.45'), '0.05');
  assert.equal(subDecimals('60.0', '60.00'), '0.00');
  assert.equal(subDecimals('-1.1', '-2.25'), '1.15');
});

// ---------- 拆分（AC4） ----------

test('AC4 算例 1：88.7 → 66.50、22.225、0、0、-0.025', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['40', '6.35'], ['25', '3.15']]), '2027-03-10', 'checkout');
  assert.equal(s.total, '88.7');
  assert.deepEqual(breakdown(s, s.total), {
    normal: '66.50', largeExtra: '22.225', surcharge: '0.00', minimumFill: { days: 0, amount: '0.00' }, rounding: '-0.025', pauseDays: 0,
  });
});

test('AC4 算例 2：60.0 → 30.00、15.00、15.00（1 个代管日）', () => {
  const detail = { pots: [{ dailyPrice: '10.00', multiplier: '1.5', normal: { days: 2 }, custodySurcharge: { days: 1 }, disposalSurcharge: { days: 0 }, minimumFill: { days: 0 } }], minimumFillDays: 0 };
  assert.deepEqual(breakdown(detail, '60.0'), {
    normal: '30.00', largeExtra: '15.00', surcharge: '15.00', minimumFill: { days: 0, amount: '0.00' }, rounding: '0.00', pauseDays: 0,
  });
});

test('AC4 算例 2（经 settle 造出代管日）', () => {
  // 第 2 版：约定取回日 3 月 2 日，3～7 日为第 1～5 个，8 日起代管；进园 3 月 5 日、出园 3 月 8 日：6、7 日普通，8 日代管
  const s = settle(order('2027-03-05', '2027-03-02', [['40', '10.00']]), '2027-03-08', 'checkout');
  assert.equal(s.pots[0].normal.days, 2);
  assert.equal(s.pots[0].custodySurcharge.days, 1);
  assert.equal(s.total, '60.0');
  const b = breakdown(s, s.total);
  assert.equal(b.normal, '30.00');
  assert.equal(b.largeExtra, '15.00');
  assert.equal(b.surcharge, '15.00');
  assert.equal(b.rounding, '0.00');
});

test('AC4 算例 3：9.5 → 3.15、保底 2 天 6.30、取整差 0.05', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['25', '3.15']]), '2027-03-04', 'checkout');
  assert.equal(s.total, '9.5');
  assert.deepEqual(breakdown(s, s.total), {
    normal: '3.15', largeExtra: '0.00', surcharge: '0.00', minimumFill: { days: 2, amount: '6.30' }, rounding: '0.05', pauseDays: 0,
  });
});

test('AC4（细化）：第 1 版 38 厘米盆不是大盆，大盆多出来的为 0.00', () => {
  const s = settle(order('2027-02-01', '2027-02-10', [['38', '4.00']]), '2027-02-08', 'checkout');
  assert.equal(breakdown(s, s.total).largeExtra, '0.00');
  const s2 = settle(order('2027-03-01', '2027-03-10', [['38', '4.00']]), '2027-03-08', 'checkout');
  assert.equal(breakdown(s2, s2.total).largeExtra, '14.00');
});

test('待处置加价日、暂停天数、保底与加价同时出现、四位小数单价', () => {
  const s = settle(order('2027-03-01', '2027-03-02', [['36', '3.1415'], ['20', '2.00']], {
    transferredOn: '2027-03-09', pauses: [{ startsOn: '2027-03-03', returnsOn: '2027-03-04' }],
  }), '2027-03-10', 'checkout');
  const b = breakdown(s, s.total);
  assert.equal(b.pauseDays, 2);
  assert.ok(s.pots[0].disposalSurcharge.days > 0);
  assert.equal(sumDecimals([b.normal, b.largeExtra, b.surcharge, b.minimumFill.amount]), s.potsSum);
  assert.equal(sumDecimals([b.normal, b.largeExtra, b.surcharge, b.minimumFill.amount, b.rounding], 1), s.total);
  assert.match(b.normal, /\.\d{2,}$/);
  const fill = settle(order('2027-03-01', '2027-03-01', [['40', '1.11']]), '2027-03-01', 'checkout');
  const fb = breakdown(fill, fill.total);
  assert.deepEqual(fb.minimumFill, { days: 3, amount: '4.995' });
  assert.equal(fb.normal, '0.00');
});

/** 可重复的伪随机数（不用 Math.random，结果固定）。 */
function rng(seed) {
  let x = seed;
  return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
}

test('200 张随机单：前四项之和 = potsSum，五项之和 = total', () => {
  const r = rng(20271229);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const day = (base, n) => new Date(Date.parse(`${base}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  for (let i = 0; i < 200; i += 1) {
    const base = pick(['2027-01-10', '2027-02-20', '2027-03-05', '2026-12-28']);
    const checkIn = day(base, Math.floor(r() * 5));
    const pickupDate = day(checkIn, Math.floor(r() * 10));
    const checkOut = day(checkIn, Math.floor(r() * 40));
    const pots = Array.from({ length: 1 + Math.floor(r() * 4) }, () => [pick(['20', '25', '34.5', '35', '38', '40', '52']), pick(['1.00', '3.15', '6.35', '2.2222', '9.99', '0.5'])]);
    const extra = {};
    if (r() < 0.3) { const s = day(checkIn, 1 + Math.floor(r() * 5)); extra.pauses = [{ startsOn: s, returnsOn: day(s, Math.floor(r() * 4)) }]; }
    if (r() < 0.2) extra.transferredOn = day(pickupDate, 10 + Math.floor(r() * 10));
    const s = settle(order(checkIn, pickupDate, pots, extra), checkOut, 'checkout');
    const b = breakdown(s, s.total);
    assert.equal(sumDecimals([b.normal, b.largeExtra, b.surcharge, b.minimumFill.amount]), s.potsSum, `第 ${i} 张`);
    assert.equal(sumDecimals([b.normal, b.largeExtra, b.surcharge, b.minimumFill.amount, b.rounding], 1), s.total, `第 ${i} 张`);
    assert.equal(b.minimumFill.days, s.minimumFillDays);
    assert.equal(b.pauseDays, s.pauseDays ?? 0);
  }
});

test('detail 缺 pots 或逐盆天数时返回 null', () => {
  assert.equal(breakdown({}, '1.0'), null);
  assert.equal(breakdown({ pots: [{ dailyPrice: '1.00', multiplier: '1' }] }, '1.0'), null);
  assert.equal(breakdown(null, '1.0'), null);
});

// ---------- 单号 ----------

test('parseSystemId', () => {
  assert.deepEqual(parseSystemId('JY27QS0004', 'system', 'QS'), { year: 2027, serial: 4 });
  assert.deepEqual(parseSystemId('JY26TVQS0123', 'system', 'TVQS'), { year: 2026, serial: 123 });
  assert.equal(parseSystemId('JY27LS0004', 'system', 'QS'), null);
  assert.equal(parseSystemId('JY27QS0004', 'legacy', 'QS'), null);
  assert.equal(parseSystemId('QS-2027-001', 'legacy', 'QS'), null);
  assert.equal(parseSystemId('JY27QS00041', 'system', 'QS'), null);
});

// ---------- 月份 ----------

test('月份工具：月末（闰年 2 月）、跨年', () => {
  assert.deepEqual(monthRange('2027-02'), { first: '2027-02-01', last: '2027-02-28' });
  assert.deepEqual(monthRange('2028-02'), { first: '2028-02-01', last: '2028-02-29' });
  assert.deepEqual(monthRange('2027-12'), { first: '2027-12-01', last: '2027-12-31' });
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-07', -13), '2026-06');
});

test('可选月份与缺省月份（R1、R2、D-6）', () => {
  assert.deepEqual(statementMonths('2026-11-03', '2027-07-05'), { from: '2026-11', to: '2027-07' });
  assert.deepEqual(statementMonths(null, '2027-07-05'), { from: '2027-07', to: '2027-07' });
  assert.deepEqual(statementMonths('2027-08-01', '2027-07-05'), { from: '2027-07', to: '2027-07' });
  assert.equal(defaultStatementMonth({ from: '2026-11', to: '2027-07' }), '2027-06');
  assert.equal(defaultStatementMonth({ from: '2027-07', to: '2027-07' }), '2027-07');
  assert.equal(defaultStatementMonth({ from: '2027-01', to: '2027-01' }), '2027-01');
});

// ---------- 条件 ----------

const finance = { login: 'f', name: '财', role: 'finance', nursery: null };
const boss = { login: 's', name: '主', role: 'supervisor', nursery: 'QS' };
const months = { from: '2026-11', to: '2027-07' };
const nurseries = ['LS', 'QS'];
const q = (s) => new URLSearchParams(s);
const parse = (s, account = finance) => parseStatementQuery(q(s), { account, nurseries, months });

test('statementAccess：前台、没有所属苗圃的主管', () => {
  assert.deepEqual(statementAccess({ role: 'front' }), { reason: 'role' });
  assert.deepEqual(statementAccess({ role: 'supervisor', nursery: null }), { reason: 'no_nursery' });
  assert.equal(statementAccess(boss), null);
  assert.equal(statementAccess(finance), null);
});

test('parseStatementQuery：缺省（财务第一个苗圃，主管本苗圃，上个月）', () => {
  assert.deepEqual(parse(''), { ok: true, nursery: 'LS', month: '2027-06', options: { nurseries, months } });
  assert.deepEqual(parse('', boss), { ok: true, nursery: 'QS', month: '2027-06', options: { nurseries: ['QS'], months } });
  assert.deepEqual(parseStatementQuery(q(''), { account: finance, nurseries: [], months: { from: '2027-07', to: '2027-07' } }),
    { ok: true, nursery: null, month: '2027-07', options: { nurseries: [], months: { from: '2027-07', to: '2027-07' } } });
  assert.equal(parse('nursery=QS&month=2026-11').ok, true);
  assert.equal(parse('nursery=QS&month=2027-07').month, '2027-07');
  assert.equal(parse('nursery=QS&month=2027-07', boss).ok, true);
});

test('parseStatementQuery：第 4 步（unknown 在前，其余按 nursery、month）', () => {
  const r = parse('month=&foo=1&nursery=QS&nursery=LS');
  assert.equal(r.status, 400);
  assert.deepEqual(r.params, [{ name: 'foo', reason: 'unknown' }, { name: 'nursery', reason: 'duplicated' }, { name: 'month', reason: 'empty' }]);
  assert.deepEqual(r.options, { nurseries, months });
  // 第 4 步有问题时，主管看他苗圃也先得到 400
  assert.equal(parse('nursery=LS&foo=1', boss).status, 400);
});

test('parseStatementQuery：主管看他苗圃 403 other_nursery（先于月份检查）', () => {
  assert.deepEqual(parse('nursery=LS&month=2099-01', boss), { ok: false, status: 403, reason: 'other_nursery', ownNursery: 'QS' });
});

test('parseStatementQuery：苗圃不存在、月份格式、早于最早、晚于本月，一起列出', () => {
  assert.deepEqual(parse('nursery=XX&month=2027-13').params, [{ name: 'nursery', reason: 'not_found' }, { name: 'month', reason: 'invalid_month' }]);
  assert.deepEqual(parse('nursery=qs').params, [{ name: 'nursery', reason: 'not_found' }]);
  assert.deepEqual(parse('month=1999-12').params, [{ name: 'month', reason: 'before_first' }]);
  assert.deepEqual(parse('month=2027-08').params, [{ name: 'month', reason: 'after_current' }]);
  for (const bad of ['2027-7', '202707', '2027-00', 'abcd-ef', '2027-07-01']) assert.deepEqual(parse(`month=${bad}`).params, [{ name: 'month', reason: 'invalid_month' }], bad);
  const r = parse('nursery=<x>&month=1999-12');
  assert.equal(r.status, 400);
  assert.ok(!JSON.stringify(r).includes('<x>'), '不回显原值');
  // 主管自己的苗圃即使还没有单子也可以看
  assert.equal(parseStatementQuery(q('nursery=TNEW'), { account: { ...boss, nursery: 'TNEW' }, nurseries, months }).ok, true);
});

// ---------- 对账单 ----------

const NOW = '2027-07-05';
const det = (total, extra = {}) => {
  const s = settle(order('2027-06-01', '2027-06-10', [['25', '4.00']]), '2027-06-08', 'checkout');
  return { ...s, ...extra, totalExpected: total };
};
const row = (id, settledOn, extra = {}) => {
  const d = det();
  return {
    id, idSource: 'system', kind: 'checkout', settledOn, settledAt: new Date(`${settledOn}T04:00:00Z`), total: d.total, detail: d,
    groupId: null, groupSize: null, groupTotal: null, renewedTo: null, formerIds: [], ...extra,
  };
};

test('gapIds：每段最小与最大之间、缺的号；之前、之后与旧单号不找', () => {
  const rows = [row('JY27QS0001', '2027-06-08'), row('JY27QS0004', '2027-06-09'), row('JY26QS0010', '2027-06-02'), row('OLD-1', '2027-06-03', { idSource: 'legacy' })];
  assert.deepEqual(gapIds(rows, 'QS'), ['JY27QS0002', 'JY27QS0003']);
  assert.deepEqual(gapIds([row('JY27QS0005', '2027-06-08')], 'QS'), []);
  assert.deepEqual(gapIds([], 'QS'), []);
});

const build = (rows, lookups = { orders: [], moves: [] }, extra = {}) => buildStatement({
  nursery: 'QS', month: '2027-06', today: NOW, timeZone: 'Asia/Shanghai', options: { nurseries, months }, rows, lookups, ...extra,
});

test('buildStatement：排列与分段（两个年份、旧单号在后、码点顺序）', () => {
  const rows = [
    row('b-old', '2027-06-01', { idSource: 'legacy' }), row('JY27QS0002', '2027-06-08'), row('A-old', '2027-06-01', { idSource: 'legacy' }),
    row('JY26QS0007', '2027-06-01'), row('JY27QS0001', '2027-06-08'),
  ];
  const s = build(rows);
  assert.deepEqual(s.sections.map((x) => x.kind === 'system' ? x.year : 'legacy'), [2026, 2027, 'legacy']);
  assert.deepEqual(s.sections[0], { kind: 'system', year: 2026, firstId: 'JY26QS0001', minId: 'JY26QS0007', maxId: 'JY26QS0007', rows: s.sections[0].rows });
  assert.deepEqual(s.sections[1].rows.map((r) => r.id), ['JY27QS0001', 'JY27QS0002']);
  assert.deepEqual(s.sections[2].rows.map((r) => r.id), ['A-old', 'b-old']);
  assert.equal(s.summary.count, 5);
  assert.equal(s.summary.gapCount, 0);
});

test('buildStatement：断号的五种原因与优先顺序（AC6）', () => {
  const rows = [row('JY27QS0001', '2027-06-08'), row('JY27QS0007', '2027-06-09')];
  const base = { pickupDate: '2027-06-10', checkIn: '2027-06-01', checkOut: null, transferredOn: null, pauses: [], voidedOn: null };
  const lookups = {
    orders: [
      { ...base, id: 'JY27QS0002', voidedOn: '2027-06-03', voidedByName: '李主管', voidReason: '客户取消' },
      { ...base, id: 'JY27QS0003', settledOn: '2027-05-30', checkOut: '2027-05-30' },
      { ...base, id: 'JY27QS0004' },
      { ...base, id: 'JY27QS0006', voidedOn: '2027-06-04', voidedByName: '李主管', voidReason: '错登' },
    ],
    moves: [{ formerId: 'JY27QS0005', on: '2027-06-01', currentId: 'JY27LS0031' }, { formerId: 'JY27QS0006', on: '2027-06-01', currentId: 'X' }],
  };
  const s = build(rows, lookups);
  const gaps = s.sections[0].rows.filter((r) => r.type === 'gap');
  assert.deepEqual(s.sections[0].rows.map((r) => r.id), ['JY27QS0001', 'JY27QS0002', 'JY27QS0003', 'JY27QS0004', 'JY27QS0005', 'JY27QS0006', 'JY27QS0007']);
  assert.deepEqual(gaps[0], { type: 'gap', id: 'JY27QS0002', reason: 'voided', voided: { on: '2027-06-03', byName: '李主管', reason: '客户取消' } });
  assert.deepEqual(gaps[1], { type: 'gap', id: 'JY27QS0003', reason: 'other_month', month: '2027-05' });
  assert.equal(gaps[2].reason, 'unsettled');
  assert.deepEqual(gaps[2].status, { code: 'custody', label: '代管' });
  assert.deepEqual(gaps[3], { type: 'gap', id: 'JY27QS0005', reason: 'moved', moved: { on: '2027-06-01', currentId: 'JY27LS0031' } });
  assert.equal(gaps[4].reason, 'voided', '同一号既作废又是停用号时取作废');
  assert.equal(s.summary.gapCount, 5);
  assert.equal(s.summary.voidGapCount, 2);
  // 未使用
  const s2 = build([row('JY27QS0001', '2027-06-08'), row('JY27QS0003', '2027-06-09')]);
  assert.deepEqual(s2.sections[0].rows[1], { type: 'gap', id: 'JY27QS0002', reason: 'unused' });
});

test('buildStatement：合计只加单子行，概要各数，补登判断', () => {
  const r1 = row('JY27QS0001', '2027-06-30', { settledAt: new Date('2027-07-02T03:00:00Z') });
  const r2 = row('JY27QS0003', '2027-06-08', { kind: 'renewal', renewedTo: 'JY27QS0009', settledAt: new Date('2027-06-20T03:00:00Z') });
  const r3 = row('JY27QS0004', '2027-06-30', { settledAt: new Date('2027-06-30T15:59:00Z') }); // 上海时间 6 月 30 日 23:59，同月不标
  const r4 = row('JY27QS0005', '2027-06-30', { kind: 'renewal', renewedTo: 'X', settledAt: new Date('2027-06-30T16:01:00Z') }); // 上海 7 月 1 日
  const s = build([r1, r2, r3, r4]);
  const rows = s.sections[0].rows.filter((r) => r.type === 'order');
  assert.deepEqual(rows.map((r) => r.late), [true, false, false, true]);
  assert.equal(rows[0].confirmedOn, '2027-07-02');
  assert.equal(rows[2].confirmedOn, '2027-06-30');
  assert.deepEqual(s.lateEntries, [
    { id: 'JY27QS0001', kind: 'checkout', settledOn: '2027-06-30', confirmedOn: '2027-07-02' },
    { id: 'JY27QS0005', kind: 'renewal', settledOn: '2027-06-30', confirmedOn: '2027-07-01' },
  ]);
  assert.equal(s.summary.count, 4);
  assert.equal(s.summary.checkoutCount, 2);
  assert.equal(s.summary.renewalCount, 2);
  assert.equal(s.summary.gapCount, 1);
  assert.equal(s.summary.total, sumDecimals(rows.map((r) => r.total), 1));
  assert.equal(s.totals.total, s.summary.total);
  assert.equal(s.totals.normal, sumDecimals(rows.map((r) => r.breakdown.normal)));
  assert.equal(s.totals.minimumFillDays, rows.reduce((a, r) => a + r.breakdown.minimumFill.days, 0));
  assert.equal(rows[1].renewedTo, 'JY27QS0009');
  assert.equal(s.isCurrentMonth, false);
  assert.equal(build([], undefined, { month: '2027-07' }).isCurrentMonth, true);
});

test('buildStatement：一起结账组的 size、total 与 groups 一致', () => {
  const g = { groupId: 'HJ270608QS01', groupSize: 2, groupTotal: '56.0' };
  const s = build([row('JY27QS0003', '2027-06-08', g), row('JY27QS0001', '2027-06-08', g), row('JY27QS0002', '2027-06-08')]);
  const rows = s.sections[0].rows;
  assert.deepEqual(rows[0].group, { id: 'HJ270608QS01', size: 2, total: '56.0' });
  assert.equal(rows[1].group, null);
  assert.deepEqual(s.groups, [{ id: 'HJ270608QS01', checkOut: '2027-06-08', orders: [{ id: 'JY27QS0001', total: '28.0' }, { id: 'JY27QS0003', total: '28.0' }], total: '56.0' }]);
  assert.equal(s.summary.groupCount, 1);
  assert.equal(s.summary.groupOrderCount, 2);
});

test('buildStatement：拆分为 null 的行不计入拆分合计，应收照常计入', () => {
  const s = build([row('JY27QS0001', '2027-06-08'), row('JY27QS0002', '2027-06-08', { detail: {} })]);
  assert.equal(s.sections[0].rows[1].breakdown, null);
  assert.equal(s.totals.total, '56.0');
  assert.equal(s.totals.normal, s.sections[0].rows[0].breakdown.normal);
});

test('buildStatement：没有单子时的形状（FR-024）', () => {
  const s = build([]);
  assert.deepEqual(s.sections, []);
  assert.deepEqual(s.groups, []);
  assert.deepEqual(s.lateEntries, []);
  assert.deepEqual(s.totals, { normal: '0.00', largeExtra: '0.00', surcharge: '0.00', minimumFillDays: 0, minimumFill: '0.00', rounding: '0.00', pauseDays: 0, total: '0.0' });
  assert.equal(s.summary.total, '0.0');
  assert.equal(s.summary.count, 0);
  assert.equal(s.nursery, 'QS');
  assert.equal(s.today, NOW);
  assert.equal(s.timeZone, 'Asia/Shanghai');
});

test('buildStatement：转苗圃改号的原单号随行带出（AC-111）', () => {
  const s = build([row('JY27QS0031', '2027-06-08', { formerIds: [{ id: 'JY27LS0007', movedOn: '2027-06-01' }] })]);
  assert.deepEqual(s.sections[0].rows[0].formerIds, [{ id: 'JY27LS0007', movedOn: '2027-06-01' }]);
  assert.ok(!JSON.stringify(s).includes('customer'));
});
