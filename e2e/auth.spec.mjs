// AC16、AC-101、AC-102、AC-113、AC16 细化：登录、锁定、无操作退出。
import { test, expect } from '@playwright/test';
import { BASE, newNursery, rand, createAccount, createOrder, cleanup, loggedIn, setAuthNow, apiGet } from './support.mjs';

const N = newNursery();
const ID = `${N}-01`;
let front;
let lock;
let idle;

/** 点“登录”并等登录接口返回，避免上一次的返回清空下一次填的密码。 */
async function submitLogin(page) {
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/v1/session') && r.request().method() === 'POST'),
    page.getByRole('button', { name: '登录' }).click(),
  ]);
}

test.beforeAll(async () => {
  front = await createAccount('qiantai', 'front', '测前台');
  lock = await createAccount('lock', 'front', '测锁定');
  idle = await createAccount('idle', 'front', '测空闲');
  await createOrder(N, ID, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
});
test.afterAll(async () => { await cleanup([N], [front, lock, idle]); });

test('AC16：未登录打开任一页面都要求先登录，看不到寄养单数据', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  for (const path of [`/orders?nursery=${N}`, `/orders/${ID}`, `/orders/${ID}/checkout`, `/orders/${ID}/settlement`, `/orders/${ID}/renew`, `/orders/${ID}/transfer`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?reason=required/);
    await expect(page.getByRole('alert')).toHaveText('请先登录。登录后才能查看寄养单。');
    await expect(page.getByText(ID)).toHaveCount(0);
    await expect(page.getByText('2027-05-20')).toHaveCount(0);
  }
  await context.close();
});

test('AC-113：未登录直接提交出园、通知、续寄、转待处置都不生效', async ({ playwright, browser }) => {
  const anon = await playwright.request.newContext({ baseURL: BASE });
  const calls = [
    [`/api/v1/orders/${ID}/checkout`, { checkOut: '2027-06-10' }],
    [`/api/v1/orders/${ID}/notices`, { date: '2027-06-01' }],
    [`/api/v1/orders/${ID}/renewal`, { renewOn: '2027-06-10', newOrderId: `${N}-99`, newPickupDate: '2027-07-01' }],
    [`/api/v1/orders/${ID}/transfer`, {}],
  ];
  for (const [path, data] of calls) expect((await anon.post(path, { data })).status()).toBe(401);
  await anon.dispose();
  const context = await loggedIn(browser, front, '2027-07-09');
  const detail = await apiGet(context, `/api/v1/orders/${ID}`);
  expect(detail.body.order.checkOut).toBeNull();
  expect(detail.body.order.notices).toEqual([]);
  expect(detail.body.order.renewedTo).toBeNull();
  expect(detail.body.order.status.code).toBe('custody');
  await context.close();
});

test('AC16 与细化：错误密码、不存在的账号提示相同；正确登录进入列表；退出', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  await page.goto(`/orders/${ID}`);
  await page.getByLabel('账号').fill(front.login);
  await page.getByLabel('密码').fill('wrong-password');
  await submitLogin(page);
  await expect(page.getByRole('alert')).toContainText('账号或密码不正确');
  const wrongText = await page.getByRole('alert').textContent();
  await page.getByLabel('账号').fill(`test-e2e-nobody-${rand(6).toLowerCase()}`);
  await page.getByLabel('密码').fill('whatever');
  await submitLogin(page);
  await expect(page.getByRole('alert')).toHaveText(wrongText);
  await page.getByLabel('账号').fill(front.login);
  await page.getByLabel('密码').fill(front.password);
  await submitLogin(page);
  await expect(page).toHaveURL(new RegExp(`/orders/${ID}$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText(ID);
  await expect(page.locator('#topbar')).toContainText('前台');
  await expect(page.locator('#topbar')).toContainText(`${front.name}（${front.login}）`);
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(`/orders?nursery=${N}`);
  await expect(page).toHaveURL(/\/login\?reason=required/);
  await context.close();
});

test('AC-101：连续输错 5 次锁定，15 分钟后可以登录（登录时钟）', async ({ browser }) => {
  const t0 = Date.now();
  const at = (ms) => new Date(t0 + ms).toISOString();
  const context = await browser.newContext({ baseURL: BASE });
  const page = await context.newPage();
  const attempt = async (password) => {
    await page.getByLabel('账号').fill(lock.login);
    await page.getByLabel('密码').fill(password);
    await submitLogin(page);
  };
  await setAuthNow(context, at(0));
  await page.goto('/login');
  for (let i = 0; i < 5; i += 1) {
    await attempt(`bad-${i}`);
    await expect(page.getByRole('alert')).toContainText('账号或密码不正确');
  }
  for (const ms of [60_000, 15 * 60_000 - 1000]) {
    await setAuthNow(context, at(ms));
    await attempt(lock.password);
    await expect(page.getByRole('alert')).toContainText('账号或密码不正确');
    await expect(page).toHaveURL(/\/login/);
  }
  await setAuthNow(context, at(15 * 60_000));
  await attempt(lock.password);
  await expect(page).toHaveURL(/\/orders$/);
  await context.close();
});

test('AC-102：12 小时无操作后要求重新登录，看不到寄养单数据', async ({ browser }) => {
  const t0 = Date.now();
  const at = (ms) => new Date(t0 + ms).toISOString();
  const context = await browser.newContext({ baseURL: BASE });
  await setAuthNow(context, at(0), '2027-07-09');
  expect((await context.request.post('/api/v1/session', { data: { login: idle.login, password: idle.password } })).status()).toBe(200);
  const page = await context.newPage();
  const lastOp = 11 * 3_600_000 + 59 * 60_000;
  await setAuthNow(context, at(lastOp), '2027-07-09');
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.getByRole('link', { name: ID, exact: true })).toBeVisible();
  await setAuthNow(context, at(lastOp + 12 * 3_600_000), '2027-07-09');
  await page.goto(`/orders?nursery=${N}`);
  await expect(page).toHaveURL(/\/login\?reason=required/);
  await expect(page.getByText(ID)).toHaveCount(0);
  await context.close();
});
