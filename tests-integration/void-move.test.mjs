// 作废与转苗圃经接口（AC-19～AC-31、AC-108～AC-111、AC-113、AC-114；清理入口，计划 7.2、8.2）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;

async function makeOrder(nursery, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-05-01', checkIn: '2027-05-02', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-vf', name: '王敏', role: 'front', password: 'vf-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-vb', name: '李建国', role: 'supervisor', password: 'vb-pw-1' });
  front = client(srv);
  boss = client(srv);
  assert.equal((await front.login('test-it-vf', 'vf-pw-1')).status, 200);
  assert.equal((await boss.login('test-it-vb', 'vb-pw-1')).status, 200);
});
after(async () => { await srv?.close(); });

test('AC-21、AC-22、AC-110、AC-114：主管作废；原因必填与 200 字；列表标签、计数与排序；按单号找到', async () => {
  const N = 'TVOD1';
  const a = await makeOrder(N);
  const b = await makeOrder(N);
  const closed = await makeOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10' });
  front.today = '2027-03-10';
  await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-03-10' });

  boss.today = '2027-05-20';
  for (const [reason, code] of [[undefined, 'required'], ['   ', 'required'], ['错'.repeat(201), 'too_long']]) {
    const r = await boss.post(`/api/v1/orders/${a}/void`, { reason });
    assert.deepEqual([r.status, r.body.error.fields[0].code], [422, code]);
  }
  assert.equal((await boss.get(`/api/v1/orders/${a}`)).body.order.voidInfo, null);
  const ok = await boss.post(`/api/v1/orders/${a}/void`, { reason: ` ${'错'.repeat(200)} ` });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.order.voidInfo, { on: '2027-05-20', byName: '李建国', reason: '错'.repeat(200) });
  boss.today = '2027-07-02';
  assert.equal((await boss.post(`/api/v1/orders/${b}/void`, { reason: '盆数登记错误' })).status, 200);

  front.today = '2027-07-05';
  const d = (await front.get(`/api/v1/orders/${b}`)).body;
  assert.deepEqual(d.order.status, { code: 'voided', label: '已作废', voidedOn: '2027-07-02', voidedByName: '李建国' });
  assert.deepEqual(d.order.voidInfo, { on: '2027-07-02', byName: '李建国', reason: '盆数登记错误' });
  assert.deepEqual(d.order.timeline.map((t) => t.state), ['inactive', 'inactive', 'inactive', 'inactive', 'inactive']);
  assert.deepEqual(
    [d.permissions.canCheckout, d.permissions.canRenew, d.permissions.canNote, d.permissions.canPause, d.permissions.canVoid, d.permissions.canMove, d.permissions.voidDeniedReason, d.permissions.actionsDeniedReason],
    [false, false, false, false, false, false, 'voided', 'voided'],
  );
  const all = (await front.get(`/api/v1/orders?nursery=${N}&sort=status`)).body;
  assert.deepEqual(all.counts, { all: 3, boarding: 0, awaiting_pickup: 0, custody: 0, pending_disposal: 0, closed: 1, voided: 2 });
  assert.deepEqual(all.items.map((i) => i.id), [closed, b, a]);
  assert.deepEqual((await front.get(`/api/v1/orders?nursery=${N}&status=voided&sort=status`)).body.items.map((i) => i.id), [b, a]);
  assert.deepEqual((await front.get(`/api/v1/orders?id=${a}`)).body.items.map((i) => i.status.code), ['voided']);
  const bad = await front.get('/api/v1/orders?status=VOIDX');
  assert.deepEqual([bad.status, bad.body.error.params], [400, [{ name: 'status', reason: 'not_allowed' }]]);
  assert.ok(!bad.text.includes('VOIDX'));
});

