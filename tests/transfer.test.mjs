import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transferConditions } from '../src/domain/transfer.mjs';

const order = { checkIn: '2026-05-20', pickupDate: '2026-06-01', checkOut: null, transferredOn: null };
const byKey = (r) => Object.fromEntries(r.items.map((i) => [i.key, i]));

test('AC10：7/9（第 31 个代管养护日），通知 6/1、6/6，三条都满足', () => {
  const r = transferConditions(order, ['2026-06-01', '2026-06-06'], '2026-07-09');
  assert.equal(r.allMet, true);
  assert.deepEqual(r.unmet, []);
  const items = byKey(r);
  assert.deepEqual(items.custody_days, { key: 'custody_days', result: 'met', custodyDay: 31 });
  assert.deepEqual(items.notice_count, { key: 'notice_count', result: 'met', validCount: 2, ignoredDates: [] });
  assert.deepEqual(items.notice_span, { key: 'notice_span', result: 'met', first: '2026-06-01', last: '2026-06-06', spanDays: 5 });
});

test('AC11(a)：7/8 第 30 个代管养护日当天不满足，最早 7/9 可转', () => {
  const r = transferConditions(order, ['2026-06-01', '2026-06-06'], '2026-07-08');
  assert.equal(r.allMet, false);
  assert.deepEqual(r.unmet, ['custody_days']);
  assert.deepEqual(byKey(r).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2026-07-09' });
});

test('AC11(b)：只有一次通知，条件三暂无法判断、不算未满足', () => {
  const r = transferConditions(order, ['2027-06-01'], '2027-07-09');
  assert.deepEqual(r.unmet, ['notice_count']);
  assert.deepEqual(byKey(r).notice_span, { key: 'notice_span', result: 'undetermined', validCount: 1 });
});

test('AC11(c)：6/1 与 6/5 相差 4 天', () => {
  const r = transferConditions(order, ['2027-06-05', '2027-06-01'], '2027-07-09');
  assert.deepEqual(r.unmet, ['notice_span']);
  assert.deepEqual(byKey(r).notice_span, { key: 'notice_span', result: 'unmet', first: '2027-06-01', last: '2027-06-05', spanDays: 4 });
});

test('AC11(d)：5/30 的通知不计入', () => {
  const r = transferConditions(order, ['2026-05-30', '2026-06-03'], '2026-07-09');
  assert.deepEqual(r.unmet, ['notice_count']);
  assert.deepEqual(byKey(r).notice_count, { key: 'notice_count', result: 'unmet', validCount: 1, ignoredDates: ['2026-05-30'] });
  assert.equal(byKey(r).notice_span.result, 'undetermined');
});

test('几个条件同时不满足时全部列出', () => {
  const r = transferConditions(order, ['2026-06-01', '2026-06-03'], '2026-07-08');
  assert.deepEqual(r.unmet, ['custody_days', 'notice_span']);
  const none = transferConditions(order, [], '2026-06-20');
  assert.deepEqual(none.unmet, ['custody_days', 'notice_count']);
});

test('约定取回日当天的通知算有效', () => {
  const r = transferConditions(order, ['2027-06-01', '2027-06-06'], '2027-07-09');
  assert.equal(byKey(r).notice_count.validCount, 2);
});

test('待取的单子也计算条件，待处置、已结束的不计算', () => {
  assert.deepEqual(transferConditions(order, [], '2026-06-05'), {
    allMet: false,
    items: [
      { key: 'custody_days', result: 'unmet', custodyDay: 0, earliestOn: '2026-07-09' },
      { key: 'notice_count', result: 'unmet', validCount: 0, ignoredDates: [] },
      { key: 'notice_span', result: 'undetermined', validCount: 0 },
    ],
    unmet: ['custody_days', 'notice_count'],
  });
  assert.equal(transferConditions({ ...order, transferredOn: '2026-07-09' }, [], '2026-07-10'), null);
  assert.equal(transferConditions({ ...order, checkOut: '2026-07-01' }, [], '2026-07-10'), null);
});

test('AC-07：暂停 6/3–6/5 后 7/11 不满足、最早 7/12；7/12 满足；没有暂停仍为 7/9', () => {
  const paused = { ...order, pauses: [{ startsOn: '2026-06-03', returnsOn: '2026-06-05' }] };
  const r = transferConditions(paused, ['2026-06-01', '2026-06-06'], '2026-07-11');
  assert.deepEqual(byKey(r).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2026-07-12' });
  assert.equal(transferConditions(paused, ['2026-06-01', '2026-06-06'], '2026-07-12').allMet, true);
  assert.equal(byKey(transferConditions(order, ['2026-06-01', '2026-06-06'], '2026-07-08')).custody_days.earliestOn, '2026-07-09');
});
