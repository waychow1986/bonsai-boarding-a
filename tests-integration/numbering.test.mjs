// 给号、作废不回收、转苗圃换号与停用（AC-15、AC-16、AC-25、AC-27、AC-28、AC-30、AC-109、AC-111，计划 8.2、8.3）。
// 临时模式中可用两位苗圃代码 LS、QS、HQ，证明原样单号。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from './helpers.mjs';
import * as repo from '../src/db/repo.mjs';

let db;
before(async () => { db = await createTestDb(); });
after(async () => { await db?.close(); });

const front = { login: 'test-front', name: '王敏' };
const boss = { login: 'test-boss', name: '李建国', role: 'supervisor' };
const ctx = (today, actor = front) => ({ today, now: new Date(`${today}T04:00:00Z`), actor });
const input = (nursery, orderedOn, over = {}) => ({
  nursery, orderedOn, checkIn: orderedOn, pickupDate: '2028-12-31', pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
});
const create = async (nursery, orderedOn, over) => (await repo.createOrder(db.pool, input(nursery, orderedOn, over))).id;

test('AC-15、AC-16、AC-25：按苗圃 + 年份各自从 0001 起；年份取下单日期；作废的号不回收', async () => {
  assert.equal(await create('LS', '2027-03-01'), 'JY27LS0001');
  const second = await create('LS', '2027-03-02');
  assert.equal(second, 'JY27LS0002');
  assert.equal(await create('QS', '2027-03-01'), 'JY27QS0001');
  assert.equal(await create('LS', '2028-01-05'), 'JY28LS0001');
  const v = await repo.voidOrder(db.pool, second, '下错了', boss, ctx('2027-03-03', boss));
  assert.equal(v.ok, true);
  assert.equal(await create('LS', '2027-12-30', { checkIn: '2028-01-02' }), 'JY27LS0003');
  const order = await repo.getOrder(db.pool, 'JY27LS0003');
  assert.deepEqual([order.idSource, order.orderedOn, order.checkIn], ['system', '2027-12-30', '2028-01-02']);
});

test('R12：登记时传入单号被拒；A-5：被旧单占用的号跳过', async () => {
  await assert.rejects(repo.createOrder(db.pool, { id: 'JY27HQ0001', ...input('HQ', '2027-01-01') }),
    (err) => err instanceof repo.OrderInputError && err.message === '单号由系统给出，不能传入单号（请去掉 id）。');
  await repo.createLegacyOrder(db.pool, { id: 'JY27HQ0001', ...input('HQ', '2027-01-01') });
  assert.equal(await create('HQ', '2027-01-02'), 'JY27HQ0002');
  assert.equal((await repo.getOrder(db.pool, 'JY27HQ0001')).idSource, 'legacy');
});

test('RISK-4：并发登记 10 张单，单号互不相同且连续', async () => {
  const ids = await Promise.all(Array.from({ length: 10 }, () => create('BJ', '2027-05-01')));
  assert.deepEqual(ids.sort(), Array.from({ length: 10 }, (_, i) => `JY27BJ${String(i + 1).padStart(4, '0')}`));
});

test('AC-111：流水编到 9999 时登记不登记；下一年照常从 0001 起', async () => {
  await create('SZ', '2027-01-01');
  await repo.setSerial(db.pool, 'SZ', 2027, 9999);
  await assert.rejects(repo.createOrder(db.pool, input('SZ', '2027-06-01')),
    (err) => err instanceof repo.SerialExhaustedError && err.message === '苗圃 SZ 2027 年的流水已编到 JY27SZ9999，不能再给号。请联系运维处理。');
  assert.equal((await repo.listOrderRows(db.pool, { nursery: 'SZ' })).length, 1);
  assert.equal(await create('SZ', '2028-01-01'), 'JY28SZ0001');
});

