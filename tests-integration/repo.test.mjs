import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, orderInput } from './helpers.mjs';
import * as repo from '../src/db/repo.mjs';

let db;
before(async () => { db = await createTestDb(); });
after(async () => { await db?.close(); });

const actor = { login: 'test-front', name: '王敏' };
const ctx = (today) => ({ today, now: new Date(`${today}T04:00:00Z`), actor });

test('EX-1：持久化登记沿用现有规则与消息（固定单号改为上线前旧单的造数入口，计划 8.4）', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('JY27QS0001'));
  const order = await repo.getOrder(db.pool, 'JY27QS0001');
  assert.equal(order.checkOut, null);
  assert.equal(order.pickupDate, '2027-06-01');
  assert.deepEqual(order.pots, [{ seq: 1, diameterCm: '25', dailyPrice: '4' }]);
  const cases = [
    [orderInput('JY27QS0001'), '寄养单 JY27QS0001 已存在'],
    [orderInput('X1', { pickupDate: '2027-05-01' }), '约定取回日不能早于进园日'],
    [orderInput('X2', { nursery: '' }), '缺少 nursery'],
    [orderInput('X3', { checkIn: '2027/05/20' }), 'checkIn 不是 YYYY-MM-DD 格式'],
    [orderInput('X4', { pots: [] }), '至少要有一盆'],
    [orderInput('X5', { pots: [{ diameterCm: 0, dailyPrice: 4 }] }), '每盆要有大于 0 的盆径和日单价'],
    // T-8：格式对但不是真实日历日
    [orderInput('X6', { orderedOn: '2027-02-30' }), 'orderedOn 不是 YYYY-MM-DD 格式'],
  ];
  for (const [input, message] of cases) {
    await assert.rejects(repo.createLegacyOrder(db.pool, input), (err) => err instanceof repo.OrderInputError && err.message === message);
  }
  assert.equal(await repo.getOrder(db.pool, 'X6'), null);
});

test('EX-2：已出园、已转待处置、已续寄的单子按单号仍能查到；查不到为 null', async () => {
  assert.equal(await repo.getOrder(db.pool, 'NOPE'), null);
  await repo.createLegacyOrder(db.pool, orderInput('EX2-A'));
  await repo.checkoutOrder(db.pool, 'EX2-A', '2027-06-10', ctx('2027-06-10'));
  assert.equal((await repo.getOrder(db.pool, 'EX2-A')).checkOut, '2027-06-10');
});

test('出园：保存结算并结束；重复确认 409，结算不变', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('CO-1', { checkIn: '2027-05-30' }));
  const first = await repo.checkoutOrder(db.pool, 'CO-1', '2027-06-10', ctx('2027-06-10'));
  // 003 计划 8.4：新口径 06-07 起代管加价 4 天
  assert.equal(first.settlement.total, '60.0');
  assert.equal(first.settlement.kind, 'checkout');
  assert.equal(first.settlement.rules.version, 2);
  const again = await repo.checkoutOrder(db.pool, 'CO-1', '2027-06-11', ctx('2027-06-11'));
  assert.deepEqual(again, { error: 'order_closed' });
  // 库中 detail 不含 rules（003 计划 D-3），其余与确认时相同
  const { rules, ...stored } = first.settlement;
  assert.deepEqual(await repo.getSettlement(db.pool, 'CO-1'), stored);
  assert.deepEqual(await repo.getSettlementSummary(db.pool, 'CO-1'), { careDays: 11, minimumFillDays: 0, surchargeDays: 4, total: '60.0' });
});

test('出园日不合要求时不结算', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('CO-2', { checkIn: '2027-06-10', pickupDate: '2027-06-20' }));
  const r = await repo.checkoutOrder(db.pool, 'CO-2', '2027-06-09', ctx('2027-07-09'));
  assert.equal(r.error, 'validation_failed');
  assert.equal(r.fields[0].message, '出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。');
  assert.equal((await repo.getOrder(db.pool, 'CO-2')).checkOut, null);
});

test('通知：保存、记录人、同日重复被拒、已结束不能记', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('NT-1'));
  const r = await repo.addNotice(db.pool, 'NT-1', '2027-06-01', ctx('2027-06-02'));
  assert.deepEqual(r, { ok: true, notice: { date: '2027-06-01', counted: true, recordedByName: '王敏' } });
  const dup = await repo.addNotice(db.pool, 'NT-1', '2027-06-01', ctx('2027-06-02'));
  assert.equal(dup.fields[0].code, 'duplicate_date');
  await repo.checkoutOrder(db.pool, 'NT-1', '2027-06-02', ctx('2027-06-02'));
  assert.deepEqual(await repo.addNotice(db.pool, 'NT-1', '2027-06-02', ctx('2027-06-02')), { error: 'order_closed' });
});

