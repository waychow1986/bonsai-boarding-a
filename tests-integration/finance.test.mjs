// 财务角色、主管所属苗圃与账号脚本（005 计划 8.2：AC10、AC-110、FR-001～FR-003、FR-110～FR-112、EX-3、EX-5、EX-6）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { hashPassword } from '../src/auth/passwords.mjs';
import { startServer, client, hook } from './helpers.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
let srv;

before(async () => { srv = await startServer(); });
after(async () => { await srv?.close(); });

const CONSTRAINTS = `SELECT conname, oid FROM pg_constraint WHERE conrelid = 'accounts'::regclass
  AND conname IN ('accounts_role_allowed', 'accounts_nursery_supervisor', 'accounts_nursery_format') ORDER BY conname`;

test('FR-003：从上线前结构迁移；旧约束被替换；重复执行三条约束不重建；原账号照常登录', async () => {
  const full = await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8');
  const oldSchema = full.slice(0, full.indexOf('-- ---------- 财务角色、主管所属苗圃、一起结账'));
  assert.ok(oldSchema.length > 100 && !oldSchema.includes('finance'));
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  try {
    await pool.query(oldSchema);
    const hash = await hashPassword('old-pw-1');
    await pool.query(`INSERT INTO accounts (login, name, role, password_hash) VALUES ('test-old-f', '旧前台', 'front', $1), ('test-old-s', '旧主管', 'supervisor', $1)`, [hash]);
    await assert.rejects(pool.query(`INSERT INTO accounts (login, name, role, password_hash) VALUES ('x', 'x', 'finance', 'h')`));
    await migrate(pool);
    const first = (await pool.query(CONSTRAINTS)).rows;
    assert.deepEqual(first.map((r) => r.conname), ['accounts_nursery_format', 'accounts_nursery_supervisor', 'accounts_role_allowed']);
    const roleChecks = (await pool.query(`SELECT conname FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%role%' AND pg_get_constraintdef(oid) NOT LIKE '%finance%' AND conname <> 'accounts_nursery_supervisor'`)).rows;
    assert.deepEqual(roleChecks, [], '上线前的角色约束已不在');
    await migrate(pool);
    assert.deepEqual((await pool.query(CONSTRAINTS)).rows.map((r) => r.oid), first.map((r) => r.oid), '第二次执行不重建');
    await pool.query(`INSERT INTO accounts (login, name, role, password_hash) VALUES ('test-new-fin', '财务', 'finance', 'h')`);
    // 007：前台也可登记所属苗圃，财务仍不能
    await pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-old-f'`);
    await assert.rejects(pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-new-fin'`));
    await assert.rejects(pool.query(`UPDATE accounts SET nursery = 'qs' WHERE login = 'test-old-s'`));
    await pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-old-s'`);
    assert.deepEqual((await pool.query(`SELECT login, nursery FROM accounts ORDER BY login`)).rows,
      [{ login: 'test-new-fin', nursery: null }, { login: 'test-old-f', nursery: 'QS' }, { login: 'test-old-s', nursery: 'QS' }]);
    assert.deepEqual((await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'settlements' AND column_name = 'group_id'`, [schema])).rows.length, 1);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
  // 原账号（在服务的库中按同一做法建）登录后 /me 不变，主管多 nursery: null
  await srv.db.pool.query(`INSERT INTO accounts (login, name, role, password_hash) VALUES ('test-pre-f', '前台旧', 'front', $1), ('test-pre-s', '主管旧', 'supervisor', $1)`, [await hashPassword('pre-pw')]);
  const f = client(srv);
  const s = client(srv);
  assert.deepEqual((await f.login('test-pre-f', 'pre-pw')).body.account, { login: 'test-pre-f', name: '前台旧', role: 'front', roleLabel: '前台' });
  assert.deepEqual((await f.get('/api/v1/me')).body.account, { login: 'test-pre-f', name: '前台旧', role: 'front', roleLabel: '前台' });
  assert.deepEqual((await s.login('test-pre-s', 'pre-pw')).body.account, { login: 'test-pre-s', name: '主管旧', role: 'supervisor', roleLabel: '主管', nursery: null });
  assert.deepEqual((await s.get('/api/v1/me')).body.account, { login: 'test-pre-s', name: '主管旧', role: 'supervisor', roleLabel: '主管', nursery: null });
});

function runScript(args, input = 'script-pw-1\n') {
  return spawnSync(process.execPath, [`${ROOT}scripts/accounts.mjs`, ...args], {
    input, env: { ...process.env, PGOPTIONS: `-c search_path=${srv.db.schema}` }, encoding: 'utf8',
  });
}

test('AC-110：账号脚本 --role finance、--nursery；不带 --nursery 时保留；参数问题退出码 2', async () => {
  let r = runScript(['upsert', '--login', 'test-sc-fin', '--name', '财务丙', '--role', 'finance']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '已新建账号 test-sc-fin（财务）');
  r = runScript(['upsert', '--login', 'test-sc-boss', '--name', '主管丙', '--role', 'supervisor', '--nursery', 'QS']);
  assert.equal(r.stdout.trim(), '已新建账号 test-sc-boss（主管），所属苗圃 QS');
  r = runScript(['upsert', '--login', 'test-sc-boss', '--name', '主管丙', '--role', 'supervisor']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-boss（主管），所属苗圃 QS');
  r = runScript(['upsert', '--login', 'test-sc-boss2', '--name', '主管丁', '--role', 'supervisor']);
  assert.equal(r.stdout.trim(), '已新建账号 test-sc-boss2（主管），没有登记所属苗圃');
  // 007：主管改前台保留所属苗圃
  r = runScript(['upsert', '--login', 'test-sc-boss', '--name', '主管丙', '--role', 'front']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-boss（前台），所属苗圃 QS');
  assert.equal((await srv.db.pool.query(`SELECT nursery FROM accounts WHERE login = 'test-sc-boss'`)).rows[0].nursery, 'QS');
  r = runScript(['upsert', '--login', 'test-sc-front', '--name', '前台丙', '--role', 'front', '--nursery', 'QS']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '已新建账号 test-sc-front（前台），所属苗圃 QS');
  r = runScript(['upsert', '--login', 'test-sc-fin', '--name', '财务丙', '--role', 'finance', '--nursery', 'QS']);
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), '只有前台和主管可以设定所属苗圃（--nursery）。');
  assert.equal((await srv.db.pool.query(`SELECT role, nursery FROM accounts WHERE login = 'test-sc-fin'`)).rows[0].role, 'finance', '账号不变');
  r = runScript(['upsert', '--login', 'x', '--name', 'x', '--role', 'supervisor', '--nursery', 'qs']);
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), '所属苗圃须为苗圃代码（大写字母或数字，2～16 位）。');
  r = runScript(['upsert', '--login', 'x', '--name', 'x', '--role', 'boss']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /front\|supervisor\|finance/);
  const c = client(srv);
  const login = await c.login('test-sc-fin', 'script-pw-1');
  assert.deepEqual(login.body.account, { login: 'test-sc-fin', name: '财务丙', role: 'finance', roleLabel: '财务' });
});

test('I-12（007）：前台登记所属苗圃；不带 --nursery 保留；前台与主管互改保留；改为财务清除、再改回前台为没有；格式不对退出码 2', async () => {
  const nurseryOf = async (login) => (await srv.db.pool.query('SELECT nursery FROM accounts WHERE login = $1', [login])).rows[0].nursery;
  let r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front']);
  assert.equal(r.stdout.trim(), '已新建账号 test-sc-f7（前台），没有登记所属苗圃');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front', '--nursery', 'LS']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（前台），所属苗圃 LS');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（前台），所属苗圃 LS');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'supervisor']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（主管），所属苗圃 LS');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（前台），所属苗圃 LS');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'finance']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（财务）');
  assert.equal(await nurseryOf('test-sc-f7'), null);
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front']);
  assert.equal(r.stdout.trim(), '已更新账号 test-sc-f7（前台），没有登记所属苗圃');
  r = runScript(['upsert', '--login', 'test-sc-f7', '--name', '前台七', '--role', 'front', '--nursery', 'ls']);
  assert.equal(r.status, 2);
  assert.equal(r.stderr.trim(), '所属苗圃须为苗圃代码（大写字母或数字，2～16 位）。');
  assert.equal(await nurseryOf('test-sc-f7'), null, '账号不变');
});

test('POST /api/test/accounts：finance 与 nursery 规则', async () => {
  const post = (body) => hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-acc', name: '甲', password: 'pw', ...body });
  assert.deepEqual((await post({ role: 'finance' })).body.account, { login: 'test-it-acc', name: '甲', role: 'finance', roleLabel: '财务' });
  // 007：前台可带测试苗圃；财务带、非测试苗圃 422
  const f = await post({ role: 'front', nursery: 'TQS1' });
  assert.equal(f.status, 200);
  assert.deepEqual(f.body.account, { login: 'test-it-acc', name: '甲', role: 'front', roleLabel: '前台' }, 'accountView 不变：前台不带 nursery');
  assert.equal((await srv.db.pool.query(`SELECT nursery FROM accounts WHERE login = 'test-it-acc'`)).rows[0].nursery, 'TQS1');
  for (const body of [{ role: 'front', nursery: 'QS' }, { role: 'supervisor', nursery: 'QS' }, { role: 'finance', nursery: 'TQS1' }]) {
    const r = await post(body);
    assert.equal(r.status, 422, JSON.stringify(body));
    assert.equal(r.body.error.message, '只有前台和主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。');
  }
  assert.equal((await post({ role: 'supervisor', nursery: 'TQS1' })).body.account.nursery, 'TQS1');
  assert.equal((await post({ role: 'supervisor' })).body.account.nursery, 'TQS1', '不带键时保留');
  assert.equal((await post({ role: 'supervisor', nursery: null })).body.account.nursery, null);
  assert.equal((await post({ role: 'boss' })).body.error.message, '角色只能是 front、supervisor 或 finance。');
});

const WRITES = (id) => [
  ['POST', `/api/v1/orders/${id}/notices`, { date: '2027-06-20' }],
  ['POST', `/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-20' }],
  ['POST', `/api/v1/orders/${id}/renewal`, { renewOn: '2027-06-20', newPickupDate: '2027-06-30' }],
  ['POST', `/api/v1/orders/${id}/transfer`, {}],
  ['POST', `/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-21', returnsOn: '2027-06-22' }],
  ['PATCH', `/api/v1/orders/${id}/pauses/1`, { returnsOn: '2027-06-26' }],
  ['POST', `/api/v1/orders/${id}/pauses/1/revoke`, {}],
  ['POST', `/api/v1/orders/${id}/void`, { reason: '财务试作废' }],
  ['POST', `/api/v1/orders/${id}/move`, { toNursery: 'TFI2' }],
  ['POST', '/api/v1/checkout-groups', { orderIds: [id, 'x'], checkOut: '2027-06-20' }],
  ['POST', `/api/v1/orders/${id}/receipts`, {}],
];

test('AC10：财务对每个写操作 403 finance_read_only，单子不变；带多余查询参数时 400；只读接口可用；寄养单导出 403', async () => {
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-fin2', name: '财务乙', role: 'finance', password: 'fin-pw' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-fb', name: '主管乙', role: 'supervisor', password: 'fb-pw' });
  const mk = async (nursery) => (await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10', pots: [{ diameterCm: 25, dailyPrice: '4.00' }],
  })).body.order.id;
  await mk('TFI2');
  const id = await mk('TFI1');
  const boss = client(srv);
  await boss.login('test-it-fb', 'fb-pw');
  boss.today = '2027-06-20';
  assert.equal((await boss.post(`/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-23', returnsOn: '2027-06-24' })).status, 201);
  const fin = client(srv);
  await fin.login('test-it-fin2', 'fin-pw');
  fin.today = '2027-06-20';
  const detail = async () => (await boss.get(`/api/v1/orders/${id}`)).text;
  const before = await detail();
  for (const [method, path, body] of WRITES(id)) {
    const r = await fin.request(method, path, { body });
    assert.equal(r.status, 403, `${method} ${path}`);
    assert.equal(r.body.error.reason, 'finance_read_only');
    assert.equal(r.body.error.message, '财务账号不能办理寄养单业务。');
    const q = await fin.request(method, `${path}?x=1`, { body });
    assert.equal(q.status, 400, `${method} ${path}?x=1`);
  }
  // 请求体不是 JSON 也一样先被拒绝
  assert.equal((await fin.request('POST', `/api/v1/orders/${id}/checkout`, { headers: { 'content-type': 'text/plain' } })).status, 403);
  assert.equal((await fin.request('POST', `/api/v1/orders/${id}/receipts`, { headers: { 'content-type': 'text/plain' } })).status, 403);
  assert.equal(await detail(), before, '单子不变');
  assert.equal(Number((await srv.db.pool.query('SELECT count(*) FROM settlements')).rows[0].count), 0);
  assert.equal((await fin.get('/api/v1/orders?nursery=TFI1')).status, 200);
  const d = await fin.get(`/api/v1/orders/${id}`);
  assert.equal(d.status, 200);
  assert.deepEqual(d.body.permissions, {
    canCheckout: false, canRenew: false, canNote: false, canTransfer: false, transferDeniedReason: 'finance', canPause: false,
    pauseDeniedReason: 'finance', canVoid: false, voidDeniedReason: 'finance', canMove: false, moveDeniedReason: 'finance', actionsDeniedReason: 'finance',
  });
  assert.equal((await fin.get(`/api/v1/orders/${id}/checkout-preview`)).status, 200);
  const ex = await fin.get('/api/v1/exports/orders?nursery=TFI1');
  assert.equal(ex.status, 403);
  assert.equal(ex.body.error.message, '只有主管可以导出寄养单。');
  // 主管、前台的 permissions 与本次之前相同（EX-3）
  assert.deepEqual((await boss.get(`/api/v1/orders/${id}`)).body.permissions, {
    canCheckout: true, canRenew: true, canNote: true, canTransfer: true, transferDeniedReason: null, canPause: true, pauseDeniedReason: null,
    canVoid: true, voidDeniedReason: null, canMove: true, moveDeniedReason: null, actionsDeniedReason: null,
  });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-ff', name: '前台乙', role: 'front', password: 'ff-pw' });
  const front = client(srv);
  await front.login('test-it-ff', 'ff-pw');
  front.today = '2027-06-20';
  assert.deepEqual((await front.get(`/api/v1/orders/${id}`)).body.permissions, {
    canCheckout: true, canRenew: true, canNote: true, canTransfer: false, transferDeniedReason: 'role', canPause: true, pauseDeniedReason: null,
    canVoid: false, voidDeniedReason: 'role', canMove: true, moveDeniedReason: null, actionsDeniedReason: null,
  });
  // 前台、主管的写操作照常（EX-5）
  assert.equal((await front.post(`/api/v1/orders/${id}/notices`, { date: '2027-06-20' })).status, 201);
});