test('AC-27、AC-28、AC-30、AC-109：转苗圃换号、原号停用不再给、多次转苗圃、按任一曾用单号查到', async () => {
  // 苗圃 MV 2027 年流水已编到 0004，QS 已编到 0012，HQ 已编到 0009
  await repo.setSerial(db.pool, 'MV', 2027, 4);
  const id = await create('MV', '2027-03-01', { checkIn: '2027-03-02', pickupDate: '2027-09-30' });
  assert.equal(id, 'JY27MV0005');
  await repo.addNotice(db.pool, id, '2027-03-05', ctx('2027-03-05'));
  await repo.addPause(db.pool, id, { startsOn: '2027-04-18', returnsOn: '2027-04-25' }, ctx('2027-04-10'));
  await repo.setSerial(db.pool, 'QS', 2027, 12);
  const moved = await repo.moveOrder(db.pool, id, 'QS', ctx('2028-01-05'));
  assert.deepEqual(moved, { ok: true, order: { id: 'JY27QS0013', nursery: 'QS', formerId: 'JY27MV0005' } });
  const o = await repo.getOrder(db.pool, 'JY27QS0013');
  assert.deepEqual([o.nursery, o.orderedOn, o.checkIn, o.pickupDate, o.idSource], ['QS', '2027-03-01', '2027-03-02', '2027-09-30', 'system']);
  assert.equal(o.notices.length, 1);
  assert.deepEqual(o.pauses, [{ startsOn: '2027-04-18', returnsOn: '2027-04-25' }]);
  assert.deepEqual(o.moves, [{ seq: 1, on: '2028-01-05', byName: '王敏', fromNursery: 'MV', toNursery: 'QS', formerId: 'JY27MV0005', newId: 'JY27QS0013' }]);
  assert.equal(await repo.getOrder(db.pool, 'JY27MV0005'), null);
  assert.deepEqual(await repo.resolveRetiredId(db.pool, 'JY27MV0005'), { currentId: 'JY27QS0013', movedOn: '2028-01-05' });
  // 停用的号不再给：MV 2027 后续新单为 0006；把流水退回 4 时也跳过 0005
  assert.equal(await create('MV', '2027-08-01'), 'JY27MV0006');
  await repo.setSerial(db.pool, 'MV', 2027, 4);
  assert.equal(await create('MV', '2027-08-02'), 'JY27MV0007');
  // 按苗圃筛选按当前苗圃归类；按原单号查找
  assert.ok((await repo.listOrderRows(db.pool, { nursery: 'QS' })).some((r) => r.id === 'JY27QS0013'));
  assert.ok(!(await repo.listOrderRows(db.pool, { nursery: 'MV' })).some((r) => r.id === 'JY27QS0013'));
  const found = await repo.listOrderRows(db.pool, { id: 'JY27MV0005' });
  assert.deepEqual(found.map((r) => [r.id, r.foundBy]), [['JY27QS0013', { formerId: 'JY27MV0005', movedOn: '2028-01-05', currentId: 'JY27QS0013' }]]);
  // 再转到 HQ
  await repo.setSerial(db.pool, 'HQ', 2027, 9);
  const again = await repo.moveOrder(db.pool, 'JY27QS0013', 'HQ', ctx('2028-01-06'));
  assert.equal(again.order.id, 'JY27HQ0010');
  const o2 = await repo.getOrder(db.pool, 'JY27HQ0010');
  assert.deepEqual(o2.moves.map((m) => [m.formerId, m.newId]), [['JY27MV0005', 'JY27QS0013'], ['JY27QS0013', 'JY27HQ0010']]);
  for (const former of ['JY27MV0005', 'JY27QS0013']) {
    assert.deepEqual((await repo.listOrderRows(db.pool, { id: former })).map((r) => r.id), ['JY27HQ0010']);
  }
  await repo.setSerial(db.pool, 'QS', 2027, 12);
  assert.equal(await create('QS', '2027-09-01'), 'JY27QS0014');
  // 停用单号上的写操作
  assert.equal((await repo.addNotice(db.pool, 'JY27QS0013', '2028-01-06', ctx('2028-01-06'))).error, 'number_retired');
});

test('旧单转苗圃不换号；流水编满时转入不受理，单子不变（AC-29、AC-111）', async () => {
  await repo.createLegacyOrder(db.pool, { id: '20260942', ...input('HQ', '2026-09-01', { pickupDate: '2027-06-30' }) });
  const r = await repo.moveOrder(db.pool, '20260942', 'QS', ctx('2027-07-05'));
  assert.deepEqual(r, { ok: true, order: { id: '20260942', nursery: 'QS', formerId: null } });
  const o = await repo.getOrder(db.pool, '20260942');
  assert.equal(o.nursery, 'QS');
  assert.deepEqual(o.moves.map((m) => [m.fromNursery, m.toNursery, m.formerId]), [['HQ', 'QS', null]]);
  const sys = await create('LS', '2027-04-01');
  await repo.setSerial(db.pool, 'QS', 2027, 9999);
  const full = await repo.moveOrder(db.pool, sys, 'QS', ctx('2027-07-05'));
  assert.deepEqual(full, { error: 'serial_exhausted', serial: { nursery: 'QS', year: 2027, lastId: 'JY27QS9999' }, action: 'move' });
  assert.equal((await repo.getOrder(db.pool, sys)).nursery, 'LS');
});
