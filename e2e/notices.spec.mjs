// AC9 与细化、AC-105、AC-106：取回通知的记录、错误、不能删改、已结束不能记。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, apiPost, apiGet } from './support.mjs';

const N = newNursery();
let front;

test.beforeAll(async () => { front = await createAccount('qiantai', 'front', '测前台'); });
test.afterAll(async () => { await cleanup([N], [front]); });

const noticeRegion = (page) => page.getByRole('region', { name: /^取回通知/ });

async function record(page, date) {
  await page.getByLabel('通知日期').fill(date);
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/notices') && r.request().method() === 'POST'),
    page.getByRole('button', { name: '记录' }).click(),
  ]);
}

test('AC9 与细化：记录 6/1、6/6 两次通知后详情页能看到，含记录人', async ({ browser }) => {
  const id = await createOrder(N, `${N}-01`, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, front, '2027-06-01');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.getByLabel('通知日期')).toHaveValue('2027-06-01');
  await record(page, '2027-06-01');
  await expect(page.getByRole('status')).toContainText('已记录 2027-06-01 的取回通知');
  await setToday(context, '2027-06-06');
  await page.goto(`/orders/${id}`);
  await record(page, '2027-06-06');
  const region = noticeRegion(page);
  await expect(region.getByRole('heading', { level: 2 })).toHaveText('取回通知（2 次）');
  const rows = region.getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('2027-06-01');
  await expect(rows.nth(1)).toContainText('2027-06-06');
  for (const i of [0, 1]) {
    await expect(rows.nth(i)).toContainText(front.name);
    await expect(rows.nth(i)).toContainText('计入转待处置条件');
  }
  await context.close();
});

test('AC-105：同日重复、晚于今天、早于进园日都不保存；早于约定取回日的保存但不计入', async ({ browser }) => {
  const id = await createOrder(N, `${N}-02`, { checkIn: '2027-06-25', pickupDate: '2027-07-05' });
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await record(page, '2027-07-05');
  const rows = noticeRegion(page).getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(1);
  const error = page.locator('#notice-error');
  await record(page, '2027-07-05');
  await expect(error).toHaveText('2027-07-05 已经记录过一次通知，同一天不能重复记录。');
  await record(page, '2027-07-10');
  await expect(error).toContainText('晚于今天');
  await record(page, '2027-06-24');
  await expect(error).toContainText('早于进园日');
  await page.reload();
  await expect(rows).toHaveCount(1);
  await record(page, '2027-06-26');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: '2027-06-26' })).toContainText('早于约定取回日，不计入');
  await context.close();
});

test('AC-106：通知没有删除、修改的操作，直接提交也不生效；已结束的单子不能记录', async ({ browser }) => {
  const id = await createOrder(N, `${N}-03`, { checkIn: '2027-06-25', pickupDate: '2027-07-05' });
  const context = await loggedIn(browser, front, '2027-07-09');
  expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: '2027-07-06' })).status).toBe(201);
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  const region = noticeRegion(page);
  await expect(region.getByRole('button', { name: /删除|修改/ })).toHaveCount(0);
  await expect(region.getByRole('link', { name: /删除|修改/ })).toHaveCount(0);
  expect((await context.request.delete(`/api/v1/orders/${id}/notices/2027-07-06`)).status()).toBe(405);
  expect((await context.request.put(`/api/v1/orders/${id}/notices/2027-07-06`, { data: { date: '2027-07-07' } })).status()).toBe(405);
  expect((await context.request.patch(`/api/v1/orders/${id}/notices`, { data: { date: '2027-07-07' } })).status()).toBe(405);
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.notices.map((n) => n.date)).toEqual(['2027-07-06']);
  expect((await apiPost(context, `/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' })).status).toBe(201);
  await page.reload();
  await expect(region).toContainText('单子已结束，不能再记录通知。');
  await expect(page.getByLabel('通知日期')).toHaveCount(0);
  expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: '2027-07-08' })).status).toBe(409);
  await context.close();
});
