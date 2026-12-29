// 两版口径经接口（003 计划 8.2 集成测试表）。进程内启动服务，真实 dev 库临时模式，测试时钟 X-Test-Now。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;
const N = 'TRUL1';

async function makeOrder(over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery: N, orderedOn: '2027-05-18', checkIn: '2027-05-20', pickupDate: '2027-06-01',
    pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

const at = async (c, today, path) => { c.today = today; return c.get(path); };
const detailOn = async (id, today) => (await at(front, today, `/api/v1/orders/${id}`)).body.order;
const custodyItem = (transfer) => transfer.items.find((i) => i.key === 'custody_days');

const V1 = { version: 1, name: '老口径（第 1 版）', shortName: '第 1 版', effectiveFrom: '2027-03-01', largePotCm: 40, custodyFromDay: 8 };
const V2 = { version: 2, name: '新口径（第 2 版，2027 年 3 月 1 日起）', shortName: '第 2 版', effectiveFrom: '2027-03-01', largePotCm: 35, custodyFromDay: 6 };

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-rf', name: '王敏', role: 'front', password: 'rf-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-rb', name: '李建国', role: 'supervisor', password: 'rb-pw-1' });
  front = client(srv);
  boss = client(srv);
  assert.equal((await front.login('test-it-rf', 'rf-pw-1')).status, 200);
  assert.equal((await boss.login('test-it-rb', 'rb-pw-1')).status, 200);
});
after(async () => { await srv?.close(); });

test('AC1、AC2、AC9：出园日 2027-03-10 预览与确认按新口径，带 rules；库中 detail 不含 rules', async () => {
  const id = await makeOrder({ orderedOn: '2027-03-01', checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [{ diameterCm: 35, dailyPrice: '4.00' }, { diameterCm: 34.9, dailyPrice: '4.00' }] });
  front.today = '2027-03-10';
  const pv = (await front.get(`/api/v1/orders/${id}/checkout-preview`)).body.settlement;
  assert.deepEqual(pv.pots.map((p) => [p.diameterCm, p.multiplier, p.amount]), [['35', '1.5', '42.00'], ['34.9', '1', '28.00']]);
  assert.deepEqual(pv.rules, { ...V2, custodyStart: '2027-03-16' });
  const done = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-03-10' });
  assert.equal(done.status, 201);
  assert.deepEqual(done.body.settlement.rules, pv.rules);
  const { rows } = await srv.db.pool.query('SELECT detail FROM settlements WHERE order_id = $1', [id]);
  assert.equal('rules' in rows[0].detail, false);
  const saved = (await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement;
  assert.deepEqual(saved, done.body.settlement);

  const ab = await makeOrder({ orderedOn: '2027-03-01', checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [{ diameterCm: 40, dailyPrice: '6.35' }, { diameterCm: 25, dailyPrice: '3.15' }] });
  const s = (await front.get(`/api/v1/orders/${ab}/checkout-preview?checkOut=2027-03-10`)).body.settlement;
  assert.deepEqual([s.potsSum, s.total, s.rules.version], ['88.725', '88.7', 2]);
});

test('AC6：跨 3 月 1 日的单子整张按新口径：20 天，代管加价 02-26～03-02，50.0', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-02-20', pots: [{ diameterCm: 30, dailyPrice: '2.00' }] });
  front.today = '2027-03-02';
  const s = (await front.get(`/api/v1/orders/${id}/checkout-preview`)).body.settlement;
  assert.equal(s.careDays, 20);
  assert.deepEqual(s.ranges.map((r) => [r.type, r.from, r.to, r.days]), [['normal', '2027-02-11', '2027-02-25', 15], ['custody_surcharge', '2027-02-26', '2027-03-02', 5]]);
  assert.equal(s.total, '50.0');
  assert.deepEqual(s.rules, { ...V2, custodyStart: '2027-02-26' });
});

