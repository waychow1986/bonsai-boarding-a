import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';

let srv;
const N = 'TAUTH';
const ORDER = 'JY27AU0001';

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-a', name: '王敏', role: 'front', password: 'pw-a-123' });
  assert.equal((await hook(srv, 'POST', '/api/test/orders', {
    id: ORDER, nursery: N, orderedOn: '2027-05-18', checkIn: '2027-05-20', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: 4 }],
  })).status, 201);
});
after(async () => { await srv?.close(); });

test('AC16、AC-113：未登录访问全部接口 401，数据不变', async () => {
  const anon = client(srv);
  anon.today = '2027-07-09';
  const calls = [
    ['GET', '/api/v1/me'], ['GET', '/api/v1/orders'], ['GET', `/api/v1/orders/${ORDER}`],
    ['GET', `/api/v1/orders/${ORDER}/settlement`], ['GET', `/api/v1/orders/${ORDER}/checkout-preview`], ['GET', `/api/v1/orders/${ORDER}/renewal-preview`],
    ['POST', `/api/v1/orders/${ORDER}/notices`, { date: '2027-07-01' }],
    ['POST', `/api/v1/orders/${ORDER}/checkout`, { checkOut: '2027-07-01' }],
    ['POST', `/api/v1/orders/${ORDER}/renewal`, { renewOn: '2027-07-01', newOrderId: 'JY27AU0099', newPickupDate: '2027-08-01' }],
    ['POST', `/api/v1/orders/${ORDER}/transfer`, {}],
  ];
  for (const [method, path, body] of calls) {
    const r = await anon.request(method, path, { body });
    assert.equal(r.status, 401, path);
    assert.equal(r.body.error.code, 'unauthenticated');
    assert.ok(!r.text.includes('2027-05-20'), `${path} 泄露了数据`);
  }
  const c = client(srv);
  await c.login('test-it-a', 'pw-a-123');
  c.today = '2027-07-09';
  const o = (await c.get(`/api/v1/orders/${ORDER}`)).body.order;
  assert.deepEqual([o.checkOut, o.notices.length, o.renewedTo], [null, 0, null]);
  assert.equal((await c.get('/api/v1/orders/JY27AU0099')).status, 404);
});

test('未登录打开页面 302 到登录页，带 next', async () => {
  for (const path of ['/orders', `/orders/${ORDER}`, `/orders/${ORDER}/checkout`, `/orders/${ORDER}/settlement`, `/orders/${ORDER}/renew`, `/orders/${ORDER}/transfer`]) {
    const r = await fetch(srv.base + path, { redirect: 'manual' });
    assert.equal(r.status, 302, path);
    assert.equal(r.headers.get('location'), `/login?reason=required&next=${encodeURIComponent(path)}`);
  }
  const root = await fetch(`${srv.base}/`, { redirect: 'manual' });
  assert.equal(root.headers.get('location'), '/login?reason=required');
  const login = await fetch(`${srv.base}/login`);
  assert.equal(login.status, 200);
  assert.match(await login.text(), /苗圃寄养/);
});

test('AC16 细化：不存在的账号与错误密码响应相同；正确密码可以登录', async () => {
  const a = await client(srv).login('test-nobody', 'whatever');
  const b = await client(srv).login('test-it-a', 'wrong');
  assert.equal(a.status, 401);
  assert.deepEqual(a.body, b.body);
  assert.equal(a.body.error.message, '账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。');
  const c = client(srv);
  const ok = await c.login('test-it-a', 'pw-a-123');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.account, { login: 'test-it-a', name: '王敏', role: 'front', roleLabel: '前台' });
  assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
  assert.match(ok.headers.get('set-cookie'), /SameSite=Lax/);
  assert.equal((await c.get('/api/v1/me')).status, 200);
  // 退出后失效
  assert.equal((await c.request('DELETE', '/api/v1/session')).status, 204);
  assert.equal((await c.get('/api/v1/me')).status, 401);
});

test('经 HTTPS 转发的请求，Cookie 加 Secure', async () => {
  const r = await client(srv).request('POST', '/api/v1/session', { body: { login: 'test-it-a', password: 'pw-a-123' }, headers: { 'x-forwarded-proto': 'https' } });
  assert.match(r.headers.get('set-cookie'), /Secure/);
});

test('AC-101：锁定 15 分钟（登录时钟）', async () => {
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-lock', name: '锁', role: 'front', password: 'lock-pw' });
  const t0 = Date.parse('2030-01-01T00:00:00Z');
  const c = client(srv);
  const at = (ms) => { c.authNow = new Date(t0 + ms).toISOString(); };
  at(0);
  for (let i = 0; i < 5; i += 1) assert.equal((await c.login('test-it-lock', 'bad')).status, 401);
  at(60_000);
  assert.equal((await c.login('test-it-lock', 'lock-pw')).status, 401);
  at(15 * 60_000 - 1000);
  assert.equal((await c.login('test-it-lock', 'lock-pw')).status, 401);
  at(15 * 60_000);
  assert.equal((await c.login('test-it-lock', 'lock-pw')).status, 200);
});

