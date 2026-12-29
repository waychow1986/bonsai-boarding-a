// 参展暂停经接口（AC-01～AC-14、AC-101～AC-107、状态不能退回；计划 8.2）。全部经公开接口与 X-Test-Now 造数。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;
const N = 'TPAU1';
const AB = [{ diameterCm: 40, dailyPrice: '6.35' }, { diameterCm: 25, dailyPrice: '3.15' }];

async function makeOrder(over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery: N, orderedOn: '2027-05-01', checkIn: '2027-05-02', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

async function pause(c, id, startsOn, returnsOn, today) {
  c.today = today;
  return c.post(`/api/v1/orders/${id}/pauses`, { startsOn, returnsOn });
}

// 003 计划 8.4：按老口径写期望的场景挪到 2026 年，期望不变
const Y2026 = { orderedOn: '2026-05-01', checkIn: '2026-05-02', pickupDate: '2026-06-01' };

const detail = async (c, id, today) => { c.today = today; return (await c.get(`/api/v1/orders/${id}`)).body; };

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-pf', name: '王敏', role: 'front', password: 'pf-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-pb', name: '李建国', role: 'supervisor', password: 'pb-pw-1' });
  front = client(srv);
  boss = client(srv);
  assert.equal((await front.login('test-it-pf', 'pf-pw-1')).status, 200);
  assert.equal((await boss.login('test-it-pb', 'pb-pw-1')).status, 200);
});
after(async () => { await srv?.close(); });

test('AC-01、AC-101：前台登记后详情显示起止与登记人；参展中 7/5、7/10 显示，7/11 不显示；撤销后不显示', async () => {
  const id = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  const r = await pause(front, id, '2027-07-01', '2027-07-10', '2027-06-20');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.pause, {
    seq: 1, startsOn: '2027-07-01', returnsOn: '2027-07-10', days: 10, state: 'upcoming', registeredOn: '2027-06-20', registeredByName: '王敏',
    modifiedOn: null, modifiedByName: null, revokedOn: null, revokedByName: null, editDeniedReason: null,
  });
  const d = await detail(front, id, '2027-07-05');
  assert.deepEqual(d.order.pauses.map((p) => [p.startsOn, p.returnsOn, p.registeredByName, p.state]), [['2027-07-01', '2027-07-10', '王敏', 'active']]);
  assert.deepEqual(d.order.activePause, { startsOn: '2027-07-01', returnsOn: '2027-07-10' });
  assert.deepEqual(d.order.pauseCounts, { 2027: 1 });
  const row = async (today) => { front.today = today; return (await front.get(`/api/v1/orders?id=${id}`)).body.items[0]; };
  assert.deepEqual((await row('2027-07-05')).activePause, { startsOn: '2027-07-01', returnsOn: '2027-07-10' });
  assert.ok((await row('2027-07-10')).activePause);
  assert.equal((await row('2027-07-11')).activePause, null);
  front.today = '2027-07-05';
  assert.equal((await front.post(`/api/v1/orders/${id}/pauses/1/revoke`, {})).status, 200);
  assert.equal((await row('2027-07-05')).activePause, null);
});

test('AC-02、AC-03：14 天受理、15 天不受理；同一年第 3 次不受理，跨年计开始年，下一年可受理', async () => {
  const id = await makeOrder({ checkIn: '2027-01-02', pickupDate: '2028-12-01' });
  const bad = await pause(front, id, '2027-07-01', '2027-07-15', '2027-06-01');
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.body.error.fields, [{ name: 'returnsOn', code: 'too_long', message: '单次暂停不能超过 14 天（首尾都算），现在是 15 天。', args: { days: 15 } }]);
  assert.equal((await detail(front, id, '2027-06-01')).order.pauses.length, 0);
  assert.equal((await pause(front, id, '2027-07-01', '2027-07-14', '2027-06-01')).status, 201);
  assert.equal((await pause(front, id, '2027-12-30', '2028-01-02', '2027-06-01')).status, 201);
  const third = await pause(front, id, '2027-09-01', '2027-09-02', '2027-06-01');
  assert.equal(third.status, 422);
  assert.deepEqual(third.body.error.fields.map((f) => [f.code, f.args]), [['year_limit', { year: 2027 }]]);
  assert.equal((await pause(front, id, '2028-03-01', '2028-03-02', '2027-06-01')).status, 201);
  assert.deepEqual((await detail(front, id, '2027-06-01')).order.pauseCounts, { 2027: 2, 2028: 1 });
});