test('AC13/AC14、AC-17：续寄一个事务内结算原单并生成新单，新单系统给号（计划 8.4 修改）', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('RN-1'));
  const r = await repo.renewOrder(db.pool, 'RN-1', { renewOn: '2027-06-10', newPickupDate: '2027-06-30' }, ctx('2027-06-10'));
  assert.equal(r.ok, true);
  // A-5：JY27QS0001 已被 EX-1 中的旧单占用，给号时跳过
  assert.equal(r.newOrder.id, 'JY27QS0002');
  assert.equal(r.settlement.total, '100.0'); // 003 计划 8.4
  assert.equal(r.settlement.kind, 'renewal');
  const original = await repo.getOrder(db.pool, 'RN-1');
  assert.equal(original.checkOut, '2027-06-10');
  assert.equal(original.renewedTo, 'JY27QS0002');
  const next = await repo.getOrder(db.pool, 'JY27QS0002');
  assert.equal(next.idSource, 'system');
  assert.deepEqual([next.orderedOn, next.checkIn, next.pickupDate, next.nursery, next.renewedFrom, next.checkOut], ['2027-06-10', '2027-06-10', '2027-06-30', 'QS', 'RN-1', null]);
  assert.deepEqual(next.pots, original.pots);
});

test('AC-108：续寄任一字段不合要求，两件都不生效（带新单号改为 not_allowed，计划 8.4 修改）', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('RN-3'));
  const r = await repo.renewOrder(db.pool, 'RN-3', { renewOn: '2027-06-10', newOrderIdGiven: true, newPickupDate: '2027-06-10' }, ctx('2027-06-10'));
  assert.deepEqual(r.fields.map((f) => f.code), ['not_allowed', 'not_after_renew_on']);
  assert.equal((await repo.getOrder(db.pool, 'RN-3')).checkOut, null);
  assert.equal(await repo.getSettlement(db.pool, 'RN-3'), null);
});

test('转待处置：条件满足时记下日期与操作人；不满足保持代管', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('TR-1'));
  const boss = { today: '2027-07-06', now: new Date(), actor: { login: 'test-boss', name: '李建国' } };
  assert.deepEqual(await repo.transferOrder(db.pool, 'TR-1', { ...boss, today: '2027-06-05' }), { error: 'not_in_custody' });
  await repo.addNotice(db.pool, 'TR-1', '2027-06-01', ctx('2027-06-01'));
  await repo.addNotice(db.pool, 'TR-1', '2027-06-06', ctx('2027-06-06'));
  const blocked = await repo.transferOrder(db.pool, 'TR-1', boss);
  assert.equal(blocked.error, 'transfer_conditions_unmet');
  assert.equal(blocked.transfer.items[0].result, 'unmet');
  assert.equal((await repo.getOrder(db.pool, 'TR-1')).transferredOn, null);
  // 003 计划 8.4：新口径被拒日 07-06、最早 07-07 可转
  const ok = await repo.transferOrder(db.pool, 'TR-1', { ...boss, today: '2027-07-07' });
  assert.deepEqual(ok.order.transferInfo, { on: '2027-07-07', byName: '李建国' });
  assert.equal(ok.order.status.code, 'pending_disposal');
  const s = await repo.checkoutOrder(db.pool, 'TR-1', '2027-07-10', ctx('2027-07-10'));
  assert.equal(s.settlement.total, '340.0');
});

test('列表行与苗圃', async () => {
  await repo.createLegacyOrder(db.pool, orderInput('LS-1', { nursery: 'LS', pots: [{ diameterCm: 40, dailyPrice: '6.35' }, { diameterCm: 25, dailyPrice: '3.15' }] }));
  const rows = await repo.listOrderRows(db.pool, { nursery: 'LS' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].potCount, 2);
  assert.equal(rows[0].noticeCount, 0);
  assert.deepEqual(rows[0].noticeDates, []);
  assert.deepEqual(await repo.listNurseries(db.pool), ['LS', 'QS']);
  assert.equal((await repo.listOrderRows(db.pool, { id: 'LS-1' })).length, 1);
});

test('计划 8.4：续寄“撞号”改为给号不重号——并发续寄得到不同且连续的号', async () => {
  const ids = ['CC-1', 'CC-2', 'CC-3', 'CC-4', 'CC-5'];
  for (const id of ids) await repo.createLegacyOrder(db.pool, orderInput(id, { nursery: 'HQ' }));
  const results = await Promise.all(ids.map((id) => repo.renewOrder(db.pool, id, { renewOn: '2027-06-10', newPickupDate: '2027-06-30' }, ctx('2027-06-10'))));
  const got = results.map((r) => r.newOrder.id).sort();
  assert.deepEqual(got, ['JY27HQ0001', 'JY27HQ0002', 'JY27HQ0003', 'JY27HQ0004', 'JY27HQ0005']);
});