test('AC-23、AC-24：已结束、已续成新单不能作废（先判断续成新单）；前台不能作废', async () => {
  const N = 'TVOD2';
  const renewed = await makeOrder(N);
  front.today = '2027-06-10';
  const rn = await front.post(`/api/v1/orders/${renewed}/renewal`, { renewOn: '2027-06-10', newPickupDate: '2027-06-30' });
  const newId = rn.body.newOrder.id;
  boss.today = '2027-06-11';
  const det = (await boss.get(`/api/v1/orders/${renewed}`)).body.permissions;
  assert.deepEqual([det.canVoid, det.voidDeniedReason, det.voidRenewedTo], [false, 'renewed', newId]);
  const r1 = await boss.post(`/api/v1/orders/${renewed}/void`, { reason: '试试' });
  assert.deepEqual([r1.status, r1.body.error.code, r1.body.error.reason, r1.body.error.renewedTo, r1.body.error.message],
    [409, 'void_not_allowed', 'renewed', newId, `这张单已续成新单 ${newId}，不能作废。`]);
  const closed = await makeOrder(N);
  front.today = '2027-06-10';
  await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-10' });
  const r2 = await boss.post(`/api/v1/orders/${closed}/void`, { reason: '试试' });
  assert.deepEqual([r2.status, r2.body.error.reason, r2.body.error.message], [409, 'closed', '已出园结算的单子不能作废。']);
  const open = await makeOrder(N);
  front.today = '2027-06-11';
  assert.equal((await front.get(`/api/v1/orders/${open}`)).body.permissions.voidDeniedReason, 'role');
  const r3 = await front.post(`/api/v1/orders/${open}/void`, { reason: '试试' });
  assert.deepEqual([r3.status, r3.body.error.message], [403, '只有主管可以作废单子。']);
  assert.equal((await front.post(`/api/v1/orders/${closed}/void`, { reason: '试试' })).status, 409);
  for (const id of [renewed, closed, open]) assert.equal((await boss.get(`/api/v1/orders/${id}`)).body.order.voidInfo, null);
  assert.equal((await boss.request('POST', `/api/v1/orders/${open}/void`, { headers: { 'content-type': 'text/plain' } })).status, 415);
});

test('AC-26：作废后各写接口 409 order_voided；两个预览也是', async () => {
  const N = 'TVOD3';
  const id = await makeOrder(N);
  await makeOrder('TVOD4');
  boss.today = '2027-07-09';
  await boss.post(`/api/v1/orders/${id}/void`, { reason: '下错' });
  const calls = [
    () => boss.post(`/api/v1/orders/${id}/notices`, { date: '2027-07-09' }),
    () => boss.post(`/api/v1/orders/${id}/pauses`, { startsOn: '2027-07-10', returnsOn: '2027-07-11' }),
    () => boss.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' }),
    () => boss.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-01' }),
    () => boss.post(`/api/v1/orders/${id}/transfer`, {}),
    () => boss.post(`/api/v1/orders/${id}/void`, { reason: '再来' }),
    () => boss.post(`/api/v1/orders/${id}/move`, { toNursery: 'TVOD4' }),
    () => boss.get(`/api/v1/orders/${id}/checkout-preview`),
    () => boss.get(`/api/v1/orders/${id}/renewal-preview`),
  ];
  for (const call of calls) {
    const r = await call();
    assert.deepEqual([r.status, r.body.error.code], [409, 'order_voided']);
    assert.equal(r.body.error.message, '这张单子已作废，不能再办理任何业务。');
  }
  const o = (await boss.get(`/api/v1/orders/${id}`)).body.order;
  assert.deepEqual([o.nursery, o.notices.length, o.pauses.length, o.checkOut], [N, 0, 0, null]);
});

test('AC-27、AC-28、AC-30、AC-108、AC-109：转苗圃换号、停用、多次转、按曾用单号查到；停用号 404 / 409 带当前单号', async () => {
  const [A, B, C] = ['TMVA1', 'TMVB1', 'TMVC1'];
  await makeOrder(B, { orderedOn: '2027-01-01' });
  await makeOrder(C, { orderedOn: '2027-01-01' });
  await hook(srv, 'PUT', `/api/test/serials/${A}/2027`, { last: 4 });
  const id = await makeOrder(A, { orderedOn: '2027-03-01', checkIn: '2027-03-02', pickupDate: '2027-09-30' });
  assert.equal(id, `JY27${A}0005`);
  front.today = '2027-07-05';
  const d0 = (await front.get(`/api/v1/orders/${id}`)).body;
  assert.ok(d0.order.moveTargets.includes(B) && !d0.order.moveTargets.includes(A));
  assert.equal(d0.permissions.canMove, true);
  for (const [to, code] of [[undefined, 'required'], [A, 'same_nursery'], ['TNOPE9', 'not_allowed']]) {
    assert.equal((await front.post(`/api/v1/orders/${id}/move`, { toNursery: to })).body.error.fields[0].code, code);
  }
  assert.equal((await hook(srv, 'PUT', `/api/test/serials/${B}/2027`, { last: 12 })).status, 200);
  front.today = '2028-01-05';
  const mv = await front.post(`/api/v1/orders/${id}/move`, { toNursery: B });
  assert.deepEqual(mv.body, { order: { id: `JY27${B}0013`, nursery: B, formerId: id } });
  const nid = mv.body.order.id;
  const d = (await front.get(`/api/v1/orders/${nid}`)).body.order;
  assert.deepEqual([d.nursery, d.idSource, d.formerIds], [B, 'system', [{ id, movedOn: '2028-01-05' }]]);
  assert.deepEqual(d.moves, [{ seq: 1, on: '2028-01-05', byName: '王敏', fromNursery: A, toNursery: B, formerId: id, newId: nid }]);
  // 停用号：详情 404 带 currentId；写操作 409 number_retired
  const gone = await front.get(`/api/v1/orders/${id}`);
  assert.deepEqual([gone.status, gone.body.error.currentId], [404, nid]);
  const wr = await front.post(`/api/v1/orders/${id}/notices`, { date: '2028-01-05' });
  assert.deepEqual([wr.status, wr.body.error.code, wr.body.error.currentId], [409, 'number_retired', nid]);
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).body.error.code, 'number_retired');
  // 列表：按原单号找到；按苗圃筛选按当前苗圃归类
  const found = (await front.get(`/api/v1/orders?id=${id}`)).body.items;
  assert.deepEqual(found.map((i) => [i.id, i.foundBy]), [[nid, { formerId: id, movedOn: '2028-01-05', currentId: nid }]]);
  // 停用的号不再给
  assert.equal(await makeOrder(A, { orderedOn: '2027-08-01' }), `JY27${A}0006`);
  assert.ok((await front.get(`/api/v1/orders?nursery=${B}`)).body.items.some((i) => i.id === nid));
  assert.deepEqual((await front.get(`/api/v1/orders?nursery=${A}`)).body.items.map((i) => i.id), [`JY27${A}0006`]);
  // 再转到 C（流水已编到 0009）
  await hook(srv, 'PUT', `/api/test/serials/${C}/2027`, { last: 9 });
  const mv2 = await front.post(`/api/v1/orders/${nid}/move`, { toNursery: C });
  assert.equal(mv2.body.order.id, `JY27${C}0010`);
  for (const former of [id, nid]) {
    assert.deepEqual((await front.get(`/api/v1/orders?id=${former}`)).body.items.map((i) => i.id), [`JY27${C}0010`]);
  }
  assert.deepEqual((await front.get(`/api/v1/orders/JY27${C}0010`)).body.order.formerIds.map((f) => f.id), [id, nid]);
});

