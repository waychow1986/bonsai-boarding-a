import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPauseDay, nthCountedDayAfter, countCountedDays, pauseDays, pauseState, activePause, blockingPause,
  pauseCountsByYear, pauseAddDenied, pauseEditDenied, validatePause, validateReturnChange, statusRegression,
} from '../src/domain/pauses.mjs';

const P = (startsOn, returnsOn, extra = {}) => ({ startsOn, returnsOn, ...extra });
const codes = (errors) => errors.map((e) => `${e.field}:${e.code}`);
const order2027 = { checkIn: '2027-05-02', pickupDate: '2027-06-01', checkOut: null, transferredOn: null };
const order = order2027;

test('暂停日首尾都算；跳过暂停数天', () => {
  const ps = [P('2027-06-03', '2027-06-05')];
  assert.equal(isPauseDay('2027-06-03', ps), true);
  assert.equal(isPauseDay('2027-06-05', ps), true);
  assert.equal(isPauseDay('2027-06-06', ps), false);
  assert.equal(nthCountedDayAfter('2027-06-01', 8, ps), '2027-06-12');
  assert.equal(nthCountedDayAfter('2027-06-01', 8, []), '2027-06-09');
  assert.equal(nthCountedDayAfter('2027-06-01', 38, ps), '2027-07-12');
  assert.equal(countCountedDays('2027-03-03', '2027-03-10', [P('2027-03-05', '2027-03-07')]), 4);
  assert.equal(countCountedDays('2027-03-03', '2027-03-03', []), 0);
  assert.equal(pauseDays(P('2027-07-01', '2027-07-14')), 14);
});

test('AC-101：暂停状态与参展中', () => {
  const p = P('2027-07-01', '2027-07-10');
  assert.equal(pauseState(p, '2027-06-30'), 'upcoming');
  assert.equal(pauseState(p, '2027-07-05'), 'active');
  assert.equal(pauseState(p, '2027-07-10'), 'active');
  assert.equal(pauseState(p, '2027-07-11'), 'returned');
  assert.equal(pauseState({ ...p, revokedOn: '2027-07-05' }, '2027-07-05'), 'revoked');
  assert.equal(activePause([p], '2027-07-10'), p);
  assert.equal(activePause([p], '2027-07-11'), null);
  assert.equal(activePause([{ ...p, revokedOn: '2027-07-05' }], '2027-07-05'), null);
});

test('AC-14：出园日、续寄日落在暂停中（开始日、回园日当天可以）', () => {
  const ps = [P('2027-07-01', '2027-07-10')];
  assert.equal(blockingPause('2027-07-01', ps), null);
  assert.equal(blockingPause('2027-07-10', ps), null);
  for (const d of ['2027-07-02', '2027-07-05', '2027-07-09']) assert.equal(blockingPause(d, ps), ps[0]);
});

test('AC-02：14 天受理、15 天不受理', () => {
  assert.deepEqual(validatePause({ startsOn: '2027-07-01', returnsOn: '2027-07-14', checkIn: '2027-06-01' }), []);
  const r = validatePause({ startsOn: '2027-07-01', returnsOn: '2027-07-15', checkIn: '2027-06-01' });
  assert.deepEqual(codes(r), ['returnsOn:too_long']);
  assert.equal(r[0].message, '单次暂停不能超过 14 天（首尾都算），现在是 15 天。');
  assert.deepEqual(r[0].args, { days: 15 });
});

test('AC-03、AC-13：同一年第 3 次不受理；跨年按开始日计；撤销的不计', () => {
  const others = [P('2027-03-01', '2027-03-02'), P('2027-12-30', '2028-01-02')];
  const third = validatePause({ startsOn: '2027-07-01', returnsOn: '2027-07-02', checkIn: '2027-01-01', others });
  assert.deepEqual(codes(third), ['startsOn:year_limit']);
  assert.deepEqual(third[0].args, { year: 2027 });
  assert.deepEqual(validatePause({ startsOn: '2028-03-01', returnsOn: '2028-03-02', checkIn: '2027-01-01', others }), []);
  const revoked = [others[0], { ...others[1], revokedOn: '2027-12-01' }];
  assert.deepEqual(validatePause({ startsOn: '2027-07-01', returnsOn: '2027-07-02', checkIn: '2027-01-01', others: revoked }), []);
  assert.deepEqual(pauseCountsByYear(others), { 2027: 2 });
  assert.deepEqual(pauseCountsByYear(revoked), { 2027: 1 });
});

test('AC-105：倒置与重叠同时列出；早于进园日；日期无效', () => {
  const others = [P('2027-06-03', '2027-06-05')];
  const r = validatePause({ startsOn: '2027-06-04', returnsOn: '2027-06-02', checkIn: '2027-05-02', others });
  assert.deepEqual(codes(r), ['returnsOn:before_start', 'startsOn:overlap']);
  assert.deepEqual(r[1].args, { startsOn: '2027-06-03', returnsOn: '2027-06-05' });
  assert.deepEqual(codes(validatePause({ startsOn: '2027-05-01', returnsOn: '2027-05-03', checkIn: '2027-05-02' })), ['startsOn:before_check_in']);
  assert.deepEqual(codes(validatePause({ startsOn: 'x', returnsOn: '2027-02-30', checkIn: '2027-05-02' })), ['startsOn:invalid_date', 'returnsOn:invalid_date']);
});

test('AC-106：过去的日期可以登记', () => {
  assert.deepEqual(validatePause({ startsOn: '2027-06-15', returnsOn: '2027-06-18', checkIn: '2027-06-10', others: [], order, today: '2027-07-05' }), []);
});

