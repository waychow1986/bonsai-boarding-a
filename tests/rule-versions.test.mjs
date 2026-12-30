// 两版口径的选择与本次算例（003 计划 4.1～4.5、8.2）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rulesOn, rulesForOrder, rulesView, RULES_V2_FROM, RULE_VERSIONS, CUSTODY_DAYS_BEFORE_TRANSFER } from '../src/domain/rule-versions.mjs';
import { orderStatus, timeline, custodyStart, custodyStartChange } from '../src/domain/status.mjs';
import { transferConditions, earliestTransferOn } from '../src/domain/transfer.mjs';
import { settle, settlementRules } from '../src/domain/billing.mjs';
import { validatePause, statusRegression } from '../src/domain/pauses.mjs';

const order = (checkIn, pickupDate, pots = [], extra = {}) => ({
  id: 'T-ORDER', checkIn, pickupDate, checkOut: null, transferredOn: null,
  pots: pots.map(([diameterCm, dailyPrice], i) => ({ seq: i + 1, diameterCm, dailyPrice })), ...extra,
});
const byKey = (r) => Object.fromEntries(r.items.map((i) => [i.key, i]));

test('版本选择边界：2027-02-28 第 1 版，2027-03-01 起第 2 版，2027-09-01 起第 3 版', () => {
  assert.equal(RULES_V2_FROM, '2027-03-01');
  assert.equal(rulesOn('2027-02-28').version, 1);
  assert.equal(rulesOn('2027-03-01').version, 2);
  assert.equal(rulesOn('2026-12-29').version, 1);
  assert.equal(rulesOn('2030-01-01').version, 3);
  assert.deepEqual(rulesView(rulesOn('2027-02-28')), {
    version: 1, name: '老口径（第 1 版）', shortName: '第 1 版', effectiveFrom: '2027-03-01', largePotCm: 40, custodyFromDay: 8,
  });
  assert.deepEqual(rulesView(rulesOn('2027-03-01')), {
    version: 2, name: '新口径（第 2 版，2027 年 3 月 1 日起）', shortName: '第 2 版', effectiveFrom: '2027-03-01', largePotCm: 35, custodyFromDay: 6,
  });
  assert.equal(CUSTODY_DAYS_BEFORE_TRANSFER, 30);
});

test('rulesForOrder：已结束看出园日，未结束（含作废）看今天', () => {
  const o = order('2027-02-01', '2027-02-10');
  assert.equal(rulesForOrder(o, '2027-02-28').version, 1);
  assert.equal(rulesForOrder(o, '2027-03-01').version, 2);
  assert.equal(rulesForOrder({ ...o, checkOut: '2027-02-25' }, '2027-03-10').version, 1);
  assert.equal(rulesForOrder({ ...o, checkOut: '2027-03-01' }, '2027-03-10').version, 2);
  assert.equal(rulesForOrder({ ...o, voidedOn: '2027-02-05' }, '2027-03-10').version, 2);
});

test('AC10、FR-020：版本对象冻结，不能改成别的口径', () => {
  for (const v of RULE_VERSIONS) {
    assert.equal(Object.isFrozen(v), true);
    assert.throws(() => { 'use strict'; v.largePotCm = 40; });
  }
  assert.equal(Object.isFrozen(RULE_VERSIONS), true);
  assert.equal(rulesOn('2027-03-10').largePotCm, 35);
});

test('AC1：出园日 2027-03-10，35 厘米 4.00 元 7 天倍率 1.5、42.00；34.9 厘米倍率 1', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['35', '4.00'], ['34.9', '4.00']]), '2027-03-10');
  assert.equal(s.careDays, 7);
  assert.equal(s.pots[0].multiplier, '1.5');
  assert.equal(s.pots[0].isLarge, true);
  assert.equal(s.pots[0].amount, '42.00');
  assert.equal(s.pots[1].multiplier, '1');
  assert.equal(s.pots[1].isLarge, false);
  assert.equal('rules' in s, false);
});

test('AC2：新口径整单合计 88.7，不是 88.8', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['40', '6.35'], ['25', '3.15']]), '2027-03-10');
  assert.equal(s.potsSum, '88.725');
  assert.equal(s.total, '88.7');
});

test('AC6：跨 3 月 1 日的单子整张按新口径：20 天，普通 15、代管加价 5（02-26～03-02），50.0', () => {
  const o = order('2027-02-10', '2027-02-20', [['30', '2.00']]);
  const s = settle(o, '2027-03-02');
  assert.equal(s.careDays, 20);
  assert.equal(s.surchargeDays, 5);
  assert.deepEqual(s.pots[0].normal, { days: 15, unitPrice: '2.00' });
  assert.deepEqual(s.pots[0].custodySurcharge, { days: 5, unitPrice: '4.00' });
  assert.deepEqual(s.ranges, [
    { from: '2027-02-11', to: '2027-02-25', days: 15, type: 'normal' },
    { from: '2027-02-26', to: '2027-03-02', days: 5, type: 'custody_surcharge' },
  ]);
  assert.equal(s.total, '50.0');
  assert.deepEqual(settlementRules(o, '2027-03-02'), { ...rulesView(rulesOn('2027-03-02')), custodyStart: '2027-02-26' });
});

