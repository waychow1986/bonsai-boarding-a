import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { startServer, client, hook } from './helpers.mjs';
import { addDays, todayIn } from '../src/domain/dates.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
let srv;

before(async () => { srv = await startServer(); });
after(async () => { await srv?.close(); });

function runScript(args, input) {
  return spawnSync(process.execPath, [`${ROOT}scripts/orders.mjs`, ...args], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { ...process.env, PGOPTIONS: `-c search_path=${srv.db.schema}` },
    encoding: 'utf8',
  });
}

test('EX-1、EX-4、AC-18：运维脚本登记的新单由系统给号，在列表中为在养、出园日为空（计划 8.4 修改）', async () => {
  const today = todayIn('Asia/Shanghai', new Date());
  const orderedOn = addDays(today, -6);
  const r = runScript(['create'], {
    nursery: 'ZZ', orderedOn, checkIn: addDays(today, -5), pickupDate: addDays(today, 10),
    pots: [{ diameterCm: 32, dailyPrice: 4.5 }], customerName: '王小明', customerPhone: '13812345678',
  });
  assert.equal(r.status, 0, r.stderr);
  const expected = `JY${orderedOn.slice(2, 4)}ZZ0001`;
  assert.equal(r.stdout.trim(), `已登记 ${expected}`);
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-script', name: '脚本', role: 'front', password: 'script-pw' });
  const c = client(srv);
  await c.login('test-it-script', 'script-pw');
  const list = await c.get('/api/v1/orders?nursery=ZZ');
  assert.equal(list.body.items.length, 1);
  assert.equal(list.body.items[0].status.code, 'boarding');
  assert.equal(list.body.items[0].checkOut, null);
  assert.equal(list.body.items[0].id, expected);
  assert.equal(list.body.items[0].idSource, 'system');
});

test('错误输入时输出现有登记的消息并以非 0 退出', () => {
  const base = { nursery: 'ZZ', orderedOn: '2027-01-01', checkIn: '2027-01-02', pickupDate: '2027-01-10', pots: [{ diameterCm: 30, dailyPrice: 3 }] };
  const cases = [
    // R12、AC-112：传入单号即报错、不登记（原“单号已存在”用例，计划 8.4 修改）
    [{ ...base, id: 'JY27ZZ0001' }, '单号由系统给出，不能传入单号（请去掉 id）。'],
    [{ ...base, id: '' }, '单号由系统给出，不能传入单号（请去掉 id）。'],
    [{ ...base, pickupDate: '2027-01-01' }, '约定取回日不能早于进园日'],
    [{ ...base, pots: [] }, '至少要有一盆'],
    [{ ...base, orderedOn: '2026-02-30' }, 'orderedOn 不是 YYYY-MM-DD 格式'],
  ];
  for (const [input, message] of cases) {
    const r = runScript(['create'], input);
    assert.notEqual(r.status, 0);
    assert.equal(r.stderr.trim(), message);
    assert.equal(r.stdout, '');
  }
  const bad = runScript(['create'], 'not json');
  assert.notEqual(bad.status, 0);
});

test('AC-111、AC-112：流水编满时不登记；换年从 0001 起', async () => {
  const base = {
    nursery: 'TS', checkIn: '2027-01-02', pickupDate: '2027-01-10', pots: [{ diameterCm: 30, dailyPrice: 3 }],
    customerName: '王小明', customerPhone: '13812345678', // 004 FR-002：登记必须给出客户资料
  };
  assert.equal(runScript(['create'], { ...base, orderedOn: '2027-01-01' }).stdout.trim(), '已登记 JY27TS0001');
  await srv.db.pool.query("UPDATE order_serials SET last_serial = 9999 WHERE nursery = 'TS' AND year = 2027");
  const full = runScript(['create'], { ...base, orderedOn: '2027-01-01' });
  assert.equal(full.status, 1);
  assert.equal(full.stderr.trim(), '苗圃 TS 2027 年的流水已编到 JY27TS9999，不能再给号。请联系运维处理。');
  assert.equal(full.stdout, '');
  const next = runScript(['create'], { ...base, orderedOn: '2028-01-01', checkIn: '2028-01-02', pickupDate: '2028-01-10' });
  assert.equal(next.stdout.trim(), '已登记 JY28TS0001');
  const { rows } = await srv.db.pool.query("SELECT id FROM orders WHERE nursery = 'TS' ORDER BY id");
  assert.deepEqual(rows.map((r) => r.id), ['JY27TS0001', 'JY28TS0001']);
});
