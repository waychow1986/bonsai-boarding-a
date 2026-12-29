import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
const PASSWORD = 'Very-Secret-Pw-9137';

before(async () => { srv = await startServer(); });
after(async () => { await srv?.close(); });

test('AC-115：登录成功、失败、锁定后日志中没有密码、Cookie、令牌与请求体', async () => {
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-log', name: '日志', role: 'front', password: PASSWORD });
  const c = client(srv);
  assert.equal((await c.login('test-it-log', PASSWORD)).status, 200);
  const cookieValue = c.cookie.split('=')[1];
  await c.get('/api/v1/orders?id=JY27SECRET01');
  for (let i = 0; i < 6; i += 1) await client(srv).login('test-it-log', `${PASSWORD}-wrong-${i}`);
  await client(srv).login('test-it-log', PASSWORD); // 锁定中
  const all = srv.logs.join('');
  assert.ok(srv.logs.length > 5);
  for (const secret of [PASSWORD, cookieValue, srv.testToken, 'JY27SECRET01', 'test-it-log']) {
    assert.ok(!all.includes(secret), `日志中出现了不该写的内容`);
  }
  for (const line of srv.logs) {
    const entry = JSON.parse(line);
    assert.ok(entry.time && entry.level && entry.event);
  }
  assert.ok(srv.logs.some((l) => JSON.parse(l).event === 'auth.login'));
  assert.ok(srv.logs.some((l) => JSON.parse(l).route === '/api/v1/orders'));
});

test('AC-115：作废后日志中不出现作废原因、单号', async () => {
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-logboss', name: '日志主管', role: 'supervisor', password: PASSWORD });
  const r = await hook(srv, 'POST', '/api/test/orders', { nursery: 'TLOG1', orderedOn: '2027-05-01', checkIn: '2027-05-02', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: '4.00' }] });
  const id = r.body.order.id;
  const c = client(srv);
  await c.login('test-it-logboss', PASSWORD);
  const reason = '客户隐私原因-ZFYY7731';
  c.today = '2027-05-20';
  assert.equal((await c.post(`/api/v1/orders/${id}/void`, { reason: '' })).status, 422);
  assert.equal((await c.post(`/api/v1/orders/${id}/void`, { reason })).status, 200);
  assert.equal((await c.post(`/api/v1/orders/${id}/void`, { reason })).status, 409);
  const all = srv.logs.join('');
  assert.ok(!all.includes('ZFYY7731'), '日志中出现了作废原因');
  assert.ok(!all.includes(id), '日志中出现了单号');
  assert.ok(srv.logs.some((l) => JSON.parse(l).route === '/api/v1/orders/:id/void'));
});
