import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../src/domain/billing.mjs';

const order = (checkIn, pickupDate, pots, extra = {}) => ({
  id: 'JY27QS0001', checkIn, pickupDate, checkOut: null, transferredOn: null,
  pots: pots.map(([diameterCm, dailyPrice], i) => ({ seq: i + 1, diameterCm, dailyPrice })), ...extra,
});

test('AC1：88.725 只取整一次记 88.7，不是 88.8', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['40', '6.35'], ['25', '3.15']]), '2027-03-10');
  assert.equal(s.careDays, 7);
  assert.equal(s.minimumFillDays, 0);
  assert.equal(s.surchargeDays, 0);
  assert.equal(s.pots[0].amount, '66.675');
  assert.equal(s.pots[0].multiplier, '1.5');
  assert.equal(s.pots[0].isLarge, true);
  assert.deepEqual(s.pots[0].normal, { days: 7, unitPrice: '9.525' });
  assert.equal(s.pots[1].amount, '22.05');
  assert.equal(s.pots[1].isLarge, false);
  assert.equal(s.potsSum, '88.725');
  assert.equal(s.total, '88.7');
  assert.notEqual(s.total, '88.8');
  assert.deepEqual(s.ranges, [{ from: '2027-03-04', to: '2027-03-10', days: 7, type: 'normal' }]);
  assert.equal(s.daily.length, 7);
  assert.deepEqual(s.daily[0], { date: '2027-03-04', fillIndex: null, type: 'normal', amounts: ['9.525', '3.15'] });
  assert.equal(s.kind, 'preview');
  assert.equal(s.checkOut, '2027-03-10');
});

test('AC2：盆径 40 按 1.5 倍，39 不加倍', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['40', '4.00'], ['39', '4.00']]), '2027-03-10');
  assert.equal(s.pots[0].normal.unitPrice, '6.00');
  assert.equal(s.pots[1].normal.unitPrice, '4.00');
  assert.equal(s.pots[0].amount, '42.00');
  assert.equal(s.pots[1].amount, '28.00');
});

test('AC3：保底按整单 3 个养护日，补足的天不加价', () => {
  const s = settle(order('2027-03-03', '2027-03-05', [['40', '4.00'], ['25', '2.00']]), '2027-03-04');
  assert.equal(s.careDays, 1);
  assert.equal(s.minimumFillDays, 2);
  assert.equal(s.pots[0].amount, '18.00');
  assert.equal(s.pots[1].amount, '6.00');
  assert.deepEqual(s.pots[0].minimumFill, { days: 2, unitPrice: '6.00' });
  assert.equal(s.total, '24.0');
  assert.deepEqual(s.ranges, [
    { from: '2027-03-04', to: '2027-03-04', days: 1, type: 'normal' },
    { from: null, to: null, days: 2, type: 'minimum_fill' },
  ]);
  assert.deepEqual(s.daily.slice(1).map((d) => [d.date, d.fillIndex, d.type]), [[null, 1, 'minimum_fill'], [null, 2, 'minimum_fill']]);
});

test('AC3：同日进出 0 个养护日，补 3 天', () => {
  const s = settle(order('2027-03-03', '2027-03-05', [['40', '4.00'], ['25', '2.00']]), '2027-03-03');
  assert.equal(s.careDays, 0);
  assert.equal(s.minimumFillDays, 3);
  assert.equal(s.total, '24.0');
});

test('保底补足的天在逾期单上也不加价', () => {
  // 约定取回日早于进园日 8 天以上的情况不会出现；这里取进园日即约定取回日、出园在第 1 天
  const s = settle(order('2027-03-03', '2027-03-03', [['25', '4.00']]), '2027-03-04');
  assert.equal(s.minimumFillDays, 2);
  assert.equal(s.pots[0].amount, '12.00');
});

test('AC7：6/9、6/10 代管加价，合计 52.0；大盆加价日 12.00', () => {
  const s = settle(order('2027-05-30', '2027-06-01', [['25', '4.00'], ['40', '4.00']]), '2027-06-10');
  assert.equal(s.careDays, 11);
  assert.equal(s.surchargeDays, 2);
  assert.deepEqual(s.pots[0].normal, { days: 9, unitPrice: '4.00' });
  assert.deepEqual(s.pots[0].custodySurcharge, { days: 2, unitPrice: '8.00' });
  assert.equal(s.pots[0].amount, '52.00');
  assert.equal(s.pots[1].custodySurcharge.unitPrice, '12.00');
  assert.deepEqual(s.ranges, [
    { from: '2027-05-31', to: '2027-06-08', days: 9, type: 'normal' },
    { from: '2027-06-09', to: '2027-06-10', days: 2, type: 'custody_surcharge' },
  ]);
  const only = settle(order('2027-05-30', '2027-06-01', [['25', '4.00']]), '2027-06-10');
  assert.equal(only.total, '52.0');
});

