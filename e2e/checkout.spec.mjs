// AC1、AC2、AC3、AC6、AC7、AC8、AC-103、AC-104、AC-114：登记出园与结算页。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, apiPost } from './support.mjs';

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

const potRow = (page, n) => page.getByRole('table', { name: '逐盆明细' }).locator('tbody tr').nth(n - 1);
// 002 LF-012：分段表名改为“养护日、加价日与参展暂停”（只改定位，断言不变）
const rangeRows = (page) => page.getByRole('table', { name: '养护日、加价日与参展暂停' }).locator('tbody tr');

test('AC1：出园预览、确认后结算页显示逐盆不取整金额与只取整一次的合计', async ({ browser }) => {
  const id = await createOrder(N, nextId(), { checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [['40', '6.35'], ['25', '3.15']] });
  const context = await loggedIn(browser, front, '2027-03-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await page.getByRole('link', { name: '登记出园' }).click();
  await expect(page.getByLabel('出园日')).toHaveValue('2027-03-10');
  await expect(potRow(page, 1)).toContainText('×1.5（大盆）');
  await expect(potRow(page, 1)).toContainText('66.675');
  await expect(potRow(page, 2)).toContainText('22.05');
  await expect(page.getByRole('table', { name: '逐盆明细' }).locator('tfoot')).toContainText('88.725');
  await expect(page.locator('.total')).toContainText('预计合计 88.7 元');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/settlement$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('已结束');
  await expect(potRow(page, 1)).toContainText('66.675');
  await expect(potRow(page, 2)).toContainText('22.05');
  await expect(page.locator('.total')).toContainText('逐盆相加 88.725 元');
  await expect(page.locator('.total')).toContainText('合计 88.7 元');
  await expect(page.locator('.total')).not.toContainText('88.8');
  await expect(page.locator('.total')).toContainText('养护日 7 个');
  await expect(page.getByText(/客户|电话/)).toHaveCount(0);
  // AC6 / AC-104：已结束的单子不能再登记出园或续寄，没有撤销或修改结算的操作
  await page.getByRole('link', { name: '返回单子详情' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('已结束');
  await expect(page.getByRole('button', { name: '登记出园' })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('button', { name: '办理续寄' })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('已结束的单子不能再登记出园或续寄。')).toBeVisible();
  await expect(page.getByRole('link', { name: '登记出园' })).toHaveCount(0);
  await expect(page.getByText(/撤销结算|修改结算/)).toHaveCount(0);
  await context.close();
});

test('AC2：盆径 40 每天按 6.00，39 每天按 4.00', async ({ browser }) => {
  // 003 计划 8.4：场景移到 2027 年 2 月（出园日早于 2027-03-01，按老口径），仍 7 个养护日
  const id = await createOrder(N, nextId(), { checkIn: '2027-02-20', pickupDate: '2027-02-27', pots: [['40', '4.00'], ['39', '4.00']] });
  const context = await loggedIn(browser, front, '2027-02-27');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(potRow(page, 1)).toContainText('7 天 × 6.00');
  await expect(potRow(page, 2)).toContainText('7 天 × 4.00');
  await expect(potRow(page, 2)).toContainText('×1');
  await context.close();
});

test('AC3 与细化：保底补足 2 天、合计 24.0；同日进出 0 个养护日补 3 天', async ({ browser }) => {
  const id = await createOrder(N, nextId(), { checkIn: '2027-03-03', pickupDate: '2027-03-05', pots: [['40', '4.00'], ['25', '2.00']] });
  const same = await createOrder(N, nextId(), { checkIn: '2027-03-03', pickupDate: '2027-03-05', pots: [['40', '4.00'], ['25', '2.00']] });
  const context = await loggedIn(browser, front, '2027-03-04');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(potRow(page, 1)).toContainText('2 天 × 6.00');
  await expect(potRow(page, 1)).toContainText('18.00');
  await expect(potRow(page, 2)).toContainText('2 天 × 2.00');
  await expect(potRow(page, 2)).toContainText('6.00');
  await expect(page.locator('.total')).toContainText('预计合计 24.0 元');
  await expect(rangeRows(page).filter({ hasText: '保底补足' })).toContainText('2 天');
  await expect(rangeRows(page).filter({ hasText: '保底补足' })).toContainText('补足的天不加价');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.locator('.total')).toContainText('合计 24.0 元');
  await page.goto(`/orders/${same}/checkout`);
  await page.getByLabel('出园日').fill('2027-03-03');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(page.locator('.total')).toContainText('养护日 0 个');
  await expect(rangeRows(page).filter({ hasText: '保底补足' })).toContainText('3 天');
  await expect(page.locator('.total')).toContainText('预计合计 24.0 元');
  await context.close();
});

test('AC7 与细化：6/9、6/10 代管加价；大盆加价日 12.00；合计 52.0', async ({ browser }) => {
  const one = await createOrder(N, nextId(), { checkIn: '2026-05-30', pickupDate: '2026-06-01', pots: [['25', '4.00']] });
  const two = await createOrder(N, nextId(), { checkIn: '2026-05-30', pickupDate: '2026-06-01', pots: [['25', '4.00'], ['40', '4.00']] });
  const context = await loggedIn(browser, front, '2026-06-10');
  const page = await context.newPage();
  await page.goto(`/orders/${one}/checkout`);
  await expect(rangeRows(page).nth(0)).toContainText('2026-05-31 至 2026-06-08');
  await expect(rangeRows(page).nth(0)).toContainText('9 天');
  await expect(rangeRows(page).nth(0)).toContainText('普通');
  await expect(rangeRows(page).nth(1)).toContainText('2026-06-09 至 2026-06-10');
  await expect(rangeRows(page).nth(1)).toContainText('2 天');
  await expect(rangeRows(page).nth(1)).toContainText('代管加价 ×2');
  await expect(potRow(page, 1)).toContainText('9 天 × 4.00');
  await expect(potRow(page, 1)).toContainText('2 天 × 8.00');
  await expect(page.locator('.total')).toContainText('养护日 11 个');
  await expect(page.locator('.total')).toContainText('预计合计 52.0 元');
  await page.getByRole('button', { name: /展开每日明细/ }).click();
  const daily = page.getByRole('table', { name: '每日明细' }).locator('tbody tr');
  await expect(daily).toHaveCount(11);
  await expect(daily.filter({ hasText: '2026-06-09' })).toContainText('代管加价');
  await expect(daily.filter({ hasText: '2026-06-08' })).not.toContainText('加价');
  await page.goto(`/orders/${two}/checkout`);
  await expect(potRow(page, 2)).toContainText('2 天 × 12.00');
  await context.close();
});

test('AC8 与细化：转待处置后出园，代管加价与待处置加价分开列，合计 332.0', async ({ browser }) => {
  const id = await createOrder(N, nextId(), { checkIn: '2026-05-20', pickupDate: '2026-06-01', pots: [['25', '4.00']] });
  const ctx = await loggedIn(browser, boss, '2026-06-01');
  await apiPost(ctx, `/api/v1/orders/${id}/notices`, { date: '2026-06-01' });
  await setToday(ctx, '2026-06-06');
  await apiPost(ctx, `/api/v1/orders/${id}/notices`, { date: '2026-06-06' });
  await setToday(ctx, '2026-07-09');
  expect((await apiPost(ctx, `/api/v1/orders/${id}/transfer`)).status).toBe(200);
  await ctx.close();
  const context = await loggedIn(browser, front, '2026-07-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(rangeRows(page)).toHaveCount(3);
  await expect(rangeRows(page).nth(0)).toContainText('2026-05-21 至 2026-06-08');
  await expect(rangeRows(page).nth(0)).toContainText('19 天');
  await expect(rangeRows(page).nth(1)).toContainText('2026-06-09 至 2026-07-08');
  await expect(rangeRows(page).nth(1)).toContainText('30 天');
  await expect(rangeRows(page).nth(1)).toContainText('代管加价 ×2');
  await expect(rangeRows(page).nth(2)).toContainText('2026-07-09 至 2026-07-10');
  await expect(rangeRows(page).nth(2)).toContainText('待处置加价 ×2');
  await expect(potRow(page, 1)).toContainText('32 天 × 8.00');
  await expect(page.locator('.total')).toContainText('养护日 51 个');
  await expect(page.locator('.total')).toContainText('预计合计 332.0 元');
  await context.close();
});

test('AC-103：出园日早于进园日、晚于今天时提示且不出结算；同日可以出园', async ({ browser }) => {
  const id = await createOrder(N, nextId(), { checkIn: '2027-06-10', pickupDate: '2027-06-20' });
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  const date = page.getByLabel('出园日');
  await date.fill('2027-06-09');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(page.locator('#checkout-error')).toHaveText('出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。');
  await expect(page.getByRole('table', { name: '逐盆明细' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '确认出园并结算' })).toBeDisabled();
  await date.fill('2027-07-10');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(page.locator('#checkout-error')).toContainText('晚于今天');
  await expect(page.getByRole('table', { name: '逐盆明细' })).toHaveCount(0);
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText('出园日—');
  await page.goto(`/orders/${id}/checkout`);
  await page.getByLabel('出园日').fill('2027-06-10');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(page.locator('.total')).toContainText('保底补足 3 个');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.locator('.total')).toContainText('养护日 0 个');
  await context.close();
});

test('AC-104、AC6：预览后取消单子不变；同一单重复确认只结算一次', async ({ browser }) => {
  const id = await createOrder(N, nextId(), { checkIn: '2027-06-20', pickupDate: '2027-07-05' });
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(page.locator('.total')).toContainText('预计合计');
  const previewTotal = await page.locator('.total .amt').textContent();
  await page.getByRole('link', { name: '取消' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText('出园日—');
  // 两个页面都打开了预览，先后确认
  const other = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await other.goto(`/orders/${id}/checkout`);
  await expect(other.locator('.total')).toContainText('预计合计');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.locator('.total .amt')).toHaveText(previewTotal);
  await expect(other.getByRole('heading', { level: 1 })).toContainText('待取');
  await other.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(other.locator('.alert[role=alert]')).toContainText('已经结束');
  // 被拒后同一页面的状态徽标与实际状态一致（核验反馈 AC6）
  await expect(other.getByRole('heading', { level: 1 })).toContainText('已结束');
  await expect(other.getByRole('heading', { level: 1 })).not.toContainText('待取');
  await page.reload();
  await expect(page.locator('.total .amt')).toHaveText(previewTotal);
  await context.close();
});
