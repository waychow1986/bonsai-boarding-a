// 第 3 版口径经接口与库（006 计划 8.2 集成测试 I-1～I-10）。进程内启动服务，真实 dev 库临时模式，测试时钟 X-Test-Now。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;
let fin;
const N = 'TRV3A';

const gold = JSON.parse(await readFile(new URL('../tests/fixtures/rules-v3-gold.json', import.meta.url), 'utf8')).cases;

async function makeOrder(over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery: N, orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-08-25',
    pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}
const at = (c, today) => { c.today = today; return c; };
const savedVersion = async (id) => (await srv.db.pool.query('SELECT rules_version FROM settlements WHERE order_id = $1', [id])).rows[0].rules_version;
const detailOn = async (id, today) => (await at(front, today).get(`/api/v1/orders/${id}`)).body.order;

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-v3f', name: '王敏', role: 'front', password: 'v3f-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-v3b', name: '李建国', role: 'supervisor', password: 'v3b-pw-1' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-v3c', name: '赵会计', role: 'finance', password: 'v3c-pw-1' });
  front = client(srv);
  boss = client(srv);
  fin = client(srv);
  assert.equal((await front.login('test-it-v3f', 'v3f-pw-1')).status, 200);
  assert.equal((await boss.login('test-it-v3b', 'v3b-pw-1')).status, 200);
  assert.equal((await fin.login('test-it-v3c', 'v3c-pw-1')).status, 200);
});
after(async () => { await srv?.close(); });

