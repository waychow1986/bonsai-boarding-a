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

test('EX-1、EX-4：运维脚本登记的新单在列表中为在养、出园日为空', async () => {
  const today = todayIn('Asia/Shanghai', new Date());
  const r = runScript(['create'], {
    id: 'JY99ZZ0001', nursery: 'ZZ', orderedOn: addDays(today, -6), checkIn: addDays(today, -5), pickupDate: addDays(today, 10),
    pots: [{ diameterCm: 32, dailyPrice: 4.5 }],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '已登记 JY99ZZ0001');
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-script', name: '脚本', role: 'front', password: 'script-pw' });
  const c = client(srv);
  await c.login('test-it-script', 'script-pw');
  const list = await c.get('/api/v1/orders?nursery=ZZ');
  assert.equal(list.body.items.length, 1);
  assert.equal(list.body.items[0].status.code, 'boarding');
  assert.equal(list.body.items[0].checkOut, null);
});

test('错误输入时输出现有登记的消息并以非 0 退出', () => {
  const base = { id: 'JY99ZZ0002', nursery: 'ZZ', orderedOn: '2027-01-01', checkIn: '2027-01-02', pickupDate: '2027-01-10', pots: [{ diameterCm: 30, dailyPrice: 3 }] };
  const cases = [
    [{ ...base, id: 'JY99ZZ0001' }, '寄养单 JY99ZZ0001 已存在'],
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
