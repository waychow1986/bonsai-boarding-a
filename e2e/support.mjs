// 端到端用例的辅助函数（计划 7.5）：每个用例文件自取测试苗圃与账号，自己造数、自己清理。
// 列表一律带 nursery 条件，断言只核对自己造的数据。

import { randomBytes } from 'node:crypto';
import { expect, test as base } from '@playwright/test';

export const BASE = process.env.AIDH_SERVICE_WEB_URL;
const TOKEN = process.env.AIDH_SECRET_TEST_HOOK_TOKEN;
if (!BASE || !TOKEN) throw new Error('需要环境变量 AIDH_SERVICE_WEB_URL 与 AIDH_SECRET_TEST_HOOK_TOKEN');

const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function rand(n) {
  const bytes = randomBytes(n);
  return Array.from(bytes, (b) => ALNUM[b % ALNUM.length]).join('');
}

export const newNursery = () => `T${rand(5)}`;

/**
 * 每个用例自取测试苗圃：`nursery()` 生成一个只属于本用例的苗圃代码，用例结束后（不论通过与否）
 * 按生成顺序清理（转苗圃的用例先生成原苗圃，再生成转入苗圃）。用例之间不共用苗圃，任意顺序、并行或单独执行都成立。
 */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  nursery: async ({}, use) => {
    const made = [];
    await use(() => { const n = newNursery(); made.push(n); return n; });
    await cleanup(made, []);
  },
});

async function hook(method, path, body) {
  const res = await fetch(new URL(path, BASE), {
    method,
    headers: { 'x-test-token': TOKEN, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** 建一个一次性账号；密码只在内存中。 */
export async function createAccount(suffix, role, name) {
  const account = { login: `test-e2e-${rand(6).toLowerCase()}-${suffix}`, name, role, password: rand(20) };
  const r = await hook('POST', '/api/test/accounts', account);
  expect(r.status, '建测试账号').toBeLessThan(300);
  return account;
}

/** 在测试苗圃中建单。pots 为 [[盆径, 日单价], …]。 */
export async function createOrder(nursery, id, { orderedOn, checkIn, pickupDate, pots = [['25', '4.00']] }) {
  const r = await hook('POST', '/api/test/orders', {
    id, nursery, orderedOn: orderedOn ?? checkIn, checkIn, pickupDate,
    pots: pots.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice })),
  });
  expect(r.status, `建测试寄养单 ${id}：${JSON.stringify(r.body)}`).toBe(201);
  return id;
}

/** 在测试苗圃中建一张系统给号的单（不带 id，与运维登记同一给号规则），返回系统给出的单号（002 计划 7.2）。 */
export async function createSystemOrder(nursery, { orderedOn, checkIn, pickupDate, pots = [['25', '4.00']] }) {
  const r = await hook('POST', '/api/test/orders', {
    nursery, orderedOn: orderedOn ?? checkIn, checkIn, pickupDate,
    pots: pots.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice })),
  });
  expect(r.status, `建系统给号的测试寄养单：${JSON.stringify(r.body)}`).toBe(201);
  return r.body.order.id;
}

/** 把测试苗圃某一年已用到的流水设为 last（造“流水已编到 n”）。 */
export async function setSerial(nursery, year, last) {
  const r = await hook('PUT', `/api/test/serials/${nursery}/${year}`, { last });
  expect(r.status, '设流水').toBe(200);
}

/** 清理：按给定顺序清苗圃（转过苗圃时先清原苗圃，再清转入苗圃），再删账号。 */
export async function cleanup(nurseries, accounts) {
  for (const n of nurseries) await hook('DELETE', `/api/test/nurseries/${n}`);
  for (const a of accounts) await hook('DELETE', `/api/test/accounts/${encodeURIComponent(a.login)}`);
}

const headers = (today, authNow) => ({
  'X-Test-Token': TOKEN,
  ...(today ? { 'X-Test-Now': today } : {}),
  ...(authNow ? { 'X-Test-Auth-Now': authNow } : {}),
});

/** 建一个浏览器上下文并登录（经接口），业务日期为 today。 */
export async function loggedIn(browser, account, today, extra = {}) {
  const context = await browser.newContext({ baseURL: BASE, locale: 'zh-CN', viewport: { width: 1366, height: 900 }, ...extra });
  await context.setExtraHTTPHeaders(headers(today));
  const r = await context.request.post('/api/v1/session', { data: { login: account.login, password: account.password } });
  expect(r.status(), '登录').toBe(200);
  return context;
}

/** 只改业务时钟 X-Test-Now，不重新登录（计划 7.2）。 */
export async function setToday(context, today) {
  await context.setExtraHTTPHeaders(headers(today));
}

/** 只给锁定、空闲用例用：设定登录时钟 X-Test-Auth-Now。 */
export async function setAuthNow(context, iso, today = null) {
  await context.setExtraHTTPHeaders(headers(today, iso));
}

/** 以 context 的会话调接口（带当前的测试头）。 */
export async function apiPost(context, path, data = {}) {
  const r = await context.request.post(path, { data });
  return { status: r.status(), body: await r.json().catch(() => null) };
}

export async function apiGet(context, path) {
  const r = await context.request.get(path);
  return { status: r.status(), body: await r.json().catch(() => null) };
}

/** 顶栏仍显示该账号：没有被当作空闲退出。 */
export async function expectSignedIn(page, account) {
  await expect(page.locator('#topbar')).toContainText(`${account.name}（${account.login}）`);
}

/** 列表某一行（按单号）。 */
export function rowOf(page, id) {
  return page.getByRole('table', { name: '寄养单列表' }).getByRole('row').filter({ has: page.getByRole('link', { name: id, exact: true }) });
}
