// AC4 与细化：状态随日期变化；同一会话切换日期不被退出登录。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, expectSignedIn, rowOf } from './support.mjs';

const N = newNursery();
const ID = `${N}-01`;
let front;

test.beforeAll(async () => {
  front = await createAccount('qiantai', 'front', '测前台');
  await createOrder(N, ID, { checkIn: '2026-05-20', pickupDate: '2026-06-01' });
});
test.afterAll(async () => { await cleanup([N], [front]); });

test('AC4：5/31 在养，6/1–6/8 待取，6/9 代管；列表与详情一致', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2026-05-31');
  const page = await context.newPage();
  const cases = [
    ['2026-05-31', '在养', '还有 1 天到约定取回日'],
    ['2026-06-01', '待取', '今天是约定取回日'],
    ['2026-06-05', '待取', '过约定取回日第 4 天，4 天后转代管'],
    ['2026-06-08', '待取', '过约定取回日第 7 天，1 天后转代管'],
    ['2026-06-09', '代管', '代管第 1 个养护日'],
  ];
  for (const [day, label, progress] of cases) {
    await setToday(context, day);
    await page.goto(`/orders?nursery=${N}`);
    await expectSignedIn(page, front);
    const row = rowOf(page, ID);
    await expect(row.locator('.st')).toHaveText(label);
    await expect(row).toContainText(progress);
    await page.goto(`/orders/${ID}`);
    await expectSignedIn(page, front);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(label);
    await expect(page.locator('.page-head')).toContainText(progress);
  }
  // 6/9 的状态进度条：在养、待取、代管的转入日期
  const steps = page.getByRole('list', { name: '状态进度' }).getByRole('listitem');
  await expect(steps.nth(0)).toContainText('在养2026-05-20');
  await expect(steps.nth(1)).toContainText('待取2026-06-01');
  await expect(steps.nth(2)).toContainText('代管2026-06-09');
  await context.close();
});
