import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;
const N = 'TAPI1';
let seq = 0;
const nextId = () => `JY27TA${String(++seq).padStart(4, '0')}`;

async function makeOrder(over = {}) {
  const id = over.id ?? nextId();
  const r = await hook(srv, 'POST', '/api/test/orders', {
    id, nursery: N, orderedOn: '2027-05-18', checkIn: '2027-05-20', pickupDate: '2027-06-01',
    pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return id;
}

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-front', name: '王敏', role: 'front', password: 'front-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-boss', name: '李建国', role: 'supervisor', password: 'boss-pw-1' });
  front = client(srv);
  boss = client(srv);
  assert.equal((await front.login('test-it-front', 'front-pw-1')).status, 200);
  assert.equal((await boss.login('test-it-boss', 'boss-pw-1')).status, 200);
});
after(async () => { await srv?.close(); });

test('AC1：出园预览与确认一致，结算页原样返回', async () => {
  const id = await makeOrder({ checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [{ diameterCm: 40, dailyPrice: 6.35 }, { diameterCm: 25, dailyPrice: 3.15 }] });
  front.today = '2027-03-10';
  const preview = await front.get(`/api/v1/orders/${id}/checkout-preview`);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.settlement.total, '88.7');
  assert.equal(preview.body.settlement.potsSum, '88.725');
  const done = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-03-10' });
  assert.equal(done.status, 201);
  const saved = await front.get(`/api/v1/orders/${id}/settlement`);
  assert.deepEqual(saved.body.settlement, done.body.settlement);
  assert.deepEqual({ ...preview.body.settlement, kind: 'checkout' }, done.body.settlement);
  const detail = await front.get(`/api/v1/orders/${id}`);
  assert.equal(detail.body.order.status.code, 'closed');
  assert.deepEqual(detail.body.order.settlementSummary, { careDays: 7, minimumFillDays: 0, surchargeDays: 0, total: '88.7' });
  // 计划 8.4：permissions 加上本次新增的字段
  assert.deepEqual(detail.body.permissions, {
    canCheckout: false, canRenew: false, canNote: false, canTransfer: false, transferDeniedReason: 'status',
    canPause: false, pauseDeniedReason: 'status', canVoid: false, voidDeniedReason: 'closed',
    canMove: false, moveDeniedReason: 'status', actionsDeniedReason: 'closed',
  });
});

test('AC4：同一会话依次切换业务日期，状态变化且不被退出登录', async () => {
  const id = await makeOrder();
  const seen = [];
  for (const day of ['2027-05-31', '2027-06-01', '2027-06-08', '2027-06-09', '2028-07-01']) {
    front.today = day;
    const r = await front.get(`/api/v1/orders/${id}`);
    assert.equal(r.status, 200);
    seen.push(r.body.order.status.code);
  }
  // 003 计划 8.4：新口径下第 6 个养护日（06-07）起代管，06-08 已是代管
  assert.deepEqual(seen, ['boarding', 'awaiting_pickup', 'custody', 'custody', 'custody']);
  front.today = '2027-06-09';
  const r = await front.get(`/api/v1/orders/${id}`);
  assert.deepEqual(r.body.order.timeline.slice(0, 3).map((t) => t.since), ['2027-05-20', '2027-06-01', '2027-06-07']);
});