test('AC-04：可否登记；AC-12、AC-107：可否修改或撤销', () => {
  assert.equal(pauseAddDenied('boarding'), null);
  assert.equal(pauseAddDenied('awaiting_pickup'), null);
  assert.equal(pauseAddDenied('custody'), null);
  assert.equal(pauseAddDenied('pending_disposal'), 'status');
  assert.equal(pauseAddDenied('closed'), 'status');
  assert.equal(pauseAddDenied('voided'), 'voided');
  const p = P('2027-07-01', '2027-07-10');
  assert.equal(pauseEditDenied(p, 'boarding', '2027-07-05'), null);
  assert.equal(pauseEditDenied(p, 'pending_disposal', '2027-07-05'), null);
  assert.equal(pauseEditDenied(p, 'boarding', '2027-07-10'), 'returned');
  assert.equal(pauseEditDenied({ ...p, revokedOn: '2027-07-02' }, 'boarding', '2027-07-05'), 'revoked');
  assert.equal(pauseEditDenied(p, 'closed', '2027-07-05'), 'closed');
  assert.equal(pauseEditDenied(p, 'voided', '2027-07-05'), 'voided');
});

test('AC-12、AC-103：修改回园日 14 天可以、15 天不行、早于开始日不行、可以提前', () => {
  const pause = P('2027-07-01', '2027-07-10');
  assert.deepEqual(validateReturnChange({ pause, newReturnsOn: '2027-07-14' }), []);
  assert.deepEqual(codes(validateReturnChange({ pause, newReturnsOn: '2027-07-15' })), ['returnsOn:too_long']);
  assert.deepEqual(validateReturnChange({ pause, newReturnsOn: '2027-07-03' }), []);
  assert.deepEqual(codes(validateReturnChange({ pause, newReturnsOn: '2027-06-30' })), ['returnsOn:before_start']);
  assert.deepEqual(codes(validateReturnChange({ pause, newReturnsOn: 'bad' })), ['returnsOn:invalid_date']);
  assert.deepEqual(codes(validateReturnChange({ pause, newReturnsOn: '2027-07-12', others: [P('2027-07-12', '2027-07-13')] })), ['returnsOn:overlap']);
});

test('状态不能退回：给代管单补登过去日期的暂停（6/9–6/11 被拒，6/8、6/12 受理）', () => {
  const order = { ...order2027, checkIn: '2026-05-02', pickupDate: '2026-06-01' }; // 挪到 2026 年，继续证明老口径（003 计划 8.4）
  const add = (today) => validatePause({ startsOn: '2026-06-03', returnsOn: '2026-06-05', checkIn: order.checkIn, others: [], order, today });
  assert.deepEqual(add('2026-06-08'), []);
  for (const today of ['2026-06-09', '2026-06-10', '2026-06-11']) {
    const r = add(today);
    assert.deepEqual(codes(r), ['startsOn:status_regress'], today);
    assert.deepEqual(r[0].args, { from: 'custody', to: 'awaiting_pickup', custodyStart: '2026-06-12' });
    assert.match(r[0].message, /单子会从“代管”退回“待取”/);
  }
  assert.deepEqual(add('2026-06-12'), []);
});

test('状态不能退回只在前几项都没问题时才查', () => {
  const r = validatePause({ startsOn: '2027-06-03', returnsOn: '2027-06-20', checkIn: order.checkIn, others: [], order, today: '2027-06-10' });
  assert.deepEqual(codes(r), ['returnsOn:too_long']);
});

test('状态不能退回：代管单推后回园日、仍是代管但 n 变小时受理；提前与撤销恒不退回', () => {
  // 约定取回日 6/1，6/20–6/25 暂停，6/22 把回园日推后到 6/28
  const pause = P('2027-06-20', '2027-06-25');
  assert.deepEqual(validateReturnChange({ pause, newReturnsOn: '2027-06-28', others: [], order, today: '2027-06-22' }), []);
  assert.deepEqual(validateReturnChange({ pause, newReturnsOn: '2027-06-21', others: [], order, today: '2027-06-22' }), []);
  // 撤销：after 去掉这次暂停
  assert.equal(statusRegression({ order, before: [pause], after: [], today: '2027-06-22' }), null);
  // 代管中补登，代管开始日仍不晚于今天（n 变小）：受理
  assert.deepEqual(validatePause({ startsOn: '2027-06-03', returnsOn: '2027-06-05', checkIn: order.checkIn, others: [], order, today: '2027-06-20' }), []);
});

test('状态不能退回：待处置一支（直接构造 before/after，只证明函数判断）', () => {
  const order = { ...order2027, checkIn: '2026-05-02', pickupDate: '2026-06-01' }; // 挪到 2026 年，继续证明老口径（003 计划 8.4）
  const pending = { ...order, transferredOn: '2026-07-09' };
  const r = statusRegression({ order: pending, before: [], after: [P('2026-06-03', '2026-06-05')], today: '2026-07-20' });
  assert.deepEqual(r, { code: 'status_regress', args: { from: 'pending_disposal', to: 'custody', earliestOn: '2026-07-12', transferredOn: '2026-07-09' } });
  assert.equal(statusRegression({ order: pending, before: [], after: [P('2026-07-15', '2026-07-16')], today: '2026-07-20' }), null);
  assert.equal(statusRegression({ order: { ...order, transferredOn: '2026-07-15' }, before: [], after: [P('2026-06-03', '2026-06-05')], today: '2026-07-20' }), null);
});