test('AC3、AC-103、IMP-2：上一版代码保存的结算原样返回，按出园日标为第 1 版；详情 38 厘米不是大盆', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-15', checkIn: '2027-02-15', pickupDate: '2027-02-20', pots: [{ diameterCm: 38, dailyPrice: '4.00' }, { diameterCm: 25, dailyPrice: '3.15' }] });
  // 上一版 settle() 对这张单（出园日 2027-02-25）的输出，逐字取自改动前的代码
  const legacy = JSON.parse('{"orderId":"ORDER-ID","kind":"checkout","checkIn":"2027-02-15","pickupDate":"2027-02-20","checkOut":"2027-02-25","careDays":10,"minimumFillDays":0,"surchargeDays":0,"pots":[{"seq":1,"diameterCm":"38","dailyPrice":"4.00","multiplier":"1","isLarge":false,"normal":{"days":10,"unitPrice":"4.00"},"custodySurcharge":{"days":0,"unitPrice":"8.00"},"disposalSurcharge":{"days":0,"unitPrice":"8.00"},"minimumFill":{"days":0,"unitPrice":"4.00"},"amount":"40.00"},{"seq":2,"diameterCm":"25","dailyPrice":"3.15","multiplier":"1","isLarge":false,"normal":{"days":10,"unitPrice":"3.15"},"custodySurcharge":{"days":0,"unitPrice":"6.30"},"disposalSurcharge":{"days":0,"unitPrice":"6.30"},"minimumFill":{"days":0,"unitPrice":"3.15"},"amount":"31.50"}],"potsSum":"71.50","total":"71.5","ranges":[{"from":"2027-02-16","to":"2027-02-25","days":10,"type":"normal"}],"daily":[{"date":"2027-02-16","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-17","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-18","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-19","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-20","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-21","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-22","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-23","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-24","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]},{"date":"2027-02-25","fillIndex":null,"type":"normal","amounts":["4.00","3.15"]}]}');
  legacy.orderId = id;
  await srv.db.pool.query('UPDATE orders SET check_out = $2 WHERE id = $1', [id, '2027-02-25']);
  await srv.db.pool.query(
    `INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail, settled_at, settled_by_login, settled_by_name)
     VALUES ($1, 'checkout', '2027-02-25', 10, 0, 0, '71.50', '71.5', $2, now(), 'test-it-rf', '王敏')`,
    [id, JSON.stringify(legacy)],
  );
  front.today = '2027-03-10';
  const { rules, ...rest } = (await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement;
  assert.deepEqual(rest, legacy);
  assert.deepEqual(rules, { ...V1, custodyStart: '2027-02-28' });
  const o = await detailOn(id, '2027-03-10');
  assert.deepEqual(o.rules, { ...V1, basis: 'checkOut', custodyStart: '2027-02-28' });
  assert.deepEqual(o.pots.map((p) => [p.diameterCm, p.isLarge]), [['38', false], ['25', false]]);
  assert.equal(o.custodyStartChange, null);
  assert.equal(o.settlementSummary.total, '71.5');
});

