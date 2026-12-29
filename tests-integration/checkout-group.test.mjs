// 一起结账（005 计划 8.2：AC7、AC8、AC-109、FR-091、FR-092、FR-098～FR-101、FR-105）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';
import { sumDecimals } from '../src/domain/decimal.mjs';

let srv;
let front;
let boss;
let fin;
const PHONE = '13766660001';
const NAME = '一起客户';
const pots2 = [{ diameterCm: 40, dailyPrice: '6.35' }, { diameterCm: 25, dailyPrice: '3.15' }];

async function makeOrder(nursery, over = {}, customer = { customerName: NAME, customerPhone: PHONE }) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10', pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...(customer ?? {}), ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

const groupPost = (c, orderIds, checkOut, today = '2027-06-20') => { c.today = today; return c.post('/api/v1/checkout-groups', { orderIds, checkOut }); };
const settlementCount = async () => Number((await srv.db.pool.query('SELECT count(*) FROM settlements')).rows[0].count);
const groupCount = async () => Number((await srv.db.pool.query('SELECT count(*) FROM checkout_groups')).rows[0].count);

before(async () => {
  srv = await startServer();
  for (const [login, role] of [['test-it-gf', 'front'], ['test-it-gb', 'supervisor'], ['test-it-gfin', 'finance']]) {
    await hook(srv, 'POST', '/api/test/accounts', { login, name: login, role, password: `${login}-pw` });
  }
  [front, boss, fin] = [client(srv), client(srv), client(srv)];
  await front.login('test-it-gf', 'test-it-gf-pw');
  await boss.login('test-it-gb', 'test-it-gb-pw');
  await fin.login('test-it-gfin', 'test-it-gfin-pw');
});
after(async () => { await srv?.close(); });