test('AC5、AC-110、AC-111：状态筛选只列且列全；计数；分页；苗圃与单号', async () => {
  const L = 'TLST1';
  const mk = (over) => makeOrder({ nursery: L, ...over });
  // 今天 2027-07-09：在养、待取、代管、待处置、已结束各若干
  const boarding = await mk({ checkIn: '2027-07-01', pickupDate: '2027-07-20' });
  const awaiting = await mk({ checkIn: '2027-06-20', pickupDate: '2027-07-05' });
  const custodyA = await mk({ checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const custodyB = await mk({ checkIn: '2027-06-10', pickupDate: '2027-06-20' });
  const pending = await mk({ checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const closed = await mk({ checkIn: '2027-06-01', pickupDate: '2027-06-10' });
  for (const d of ['2027-06-01', '2027-06-06']) {
    boss.today = d;
    assert.equal((await boss.post(`/api/v1/orders/${pending}/notices`, { date: d })).status, 201);
  }
  boss.today = '2027-07-09';
  assert.equal((await boss.post(`/api/v1/orders/${pending}/transfer`, {})).status, 200);
  front.today = '2027-07-09';
  assert.equal((await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-07-08' })).status, 201);

  const list = async (q) => (await front.get(`/api/v1/orders?nursery=${L}${q}`)).body;
  const custody = await list('&status=custody');
  assert.deepEqual(custody.items.map((i) => i.id).sort(), [custodyA, custodyB].sort());
  assert.deepEqual((await list('&status=pending_disposal')).items.map((i) => i.id), [pending]);
  const all = await list('&sort=status');
  assert.deepEqual(all.counts, { all: 6, boarding: 1, awaiting_pickup: 1, custody: 2, pending_disposal: 1, closed: 1, voided: 0 });
  assert.deepEqual(all.items.map((i) => i.id), [pending, custodyA, custodyB, awaiting, boarding, closed]);
  assert.equal(all.items.find((i) => i.id === pending).status.transferredOn, '2027-07-09');
  assert.equal(all.items.find((i) => i.id === pending).noticeCount, 2);
  assert.equal(all.items.find((i) => i.id === pending).lastNoticeDate, '2027-06-06');
  // 计数不随状态条件变化
  assert.deepEqual(custody.counts, all.counts);
  // 单号查找
  assert.deepEqual((await front.get(`/api/v1/orders?id=${boarding}`)).body.items.map((i) => i.id), [boarding]);
  assert.equal((await front.get('/api/v1/orders?id=JY27NOPE9999')).body.total, 0);

  // 27 条分两页
  const P = 'TPAG1';
  for (let i = 0; i < 27; i += 1) await makeOrder({ nursery: P, checkIn: '2027-07-01', pickupDate: '2027-08-01' });
  const p1 = (await front.get(`/api/v1/orders?nursery=${P}`)).body;
  assert.deepEqual([p1.total, p1.totalPages, p1.from, p1.to, p1.items.length], [27, 2, 1, 20, 20]);
  const p2 = (await front.get(`/api/v1/orders?nursery=${P}&page=2`)).body;
  assert.equal(p2.items.length, 7);
  const p3 = await front.get(`/api/v1/orders?nursery=${P}&page=3`);
  assert.equal(p3.status, 400);
  assert.deepEqual(p3.body.error.params, [{ name: 'page', reason: 'out_of_range', totalPages: 2 }]);
});

test('AC-112：四个带查询参数的接口，400 且指明参数名、不含原值', async () => {
  const id = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-06-20' });
  front.today = '2027-07-09';
  const cases = [
    ['/api/v1/orders?status=ZZVALUE', 'status', 'not_allowed', 'ZZVALUE'],
    ['/api/v1/orders?nursery=ZZQQ', 'nursery', 'not_found', 'ZZQQ'],
    ['/api/v1/orders?id=', 'id', 'empty', null],
    ['/api/v1/orders?page=0', 'page', 'out_of_range', null],
    ['/api/v1/orders?status=all&status=custody', 'status', 'duplicated', null],
    ['/api/v1/orders?utm_source=SPAMVAL', 'utm_source', 'unknown', 'SPAMVAL'],
    [`/api/v1/orders/${id}?x=QQVAL`, 'x', 'unknown', 'QQVAL'],
    [`/api/v1/orders/${id}/checkout-preview?checkOut=2027-06-09`, 'checkOut', 'before_check_in', '2027-06-09'],
    [`/api/v1/orders/${id}/checkout-preview?checkOut=2027-07-10`, 'checkOut', 'after_today', '2027-07-10'],
    [`/api/v1/orders/${id}/checkout-preview?checkOut=WRONGDATE`, 'checkOut', 'invalid_date', 'WRONGDATE'],
    [`/api/v1/orders/${id}/checkout-preview?foo=BARVAL`, 'foo', 'unknown', 'BARVAL'],
    [`/api/v1/orders/${id}/renewal-preview?renewOn=2027-06-01`, 'renewOn', 'before_check_in', '2027-06-01'],
    [`/api/v1/orders/${id}/renewal-preview?renewOn=`, 'renewOn', 'empty', null],
  ];
  for (const [path, name, reason, raw] of cases) {
    const r = await front.get(path);
    assert.equal(r.status, 400, path);
    assert.equal(r.body.error.code, 'invalid_query');
    assert.deepEqual(r.body.error.params[0], { name, reason }, path);
    if (raw) assert.ok(!r.text.includes(raw), `${path} 回显了原值`);
  }
  const pv = await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-06-09`);
  assert.deepEqual(pv.body.error.context, { checkIn: '2027-06-10', today: '2027-07-09' });
});

test('AC-103：确认出园 422 的字段消息为规格原文；同日进出按保底', async () => {
  const id = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-06-20' });
  front.today = '2027-07-09';
  const r = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-09' });
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.fields, [{ name: 'checkOut', code: 'before_check_in', message: '出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。' }]);
  const late = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-10' });
  assert.equal(late.body.error.fields[0].code, 'after_today');
  assert.equal((await front.get(`/api/v1/orders/${id}`)).body.order.checkOut, null);
  const ok = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-10' });
  assert.equal(ok.body.settlement.minimumFillDays, 3);
});

test('AC6：四种状态都能出园；重复确认 409 且结算不变；待处置不回退', async () => {
  front.today = '2027-07-09';
  const ids = [
    await makeOrder({ checkIn: '2027-07-01', pickupDate: '2027-07-20' }),
    await makeOrder({ checkIn: '2027-06-20', pickupDate: '2027-07-05' }),
    await makeOrder(),
  ];
  const pending = await makeOrder();
  for (const d of ['2027-06-01', '2027-06-07']) {
    boss.today = d;
    await boss.post(`/api/v1/orders/${pending}/notices`, { date: d });
  }
  boss.today = '2027-07-09';
  await boss.post(`/api/v1/orders/${pending}/transfer`, {});
  boss.today = '2027-07-20';
  assert.equal((await boss.get(`/api/v1/orders/${pending}`)).body.order.status.code, 'pending_disposal');
  ids.push(pending);
  for (const id of ids) {
    const before = (await front.get(`/api/v1/orders/${id}`)).body.order.status.code;
    assert.notEqual(before, 'closed');
    const r = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' });
    assert.equal(r.status, 201, id);
    assert.equal((await front.get(`/api/v1/orders/${id}`)).body.order.status.code, 'closed');
    const again = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'order_closed');
    assert.deepEqual((await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement, r.body.settlement);
  }
});

test('AC8：转待处置后出园，明细分代管加价与待处置加价', async () => {
  const id = await makeOrder();
  for (const d of ['2027-06-01', '2027-06-06']) {
    boss.today = d;
    await boss.post(`/api/v1/orders/${id}/notices`, { date: d });
  }
  boss.today = '2027-07-09';
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).status, 200);
  boss.today = '2027-07-10';
  const r = await boss.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-10' });
  // 003 计划 8.4：新口径 06-07 起代管加价
  assert.deepEqual(r.body.settlement.ranges.map((x) => [x.type, x.days]), [['normal', 17], ['custody_surcharge', 32], ['disposal_surcharge', 2]]);
  assert.equal(r.body.settlement.total, '340.0');
});

test('AC9、AC-105、AC-106：通知记录、记录人、错误、不能删改、已结束不能记', async () => {
  const id = await makeOrder({ checkIn: '2027-06-25', pickupDate: '2027-07-05' });
  front.today = '2027-07-09';
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-07-05', recordedByName: '冒名' })).status, 201);
  const dup = await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-07-05' });
  assert.equal(dup.status, 422);
  assert.equal(dup.body.error.fields[0].message, '2027-07-05 已经记录过一次通知，同一天不能重复记录。');
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-07-10' })).body.error.fields[0].code, 'after_today');
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-06-24' })).body.error.fields[0].code, 'before_check_in');
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-06-26' })).status, 201);
  const d = (await front.get(`/api/v1/orders/${id}`)).body.order.notices;
  assert.deepEqual(d, [
    { date: '2027-06-26', counted: false, recordedByName: '王敏' },
    { date: '2027-07-05', counted: true, recordedByName: '王敏' },
  ]);
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    assert.equal((await front.request(method, `/api/v1/orders/${id}/notices/2027-07-05`, { body: { date: '2027-07-06' } })).status, 405);
    assert.equal((await front.request(method, `/api/v1/orders/${id}/notices`, { body: {} })).status, 405);
  }
  assert.equal((await front.get(`/api/v1/orders/${id}`)).body.order.notices.length, 2);
  await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' });
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-07-08' })).status, 409);
});

test('AC10–AC12、AC-107：转待处置的权限、状态、条件', async () => {
  const id = await makeOrder();
  for (const d of ['2027-06-01', '2027-06-06']) {
    front.today = d;
    await front.post(`/api/v1/orders/${id}/notices`, { date: d });
  }
  // 前台：403，状态不变
  front.today = '2027-07-09';
  const denied = await front.post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error.message, '只有主管可以转待处置。');
  const fd = (await front.get(`/api/v1/orders/${id}`)).body;
  assert.equal(fd.order.status.code, 'custody');
  assert.equal(fd.permissions.canTransfer, false);
  assert.equal(fd.permissions.transferDeniedReason, 'role');
  assert.equal(fd.order.status.transferable, true);
  // 主管 7/6：条件一不满足（003 计划 8.4：新口径最早 7/7 可转）
  boss.today = '2027-07-06';
  const blocked = await boss.post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'transfer_conditions_unmet');
  assert.deepEqual(blocked.body.error.transfer.items[0], { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-07-07' });
  assert.equal((await boss.get(`/api/v1/orders/${id}`)).body.order.status.code, 'custody');
  // 待取的单子：409，状态不变
  const awaiting = await makeOrder({ checkIn: '2027-06-20', pickupDate: '2027-07-05' });
  boss.today = '2027-07-07';
  const nic = await boss.post(`/api/v1/orders/${awaiting}/transfer`, {});
  assert.equal(nic.status, 409);
  assert.equal(nic.body.error.code, 'not_in_custody');
  // 主管 7/7：成功
  const ok = await boss.post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.order.transferInfo, { on: '2027-07-07', byName: '李建国' });
  const detail = (await boss.get(`/api/v1/orders/${id}`)).body.order;
  assert.equal(detail.status.code, 'pending_disposal');
  assert.equal(detail.timeline[3].since, '2027-07-07');
  // 已是待处置，再转 409
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).status, 409);
  // 单号不存在 404
  assert.equal((await boss.post('/api/v1/orders/JY27NOPE0000/transfer', {})).status, 404);
});

test('AC13–AC15：续寄事务；四种状态都能续寄；已结束 409', async () => {
  const id = await makeOrder();
  front.today = '2027-06-10';
  const pv = await front.get(`/api/v1/orders/${id}/renewal-preview`);
  assert.equal(pv.body.settlement.total, '100.0'); // 003 计划 8.4：新口径 06-07 起代管加价 4 天
  assert.deepEqual(pv.body.newOrderDefaults, {
    nursery: N, orderedOn: '2027-06-10', checkIn: '2027-06-10', pots: [{ seq: 1, diameterCm: '25', dailyPrice: '4.00', isLarge: false }],
    numberRule: { nursery: N, year: 2027 },
  });
  // 计划 8.4：续寄不再填新单号，新单由系统给号
  const r = await front.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-06-10', newPickupDate: '2027-06-30' });
  assert.equal(r.status, 201);
  assert.equal(r.body.settlement.kind, 'renewal');
  assert.equal(r.body.settlement.total, '100.0');
  const newId = r.body.newOrder.id;
  assert.match(newId, new RegExp(`^JY27${N}\\d{4}$`));
  const orig = (await front.get(`/api/v1/orders/${id}`)).body.order;
  assert.deepEqual([orig.status.code, orig.renewedTo], ['closed', newId]);
  front.today = '2027-06-11';
  const neu = (await front.get(`/api/v1/orders/${newId}`)).body.order;
  assert.deepEqual([neu.status.code, neu.renewedFrom, neu.orderedOn, neu.checkIn, neu.pickupDate], ['boarding', id, '2027-06-10', '2027-06-10', '2027-06-30']);
  assert.equal((await front.get(`/api/v1/orders/${newId}/checkout-preview?checkOut=2027-06-11`)).body.settlement.total, '12.0');
  front.today = '2027-07-09';
  assert.equal((await front.get(`/api/v1/orders/${newId}/checkout-preview`)).body.settlement.total, '132.0'); // 新单 07-06 起代管加价 4 天
  // 已结束不能续寄
  const closedAgain = await front.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-01' });
  assert.equal(closedAgain.status, 409);

  // AC15：在养、待取、代管、待处置各续寄一次
  const states = {
    boarding: await makeOrder({ checkIn: '2027-07-01', pickupDate: '2027-07-20' }),
    awaiting_pickup: await makeOrder({ checkIn: '2027-06-20', pickupDate: '2027-07-05' }),
    custody: await makeOrder(),
    pending_disposal: await makeOrder(),
  };
  for (const d of ['2027-06-01', '2027-06-06']) {
    boss.today = d;
    await boss.post(`/api/v1/orders/${states.pending_disposal}/notices`, { date: d });
  }
  boss.today = '2027-07-09';
  assert.equal((await boss.post(`/api/v1/orders/${states.pending_disposal}/transfer`, {})).status, 200);
  for (const [code, oid] of Object.entries(states)) {
    assert.equal((await front.get(`/api/v1/orders/${oid}`)).body.order.status.code, code);
    const rr = await front.post(`/api/v1/orders/${oid}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-09' });
    assert.equal(rr.status, 201, code);
    const nid = rr.body.newOrder.id;
    const o = (await front.get(`/api/v1/orders/${oid}`)).body.order;
    assert.equal(o.status.code, 'closed');
    assert.equal(o.renewedTo, nid);
    assert.equal((await front.get(`/api/v1/orders/${oid}/settlement`)).body.settlement.kind, 'renewal');
    const n = (await front.get(`/api/v1/orders/${nid}`)).body.order;
    assert.deepEqual([n.status.code, n.renewedFrom], ['boarding', oid]);
  }
});

test('AC-108：续寄填错两件都不生效；并发续寄得到不同的号（计划 8.4 修改）', async () => {
  const id = await makeOrder();
  front.today = '2027-07-09';
  const r = await front.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-09', newOrderId: 'JY27XX0001', newPickupDate: '2027-07-09' });
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.fields.map((f) => f.message), [
    '新寄养单号由系统给出，不能填写。', '新约定取回日必须晚于续寄日 2027-07-09。',
  ]);
  assert.equal((await front.get(`/api/v1/orders/${id}`)).body.order.status.code, 'custody');
  // 两张单同时续寄：都成功，新单号不同
  const other = await makeOrder();
  const results = await Promise.all([id, other].map((oid) => front.post(`/api/v1/orders/${oid}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-01' })));
  assert.deepEqual(results.map((x) => x.status), [201, 201]);
  assert.notEqual(results[0].body.newOrder.id, results[1].body.newOrder.id);
  const statuses = await Promise.all([id, other].map(async (oid) => (await front.get(`/api/v1/orders/${oid}`)).body.order.status.code));
  assert.deepEqual(statuses, ['closed', 'closed']);
});

test('写操作只接受 application/json；请求体过大 413', async () => {
  const id = await makeOrder();
  const r = await front.request('POST', `/api/v1/orders/${id}/checkout`, { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(r.status, 415);
  const big = await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-06-01', pad: 'x'.repeat(70_000) });
  assert.equal(big.status, 413);
});
