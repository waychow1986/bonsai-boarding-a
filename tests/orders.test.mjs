import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createOrder, findOrder, listOrders } from '../src/orders.mjs';

const input = (id, nursery = 'QS') => ({
  id, nursery, orderedOn: '2026-04-01', checkIn: '2026-04-02', pickupDate: '2026-04-20',
  pots: [{ diameterCm: 32, dailyPrice: 4.5 }],
});

test('登记后能按单号查到', () => {
  const store = createStore();
  createOrder(store, input('JY26QS0001'));
  assert.equal(findOrder(store, 'JY26QS0001').checkOut, null);
});

test('同一单号不能登记两次', () => {
  const store = createStore();
  createOrder(store, input('JY26QS0001'));
  assert.throws(() => createOrder(store, input('JY26QS0001')), /已存在/);
});

test('约定取回日不能早于进园日', () => {
  const store = createStore();
  assert.throws(() => createOrder(store, { ...input('JY26QS0002'), pickupDate: '2026-04-01' }), /不能早于/);
});

test('按苗圃列出', () => {
  const store = createStore();
  createOrder(store, input('JY26QS0001'));
  createOrder(store, input('JY26HQ0001', 'HQ'));
  assert.deepEqual(listOrders(store, 'HQ').map((order) => order.id), ['JY26HQ0001']);
});