test('AC7：两张同电话同苗圃一起结账；每张 detail 与单独出园逐字相同；标识与结算明细、详情、对账单', async () => {
  const N = 'TGA1';
  const a = await makeOrder(N, { pots: pots2, checkIn: '2027-06-03' });
  const b = await makeOrder(N, { checkIn: '2027-06-18', pickupDate: '2027-06-19' }); // 2 个养护日，保底
  // 另一个苗圃中造同样的两张单，单独出园，作为对照
  const a2 = await makeOrder('TGA9', { pots: pots2, checkIn: '2027-06-03' });
  const b2 = await makeOrder('TGA9', { checkIn: '2027-06-18', pickupDate: '2027-06-19' });
  front.today = '2027-06-20';
  const previews = [];
  for (const id of [a, b]) previews.push((await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-06-20`)).body.settlement);
  const r = await groupPost(front, [a, b], '2027-06-20');
  assert.equal(r.status, 201, r.text);
  const g = r.body.group;
  assert.equal(g.id, 'HJ270620TGA101');
  assert.equal(g.nursery, N);
  assert.equal(g.checkOut, '2027-06-20');
  assert.deepEqual(g.orders.map((o) => o.id), [a, b]);
  assert.equal(g.orders[0].customerName, NAME);
  for (const id of [a2, b2]) assert.equal((await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  const dbRows = (await srv.db.pool.query('SELECT order_id, detail, kind, check_out, settled_by_login, group_id, total::text FROM settlements WHERE order_id = ANY($1)', [[a, b, a2, b2]])).rows;
  const byId = Object.fromEntries(dbRows.map((x) => [x.order_id, x]));
  for (const [x, y, p] of [[a, a2, previews[0]], [b, b2, previews[1]]]) {
    const { orderId: o1, ...d1 } = byId[x].detail;
    const { orderId: o2, ...d2 } = byId[y].detail;
    assert.deepEqual(d1, d2, '与单独出园逐字相同');
    assert.equal(o1, x);
    assert.equal(o2, y);
    assert.equal(byId[x].kind, 'checkout');
    assert.equal(byId[x].check_out, '2027-06-20');
    assert.equal(byId[x].settled_by_login, 'test-it-gf');
    assert.equal(byId[x].group_id, g.id);
    assert.equal(byId[y].group_id, null);
    assert.equal(byId[x].total, p.total, '与确认前的单张预览相同');
  }
  assert.equal(g.total, sumDecimals([byId[a].total, byId[b].total], 1));
  // 结果、结算明细、详情
  const got = await fin.get(`/api/v1/checkout-groups/${g.id}`);
  assert.equal(got.status, 200);
  assert.deepEqual(got.body.group.orders.map((o) => o.id), [a, b].sort());
  const st = await fin.get(`/api/v1/orders/${a}/settlement`);
  assert.deepEqual(st.body.group, { id: g.id, total: g.total, orderIds: [a, b].sort() });
  assert.equal((await fin.get(`/api/v1/orders/${a2}/settlement`)).body.group, null);
  const det = await fin.get(`/api/v1/orders/${b}`);
  assert.deepEqual(det.body.order.checkoutGroup, { id: g.id, total: g.total, orderIds: [a, b].sort() });
  assert.equal(det.body.order.status.code, 'closed');
  assert.equal((await fin.get(`/api/v1/orders/${a2}`)).body.order.checkoutGroup, null);
  assert.equal((await fin.get('/api/v1/checkout-groups/HJ000000XX01')).status, 404);
  // 对账单：同一标识，组总额 = 两单应收之和
  fin.today = '2027-07-05';
  const s = (await fin.get(`/api/v1/statements?nursery=${N}&month=2027-06`)).body;
  const rows = s.sections.flatMap((x) => x.rows).filter((x) => x.type === 'order');
  for (const row of rows) assert.deepEqual(row.group, { id: g.id, size: 2, total: g.total });
  assert.deepEqual(s.groups, [{ id: g.id, checkOut: '2027-06-20', orders: [a, b].sort().map((id) => ({ id, total: byId[id].total })), total: g.total }]);
  const solo = (await fin.get('/api/v1/statements?nursery=TGA9&month=2027-06')).body;
  assert.ok(solo.sections.flatMap((x) => x.rows).every((x) => x.group === null));
  // 同苗圃同日第二组为 02，另一出园日回到 01
  const c1 = await makeOrder(N);
  const c2 = await makeOrder(N);
  assert.equal((await groupPost(boss, [c1, c2], '2027-06-20')).body.group.id, 'HJ270620TGA102');
  const d1 = await makeOrder(N);
  const d2 = await makeOrder(N);
  assert.equal((await groupPost(front, [d1, d2], '2027-06-19')).body.group.id, 'HJ270619TGA101');
});

test('AC8：不同电话、不同苗圃、没有客户资料、已结算、已作废、停用单号、不存在、出园日在暂停中：409，什么都不写', async () => {
  const N = 'TGB1';
  const self = await makeOrder(N);
  const otherPhone = await makeOrder(N, {}, { customerName: '别人', customerPhone: '13700000000' });
  const otherNursery = await makeOrder('TGB2');
  const noCustomer = await makeOrder(N, {}, null);
  const closed = await makeOrder(N);
  front.today = '2027-06-20';
  await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-15' });
  const voided = await makeOrder(N);
  boss.today = '2027-06-20';
  await boss.post(`/api/v1/orders/${voided}/void`, { reason: '登记错误' });
  const moving = await makeOrder(N);
  const moved = await front.post(`/api/v1/orders/${moving}/move`, { toNursery: 'TGB2' });
  assert.equal(moved.status, 200);
  const paused = await makeOrder(N);
  front.today = '2027-06-05';
  assert.equal((await front.post(`/api/v1/orders/${paused}/pauses`, { startsOn: '2027-06-18', returnsOn: '2027-06-22' })).status, 201);

  const before = [await settlementCount(), await groupCount()];
  const cases = [
    [otherPhone, 'phone_mismatch'], [otherNursery, 'nursery_mismatch'], [noCustomer, 'no_customer'], [closed, 'order_closed'],
    [voided, 'order_voided'], [moving, 'number_retired'], ['JY27NOPE0001', 'not_found'], [paused, 'in_pause'],
  ];
  for (const [id, code] of cases) {
    const r = await groupPost(front, [self, id], '2027-06-20');
    assert.equal(r.status, 409, `${code} ${r.text}`);
    assert.equal(r.body.error.code, 'group_checkout_rejected');
    assert.deepEqual(r.body.error.orders.map((o) => `${o.id}:${o.code}`), [`${id}:${code}`]);
    assert.ok(!r.text.includes(NAME) && !r.text.includes(PHONE));
  }
  const many = await groupPost(front, [self, otherPhone, noCustomer, paused], '2027-06-20');
  assert.deepEqual(many.body.error.orders.map((o) => o.code), ['phone_mismatch', 'no_customer', 'in_pause']);
  assert.deepEqual(many.body.error.orders[2].args, { startsOn: '2027-06-18', returnsOn: '2027-06-22' });
  assert.deepEqual([await settlementCount(), await groupCount()], before);
  assert.equal((await front.get(`/api/v1/orders/${self}`)).body.order.status.code !== 'closed', true);
});

test('本单不存在或停用：其他单不比电话与苗圃，出园日问题照报，不出 500；本单已作废时其他单仍比电话', async () => {
  const N = 'TGC1';
  const other = await makeOrder('TGC2', {}, { customerName: 'x', customerPhone: '13711112222' });
  const late = await makeOrder(N, { checkIn: '2027-06-25', pickupDate: '2027-06-30' }, null);
  const r1 = await groupPost(front, ['JY27NONE0001', other, late], '2027-06-20');
  assert.equal(r1.status, 409);
  assert.deepEqual(r1.body.error.orders.map((o) => `${o.id}:${o.code}`), ['JY27NONE0001:not_found', `${late}:before_check_in`]);
  const moving = await makeOrder(N);
  front.today = '2027-06-20';
  await front.post(`/api/v1/orders/${moving}/move`, { toNursery: 'TGC2' });
  const r2 = await groupPost(front, [moving, other], '2027-06-20');
  assert.deepEqual(r2.body.error.orders.map((o) => o.code), ['number_retired']);
  const v = await makeOrder(N);
  boss.today = '2027-06-20';
  await boss.post(`/api/v1/orders/${v}/void`, { reason: '错登' });
  const r3 = await groupPost(front, [v, other], '2027-06-20');
  assert.deepEqual(r3.body.error.orders.map((o) => o.code), ['order_voided', 'phone_mismatch']);
});

test('AC-109：重复提交 409 order_closed，只有一个标识；并发同一组一个 201、一个 409；并发不同组序号不撞', async () => {
  const N = 'TGD1';
  const a = await makeOrder(N);
  const b = await makeOrder(N);
  assert.equal((await groupPost(front, [a, b], '2027-06-20')).status, 201);
  const again = await groupPost(front, [a, b], '2027-06-20');
  assert.equal(again.status, 409);
  assert.deepEqual(again.body.error.orders.map((o) => o.code), ['order_closed', 'order_closed']);
  assert.equal(Number((await srv.db.pool.query('SELECT count(*) FROM checkout_groups WHERE nursery = $1', [N])).rows[0].count), 1);

  const c = await makeOrder(N);
  const d = await makeOrder(N);
  const f1 = client(srv); const f2 = client(srv);
  await f1.login('test-it-gf', 'test-it-gf-pw');
  await f2.login('test-it-gf', 'test-it-gf-pw');
  const same = await Promise.all([groupPost(f1, [c, d], '2027-06-20'), groupPost(f2, [d, c], '2027-06-20')]);
  assert.deepEqual(same.map((r) => r.status).sort(), [201, 409]);
  const e = [await makeOrder(N), await makeOrder(N), await makeOrder(N), await makeOrder(N)];
  const two = await Promise.all([groupPost(f1, [e[0], e[1]], '2027-06-21', '2027-06-21'), groupPost(f2, [e[2], e[3]], '2027-06-21', '2027-06-21')]);
  assert.deepEqual(two.map((r) => r.status), [201, 201]);
  assert.deepEqual(two.map((r) => r.body.group.id).sort(), ['HJ270621TGD101', 'HJ270621TGD102']);
});

test('422 各项；财务 403；查询参数 400', async () => {
  const N = 'TGE1';
  const a = await makeOrder(N);
  front.today = '2027-06-20';
  const bad = await front.post('/api/v1/checkout-groups', { orderIds: [a], checkOut: '2027-02-30' });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.body.error.fields.map((f) => `${f.name}:${f.code}`), ['orderIds:too_few', 'checkOut:invalid_date']);
  assert.equal((await front.post('/api/v1/checkout-groups', { orderIds: [a, a], checkOut: '2027-06-20' })).body.error.fields[0].code, 'duplicate');
  fin.today = '2027-06-20';
  const f = await fin.post('/api/v1/checkout-groups', { orderIds: [a, 'x'], checkOut: '2027-06-20' });
  assert.equal(f.status, 403);
  assert.equal(f.body.error.reason, 'finance_read_only');
  assert.equal((await fin.post('/api/v1/checkout-groups?x=1', {})).status, 400);
});

test('checkout-companions：本单在前、同电话未结算、不同苗圃不可勾、excluded；没有客户资料时的形状', async () => {
  const N = 'TGF1';
  const phone = '13788889999';
  const cust = { customerName: '候选客户', customerPhone: phone };
  const self = await makeOrder(N, {}, cust);
  const z = await makeOrder(N, {}, cust);
  const y = await makeOrder(N, {}, cust);
  const other = await makeOrder('TGF2', {}, cust);
  const closed = await makeOrder(N, {}, cust);
  const voided = await makeOrder(N, {}, cust);
  front.today = '2027-06-20';
  await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-15' });
  boss.today = '2027-06-20';
  await boss.post(`/api/v1/orders/${voided}/void`, { reason: '错登' });
  const r = await front.get(`/api/v1/orders/${self}/checkout-companions`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.customer, { name: '候选客户', phone });
  assert.deepEqual(r.body.orders.map((o) => [o.id, o.self, o.selectable, o.deniedReason]), [
    [self, true, true, null], ...[z, y].sort().map((id) => [id, false, true, null]), [other, false, false, 'other_nursery'],
  ].sort((p, q) => (p[1] ? -1 : q[1] ? 1 : p[0] < q[0] ? -1 : 1)));
  assert.deepEqual(r.body.excluded, [{ id: closed, status: 'closed' }, { id: voided, status: 'voided' }].sort((p, q) => (p.id < q.id ? -1 : 1)));
  assert.equal(r.body.orders[0].potCount, 1);
  assert.equal(r.body.orders[0].status.code, 'custody');
  const none = await makeOrder(N, {}, null);
  const n = await front.get(`/api/v1/orders/${none}/checkout-companions`);
  assert.equal(n.body.customer, null);
  assert.deepEqual(n.body.orders.map((o) => o.id), [none]);
  assert.deepEqual(n.body.excluded, []);
  assert.equal((await front.get(`/api/v1/orders/${closed}/checkout-companions`)).status, 409);
  assert.equal((await front.get('/api/v1/orders/JY27NOPE0009/checkout-companions')).status, 404);
  assert.equal((await front.get(`/api/v1/orders/${self}/checkout-companions?x=1`)).status, 400);
});

test('测试清理入口连带删除 checkout_groups；日志中没有客户姓名、电话', async () => {
  const N = 'TGG1';
  const a = await makeOrder(N);
  const b = await makeOrder(N);
  const start = srv.logs.length;
  assert.equal((await groupPost(front, [a, b], '2027-06-20')).status, 201);
  const lines = srv.logs.slice(start).join('');
  assert.ok(lines.includes('/api/v1/checkout-groups'));
  assert.ok(!lines.includes(NAME) && !lines.includes(PHONE));
  assert.equal((await hook(srv, 'DELETE', `/api/test/nurseries/${N}`)).status, 200);
  assert.equal(Number((await srv.db.pool.query('SELECT count(*) FROM checkout_groups WHERE nursery = $1', [N])).rows[0].count), 0);
});
