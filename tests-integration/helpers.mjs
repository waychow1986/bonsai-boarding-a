// 集成测试的共用设施：每个测试文件在 dev 库中新建一个 it_ 开头的临时模式，结束时删除（依赖声明 sharing 一节）。

import { randomBytes } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';

export async function createTestDb() {
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  await migrate(pool);
  return {
    pool,
    schema,
    async close() {
      await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

/** 在进程内启动服务（真实 HTTP、真实 dev 库的临时模式）。logs 收集日志行。 */
export async function startServer({ testToken = 'it-test-token', timeZone = 'Asia/Shanghai', db: givenDb = null } = {}) {
  const { createServer } = await import('node:http');
  const { createApp } = await import('../src/server/app.mjs');
  const { createLogger } = await import('../src/server/log.mjs');
  const db = givenDb ?? await createTestDb();
  const logs = [];
  const log = createLogger((line) => logs.push(line));
  const server = createServer(createApp({ pool: db.pool, config: { timeZone, testToken }, log }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    db, base, logs, testToken,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}

/** 一个带 Cookie 的客户端；today 设定业务时钟 X-Test-Now，authNow 设定登录时钟。 */
export function client(srv) {
  let cookie = null;
  const c = {
    today: null,
    authNow: null,
    async request(method, path, { body, headers = {}, raw = false } = {}) {
      const h = { ...headers };
      if (cookie) h.cookie = cookie;
      if (c.today || c.authNow) h['x-test-token'] = srv.testToken;
      if (c.today) h['x-test-now'] = c.today;
      if (c.authNow) h['x-test-auth-now'] = c.authNow;
      if (body !== undefined) h['content-type'] = 'application/json';
      const res = await fetch(srv.base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const value = setCookie.split(';')[0];
        cookie = value.endsWith('=') ? null : value;
      }
      if (raw) return res;
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers, text };
    },
    get: (path, opts) => c.request('GET', path, opts),
    post: (path, body, opts) => c.request('POST', path, { ...opts, body }),
    async login(login, password) {
      return c.post('/api/v1/session', { login, password });
    },
    get cookie() { return cookie; },
  };
  return c;
}

/** 经造数入口建账号与寄养单。 */
export async function hook(srv, method, path, body) {
  const res = await fetch(srv.base + path, {
    method,
    headers: { 'x-test-token': srv.testToken, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

export const orderInput =(id, overrides = {}) => ({
  id,
  nursery: 'QS',
  orderedOn: '2027-05-18',
  checkIn: '2027-05-20',
  pickupDate: '2027-06-01',
  pots: [{ diameterCm: 25, dailyPrice: 4 }],
  ...overrides,
});