test('AC8 细化：转入待处置当天起为待处置加价，合计 332.0', () => {
  const s = settle(order('2027-05-20', '2027-06-01', [['25', '4.00']], { transferredOn: '2027-07-09' }), '2027-07-10');
  assert.equal(s.careDays, 51);
  assert.equal(s.surchargeDays, 32);
  assert.deepEqual(s.ranges, [
    { from: '2027-05-21', to: '2027-06-08', days: 19, type: 'normal' },
    { from: '2027-06-09', to: '2027-07-08', days: 30, type: 'custody_surcharge' },
    { from: '2027-07-09', to: '2027-07-10', days: 2, type: 'disposal_surcharge' },
  ]);
  assert.deepEqual(s.pots[0].disposalSurcharge, { days: 2, unitPrice: '8.00' });
  assert.equal(s.total, '332.0');
});

test('AC13：续寄日 6/10 结算原单，合计 92.0', () => {
  const s = settle(order('2027-05-20', '2027-06-01', [['25', '4.00']]), '2027-06-10');
  assert.equal(s.careDays, 21);
  assert.equal(s.surchargeDays, 2);
  assert.equal(s.total, '92.0');
});

test('AC14：新单 6/11 出园保底 12.0；7/9 出园 29 天，合计 124.0', () => {
  const next = order('2027-06-10', '2027-06-30', [['25', '4.00']]);
  const short = settle(next, '2027-06-11');
  assert.equal(short.careDays, 1);
  assert.equal(short.minimumFillDays, 2);
  assert.equal(short.total, '12.0');
  assert.equal(short.daily[0].date, '2027-06-11');
  const long = settle(next, '2027-07-09');
  assert.equal(long.careDays, 29);
  assert.deepEqual(long.ranges.at(-1), { from: '2027-07-08', to: '2027-07-09', days: 2, type: 'custody_surcharge' });
  assert.equal(long.total, '124.0');
});

test('单价小数超过两位时也按精确值计算', () => {
  const s = settle(order('2027-03-03', '2027-03-10', [['10', '1.005']]), '2027-03-06');
  assert.equal(s.pots[0].amount, '3.015');
  assert.equal(s.total, '3.0');
});

const ab = [['40', '6.35'], ['25', '3.15']];
const withPause = (o, startsOn, returnsOn) => ({ ...o, pauses: [{ startsOn, returnsOn }] });

test('AC-08、AC-11：暂停的天不计养护日，合计 50.7；分段与每日明细标出暂停', () => {
  const s = settle(withPause(order('2027-03-03', '2027-03-10', ab), '2027-03-05', '2027-03-07'), '2027-03-10');
  assert.equal(s.careDays, 4);
  assert.equal(s.pauseDays, 3);
  assert.equal(s.pots[0].amount, '38.10');
  assert.equal(s.pots[1].amount, '12.60');
  assert.deepEqual(s.pots[0].pause, { days: 3 });
  assert.equal(s.total, '50.7');
  assert.deepEqual(s.ranges.map((r) => [r.from, r.to, r.type]), [
    ['2027-03-04', '2027-03-04', 'normal'], ['2027-03-05', '2027-03-07', 'pause'], ['2027-03-08', '2027-03-10', 'normal'],
  ]);
  assert.deepEqual(s.daily.filter((d) => d.type === 'pause').map((d) => [d.date, d.amounts]), [
    ['2027-03-05', ['0.00', '0.00']], ['2027-03-06', ['0.00', '0.00']], ['2027-03-07', ['0.00', '0.00']],
  ]);
});

test('AC-09：扣除暂停后 2 个养护日，保底补 1 个，38.025 记 38.0', () => {
  const s = settle(withPause(order('2027-03-03', '2027-03-08', ab), '2027-03-04', '2027-03-06'), '2027-03-08');
  assert.deepEqual([s.careDays, s.minimumFillDays, s.pauseDays], [2, 1, 3]);
  assert.equal(s.potsSum, '38.025');
  assert.equal(s.total, '38.0');
});

test('AC-10：代管加价按顺延后的代管开始日，暂停既不计费也不加价，132.3', () => {
  const s = settle(withPause(order('2027-05-01', '2027-06-01', [['25', '3.15']]), '2027-06-03', '2027-06-05'), '2027-06-13');
  assert.deepEqual([s.careDays, s.surchargeDays, s.pauseDays], [40, 2, 3]);
  assert.deepEqual(s.pots[0].normal.days, 38);
  assert.deepEqual(s.pots[0].custodySurcharge, { days: 2, unitPrice: '6.30' });
  assert.equal(s.total, '132.3');
});

test('D-17：暂停全部落在 (进园日, 出园日] 之外时不带暂停字段，与没有暂停逐字相同', () => {
  const base = order('2027-03-03', '2027-03-10', ab);
  const plain = settle(base, '2027-03-10');
  assert.deepEqual(settle(withPause(base, '2027-03-11', '2027-03-12'), '2027-03-10'), plain);
  assert.deepEqual(settle(withPause(base, '2027-03-01', '2027-03-03'), '2027-03-10'), plain);
  assert.equal('pauseDays' in plain, false);
  assert.equal('pause' in plain.pots[0], false);
});
