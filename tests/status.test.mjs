import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderStatus, timeline } from '../src/domain/status.mjs';

const ac4 = { checkIn: '2027-05-20', pickupDate: '2027-06-01', checkOut: null, transferredOn: null };

test('AC4：5/31 在养，6/1–6/8 待取，6/9 代管', () => {
  assert.deepEqual(orderStatus(ac4, '2027-05-31'), { code: 'boarding', label: '在养', daysToPickup: 1 });
  assert.deepEqual(orderStatus(ac4, '2027-06-01'), { code: 'awaiting_pickup', label: '待取', overdueDays: 0 });
  assert.deepEqual(orderStatus(ac4, '2027-06-08'), { code: 'awaiting_pickup', label: '待取', overdueDays: 7 });
  assert.deepEqual(orderStatus(ac4, '2027-06-09'), { code: 'custody', label: '代管', custodyDay: 1 });
  assert.deepEqual(orderStatus(ac4, '2027-07-09'), { code: 'custody', label: '代管', custodyDay: 31 });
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
  assert.deepEqual(timeline(ac4, '2027-06-09'), [
    { status: 'boarding', state: 'passed', since: '2027-05-20' },
    { status: 'awaiting_pickup', state: 'passed', since: '2027-06-01' },
    { status: 'custody', state: 'current', since: '2027-06-09' },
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
  const order = { ...ac4, transferredOn: '2027-07-09' };
  assert.deepEqual(timeline(order, '2027-07-10').map((s) => [s.state, s.since]), [
    ['passed', '2027-05-20'], ['passed', '2027-06-01'], ['passed', '2027-06-09'], ['current', '2027-07-09'], ['future', null],
  ]);
});