test('AC-29、AC-20、AC-113：旧单按原号查找、记通知、转苗圃不换号；旧单续寄得正式单号', async () => {
  const [H, Q] = ['THQL1', 'TQSL1'];
  await makeOrder(Q);
  const r = await hook(srv, 'POST', '/api/test/orders', { id: '20260942', nursery: H, orderedOn: '2026-09-01', checkIn: '2026-09-03', pickupDate: '2027-06-30', pots: [{ diameterCm: 25, dailyPrice: '4.00' }] });
  assert.equal(r.status, 201);
  front.today = '2027-07-05';
  assert.equal((await front.get('/api/v1/orders?id=20260942')).body.items[0].idSource, 'legacy');
  assert.equal((await front.post('/api/v1/orders/20260942/notices', { date: '2027-07-01' })).status, 201);
  const mv = await front.post('/api/v1/orders/20260942/move', { toNursery: Q });
  assert.deepEqual(mv.body, { order: { id: '20260942', nursery: Q, formerId: null } });
  const d = (await front.get('/api/v1/orders/20260942')).body.order;
  assert.deepEqual([d.nursery, d.formerIds, d.moves.length], [Q, [], 1]);
  const rn = await front.post('/api/v1/orders/20260942/renewal', { renewOn: '2027-07-05', newPickupDate: '2027-08-05' });
  assert.equal(rn.status, 201);
  assert.match(rn.body.newOrder.id, new RegExp(`^JY27${Q}\\d{4}$`));
  assert.equal((await front.get('/api/v1/orders/20260942')).body.order.renewedTo, rn.body.newOrder.id);
});

