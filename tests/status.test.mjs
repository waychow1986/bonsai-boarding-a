import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderStatus, timeline } from '../src/domain/status.mjs';

const ac4 = { checkIn: '2026-05-20', pickupDate: '2026-06-01', checkOut: null, transferredOn: null };

test('AC4：5/31 在养，6/1–6/8 待取，6/9 代管', () => {
  assert.deepEqual(orderStatus(ac4, '2026-05-31'), { code: 'boarding', label: '在养', daysToPickup: 1 });
  assert.deepEqual(orderStatus(ac4, '2026-06-01'), { code: 'awaiting_pickup', label: '待取', overdueDays: 0, daysToCustody: 8 });
  assert.deepEqual(orderStatus(ac4, '2026-06-08'), { code: 'awaiting_pickup', label: '待取', overdueDays: 7, daysToCustody: 1 });
  assert.deepEqual(orderStatus(ac4, '2026-06-09'), { code: 'custody', label: '代管', custodyDay: 1 });
  assert.deepEqual(orderStatus(ac4, '2026-07-09'), { code: 'custody', label: '代管', custodyDay: 31 });
});

test('进园日晚于今天的未出园单子为在养（A-1）', () => {
  assert.equal(orderStatus({ ...ac4, checkIn: '2027-08-01', pickupDate: '2027-08-10' }, '2027-07-09').code, 'boarding');
});

test('待处置不随日期变化，已结束优先', () => {
  const pending = { ...ac4, transferredOn: '2027-07-09', transferredByName: '李建国' };
  assert.deepEqual(orderStatus(pending, '2027-07-09'), { code: 'pending_disposal', label: '待处置', transferredOn: '2027-07-09', transferredByName: '李建国' });
  assert.equal(orderStatus(pending, '2029-01-01').code, 'pending_disposal');
  const closed = { ...pending, checkOut: '2027-07-10' };
  assert.deepEqual(orderStatus(closed, '2027-07-11'), { code: 'closed', label: '已结束', checkOut: '2027-07-10' });
  // 出园日之后再看，仍是已结束，不会因为日期回到在养
  assert.equal(orderStatus({ ...ac4, checkOut: '2027-05-25' }, '2027-05-22').code, 'closed');
});

test('AC4 细化：6/9 的进度条转入日期依次为 5/20、6/1、6/9', () => {
  assert.deepEqual(timeline(ac4, '2026-06-09'), [
    { status: 'boarding', state: 'passed', since: '2026-05-20' },
    { status: 'awaiting_pickup', state: 'passed', since: '2026-06-01' },
    { status: 'custody', state: 'current', since: '2026-06-09' },
    { status: 'pending_disposal', state: 'future', since: null },
    { status: 'closed', state: 'future', since: null },
  ]);
});

test('已结束的单子：没经过的状态为 skipped', () => {
  const order = { checkIn: '2027-03-03', pickupDate: '2027-03-10', checkOut: '2027-03-10', transferredOn: null };
  assert.deepEqual(timeline(order, '2027-07-09').map((s) => [s.status, s.state, s.since]), [
    ['boarding', 'passed', '2027-03-03'],
    ['awaiting_pickup', 'passed', '2027-03-10'],
    ['custody', 'skipped', null],
    ['pending_disposal', 'skipped', null],
    ['closed', 'current', '2027-03-10'],
  ]);
});

test('进园日等于约定取回日：在养未经过', () => {
  const order = { checkIn: '2027-07-01', pickupDate: '2027-07-01', checkOut: null, transferredOn: null };
  assert.deepEqual(timeline(order, '2027-07-02').map((s) => s.state), ['skipped', 'current', 'future', 'future', 'future']);
});

test('待处置的单子：代管经过、待处置为当前', () => {
  const order = { ...ac4, transferredOn: '2026-07-09' };
  assert.deepEqual(timeline(order, '2026-07-10').map((s) => [s.state, s.since]), [
    ['passed', '2026-05-20'], ['passed', '2026-06-01'], ['passed', '2026-06-09'], ['current', '2026-07-09'], ['future', null],
  ]);
});

const paused = { ...ac4, pauses: [{ startsOn: '2026-06-03', returnsOn: '2026-06-05' }] };

test('AC-05：暂停不改变状态，约定取回日 6/1 当天为待取', () => {
  const o = { ...ac4, pauses: [{ startsOn: '2026-05-30', returnsOn: '2026-06-04' }] };
  assert.equal(orderStatus(o, '2026-06-01').code, 'awaiting_pickup');
});

test('AC-06：没有暂停 6/9 代管；暂停 6/3–6/5 后 6/11 仍待取，6/12 代管第 1 个养护日', () => {
  assert.equal(orderStatus(ac4, '2026-06-09').code, 'custody');
  assert.deepEqual(orderStatus(paused, '2026-06-11'), { code: 'awaiting_pickup', label: '待取', overdueDays: 10, postponedDays: 3, daysToCustody: 1 });
  assert.deepEqual(orderStatus(paused, '2026-06-12'), { code: 'custody', label: '代管', custodyDay: 1 });
});

test('A-2：今天是暂停日时代管第 n 个养护日不增加', () => {
  const o = { ...ac4, pauses: [{ startsOn: '2026-06-12', returnsOn: '2026-06-13' }] };
  assert.equal(orderStatus(o, '2026-06-11').custodyDay, 3);
  assert.equal(orderStatus(o, '2026-06-12').custodyDay, 3);
  assert.equal(orderStatus(o, '2026-06-13').custodyDay, 3);
  assert.equal(orderStatus(o, '2026-06-14').custodyDay, 4);
});

test('进度条：代管开始日按暂停顺延并写明顺延天数；作废时五项都不高亮', () => {
  const t = timeline(paused, '2026-06-12');
  assert.deepEqual(t[2], { status: 'custody', state: 'current', since: '2026-06-12', postponedDays: 3 });
  const voided = { ...ac4, voidedOn: '2026-06-05', voidedByName: '李建国' };
  assert.deepEqual(orderStatus(voided, '2026-06-20'), { code: 'voided', label: '已作废', voidedOn: '2026-06-05', voidedByName: '李建国' });
  assert.deepEqual(timeline(voided, '2026-06-20').map((s) => s.state), ['inactive', 'inactive', 'inactive', 'inactive', 'inactive']);
});

test('AC-06 进度条：在养、待取时代管项带预计开始日 expectedOn，被暂停顺延时另带 postponedDays', () => {
  assert.deepEqual(timeline(ac4, '2026-05-25')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2026-06-09' });
  assert.deepEqual(timeline(ac4, '2026-06-03')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2026-06-09' });
  assert.deepEqual(timeline(paused, '2026-05-25')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2026-06-12', postponedDays: 3 });
  assert.deepEqual(timeline(paused, '2026-06-11')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2026-06-12', postponedDays: 3 });
  // 代管之后的未来项不带预计日期
  assert.deepEqual(timeline(paused, '2026-06-11')[3], { status: 'pending_disposal', state: 'future', since: null });
});
