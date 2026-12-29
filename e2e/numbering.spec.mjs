// 正式寄养单号（AC-15、AC-16、AC-19、AC-25、AC-111）：测试苗圃上的流水、换年、作废不回收、页面没有改单号的入口、流水编满。
// 规格算例中的两位苗圃代码在测试环境造不出来，用测试苗圃代码验证同样的规则（计划 7.5、8.3）。
// 每个用例自己生成测试苗圃（support.mjs 的 nursery 夹具），流水断言只依赖本用例造的单子。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, setSerial, cleanup, loggedIn, apiPost } from './support.mjs';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('nq', 'front', '单号前台');
  boss = await createAccount('nz', 'supervisor', '单号主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

test('AC-15、AC-16、AC-25：按苗圃 + 年份从 0001 起；年份取下单日期；作废的号不回收', async ({ browser, nursery }) => {
  const A = nursery();
  const B = nursery();
  const o = { checkIn: '2027-03-02', pickupDate: '2027-09-01' };
  expect(await createSystemOrder(A, { ...o, orderedOn: '2027-03-01' })).toBe(`JY27${A}0001`);
  const second = await createSystemOrder(A, { ...o, orderedOn: '2027-03-01' });
  expect(second).toBe(`JY27${A}0002`);
  expect(await createSystemOrder(B, { ...o, orderedOn: '2027-03-01' })).toBe(`JY27${B}0001`);
  expect(await createSystemOrder(A, { orderedOn: '2028-01-05', checkIn: '2028-01-05', pickupDate: '2028-02-01' })).toBe(`JY28${A}0001`);
  const ctx = await loggedIn(browser, boss, '2027-03-05');
  expect((await apiPost(ctx, `/api/v1/orders/${second}/void`, { reason: '下错了' })).status).toBe(200);
  await ctx.close();
  // 下单 2027-12-30、进园 2028-01-02：年份取下单日期；0002 已作废不回收
  expect(await createSystemOrder(A, { orderedOn: '2027-12-30', checkIn: '2028-01-02', pickupDate: '2028-02-01' })).toBe(`JY27${A}0003`);
});

test('AC-19：详情、续寄、转苗圃页都没有修改单号的输入框；单号旁标“系统给号”', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  const context = await loggedIn(browser, front, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText('系统给号');
  for (const path of [`/orders/${id}`, `/orders/${id}/renew`, `/orders/${id}/move`]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.getByRole('textbox', { name: /单号/ })).toHaveCount(0);
    await expect(page.locator(`input[value="${id}"]`)).toHaveCount(0);
  }
  await context.close();
});

test('AC-111：该苗圃该年流水已编满时续寄不受理，页面说明原因，原单不变', async ({ browser, nursery }) => {
  const B = nursery();
  const id = await createSystemOrder(B, { checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  await setSerial(B, 2027, 9999);
  const context = await loggedIn(browser, front, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/renew`);
  await page.getByLabel('新约定取回日').fill('2027-08-20');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '流水已编到' })).toContainText(`苗圃 ${B} 2027 年的流水已编到 JY27${B}9999，不能再给新单号，续寄没有办理。请联系运维处理。`);
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('在养');
  await context.close();
});
