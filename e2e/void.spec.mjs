// 作废寄养单（AC-21～AC-24、AC-26、AC-110）：主管作废全流程、列表标签与排序、前台不能作废、作废后按钮全部不可用、不能作废的原因。
// 每个用例自己生成测试苗圃（support.mjs 的 nursery 夹具），列表计数与排序只看本用例造的单子。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, rowOf } from './support.mjs';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('vq', 'front', '作废前台');
  boss = await createAccount('vz', 'supervisor', '作废主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

test('AC-21、AC-22、AC-110：主管填写原因后作废；列表“已作废”标签、计数与排序；详情显示作废日期、主管与原因', async ({ browser, nursery }) => {
  const N = nursery();
  const closed = await createSystemOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10' });
  const early = await createSystemOrder(N, { checkIn: '2027-01-19', pickupDate: '2027-02-19' });
  const late = await createSystemOrder(N, { checkIn: '2027-06-02', pickupDate: '2027-07-02' });
  const context = await loggedIn(browser, boss, '2027-03-10');
  expect((await apiPost(context, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-03-10' })).status).toBe(201);
  await setToday(context, '2027-01-20');
  expect((await apiPost(context, `/api/v1/orders/${early}/void`, { reason: '客户取消' })).status).toBe(200);

  await setToday(context, '2027-07-02');
  const page = await context.newPage();
  await page.goto(`/orders/${late}`);
  await page.getByRole('link', { name: '作废' }).click();
  await expect(page.getByText('作废后不可恢复。')).toBeVisible();
  await expect(page.locator('main')).toContainText(`${boss.name}（自动取当前账号）`);
  await expect(page.locator('main')).toContainText('2027-07-02（今天）');
  // 不填原因不受理
  await page.getByRole('button', { name: '确认作废' }).click();
  await expect(page.locator('#void-error [role=alert]')).toContainText('请填写作废原因。');
  expect((await apiGet(context, `/api/v1/orders/${late}`)).body.order.voidInfo).toBeNull();
  // 超过 200 字不受理
  await page.locator('#void-reason').fill('错'.repeat(201));
  await page.getByRole('button', { name: '确认作废' }).click();
  await expect(page.locator('#void-error [role=alert]')).toContainText('作废原因最多 200 字，现在 201 字。');
  await page.locator('#void-reason').fill('盆数登记错误，已重新下单');
  await page.getByRole('button', { name: '确认作废' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${late}$`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('已作废');
  const banner = page.getByRole('region', { name: '作废说明' });
  await expect(banner).toContainText('作废日期2027-07-02');
  await expect(banner).toContainText(`操作的主管${boss.name}`);
  await expect(banner).toContainText('作废原因盆数登记错误，已重新下单');

  await page.goto(`/orders?nursery=${N}&sort=status`); // 004 FR-033：断言的是状态排序下的先后
  await expect(page.getByRole('tab', { name: /已作废/ })).toContainText('2');
  await expect(page.getByRole('tab', { name: /在养/ })).toContainText('0');
  await expect(page.getByRole('tab', { name: /待取/ })).toContainText('0');
  await expect(page.getByRole('tab', { name: /全部/ })).toContainText('3');
  const ids = await page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr td:first-child a').allTextContents();
  expect(ids).toEqual([closed, late, early]);
  await expect(rowOf(page, late)).toHaveClass(/void/);
  await expect(rowOf(page, late)).toContainText('已作废');
  await expect(rowOf(page, late)).toContainText('7 月 2 日 作废');
  await page.getByRole('tab', { name: /已作废/ }).click();
  await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr')).toHaveCount(2);
  await page.goto(`/orders?id=${late}`);
  await expect(rowOf(page, late)).toBeVisible();
  await context.close();
});

test('AC-24：前台的作废按钮不可用并说明只有主管可以作废；直接提交也被拒绝', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  const context = await loggedIn(browser, front, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('button', { name: '作废' })).toBeDisabled();
  await expect(page.locator('#action-notes')).toContainText('只有主管可以作废单子');
  await page.goto(`/orders/${id}/void`);
  await expect(page.getByRole('alert')).toContainText('只有主管可以作废单子');
  await expect(page.getByRole('button', { name: '确认作废' })).toHaveCount(0);
  const r = await apiPost(context, `/api/v1/orders/${id}/void`, { reason: '试试' });
  expect(r.status).toBe(403);
  expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.status.code).toBe('boarding');
  await context.close();
});

test('AC-23：续成新单的原单显示“已续成新单”原因，已出园结算的单子显示“已出园结算”原因；直接提交被拒', async ({ browser, nursery }) => {
  const N = nursery();
  const renewed = await createSystemOrder(N, { checkIn: '2027-04-02', pickupDate: '2027-05-10' });
  const closed = await createSystemOrder(N, { checkIn: '2027-01-06', pickupDate: '2027-02-06' });
  const context = await loggedIn(browser, boss, '2027-05-10');
  const newId = (await apiPost(context, `/api/v1/orders/${renewed}/renewal`, { renewOn: '2027-05-10', newPickupDate: '2027-08-10' })).body.newOrder.id;
  expect((await apiPost(context, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-05-10' })).status).toBe(201);
  await setToday(context, '2027-07-05');
  const page = await context.newPage();
  for (const [id, text] of [[renewed, `这张单已续成新单 ${newId}，不能作废。`], [closed, '已出园结算的单子不能作废。']]) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('button', { name: '作废' })).toBeDisabled();
    await expect(page.locator('#action-notes')).toContainText(text);
    await page.goto(`/orders/${id}/void`);
    await expect(page.getByRole('alert')).toContainText(text);
    const r = await apiPost(context, `/api/v1/orders/${id}/void`, { reason: '试试' });
    expect(r.status).toBe(409);
    expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.status.code).toBe('closed');
  }
  await context.close();
});

test('AC-26：作废后按钮、暂停、通知都不可用，没有恢复操作；直接提交被拒并说明单子已作废', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, boss, '2027-06-10');
  expect((await apiPost(context, `/api/v1/orders/${id}/void`, { reason: '登记错误' })).status).toBe(200);
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  for (const name of ['登记出园', '办理续寄', '转苗圃']) await expect(page.getByRole('button', { name })).toBeDisabled();
  await expect(page.getByRole('link', { name: /登记出园|办理续寄|转苗圃|作废|恢复/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /恢复/ })).toHaveCount(0);
  await expect(page.locator('#action-notes')).toContainText('单子已作废，不能再办理任何业务');
  await expect(page.getByRole('region', { name: '参展暂停' }).getByRole('button', { name: '登记参展暂停' })).toBeDisabled();
  await expect(page.locator('#notice-date')).toHaveCount(0);
  await expect(page.getByRole('list', { name: '状态进度' }).locator('.cur, .done')).toHaveCount(0);
  // 转待处置页：只说明单子已作废，没有错误框与调试文字
  await page.goto(`/orders/${id}/transfer`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('不能转为待处置');
  await expect(page.locator('main')).toContainText('单子已作废，不能转待处置。');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('[object Object]');
  for (const [path, body] of [['notices', { date: '2027-06-10' }], ['checkout', { checkOut: '2027-06-10' }], ['pauses', { startsOn: '2027-06-20', returnsOn: '2027-06-21' }], ['transfer', {}]]) {
    const r = await apiPost(context, `/api/v1/orders/${id}/${path}`, body);
    expect(r.status, path).toBe(409);
    expect(r.body.error.message).toBe('这张单子已作废，不能再办理任何业务。');
  }
  await context.close();
});

test('LF-001：手机宽 390 下列表页（含已作废、参展中的行）没有整页横向滚动，表格在自己的区域内滚动', async ({ browser, nursery }) => {
  const N = nursery();
  const paused = await createSystemOrder(N, { checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  const voided = await createSystemOrder(N, { checkIn: '2027-05-10', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, boss, '2027-07-05', { viewport: { width: 390, height: 844 } });
  expect((await apiPost(context, `/api/v1/orders/${paused}/pauses`, { startsOn: '2027-07-01', returnsOn: '2027-07-10' })).status).toBe(201);
  expect((await apiPost(context, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
  const page = await context.newPage();
  // 只看本文件的测试苗圃，不依赖环境中其他单子的多少与分页
  await page.goto(`/orders?nursery=${N}`);
  await expect(rowOf(page, voided)).toBeVisible();
  await expect(rowOf(page, paused)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.close();
});