test('I-1：从上线前的结构迁移，rules_version 可空、旧行为空、约束拒绝 4；可重复执行', async () => {
  const full = await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8');
  const marker = full.indexOf('-- 006：');
  assert.ok(marker > 0);
  const oldSchema = full.slice(0, marker); // 上线前的 schema.sql
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  try {
    await pool.query(oldSchema);
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date, check_out) VALUES ('X-1', 'TQ', '2027-08-01', '2027-08-02', '2027-08-10', '2027-09-05')`);
    await pool.query(`INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail, settled_at, settled_by_login, settled_by_name)
      VALUES ('X-1', 'checkout', '2027-09-05', 34, 0, 1, 140, 140.0, '{"total":"140.0"}', now(), 'old', '旧前台')`);
    await migrate(pool);
    await migrate(pool);
    const col = (await pool.query(`SELECT data_type, is_nullable FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'settlements' AND column_name = 'rules_version'`, [schema])).rows;
    assert.deepEqual(col, [{ data_type: 'smallint', is_nullable: 'YES' }]);
    const row = (await pool.query(`SELECT rules_version, total::text, detail FROM settlements WHERE order_id = 'X-1'`)).rows[0];
    assert.deepEqual(row, { rules_version: null, total: '140.0', detail: { total: '140.0' } });
    const cons = (await pool.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'settlements'::regclass AND conname = 'settlements_rules_version_known'`)).rows[0].n;
    assert.equal(cons, 1);
    await assert.rejects(pool.query(`UPDATE settlements SET rules_version = 4 WHERE order_id = 'X-1'`));
    await pool.query(`UPDATE settlements SET rules_version = 3 WHERE order_id = 'X-1'`);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test('I-2 AC3、AC8、FR-008：09-20 出园预览与确认 104.0、第 3 版；库中 rules_version = 3，detail 不含 rules', async () => {
  const id = await makeOrder({ orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  at(front, '2027-09-20');
  const pv = (await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-09-20`)).body.settlement;
  assert.deepEqual([pv.careDays, pv.surchargeDays, pv.total, pv.rules.version, pv.rules.custodyStart], [19, 7, '104.0', 3, '2027-09-14']);
  assert.equal(pv.rules.name, '第 3 版口径（2027 年 9 月 1 日起）');
  const done = await front.post(`/api/v1/orders/${id}/checkout`, { checkOut: '2027-09-20' });
  assert.equal(done.status, 201, done.text);
  assert.deepEqual({ ...done.body.settlement, kind: 'preview' }, pv);
  assert.equal(await savedVersion(id), 3);
  const { rows } = await srv.db.pool.query('SELECT detail FROM settlements WHERE order_id = $1', [id]);
  assert.equal('rules' in rows[0].detail, false);
  const saved = (await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement;
  assert.deepEqual(saved, done.body.settlement);
  const o = await detailOn(id, '2027-09-25');
  assert.equal(o.rules.version, 3);
  assert.equal(o.rules.basis, 'checkOut');
});

test('I-3 AC4、AC6、AC-101：09-01 出园 140.0 第 3 版；08-31 出园 124.0 第 2 版（今天 09-02 也一样）', async () => {
  const a = await makeOrder();
  at(front, '2027-09-01');
  const r3 = await front.post(`/api/v1/orders/${a}/checkout`, { checkOut: '2027-09-01' });
  assert.equal(r3.status, 201, r3.text);
  assert.deepEqual([r3.body.settlement.total, r3.body.settlement.surchargeDays, r3.body.settlement.rules.version], ['140.0', 4, 3]);
  assert.equal(await savedVersion(a), 3);
  const b = await makeOrder();
  at(front, '2027-09-02');
  const pv = (await front.get(`/api/v1/orders/${b}/checkout-preview?checkOut=2027-08-31`)).body.settlement;
  assert.deepEqual([pv.total, pv.surchargeDays, pv.rules.version], ['124.0', 1, 2]);
  const r2 = await front.post(`/api/v1/orders/${b}/checkout`, { checkOut: '2027-08-31' });
  assert.deepEqual([r2.body.settlement.total, r2.body.settlement.rules.version], ['124.0', 2]);
  assert.equal(await savedVersion(b), 2);
  assert.equal((await front.get(`/api/v1/orders/${b}/settlement`)).body.settlement.rules.version, 2);
  // 与改动前代码对同样输入的结算逐字相同（金标准 AC4 v2 08-31）
  const g = gold.find((c) => c.name === 'AC4 v2 08-31');
  const { orderId, kind, ...rest } = r2.body.settlement;
  const { orderId: _o, kind: _k, ...goldRest } = g.settlement;
  assert.deepEqual({ ...rest, rules: undefined }, { ...goldRest, rules: undefined });
  assert.deepEqual(r2.body.settlement.rules, g.rules);
});

test('I-4 AC5、FR-007：续寄日 09-01 原单第 3 版、08-31 第 2 版；09-01 一起结账各 140.0、库中 3', async () => {
  const r1 = await makeOrder();
  at(front, '2027-09-01');
  const pv = (await front.get(`/api/v1/orders/${r1}/renewal-preview?renewOn=2027-09-01`)).body.settlement;
  assert.deepEqual([pv.total, pv.rules.version], ['140.0', 3]);
  const done = await front.post(`/api/v1/orders/${r1}/renewal`, { renewOn: '2027-09-01', newPickupDate: '2027-09-30' });
  assert.equal(done.status, 201, done.text);
  assert.deepEqual([done.body.settlement.total, done.body.settlement.kind, done.body.settlement.rules.version], ['140.0', 'renewal', 3]);
  assert.equal(await savedVersion(r1), 3);
  const r0 = await makeOrder();
  const done0 = await front.post(`/api/v1/orders/${r0}/renewal`, { renewOn: '2027-08-31', newPickupDate: '2027-09-30' });
  assert.equal(done0.status, 201, done0.text);
  assert.deepEqual([done0.body.settlement.total, done0.body.settlement.rules.version], ['124.0', 2]);
  assert.equal(await savedVersion(r0), 2);

  const customer = { customerName: '周一起', customerPhone: '13955550906' };
  const a = await makeOrder(customer);
  const b = await makeOrder(customer);
  const single = (await front.get(`/api/v1/orders/${a}/checkout-preview?checkOut=2027-09-01`)).body.settlement;
  const g = await front.post('/api/v1/checkout-groups', { orderIds: [a, b], checkOut: '2027-09-01' });
  assert.equal(g.status, 201, g.text);
  assert.equal(g.body.group.total, '280.0');
  for (const id of [a, b]) {
    assert.equal(await savedVersion(id), 3);
    const s = (await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement;
    assert.deepEqual([s.total, s.rules.version], ['140.0', 3]);
    assert.deepEqual({ ...s, orderId: null, kind: null }, { ...single, orderId: null, kind: null });
  }
});

test('I-5 AC7、AC-106、AC-107、FR-009、FR-010：上线前保存（rules_version 为空）、出园日 09-05 的结算原样显示第 2 版', async () => {
  const L = 'TRV3S';
  const pre = gold.find((c) => c.checkOut === '2027-09-05');
  const id = await makeOrder({ nursery: L, orderedOn: '2027-08-20', checkIn: pre.order.checkIn, pickupDate: pre.order.pickupDate });
  const legacy = { ...pre.settlement, orderId: id };
  await srv.db.pool.query('UPDATE orders SET check_out = $2 WHERE id = $1', [id, '2027-09-05']);
  await srv.db.pool.query(
    `INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail, settled_at, settled_by_login, settled_by_name)
     VALUES ($1, 'checkout', '2027-09-05', $2, $3, $4, $5, $6, $7, now(), 'test-it-v3f', '王敏')`,
    [id, legacy.careDays, legacy.minimumFillDays, legacy.surchargeDays, legacy.potsSum, legacy.total, JSON.stringify(legacy)],
  );
  assert.equal(await savedVersion(id), null);
  at(front, '2027-09-10');
  const { rules, ...rest } = (await front.get(`/api/v1/orders/${id}/settlement`)).body.settlement;
  assert.deepEqual(rest, legacy);
  assert.deepEqual(rules, pre.rules);
  assert.equal(rules.version, 2);
  const o = await detailOn(id, '2027-09-10');
  assert.deepEqual(o.rules, { ...pre.rules, basis: 'checkOut' });
  assert.equal(o.settlementSummary.total, '68.0');
  assert.equal(o.timeline[2].since, '2027-09-05');
  assert.equal(o.custodyStartChange, null);
  // 对账单只读 total 与 detail：该行应收 68.0，且与 rules_version 无关
  const stmt = async () => (await at(fin, '2027-09-10').get(`/api/v1/statements?nursery=${L}&month=2027-09`)).body;
  const rowOf = (s) => s.sections.flatMap((x) => x.rows).find((r) => r.id === id);
  const before1 = await stmt();
  assert.equal(rowOf(before1).total, '68.0');
  await srv.db.pool.query('UPDATE settlements SET rules_version = 3 WHERE order_id = $1', [id]);
  assert.deepEqual(await stmt(), before1);
  await srv.db.pool.query('UPDATE settlements SET rules_version = NULL WHERE order_id = $1', [id]);
});

test('I-6 AC11、FR-012、FR-014、AC-108：今天 09-14，计数、筛选、排序、导出与逐张状态一致', async () => {
  const L = 'TRV3L';
  const mk = (pickupDate, extra = {}) => makeOrder({ nursery: L, orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate, customerName: '钱多', customerPhone: '13812340914', ...extra });
  const A = await mk('2027-09-20');
  const B = await mk('2027-09-12');
  const C = await mk('2027-09-10');
  const D = await mk('2027-09-09');
  const E = await mk('2027-07-20', { orderedOn: '2027-07-01', checkIn: '2027-07-01' });
  const F = await mk('2027-09-10');
  for (const date of ['2027-07-20', '2027-07-25']) {
    assert.equal((await at(front, date).post(`/api/v1/orders/${E}/notices`, { date })).status, 201);
  }
  const t = await at(boss, '2027-08-25').post(`/api/v1/orders/${E}/transfer`, {});
  assert.equal(t.status, 200, t.text);
  assert.equal((await at(front, '2027-09-05').post(`/api/v1/orders/${F}/checkout`, { checkOut: '2027-09-05' })).status, 201);

  const list = async (q = '') => (await at(front, '2027-09-14').get(`/api/v1/orders?nursery=${L}&pageSize=100${q}`)).body;
  const all = await list();
  assert.equal(all.rules.version, 3);
  const expect = { [A]: 'boarding', [B]: 'awaiting_pickup', [C]: 'custody', [D]: 'custody', [E]: 'pending_disposal', [F]: 'closed' };
  for (const item of all.items) assert.equal(item.status.code, expect[item.id], item.id);
  for (const id of Object.keys(expect)) assert.equal((await detailOn(id, '2027-09-14')).status.code, expect[id], id);
  assert.deepEqual(
    [all.counts.boarding, all.counts.awaiting_pickup, all.counts.custody, all.counts.pending_disposal, all.counts.closed],
    [1, 1, 2, 1, 1],
  );
  const ids = (b) => b.items.map((i) => i.id).sort();
  assert.deepEqual(ids(await list('&status=custody')), [C, D].sort());
  assert.deepEqual(ids(await list('&status=pending_disposal')), [E]);
  assert.deepEqual(ids(await list('&status=awaiting_pickup')), [B]);
  // 按状态排序（现有规则：待处置 → 代管 → 待取 → 在养 → 已结束；同状态按约定取回日升序）用的是第 3 版算出的状态
  assert.deepEqual((await list('&sort=status')).items.map((i) => i.id), [E, D, C, B, A, F]);
  // 按第 2 版，D 在 09-14 仍是待取（第 2 版代管从 09-15 起）；按第 3 版已是代管
  assert.equal((await list('&status=custody')).items.find((i) => i.id === D).status.custodyDay, 2);
  for (const status of ['custody', 'pending_disposal']) {
    const ex = (await at(boss, '2027-09-14').get(`/api/v1/exports/orders?nursery=${L}&status=${status}`)).body;
    assert.deepEqual(ids(ex), ids(await list(`&status=${status}`)));
    for (const item of ex.items) assert.equal(item.customerPhoneMasked, '138****0914');
  }
});

test('I-7 AC10、FR-013：约定取回日 09-10，主管 10-13 转待处置 409（earliestOn 10-14），10-14 受理', async () => {
  const id = await makeOrder({ orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  for (const date of ['2027-09-10', '2027-09-20']) {
    assert.equal((await at(front, date).post(`/api/v1/orders/${id}/notices`, { date })).status, 201);
  }
  const no = await at(boss, '2027-10-13').post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(no.status, 409, no.text);
  assert.equal(no.body.error.code, 'transfer_conditions_unmet');
  assert.deepEqual(no.body.error.transfer.items.find((i) => i.key === 'custody_days'), { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-10-14' });
  assert.equal((await detailOn(id, '2027-10-13')).status.code, 'custody');
  const d = await detailOn(id, '2027-10-13');
  assert.equal(d.transfer.items.find((i) => i.key === 'custody_days').earliestOn, '2027-10-14');
  const ok = await at(boss, '2027-10-14').post(`/api/v1/orders/${id}/transfer`, {});
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await detailOn(id, '2027-10-14')).status.code, 'pending_disposal');
});

test('I-8 AC-105、ER-1：今天 09-15 登记 09-12～09-14 暂停 422 status_regress，没有保存', async () => {
  const id = await makeOrder({ orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const r = await at(front, '2027-09-15').post(`/api/v1/orders/${id}/pauses`, { startsOn: '2027-09-12', returnsOn: '2027-09-14' });
  assert.equal(r.status, 422, r.text);
  assert.deepEqual(r.body.error.fields.map((f) => [f.code, f.args]), [['status_regress', { from: 'custody', to: 'awaiting_pickup', custodyStart: '2027-09-17' }]]);
  const o = await detailOn(id, '2027-09-15');
  assert.equal(o.status.code, 'custody');
  assert.equal((await srv.db.pool.query('SELECT count(*)::int AS n FROM order_pauses WHERE order_id = $1', [id])).rows[0].n, 0);
});

test('I-9 AC-109、FR-022：带 rules、version 等参数一律 400 invalid_query（unknown），不能切换版本', async () => {
  const id = await makeOrder({ orderedOn: '2027-09-01', checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  at(front, '2027-09-20');
  for (const path of [
    `/api/v1/orders?nursery=${N}&rules=2`,
    `/api/v1/orders/${id}?rulesVersion=2`,
    `/api/v1/orders/${id}/checkout-preview?checkOut=2027-09-20&rules=2`,
    `/api/v1/orders/${id}/renewal-preview?renewOn=2027-09-20&version=2`,
  ]) {
    const r = await front.get(path);
    assert.equal(r.status, 400, path);
    assert.equal(r.body.error.code, 'invalid_query');
  }
  assert.equal((await front.get(`/api/v1/orders/${id}/checkout-preview?checkOut=2027-09-20`)).body.settlement.rules.version, 3);
});

test('I-10 AC-110：今天 09-05 财务办理出园、续寄、一起结账、转待处置都是 403 finance_read_only', async () => {
  const id = await makeOrder();
  at(fin, '2027-09-05');
  for (const [path, body] of [
    [`/api/v1/orders/${id}/checkout`, { checkOut: '2027-09-05' }],
    [`/api/v1/orders/${id}/renewal`, { renewOn: '2027-09-05', newPickupDate: '2027-09-30' }],
    ['/api/v1/checkout-groups', { orderIds: [id, 'x'], checkOut: '2027-09-05' }],
    [`/api/v1/orders/${id}/transfer`, {}],
  ]) {
    const r = await fin.post(path, body);
    assert.equal(r.status, 403, path);
    assert.equal(r.body.error.reason, 'finance_read_only');
  }
  assert.equal((await detailOn(id, '2027-09-05')).status.code, 'custody');
});