test('AC-31：待处置、已结束不能转苗圃；AC-111：续寄与转入流水编满 409，单子不变，下一年照常', async () => {
  const [M, T] = ['TMVS1', 'TMVT1'];
  await makeOrder(T);
  const pending = await makeOrder(M);
  for (const dd of ['2027-06-01', '2027-06-06']) { boss.today = dd; await boss.post(`/api/v1/orders/${pending}/notices`, { date: dd }); }
  boss.today = '2027-07-09';
  await boss.post(`/api/v1/orders/${pending}/transfer`, {});
  const r1 = await front.post(`/api/v1/orders/${pending}/move`, { toNursery: T });
  assert.deepEqual([r1.status, r1.body.error.code, r1.body.error.status], [409, 'move_not_allowed', 'pending_disposal']);
  front.today = '2027-07-09';
  assert.equal((await front.get(`/api/v1/orders/${pending}`)).body.permissions.moveDeniedReason, 'status');

  const sys = await makeOrder(M);
  await hook(srv, 'PUT', `/api/test/serials/${T}/2027`, { last: 9999 });
  const full = await front.post(`/api/v1/orders/${sys}/move`, { toNursery: T });
  assert.deepEqual([full.status, full.body.error.code, full.body.error.serial], [409, 'serial_exhausted', { nursery: T, year: 2027, lastId: `JY27${T}9999` }]);
  assert.equal((await front.get(`/api/v1/orders/${sys}`)).body.order.nursery, M);

  await hook(srv, 'PUT', `/api/test/serials/${M}/2027`, { last: 9999 });
  const rn = await front.post(`/api/v1/orders/${sys}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-01' });
  assert.deepEqual([rn.status, rn.body.error.code], [409, 'serial_exhausted']);
  assert.match(rn.body.error.message, /续寄没有办理/);
  const o = (await front.get(`/api/v1/orders/${sys}`)).body.order;
  assert.deepEqual([o.checkOut, o.status.code], [null, 'custody']);
  assert.equal((await front.get(`/api/v1/orders/${sys}/settlement`)).status, 404);
  front.today = '2028-01-03';
  const ok = await front.post(`/api/v1/orders/${sys}/renewal`, { renewOn: '2028-01-03', newPickupDate: '2028-02-01' });
  assert.equal(ok.body.newOrder.id, `JY28${M}0001`);
  // 造数入口的参数校验
  assert.equal((await hook(srv, 'PUT', '/api/test/serials/QS/2027', { last: 1 })).status, 422);
  assert.equal((await hook(srv, 'PUT', `/api/test/serials/${M}/0`, { last: 1 })).status, 422);
  assert.equal((await hook(srv, 'PUT', `/api/test/serials/${M}/2027`, { last: 10000 })).status, 422);
});

test('AC-19：没有改单号的接口', async () => {
  const id = await makeOrder('TNUM1');
  for (const method of ['PATCH', 'PUT', 'DELETE']) {
    assert.equal((await front.request(method, `/api/v1/orders/${id}`, { body: { id: 'JY27XX0001' } })).status, 405);
  }
  assert.equal((await front.post(`/api/v1/orders/${id}/id`, { id: 'JY27XX0001' })).status, 404);
  assert.equal((await front.get(`/api/v1/orders/${id}`)).body.order.id, id);
});

test('清理入口：先清原苗圃、先清转入苗圃都成功；续成的新单转进非测试苗圃时 409，什么都不删', async () => {
  const [A, B] = ['TCLA1', 'TCLB1'];
  await makeOrder(B);
  const orig = await makeOrder(A);
  front.today = '2027-06-10';
  const nid = (await front.post(`/api/v1/orders/${orig}/renewal`, { renewOn: '2027-06-10', newPickupDate: '2027-07-01' })).body.newOrder.id;
  const moved = (await front.post(`/api/v1/orders/${nid}/move`, { toNursery: B })).body.order.id;
  const del = await hook(srv, 'DELETE', `/api/test/nurseries/${A}`);
  assert.deepEqual(del, { status: 200, body: { deletedOrders: 2 } });
  assert.equal((await front.get(`/api/v1/orders/${moved}`)).status, 404);
  assert.equal((await hook(srv, 'DELETE', `/api/test/nurseries/${B}`)).status, 200);

  const [C, D] = ['TCLC1', 'TCLD1'];
  await makeOrder(D);
  const o2 = await makeOrder(C);
  const n2 = (await front.post(`/api/v1/orders/${o2}/renewal`, { renewOn: '2027-06-10', newPickupDate: '2027-07-01' })).body.newOrder.id;
  const m2 = (await front.post(`/api/v1/orders/${n2}/move`, { toNursery: D })).body.order.id;
  assert.equal((await hook(srv, 'DELETE', `/api/test/nurseries/${D}`)).status, 200);
  assert.equal((await front.get(`/api/v1/orders/${m2}`)).status, 404);
  assert.equal((await front.get(`/api/v1/orders/${o2}`)).status, 200);
  assert.equal((await hook(srv, 'DELETE', `/api/test/nurseries/${C}`)).status, 200);

  // 非测试苗圃：直接在临时库里建（造数入口建不出），再把续成的新单转过去
  const E = 'TCLE1';
  await srv.db.pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date) VALUES ('REAL-1', 'RL', '2027-01-01', '2027-01-01', '2027-02-01')`);
  const o3 = await makeOrder(E);
  const n3 = (await front.post(`/api/v1/orders/${o3}/renewal`, { renewOn: '2027-06-10', newPickupDate: '2027-07-01' })).body.newOrder.id;
  const m3 = (await front.post(`/api/v1/orders/${n3}/move`, { toNursery: 'RL' })).body.order.id;
  const blocked = await hook(srv, 'DELETE', `/api/test/nurseries/${E}`);
  assert.deepEqual(blocked.body.error.blockedCount, 1);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'cleanup_blocked');
  assert.equal((await front.get(`/api/v1/orders/${o3}`)).status, 200);
  assert.equal((await front.get(`/api/v1/orders/${m3}`)).status, 200);
});
