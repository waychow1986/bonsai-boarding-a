// AC13、AC14、AC15、AC-108 与细化：续寄。002：新单由系统给号，续寄页没有新单号输入框（AC-17，计划 8.4 修改）。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, apiPost, apiGet, expectSignedIn } from './support.mjs';

const N = newNursery();
let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('qiantai', 'front', '测前台');
  boss = await createAccount('zhuguan', 'supervisor', '测主管');
});
test.afterAll(async () => { await cleanup([N], [front, boss]); });

const rangeRows = (page) => page.getByRole('table', { name: '养护日、加价日与参展暂停' }).locator('tbody tr');
const systemId = (n) => new RegExp(`/orders/(JY27${n}\\d{4})$`);
const newIdFrom = (page, n) => systemId(n).exec(new URL(page.url()).pathname)[1];

test('AC13、AC14、AC-17 与细化：6/10 续寄，原单结算结束；新单系统给号，单独计费与判断状态', async ({ browser }) => {
  const id = await createOrder(N, `${N}-01`, { checkIn: '2027-05-20', pickupDate: '2027-06-01', pots: [['25', '4.00']] });
  const context = await loggedIn(browser, front, '2027-06-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await page.getByRole('link', { name: '办理续寄' }).click();
  const preview = page.getByRole('region', { name: '原单结算预览' });
  await expect(preview).toContainText('按 2027-06-10 出园结算（预览）');
  await expect(preview).toContainText('21 个养护日，其中加价 4 天'); // 003 计划 8.4：新口径 06-07 起代管加价
  await expect(preview).toContainText('合计 100.0 元');
  await expect(preview).toContainText('不能撤销');
  await expect(page.getByLabel('续寄日')).toHaveValue('2027-06-10');
  await expect(page.getByLabel('苗圃')).toHaveValue(N);
  await expect(page.getByLabel('下单日期')).toHaveValue(/2027-06-10/);
  // AC-17：没有可以填写的新单号输入框；确认前只说明给号规则，不显示具体单号
  await expect(page.getByLabel('新寄养单号')).toHaveCount(0);
  const newRegion = page.getByRole('region', { name: '新单' });
  await expect(newRegion).toContainText('确认续寄后由系统自动给号');
  await expect(newRegion).toContainText(`取续寄日 2027 年`);
  await expect(page.locator('main')).not.toContainText(`JY27${N}`);
  await page.getByLabel('新约定取回日').fill('2027-06-30');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page).toHaveURL(systemId(N));
  const newId = newIdFrom(page, N);
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText('系统给号');
  await expect(page.getByRole('status')).toContainText(`新单 ${newId} 已建立，续自 ${id}`);
  const info = page.getByRole('region', { name: '寄养信息' });
  await expect(info).toContainText(`苗圃${N}`);
  await expect(info).toContainText('下单日期2027-06-10');
  await expect(info).toContainText('进园日2027-06-10');
  await expect(info).toContainText('约定取回日2027-06-30');
  await expect(page.getByRole('region', { name: '盆栽' })).toContainText('25 厘米');
  await page.getByRole('link', { name: `续自 ${id}` }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('已结束');
  await expect(page.getByRole('link', { name: `续成 ${newId}` })).toBeVisible();
  await page.getByRole('link', { name: '查看结算明细' }).first().click();
  await expect(page.locator('.total')).toContainText('养护日 21 个');
  await expect(page.locator('.total')).toContainText('合计 100.0 元');
  await expect(rangeRows(page).nth(0)).toContainText('2027-05-21 至 2027-06-06');
  await expect(rangeRows(page).nth(1)).toContainText('2027-06-07 至 2027-06-10');
  await expect(rangeRows(page).nth(1)).toContainText('代管加价 ×2');

  // 6/11：新单为在养；当天出园按保底 3 个养护日计，6/10 不在新单中计费
  await setToday(context, '2027-06-11');
  await page.goto(`/orders/${newId}`);
  await expectSignedIn(page, front);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('在养');
  await page.goto(`/orders/${newId}/checkout`);
  await expect(page.locator('.total')).toContainText('养护日 1 个');
  await expect(page.locator('.total')).toContainText('保底补足 2 个');
  await expect(page.locator('.total')).toContainText('预计合计 12.0 元');
  await expect(rangeRows(page).nth(0)).toContainText('2027-06-11');
  await expect(page.getByText('2027-06-10 至')).toHaveCount(0);

  // 7/9：29 个养护日，新口径 7/6～7/9 代管加价，合计 132.0（003 计划 8.4）
  await setToday(context, '2027-07-09');
  await page.goto(`/orders/${newId}/checkout`);
  await expectSignedIn(page, front);
  await expect(page.locator('.total')).toContainText('养护日 29 个');
  await expect(rangeRows(page).last()).toContainText('2027-07-06 至 2027-07-09');
  await expect(rangeRows(page).last()).toContainText('代管加价 ×2');
  await expect(page.locator('.total')).toContainText('预计合计 132.0 元');
  await context.close();
});

test('AC-108：续寄填错时提示，原单不变也不出现新单', async ({ browser }) => {
  const id = await createOrder(N, `${N}-10`, { checkIn: '2027-05-25', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/renew`);
  await page.getByLabel('新约定取回日').fill('2027-07-09');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.locator('#new-pickup-error')).toHaveText('新约定取回日必须晚于续寄日 2027-07-09。');
  await page.getByLabel('新约定取回日').fill('2027-07-08');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.locator('#new-pickup-error')).toHaveText('新约定取回日必须晚于续寄日 2027-07-09。');
  await page.getByLabel('续寄日').fill('2027-05-24');
  await page.getByLabel('续寄日').dispatchEvent('change');
  await expect(page.locator('#renew-on-error')).toHaveText('续寄日 2027-05-24 早于原单进园日 2027-05-25，请重新选择。');
  await expect(page.getByRole('button', { name: '确认续寄' })).toBeDisabled();
  await page.getByLabel('续寄日').fill('2027-07-10');
  await page.getByLabel('续寄日').dispatchEvent('change');
  await expect(page.locator('#renew-on-error')).toContainText('晚于今天');
  // 直接提交也不生效
  const r = await apiPost(context, `/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-10', newPickupDate: '2027-08-01' });
  expect(r.status).toBe(422);
  // 直接提交带新单号也被拒（AC-17）
  const withId = await apiPost(context, `/api/v1/orders/${id}/renewal`, { renewOn: '2027-07-09', newOrderId: `${N}-12`, newPickupDate: '2027-08-01' });
  expect(withId.status).toBe(422);
  expect(withId.body.error.fields[0]).toMatchObject({ name: 'newOrderId', code: 'not_allowed' });
  const original = (await apiGet(context, `/api/v1/orders/${id}`)).body.order;
  expect(original.status.code).toBe('custody');
  expect(original.checkOut).toBeNull();
  expect(original.renewedTo).toBeNull();
  await context.close();
});

test('AC15：在养、待取、代管、待处置都能办理续寄，已结束不能', async ({ browser }) => {
  const ids = {
    在养: await createOrder(N, `${N}-20`, { checkIn: '2027-07-01', pickupDate: '2027-07-20' }),
    待取: await createOrder(N, `${N}-21`, { checkIn: '2027-06-25', pickupDate: '2027-07-05' }),
    代管: await createOrder(N, `${N}-22`, { checkIn: '2027-05-25', pickupDate: '2027-06-20' }),
    待处置: await createOrder(N, `${N}-23`, { checkIn: '2027-05-20', pickupDate: '2027-06-01' }),
  };
  const ctx = await loggedIn(browser, boss, '2027-06-01');
  await apiPost(ctx, `/api/v1/orders/${ids.待处置}/notices`, { date: '2027-06-01' });
  await setToday(ctx, '2027-06-06');
  await apiPost(ctx, `/api/v1/orders/${ids.待处置}/notices`, { date: '2027-06-06' });
  await setToday(ctx, '2027-07-09');
  expect((await apiPost(ctx, `/api/v1/orders/${ids.待处置}/transfer`)).status).toBe(200);
  await ctx.close();
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  for (const [label, id] of Object.entries(ids)) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(label);
    await page.getByRole('link', { name: '办理续寄' }).click();
    await page.getByLabel('新约定取回日').fill('2027-08-09');
    await page.getByRole('button', { name: '确认续寄' }).click();
    await expect(page).toHaveURL(systemId(N));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('在养');
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('已结束');
    await expect(page.getByRole('button', { name: '办理续寄' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('link', { name: '办理续寄' })).toHaveCount(0);
  }
  const r = await apiPost(context, `/api/v1/orders/${ids.在养}/renewal`, { renewOn: '2027-07-09', newPickupDate: '2027-08-09' });
  expect(r.status).toBe(409);
  await context.close();
});

test('AC6、AC15：续寄页打开后单子在别处结束，确认被拒且页头状态随之更新', async ({ browser }) => {
  const id = await createOrder(N, `${N}-60`, { checkIn: '2027-06-25', pickupDate: '2027-07-05' });
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/renew`);
  await expect(page.getByRole('region', { name: '原单结算预览' })).toContainText('合计');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  expect((await apiPost(context, `/api/v1/orders/${id}/checkout`, { checkOut: '2027-07-09' })).status).toBe(201);
  await page.getByLabel('新约定取回日').fill('2027-08-09');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.locator('.alert[role=alert]')).toContainText('没有办理续寄，也没有生成新单');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('已结束');
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.renewedTo).toBeNull();
  await context.close();
});