test('AC11：同一张单出园日 2027-02-28 按老口径（36 厘米倍率 1、第 8 个起代管），2027-03-01 按新口径（1.5）', () => {
  const o = order('2027-02-01', '2027-02-15', [['36', '4.00']]);
  const old = settle(o, '2027-02-28');
  assert.equal(old.pots[0].multiplier, '1');
  assert.deepEqual(old.ranges.at(-1), { from: '2027-02-23', to: '2027-02-28', days: 6, type: 'custody_surcharge' });
  assert.equal(settlementRules(o, '2027-02-28').version, 1);
  assert.equal(settlementRules(o, '2027-02-28').custodyStart, '2027-02-23');
  const neu = settle(o, '2027-03-01');
  assert.equal(neu.pots[0].multiplier, '1.5');
  assert.deepEqual(neu.ranges.at(-1), { from: '2027-02-21', to: '2027-03-01', days: 9, type: 'custody_surcharge' });
  assert.equal(settlementRules(o, '2027-03-01').version, 2);
});

test('结算的代管开始日按参展暂停顺延', () => {
  const o = order('2027-05-20', '2027-06-01', [['25', '4.00']], { pauses: [{ startsOn: '2027-06-03', returnsOn: '2027-06-05' }] });
  assert.equal(settlementRules(o, '2027-06-20').custodyStart, '2027-06-10');
  assert.equal(custodyStart(o, rulesOn('2027-06-20')), '2027-06-10');
  assert.equal(custodyStart(o, rulesOn('2026-06-20')), '2027-06-12');
});

const june = order('2027-05-20', '2027-06-01');