test('AC-04、AC-107：待处置、已结束 409、作废 409；已结束的单子修改撤销被拒', async () => {
  const pending = await makeOrder();
  for (const d of ['2027-06-01', '2027-06-06']) { boss.today = d; await boss.post(`/api/v1/orders/${pending}/notices`, { date: d }); }
  boss.today = '2027-07-09';
  assert.equal((await boss.post(`/api/v1/orders/${pending}/transfer`, {})).status, 200);
  const r1 = await pause(front, pending, '2027-07-20', '2027-07-22', '2027-07-10');
  assert.deepEqual([r1.status, r1.body.error.code, r1.body.error.status], [409, 'pause_not_allowed', 'pending_disposal']);
  assert.equal(r1.body.error.message, '单子当前为“待处置”，不能申请参展暂停（只有在养、待取、代管的单子可以申请）。');

  const closed = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  assert.equal((await pause(front, closed, '2027-07-10', '2027-07-12', '2027-06-20')).status, 201);
  front.today = '2027-07-01';
  assert.equal((await front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-07-01' })).status, 201);
  front.today = '2027-07-05';
  const d = (await front.get(`/api/v1/orders/${closed}`)).body;
  assert.equal(d.order.pauses[0].editDeniedReason, 'closed');
  assert.equal(d.permissions.pauseDeniedReason, 'status');
  assert.equal((await front.request('PATCH', `/api/v1/orders/${closed}/pauses/1`, { body: { returnsOn: '2027-07-11' } })).body.error.code, 'order_closed');
  assert.equal((await front.post(`/api/v1/orders/${closed}/pauses/1/revoke`, {})).body.error.code, 'order_closed');
  assert.equal((await pause(front, closed, '2027-07-20', '2027-07-21', '2027-07-05')).body.error.status, 'closed');

  const voided = await makeOrder();
  boss.today = '2027-05-20';
  assert.equal((await boss.post(`/api/v1/orders/${voided}/void`, { reason: '下错了' })).status, 200);
  assert.equal((await pause(front, voided, '2027-05-25', '2027-05-26', '2027-05-20')).body.error.code, 'order_voided');
});

test('AC-105、AC-106：倒置与重叠同时列出、没有保存；早于进园日；过去的日期可以登记', async () => {
  const id = await makeOrder();
  assert.equal((await pause(front, id, '2027-06-03', '2027-06-05', '2027-05-20')).status, 201);
  const r = await pause(front, id, '2027-06-04', '2027-06-02', '2027-05-20');
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.fields.map((f) => f.code), ['before_start', 'overlap']);
  assert.deepEqual(r.body.error.fields[1].args, { startsOn: '2027-06-03', returnsOn: '2027-06-05' });
  assert.equal((await pause(front, id, '2027-05-01', '2027-05-03', '2027-05-20')).body.error.fields[0].code, 'before_check_in');
  assert.equal((await detail(front, id, '2027-05-20')).order.pauses.length, 1);
  const past = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  assert.equal((await pause(front, past, '2027-06-15', '2027-06-18', '2027-07-05')).status, 201);
  front.today = '2027-07-05';
  const pv = (await front.get(`/api/v1/orders/${past}/checkout-preview`)).body.settlement;
  assert.deepEqual([pv.careDays, pv.pauseDays], [21, 4]);
});

test('AC-05～AC-07：6/1 待取；6/11 待取、6/12 代管第 1 个；7/11 转待处置 409 最早 7/12，7/12 成功', async () => {
  const id = await makeOrder(Y2026);
  assert.equal((await pause(front, id, '2026-06-03', '2026-06-05', '2026-06-02')).status, 201);
  for (const d of ['2026-06-01', '2026-06-06']) { boss.today = d; await boss.post(`/api/v1/orders/${id}/notices`, { date: d }); }
  const s = async (today) => (await detail(front, id, today)).order;
  assert.equal((await s('2026-06-01')).status.code, 'awaiting_pickup');
  assert.equal((await s('2026-06-01')).pickupDate, '2026-06-01');
  const on11 = await s('2026-06-11');
  assert.equal(on11.status.code, 'awaiting_pickup');
  assert.deepEqual(on11.timeline[2], { status: 'custody', state: 'future', since: null, expectedOn: '2026-06-12', postponedDays: 3 });
  const on12 = await s('2026-06-12');
  assert.deepEqual([on12.status.code, on12.status.custodyDay], ['custody', 1]);
  assert.deepEqual(on12.timeline[2], { status: 'custody', state: 'current', since: '2026-06-12', postponedDays: 3 });
  boss.today = '2026-07-11';
  const blocked = await boss.post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(blocked.status, 409);
  assert.deepEqual(blocked.body.error.transfer.items[0], { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2026-07-12' });
  assert.equal((await s('2026-07-11')).status.code, 'custody');
  boss.today = '2026-07-12';
  assert.equal((await boss.post(`/api/v1/orders/${id}/transfer`, {})).status, 200);
});

test('状态不能退回：6/10 登记 422 status_regress（custodyStart 6/12）、没有保存；6/12 登记受理；代管单推后回园日照常受理', async () => {
  const id = await makeOrder(Y2026);
  const r = await pause(front, id, '2026-06-03', '2026-06-05', '2026-06-10');
  assert.equal(r.status, 422);
  assert.deepEqual(r.body.error.fields.map((f) => [f.code, f.args]), [['status_regress', { from: 'custody', to: 'awaiting_pickup', custodyStart: '2026-06-12' }]]);
  assert.equal((await detail(front, id, '2026-06-10')).order.pauses.length, 0);
  assert.equal((await pause(front, id, '2026-06-03', '2026-06-05', '2026-06-12')).status, 201);

  const other = await makeOrder(Y2026);
  assert.equal((await pause(front, other, '2026-06-20', '2026-06-25', '2026-06-02')).status, 201);
  const before = (await detail(front, other, '2026-06-22')).order.status;
  front.today = '2026-06-22';
  const ch = await front.request('PATCH', `/api/v1/orders/${other}/pauses/1`, { body: { returnsOn: '2026-06-28' } });
  assert.equal(ch.status, 200);
  assert.equal(ch.body.pause.returnsOn, '2026-06-28');
  const after = (await detail(front, other, '2026-06-22')).order.status;
  assert.deepEqual([before.code, after.code, after.custodyDay], ['custody', 'custody', before.custodyDay]);
});

test('AC-08～AC-11：出园预览、确认结算带暂停字段；续寄预览与续寄结算同样；已保存结算不随之后变化', async () => {
  const id = await makeOrder({ checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: AB });
  assert.equal((await pause(front, id, '2027-03-05', '2027-03-07', '2027-03-04')).status, 201);
  front.today = '2027-03-10';
  const pv = (await front.get(`/api/v1/orders/${id}/checkout-preview`)).body.settlement;
  assert.deepEqual([pv.careDays, pv.pauseDays, pv.total], [4, 3, '50.7']);
  assert.ok(pv.ranges.some((r) => r.type === 'pause' && r.from === '2027-03-05' && r.to === '2027-03-07'));
  const done = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-03-10' });
  assert.equal(done.body.settlement.total, '50.7');
  assert.deepEqual((await front.get(`/api/v1/orders/${id}`)).body.order.settlementSummary, { careDays: 4, minimumFillDays: 0, surchargeDays: 0, total: '50.7', pauseDays: 3 });

  const short = await makeOrder({ checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: AB });
  assert.equal((await pause(front, short, '2027-03-04', '2027-03-06', '2027-03-03')).status, 201);
  front.today = '2027-03-08';
  assert.equal((await front.get(`/api/v1/orders/${short}/checkout-preview`)).body.settlement.total, '38.0');

  const late = await makeOrder({ checkIn: '2027-05-01', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: '3.15' }] });
  assert.equal((await pause(front, late, '2027-06-03', '2027-06-05', '2027-06-02')).status, 201);
  front.today = '2027-06-13';
  const rp = (await front.get(`/api/v1/orders/${late}/renewal-preview`)).body.settlement;
  // 003 计划 8.4：新口径代管开始日顺延到 06-10，加价 4 天
  assert.deepEqual([rp.careDays, rp.surchargeDays, rp.pauseDays, rp.total], [40, 4, 3, '138.6']);
  const rn = await front.post(`/api/v1/orders/${late}/renewal`, { renewOn: '2027-06-13', newPickupDate: '2027-07-13' });
  assert.equal(rn.status, 201);
  assert.deepEqual([rn.body.settlement.pauseDays, rn.body.settlement.total], [3, '138.6']);
  const saved = (await front.get(`/api/v1/orders/${late}/settlement`)).body.settlement;
  assert.deepEqual(saved, rn.body.settlement);
  // 新单的暂停次数单独计
  assert.deepEqual((await front.get(`/api/v1/orders/${rn.body.newOrder.id}`)).body.order.pauseCounts, {});
});

test('AC-12、AC-103、AC-13、AC-102：修改回园日、提前回园后锁定、撤销后不计次数并可再登记', async () => {
  const id = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-08-20' });
  assert.equal((await pause(front, id, '2027-07-01', '2027-07-10', '2027-06-20')).status, 201);
  const patch = (today, returnsOn, seq = 1) => { front.today = today; return front.request('PATCH', `/api/v1/orders/${id}/pauses/${seq}`, { body: { returnsOn } }); };
  assert.equal((await patch('2027-07-05', '2027-07-14')).body.pause.returnsOn, '2027-07-14');
  const bad = await patch('2027-07-05', '2027-07-15');
  assert.deepEqual([bad.status, bad.body.error.fields[0].code], [422, 'too_long']);
  assert.equal((await patch('2027-07-05', '2027-06-30')).body.error.fields[0].code, 'before_start');
  assert.equal((await patch('2027-07-05', '2027-07-03')).body.pause.modifiedByName, '王敏');
  const locked = await patch('2027-07-05', '2027-07-04');
  assert.deepEqual([locked.status, locked.body.error.code, locked.body.error.message], [409, 'pause_locked', '回园日当天及以后不能再修改或撤销。']);
  front.today = '2027-07-20';
  const pv = (await front.get(`/api/v1/orders/${id}/checkout-preview`)).body.settlement;
  assert.deepEqual(pv.ranges.filter((r) => r.type === 'pause').map((r) => [r.from, r.to]), [['2027-07-01', '2027-07-03']]);
  assert.equal((await patch('2027-07-20', '2027-07-21', 9)).body.error.code, 'pause_not_found');
  assert.equal((await patch('2027-07-20', '2027-07-21', 'x')).body.error.code, 'pause_not_found');

  // AC-13：第 2 次撤销后不计次数、结算不扣、可再登记 1 次
  assert.equal((await pause(front, id, '2027-07-25', '2027-07-28', '2027-07-20')).status, 201);
  assert.equal((await pause(front, id, '2027-08-01', '2027-08-02', '2027-07-20')).body.error.fields[0].code, 'year_limit');
  front.today = '2027-07-26';
  const rv = await front.post(`/api/v1/orders/${id}/pauses/2/revoke`, {});
  assert.deepEqual([rv.status, rv.body.pause.state, rv.body.pause.revokedByName, rv.body.pause.revokedOn], [200, 'revoked', '王敏', '2027-07-26']);
  assert.equal((await front.post(`/api/v1/orders/${id}/pauses/2/revoke`, {})).body.error.code, 'pause_revoked');
  const d = (await front.get(`/api/v1/orders/${id}`)).body.order;
  assert.deepEqual(d.pauseCounts, { 2027: 1 });
  assert.deepEqual(d.pauses.map((p) => p.state), ['returned', 'revoked']);
  const pv2 = (await front.get(`/api/v1/orders/${id}/checkout-preview`)).body.settlement;
  assert.equal(pv2.pauseDays, 3);
  assert.equal((await pause(front, id, '2027-08-01', '2027-08-02', '2027-07-26')).status, 201);
});

test('AC-14：落在暂停中的出园日、续寄日——预览 400 in_pause、确认 422；回园日当天可以', async () => {
  const id = await makeOrder({ checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  assert.equal((await pause(front, id, '2027-07-01', '2027-07-10', '2027-06-20')).status, 201);
  front.today = '2027-07-12';
  const pv = await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-07-05`);
  assert.equal(pv.status, 400);
  assert.deepEqual(pv.body.error.params, [{ name: 'checkOut', reason: 'in_pause' }]);
  assert.deepEqual(pv.body.error.context, { checkIn: '2027-06-10', today: '2027-07-12', pause: { startsOn: '2027-07-01', returnsOn: '2027-07-10' } });
  assert.equal((await front.get(`/api/v1/orders/${id}/renewal-preview?renewOn=2027-07-05`)).body.error.params[0].reason, 'in_pause');
  const co = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-05' });
  assert.deepEqual([co.status, co.body.error.fields[0].code], [422, 'in_pause']);
  const rn = await front.post(`/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-05', newPickupDate: '2027-08-01' });
  assert.deepEqual([rn.status, rn.body.error.fields[0].code], [422, 'in_pause']);
  assert.equal((await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-07-01`)).status, 200);
  assert.equal((await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-10' })).status, 201);
});

test('新接口带查询参数 400；暂停的其他方法 405', async () => {
  const id = await makeOrder();
  front.today = '2027-05-20';
  assert.equal((await front.post(`/api/v1/orders/${id}/pauses?x=1`, { startsOn: '2027-05-25', returnsOn: '2027-05-26' })).status, 400);
  assert.equal((await front.request('PUT', `/api/v1/orders/${id}/pauses/1`, { body: {} })).status, 405);
  assert.equal((await front.request('DELETE', `/api/v1/orders/${id}/pauses/1`)).status, 405);
});