test('AC4、AC-102：新口径 06-06 待取、06-07 代管；列表 rules、筛选与计数一致', async () => {
  const L = 'TRUL4';
  const id = await makeOrder({ nursery: L });
  const list = async (today, q = '') => (await at(front, today, `/api/v1/orders?nursery=${L}${q}`)).body;
  const d6 = await list('2027-06-06');
  assert.deepEqual(d6.rules, V2);
  assert.equal(d6.items[0].status.code, 'awaiting_pickup');
  assert.equal(d6.items[0].status.daysToCustody, 1);
  assert.deepEqual([d6.counts.awaiting_pickup, d6.counts.custody], [1, 0]);
  assert.deepEqual((await list('2027-06-06', '&status=awaiting_pickup')).items.map((i) => i.id), [id]);
  assert.deepEqual((await list('2027-06-06', '&status=custody')).items, []);
  const d7 = await list('2027-06-07');
  assert.deepEqual([d7.items[0].status.code, d7.items[0].status.custodyDay, d7.counts.custody, d7.counts.awaiting_pickup], ['custody', 1, 1, 0]);
  assert.deepEqual((await list('2027-06-07', '&status=custody')).items.map((i) => i.id), [id]);
  const o = await detailOn(id, '2027-06-06');
  assert.deepEqual(o.timeline[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-06-07' });
  assert.deepEqual(o.rules, { ...V2, basis: 'today', custodyStart: '2027-06-07' });
  assert.deepEqual((await list('2027-02-28')).rules, V1);
});

test('AC5：06-03～06-05 暂停，06-09 待取（顺延 3 天），06-10 代管', async () => {
  const id = await makeOrder();
  front.today = '2027-06-02';
  assert.equal((await front.post(`/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-03', returnsOn: '2027-06-05' })).status, 201);
  const o9 = await detailOn(id, '2027-06-09');
  assert.deepEqual(o9.status, { code: 'awaiting_pickup', label: '待取', overdueDays: 8, postponedDays: 3, daysToCustody: 1 });
  assert.deepEqual(o9.timeline[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-06-10', postponedDays: 3 });
  assert.equal((await detailOn(id, '2027-06-10')).status.code, 'custody');
});

test('AC-101：约定取回日 02-22，02-28 待取，03-01 直接代管第 2 个；筛选与计数随之变化', async () => {
  const L = 'TRUL5';
  const id = await makeOrder({ nursery: L, orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-22' });
  const list = async (today, q = '') => (await at(front, today, `/api/v1/orders?nursery=${L}${q}`)).body;
  const a = await list('2027-02-28');
  assert.deepEqual([a.counts.awaiting_pickup, a.counts.custody], [1, 0]);
  assert.equal((await detailOn(id, '2027-02-28')).timeline[2].expectedOn, '2027-03-02');
  const b = await list('2027-03-01');
  assert.deepEqual([b.counts.awaiting_pickup, b.counts.custody], [0, 1]);
  assert.deepEqual((await list('2027-03-01', '&status=custody')).items.map((i) => i.id), [id]);
  assert.deepEqual((await list('2027-03-01', '&status=awaiting_pickup')).items, []);
  const o = await detailOn(id, '2027-03-01');
  assert.equal(o.status.custodyDay, 2);
  assert.deepEqual(o.custodyStartChange, { current: '2027-02-28', previous: '2027-03-02' });
});

test('AC7：主管 07-06 转待处置被拒（最早 07-07），单子保持代管；07-07 成功', async () => {
  const id = await makeOrder();
  for (const d of ['2027-06-01', '2027-06-06']) { boss.today = d; await boss.post(`/api/v1/orders/${id}/notices`, { date: d }); }
  boss.today = '2027-07-06';
  const r = await boss.post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'transfer_conditions_unmet');
  assert.deepEqual(custodyItem(r.body.error.transfer), { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-07-07' });
  const o = (await boss.get(`/api/v1/orders/${id}`)).body.order;
  assert.equal(o.status.code, 'custody');
  assert.equal(custodyItem(o.transfer).earliestOn, '2027-07-07');
  boss.today = '2027-07-07';
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).status, 200);
});

test('AC8、AC-107：续寄按续寄日选口径；新单日后按自己的出园日', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-20', pots: [{ diameterCm: 36, dailyPrice: '4.00' }] });
  front.today = '2027-03-05';
  const pv = (await front.get(`/api/v1/orders/${id}/renewal-preview`)).body.settlement;
  assert.deepEqual([pv.pots[0].multiplier, pv.rules.version, pv.rules.custodyStart], ['1.5', 2, '2027-02-26']);
  const rn = await front.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-03-05', newPickupDate: '2027-03-08' });
  assert.equal(rn.status, 201);
  assert.deepEqual([rn.body.settlement.kind, rn.body.settlement.rules.version], ['renewal', 2]);
  assert.equal((await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement.rules.version, 2);
  assert.equal((await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement.pots[0].multiplier, '1.5');

  const old = await makeOrder({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-10', pots: [{ diameterCm: 36, dailyPrice: '4.00' }] });
  front.today = '2027-02-25';
  const r2 = await front.post(`/api/v1/orders/${old}/renewal`, { renewOn: '2027-02-25', newPickupDate: '2027-03-05' });
  assert.equal(r2.status, 201);
  assert.deepEqual([r2.body.settlement.rules.version, r2.body.settlement.pots[0].multiplier], [1, '1']);
  front.today = '2027-03-10';
  const neu = await front.post(`/api/v1/orders/${r2.body.newOrder.id}/checkout`, { checkOut: '2027-03-10' });
  assert.deepEqual([neu.body.settlement.rules.version, neu.body.settlement.pots[0].multiplier], [2, '1.5']);
  assert.equal((await front.get(`/api/v1/orders/${old}/settlement`)).body.settlement.rules.version, 1);
});

test('AC10、AC-108：预览只能按出园日得出版本；不能借查询参数改版本', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-15', pots: [{ diameterCm: 36, dailyPrice: '4.00' }] });
  front.today = '2027-03-02';
  assert.equal((await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-02-28`)).body.settlement.rules.version, 1);
  assert.equal((await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-03-01`)).body.settlement.rules.version, 2);
  for (const q of ['rules=1', 'version=1']) {
    for (const path of [`/api/v1/orders/${id}/checkout-preview?checkOut=2027-03-01&${q}`, `/api/v1/orders/${id}/renewal-preview?renewOn=2027-03-01&${q}`]) {
      const r = await front.get(path);
      assert.equal(r.status, 400, path);
      assert.equal(r.body.error.code, 'invalid_query');
      assert.deepEqual(r.body.error.params, [{ name: q.split('=')[0], reason: 'unknown' }]);
    }
  }
});

test('AC11：03-02 补登出园日 02-28 按老口径确认；同单 03-01 的预览按新口径', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-15', pots: [{ diameterCm: 36, dailyPrice: '4.00' }] });
  front.today = '2027-03-02';
  const pv = (await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-03-01`)).body.settlement;
  assert.deepEqual([pv.pots[0].multiplier, pv.rules.version], ['1.5', 2]);
  const done = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-02-28' });
  assert.equal(done.status, 201);
  const s = done.body.settlement;
  assert.deepEqual([s.pots[0].multiplier, s.rules.version, s.rules.custodyFromDay, s.rules.custodyStart], ['1', 1, 8, '2027-02-23']);
  assert.deepEqual(s.ranges.at(-1), { from: '2027-02-23', to: '2027-02-28', days: 6, type: 'custody_surcharge' });
});

test('AC12、AC-104：约定取回日 02-10 的单在 02-17 / 02-18 / 02-28 / 03-01 的详情；在养不给 transfer', async () => {
  const id = await makeOrder({ orderedOn: '2027-02-01', checkIn: '2027-02-01', pickupDate: '2027-02-10' });
  const o17 = await detailOn(id, '2027-02-17');
  assert.deepEqual(o17.status, { code: 'awaiting_pickup', label: '待取', overdueDays: 7, daysToCustody: 1 });
  assert.equal(o17.timeline[2].expectedOn, '2027-02-18');
  assert.deepEqual(custodyItem(o17.transfer), { key: 'custody_days', result: 'unmet', custodyDay: 0, earliestOn: '2027-03-20' });
  assert.equal(o17.rules.version, 1);
  assert.equal(o17.custodyStartChange, null);
  const o18 = await detailOn(id, '2027-02-18');
  assert.deepEqual([o18.status.custodyDay, custodyItem(o18.transfer).earliestOn], [1, '2027-03-20']);
  const o28 = await detailOn(id, '2027-02-28');
  assert.deepEqual([o28.status.custodyDay, custodyItem(o28.transfer).earliestOn, o28.custodyStartChange], [11, '2027-03-20', null]);
  const m1 = await detailOn(id, '2027-03-01');
  assert.deepEqual([m1.status.custodyDay, custodyItem(m1.transfer).earliestOn], [14, '2027-03-18']);
  assert.equal(m1.timeline[2].since, '2027-02-16');
  assert.deepEqual(m1.custodyStartChange, { current: '2027-02-16', previous: '2027-02-18' });
  assert.deepEqual(m1.rules, { ...V2, basis: 'today', custodyStart: '2027-02-16' });

  const boarding = await detailOn(id, '2027-02-09');
  assert.equal(boarding.status.code, 'boarding');
  assert.equal(boarding.transfer, null);
  const p17 = (await at(boss, '2027-02-17', `/api/v1/orders/${id}`)).body.permissions;
  assert.deepEqual([p17.canTransfer, p17.transferDeniedReason], [false, 'status']);
});

test('AC-105：2027-02-25 转入待处置的单子，03-01、03-10 仍为待处置、转入日期不变', async () => {
  const L = 'TRUL6';
  const id = await makeOrder({ nursery: L, orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-01-15' });
  for (const d of ['2027-01-15', '2027-01-25']) { boss.today = d; await boss.post(`/api/v1/orders/${id}/notices`, { date: d }); }
  boss.today = '2027-02-25';
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).status, 200);
  for (const today of ['2027-03-01', '2027-03-10']) {
    const o = await detailOn(id, today);
    assert.deepEqual([o.status.code, o.status.transferredOn, o.transfer, o.custodyStartChange], ['pending_disposal', '2027-02-25', null, null]);
    const l = (await at(front, today, `/api/v1/orders?nursery=${L}&status=pending_disposal`)).body;
    assert.deepEqual(l.items.map((i) => i.id), [id]);
  }
});

test('AC-106：06-08 登记 06-03～06-05 暂停：422 status_regress（custodyStart 06-10），没有保存', async () => {
  const id = await makeOrder();
  front.today = '2027-06-08';
  const r = await front.post(`/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-03', returnsOn: '2027-06-05' });
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.fields.map((f) => [f.code, f.args]), [['status_regress', { from: 'custody', to: 'awaiting_pickup', custodyStart: '2027-06-10' }]]);
  assert.match(r.body.error.fields[0].message, /状态不能退回，不受理。/);
  assert.equal((await detailOn(id, '2027-06-08')).pauses.length, 0);
});