test('AC4：新口径 06-06 待取（1 天后转代管），06-07 代管第 1 个养护日', () => {
  assert.deepEqual(orderStatus(june, '2027-06-06'), { code: 'awaiting_pickup', label: '待取', overdueDays: 5, daysToCustody: 1 });
  assert.deepEqual(timeline(june, '2027-06-06')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-06-07' });
  assert.deepEqual(orderStatus(june, '2027-06-07'), { code: 'custody', label: '代管', custodyDay: 1 });
  assert.deepEqual(timeline(june, '2027-06-07')[2], { status: 'custody', state: 'current', since: '2027-06-07' });
});

test('AC5：06-03～06-05 暂停后 06-09 待取（顺延 3 天），06-10 代管第 1 个', () => {
  const o = { ...june, pauses: [{ startsOn: '2027-06-03', returnsOn: '2027-06-05' }] };
  assert.deepEqual(orderStatus(o, '2027-06-09'), { code: 'awaiting_pickup', label: '待取', overdueDays: 8, postponedDays: 3, daysToCustody: 1 });
  assert.deepEqual(timeline(o, '2027-06-09')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-06-10', postponedDays: 3 });
  assert.deepEqual(orderStatus(o, '2027-06-10'), { code: 'custody', label: '代管', custodyDay: 1 });
});

test('AC7：新口径最早可转 2027-07-07；07-06 代管第 30 个养护日不满足', () => {
  assert.equal(earliestTransferOn(june, rulesOn('2027-07-06')), '2027-07-07');
  const notices = ['2027-06-01', '2027-06-06'];
  const r = transferConditions(june, notices, '2027-07-06');
  assert.equal(r.allMet, false);
  assert.deepEqual(r.unmet, ['custody_days']);
  assert.deepEqual(byKey(r).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-07-07' });
  assert.equal(transferConditions(june, notices, '2027-07-07').allMet, true);
});

const feb = order('2027-02-01', '2027-02-10');

test('AC12：约定取回日 02-10，02-17 / 02-18 / 02-28 按老口径，03-01 按新口径', () => {
  assert.deepEqual(orderStatus(feb, '2027-02-17'), { code: 'awaiting_pickup', label: '待取', overdueDays: 7, daysToCustody: 1 });
  assert.equal(timeline(feb, '2027-02-17')[2].expectedOn, '2027-02-18');
  assert.deepEqual(byKey(transferConditions(feb, [], '2027-02-17')).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 0, earliestOn: '2027-03-20' });
  assert.deepEqual(orderStatus(feb, '2027-02-18'), { code: 'custody', label: '代管', custodyDay: 1 });
  assert.equal(byKey(transferConditions(feb, [], '2027-02-18')).custody_days.earliestOn, '2027-03-20');
  assert.deepEqual(orderStatus(feb, '2027-02-28'), { code: 'custody', label: '代管', custodyDay: 11 });
  assert.equal(byKey(transferConditions(feb, [], '2027-02-28')).custody_days.earliestOn, '2027-03-20');
  assert.equal(custodyStartChange(feb, '2027-02-28'), null);
  assert.deepEqual(orderStatus(feb, '2027-03-01'), { code: 'custody', label: '代管', custodyDay: 14 });
  assert.equal(timeline(feb, '2027-03-01')[2].since, '2027-02-16');
  assert.deepEqual(byKey(transferConditions(feb, [], '2027-03-01')).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 14, earliestOn: '2027-03-18' });
  assert.deepEqual(custodyStartChange(feb, '2027-03-01'), { current: '2027-02-16', previous: '2027-02-18' });
});

test('AC-101：约定取回日 02-22，02-28 待取（预计 03-02），03-01 直接代管第 2 个', () => {
  const o = order('2027-02-01', '2027-02-22');
  assert.equal(orderStatus(o, '2027-02-28').code, 'awaiting_pickup');
  assert.equal(timeline(o, '2027-02-28')[2].expectedOn, '2027-03-02');
  assert.deepEqual(orderStatus(o, '2027-03-01'), { code: 'custody', label: '代管', custodyDay: 2 });
  assert.deepEqual(custodyStartChange(o, '2027-03-01'), { current: '2027-02-28', previous: '2027-03-02' });
});

test('custodyStartChange 边界：约定取回日 03-01、已转待处置、已结束、已作废都为 null；暂停顺延', () => {
  assert.equal(custodyStartChange(order('2027-02-20', '2027-03-01'), '2027-03-05'), null);
  assert.notEqual(custodyStartChange(order('2027-02-20', '2027-02-28'), '2027-03-01'), null);
  assert.equal(custodyStartChange({ ...feb, transferredOn: '2027-02-27' }, '2027-03-01'), null);
  assert.equal(custodyStartChange({ ...feb, checkOut: '2027-02-25' }, '2027-03-01'), null);
  assert.equal(custodyStartChange({ ...feb, voidedOn: '2027-02-05' }, '2027-03-01'), null);
  const paused = { ...feb, pauses: [{ startsOn: '2027-02-12', returnsOn: '2027-02-13' }] };
  assert.deepEqual(custodyStartChange(paused, '2027-03-01'), { current: '2027-02-18', previous: '2027-02-20' });
});

test('AC-104：在养返回 null，待取、代管返回条件；待取时 allMet 恒为 false', () => {
  assert.equal(transferConditions(feb, [], '2027-02-09'), null);
  const awaiting = transferConditions(feb, ['2027-02-10', '2027-02-16'], '2027-02-17');
  assert.equal(awaiting.allMet, false);
  assert.deepEqual(awaiting.unmet, ['custody_days']);
  assert.notEqual(transferConditions(feb, [], '2027-02-18'), null);
});

test('AC-105：3 月 1 日前已转待处置的单子跨过 03-01 状态与转入日期不变', () => {
  const o = { ...order('2027-01-01', '2027-01-15'), transferredOn: '2027-02-25', transferredByName: '核验主管' };
  for (const today of ['2027-02-25', '2027-03-01', '2027-03-10']) {
    assert.deepEqual(orderStatus(o, today), { code: 'pending_disposal', label: '待处置', transferredOn: '2027-02-25', transferredByName: '核验主管' });
  }
  assert.equal(transferConditions(o, [], '2027-03-01'), null);
});

test('AC-106：06-08（新口径代管第 2 个）补登 06-03～06-05 暂停：代管开始日顺延到 06-10，状态不能退回', () => {
  assert.deepEqual(orderStatus(june, '2027-06-08'), { code: 'custody', label: '代管', custodyDay: 2 });
  const r = validatePause({ startsOn: '2027-06-03', returnsOn: '2027-06-05', checkIn: june.checkIn, others: [], order: june, today: '2027-06-08' });
  assert.equal(r.length, 1);
  assert.equal(r[0].code, 'status_regress');
  assert.deepEqual(r[0].args, { from: 'custody', to: 'awaiting_pickup', custodyStart: '2027-06-10' });
  assert.match(r[0].message, /状态不能退回，不受理。/);
});

test('FR-010：待处置的单子按今天的版本判断（RISK-7，产品负责人决定不按转入日期另设分支）', () => {
  // 约定取回日 2027-01-10：老口径最早可转 02-17，新口径 02-15；02-20 转入待处置
  const o = { ...order('2027-01-01', '2027-01-10'), transferredOn: '2027-02-20' };
  const after = [{ startsOn: '2027-01-12', returnsOn: '2027-01-15' }]; // 顺延 4 天
  // 老口径：02-17 + 4 = 02-21 > 02-20，退回；新口径：02-15 + 4 = 02-19 ≤ 02-20，受理
  assert.equal(statusRegression({ order: o, before: [], after, today: '2027-02-28' })?.code, 'status_regress');
  assert.equal(statusRegression({ order: o, before: [], after, today: '2027-03-01' }), null);
});