test('AC-101 并发：同一账号同时发出 20 次错误密码，账号被锁定、锁定不被延长', async () => {
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-burst', name: '并发', role: 'front', password: 'burst-pw' });
  const t0 = Date.parse('2032-01-01T00:00:00Z');
  const burst = Array.from({ length: 20 }, () => {
    const c = client(srv);
    c.authNow = new Date(t0).toISOString();
    return c.login('test-it-burst', 'bad');
  });
  for (const r of await Promise.all(burst)) assert.equal(r.status, 401);
  const c = client(srv);
  c.authNow = new Date(t0 + 60_000).toISOString();
  assert.equal((await c.login('test-it-burst', 'burst-pw')).status, 401, '20 次并发输错后应已锁定');
  c.authNow = new Date(t0 + 15 * 60_000).toISOString();
  assert.equal((await c.login('test-it-burst', 'burst-pw')).status, 200, '锁定从第 5 次起算 15 分钟，不被其余并发请求延长');
});

test('AC-102：12 小时无操作退出；业务时钟切换 400 天不退出', async () => {
  const c = client(srv);
  const t0 = Date.parse('2031-01-01T00:00:00Z');
  c.authNow = new Date(t0).toISOString();
  await c.login('test-it-a', 'pw-a-123');
  c.today = '2027-06-01';
  assert.equal((await c.get('/api/v1/orders')).status, 200);
  c.today = '2028-07-05';
  assert.equal((await c.get('/api/v1/orders')).status, 200);
  c.today = null;
  c.authNow = new Date(t0 + 11 * 3_600_000 + 59 * 60_000).toISOString();
  assert.equal((await c.get('/api/v1/orders')).status, 200);
  c.authNow = new Date(t0 + 23 * 3_600_000 + 59 * 60_000).toISOString();
  const r = await c.get('/api/v1/orders');
  assert.equal(r.status, 401);
  const page = await c.request('GET', '/orders', { raw: true });
  assert.equal(page.status, 302);
});

test('已登录打开登录页：按 next 跳转，不合格的回到 /orders', async () => {
  const c = client(srv);
  await c.login('test-it-a', 'pw-a-123');
  const loc = async (q) => (await c.request('GET', `/login${q}`, { raw: true })).headers.get('location');
  assert.equal(await loc(`?next=${encodeURIComponent('/\\evil.example')}`), '/orders');
  assert.equal(await loc(''), '/orders');
  assert.equal(await loc(`?next=${encodeURIComponent(`/orders/${ORDER}`)}`), `/orders/${ORDER}`);
  assert.equal(await loc('?next=//evil.example'), '/orders');
});

test('造数入口：没有令牌或令牌不对一律 404；只能碰测试账号与测试苗圃', async () => {
  const r = await fetch(`${srv.base}/api/test/orders`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-token': 'nope' }, body: '{}' });
  assert.equal(r.status, 404);
  assert.equal((await fetch(`${srv.base}/api/test/nurseries/TAUTH`, { method: 'DELETE' })).status, 404);
  assert.equal((await hook(srv, 'POST', '/api/test/accounts', { login: 'admin', name: 'x', role: 'front', password: 'p' })).status, 422);
  assert.equal((await hook(srv, 'DELETE', '/api/test/accounts/test-it-a')).status, 422);
  assert.equal((await hook(srv, 'POST', '/api/test/orders', { id: 'X', nursery: 'QS', orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-01-02', pots: [{ diameterCm: 1, dailyPrice: 1 }] })).status, 422);
  assert.equal((await hook(srv, 'DELETE', '/api/test/nurseries/QS')).status, 422);
  const dup = await hook(srv, 'POST', '/api/test/orders', { id: ORDER, nursery: N, orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-01-02', pots: [{ diameterCm: 1, dailyPrice: 1 }] });
  assert.equal(dup.body.error.message, `寄养单 ${ORDER} 已存在`);
  // 测试时钟头在令牌不对时被忽略
  const c = client(srv);
  await c.login('test-it-a', 'pw-a-123');
  const me = await c.request('GET', '/api/v1/me', { headers: { 'x-test-token': 'nope', 'x-test-now': '2027-07-09' } });
  assert.notEqual(me.body.today, '2027-07-09');
  const bad = await c.request('GET', '/api/v1/me', { headers: { 'x-test-token': srv.testToken, 'x-test-now': 'BADCLOCK' } });
  assert.equal(bad.status, 400);
  assert.ok(!bad.text.includes('BADCLOCK'));
});

test('健康检查与安全响应头', async () => {
  const h = await fetch(`${srv.base}/healthz`);
  assert.deepEqual(await h.json(), { status: 'ok' });
  const login = await fetch(`${srv.base}/login`);
  assert.equal(login.headers.get('content-security-policy'), "default-src 'self'");
  assert.equal(login.headers.get('cache-control'), 'no-store');
  assert.equal(login.headers.get('x-content-type-options'), 'nosniff');
});
