// AC10、AC11、AC12、AC-107 与细化：转待处置。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, apiPost, apiGet, rowOf } from './support.mjs';

const N = newNursery();
let front;
let boss;
let seq = 0;
const nextId = () => `${N}-${String(++seq).padStart(2, '0')}`;

test.beforeAll(async () => {
  front = await createAccount('qiantai', 'front', '测前台');
  boss = await createAccount('zhuguan', 'supervisor', '测主管');
});
test.afterAll(async () => { await cleanup([N], [front, boss]); });

/**
 * 约定取回日 6 月 1 日、未出园的单子，按给定日期记通知。年份取第一个通知日期的年份
 * （003 计划 8.4：按老口径写期望的用例挪到 2026 年）。
 */
async function custodyOrder(browser, noticeDates) {
  const y = noticeDates[0].slice(0, 4);
  const id = await createOrder(N, nextId(), { checkIn: `${y}-05-20`, pickupDate: `${y}-06-01` });
  const ctx = await loggedIn(browser, front, `${y}-06-01`);
  for (const d of noticeDates) {
    await setToday(ctx, d);
    expect((await apiPost(ctx, `/api/v1/orders/${id}/notices`, { date: d })).status).toBe(201);
  }
  await ctx.close();
  return id;
}

const transferRegion = (page) => page.getByRole('region', { name: '转待处置' });

async function tryTransfer(page, id) {
  await page.goto(`/orders/${id}`);
  await transferRegion(page).getByRole('button', { name: '转为待处置' }).click();
  await expect(page.getByRole('heading', { name: `把 ${id} 转为待处置？` })).toBeVisible();
  await page.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
}

test('AC10 与细化：主管 7/9 确认后转为待处置，记下日期与操作人', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2026-06-01', '2026-06-06']);
  const context = await loggedIn(browser, boss, '2026-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('代管第 31 个养护日，可转待处置');
  const items = transferRegion(page).getByRole('listitem');
  await expect(items.nth(0)).toContainText('现在代管第 31 个养护日');
  await expect(items.nth(1)).toContainText('有效通知 2 次');
  await expect(items.nth(2)).toContainText('6 月 1 日 至 6 月 6 日，相差 5 天');
  await tryTransfer(page, id);
  await expect(page.getByRole('status')).toHaveText(`已转为待处置（2026-07-09，主管 ${boss.name}）。`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待处置');
  await expect(page.getByRole('region', { name: '待处置' })).toContainText(`2026-07-09 由主管 ${boss.name} 转入待处置`);
  await expect(page.getByRole('list', { name: '状态进度' }).getByRole('listitem').nth(3)).toContainText('待处置2026-07-09');
  await page.goto(`/orders?nursery=${N}`);
  await expect(rowOf(page, id)).toContainText('7 月 9 日 转入待处置');
  // 待处置不会因日期变回代管
  await setToday(context, '2026-09-01');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待处置');
  await context.close();
});

test('AC11(a)：7/8 第 30 个代管养护日当天被卡住，保持代管', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2026-06-01', '2026-06-06']);
  const context = await loggedIn(browser, boss, '2026-07-08');
  const page = await context.newPage();
  await tryTransfer(page, id);
  const alert = transferRegion(page).getByRole('alert');
  await expect(alert).toContainText('没有转为待处置，单子保持“代管”。还差以下条件：');
  await expect(alert).toContainText('现在代管第 30 个养护日 · 最早可转日期 2026-07-09'); // 003 计划 8.4（D-7）
  await expect(alert.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  await context.close();
});

test('AC11(b)(c)(d)：通知不足、相差不足 5 天、早于约定取回日的不计入', async ({ browser }) => {
  const b = await custodyOrder(browser, ['2027-06-01']);
  const c = await custodyOrder(browser, ['2027-06-01', '2027-06-05']);
  const d = await custodyOrder(browser, ['2027-05-30', '2027-06-03']);
  const context = await loggedIn(browser, boss, '2027-07-09');
  const page = await context.newPage();

  await tryTransfer(page, b);
  let alert = transferRegion(page).getByRole('alert');
  await expect(alert.getByRole('listitem')).toHaveCount(1);
  await expect(alert).toContainText('有效通知 1 次');
  await expect(transferRegion(page).getByRole('list').last().getByRole('listitem').nth(2)).toContainText('有效通知不足 2 次，暂无法判断');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');

  await tryTransfer(page, c);
  alert = transferRegion(page).getByRole('alert');
  await expect(alert.getByRole('listitem')).toHaveCount(1);
  await expect(alert).toContainText('6 月 1 日 至 6 月 5 日，相差 4 天');

  await tryTransfer(page, d);
  alert = transferRegion(page).getByRole('alert');
  await expect(alert.getByRole('listitem')).toHaveCount(1);
  await expect(alert).toContainText('有效通知 1 次；5 月 30 日 早于约定取回日，不计入');
  await expect(page.getByRole('region', { name: /^取回通知/ }).locator('tbody tr').filter({ hasText: '2027-05-30' })).toContainText('早于约定取回日，不计入');
  await context.close();
});

test('AC11：几个条件同时不满足时全部列出', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2026-06-01', '2026-06-03']);
  const context = await loggedIn(browser, boss, '2026-07-08');
  const page = await context.newPage();
  await tryTransfer(page, id);
  await expect(transferRegion(page).getByRole('alert').getByRole('listitem')).toHaveCount(2);
  await context.close();
});

test('AC12 与细化：前台按钮不可用；绕过页面直接提交也不转，提示没有权限', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2027-06-01', '2027-06-06']);
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(transferRegion(page).getByRole('button', { name: '转为待处置' })).toBeDisabled();
  await expect(transferRegion(page)).toContainText('只有主管可以转待处置');
  const r = await apiPost(context, `/api/v1/orders/${id}/transfer`);
  expect(r.status).toBe(403);
  expect(r.body.error.message).toBe('只有主管可以转待处置。');
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.status.code).toBe('custody');
  await context.close();
});

test('AC-107：确认页取消不变；待取的单子没有转待处置操作，直接提交也不转', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2027-06-01', '2027-06-06']);
  const awaiting = await createOrder(N, nextId(), { checkIn: '2027-06-25', pickupDate: '2027-07-05' });
  const context = await loggedIn(browser, boss, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/transfer`);
  await page.getByRole('link', { name: '取消' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.transferInfo).toBeNull();
  await page.goto(`/orders/${awaiting}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(page.getByRole('button', { name: '转为待处置' })).toHaveCount(0);
  const r = await apiPost(context, `/api/v1/orders/${awaiting}/transfer`);
  expect(r.status).toBe(409);
  expect((await apiGet(context, `/api/v1/orders/${awaiting}`)).body.order.status.code).toBe('awaiting_pickup');
  await context.close();
});

test('AC6：确认页打开后单子在别处出园，确认被拒且状态显示为已结束', async ({ browser }) => {
  const id = await custodyOrder(browser, ['2027-06-01', '2027-06-06']);
  const context = await loggedIn(browser, boss, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/transfer`);
  await expect(page.getByRole('heading', { name: `把 ${id} 转为待处置？` })).toBeVisible();
  await expect(page.locator('#main')).toContainText('代管');
  expect((await apiPost(context, `/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' })).status).toBe(201);
  await page.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(page.locator('.alert[role=alert]')).toBeVisible();
  await expect(page.locator('.st').first()).toHaveText('已结束');
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.status.code).toBe('closed');
  await context.close();
});
