// 计费和代管按公司新口径调整（003 计划 8.2 端到端表）：只经页面断言，造数用造数入口，业务日期用测试时钟。
// 每个用例用 support.mjs 的 nursery 夹具自取测试苗圃，结束时清理；账号在 beforeAll 建、afterAll 删。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, rowOf } from './support.mjs';

const V1 = '老口径（第 1 版）';
const V2 = '新口径（第 2 版，2027 年 3 月 1 日起）';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('rq', 'front', '口径前台');
  boss = await createAccount('rz', 'supervisor', '口径主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

const potRow = (page, n) => page.getByRole('table', { name: '逐盆明细' }).locator('tbody tr').nth(n - 1);
const rangeRows = (page) => page.getByRole('table', { name: '养护日、加价日与参展暂停' }).locator('tbody tr');
const rulesRegion = (page) => page.getByRole('region', { name: '口径版本' });
const steps = (page) => page.getByRole('list', { name: '状态进度' }).getByRole('listitem');
const transferRegion = (page) => page.getByRole('region', { name: '转待处置' });

/** 列表上某个状态标签（如“代管 1”）。 */
const tab = (page, label) => page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: new RegExp(`^${label} `) });

async function addNotices(context, id, dates) {
  for (const d of dates) {
    await setToday(context, d);
    expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: d })).status).toBe(201);
  }
}

test('AC1、AC2、AC9：出园日 2027-03-10 的结算预览按新口径，倍率、金额、合计与版本说明', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [['35', '4.00'], ['34.9', '4.00']] });
  const ab = await createSystemOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: [['40', '6.35'], ['25', '3.15']] });
  const context = await loggedIn(browser, front, '2027-03-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(page.locator('#checkout-boundary')).toHaveText('出园日在 2027-09-01 及以后的单子按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。');
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(rulesRegion(page)).toContainText('出园日 2027-03-10 在 2027-03-01 及以后，整张单（包括 3 月 1 日以前的养护日）都按新口径计算。');
  await expect(rulesRegion(page)).toContainText('大盆：盆径 35 厘米及以上 ×1.5');
  await expect(potRow(page, 1)).toContainText('×1.5（大盆）');
  await expect(potRow(page, 1)).toContainText('42.00');
  await expect(potRow(page, 2)).toContainText('34.9 厘米');
  await expect(potRow(page, 2).locator('td').nth(3)).toHaveText('×1');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await page.goto(`/orders/${ab}/checkout`);
  await expect(page.locator('.total')).toContainText('预计合计 88.7 元');
  await context.close();
});

test('AC3、AC-103：2027-02-25 出园结算的单子，03-10 打开结算页与详情仍按老口径，金额不变', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-02-15', pickupDate: '2027-02-22', pots: [['38', '4.50'], ['25', '3.00']] });
  const context = await loggedIn(browser, front, '2027-02-25');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(potRow(page, 1)).toContainText('×1');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.locator('.total')).toContainText('合计 75.0 元');
  await setToday(context, '2027-03-10');
  await page.goto(`/orders/${id}/settlement`);
  await expect(rulesRegion(page)).toContainText(V1);
  await expect(rulesRegion(page)).toContainText('出园日 2027-02-25 早于 2027-03-01，按老口径计算。');
  await expect(potRow(page, 1).locator('td').nth(3)).toHaveText('×1');
  await expect(potRow(page, 1)).toContainText('45.00');
  await expect(potRow(page, 2)).toContainText('30.00');
  await expect(page.locator('.total')).toContainText('合计 75.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 1 版');
  await page.goto(`/orders/${id}`);
  await expect(page.locator('#status-rules')).toHaveText(`这张单已结算，按 ${V1} 计算（按出园日判断）。`);
  await expect(page.getByRole('region', { name: '盆栽' })).not.toContainText('大盆 ×1.5');
  await expect(page.locator('#pots-rules')).toContainText('盆径 40 厘米及以上为大盆。（已结束的单按结算时的口径）');
  await expect(page.getByRole('region', { name: '结算' })).toContainText(`按 ${V1} 计算。`);
  await context.close();
});

test('AC4、AC-102：约定取回日 06-01，06-06 待取、06-07 代管；筛选、计数与判断口径一行', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-05-10', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, front, '2027-06-06');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.locator('#status-rules')).toHaveText(`状态按 ${V2} 判断：约定取回日之后第 1～5 个养护日待取，第 6 个起代管。`);
  await expect(rowOf(page, id).locator('.st')).toHaveText('待取');
  await expect(tab(page, '待取')).toContainText('1');
  await expect(tab(page, '代管')).toContainText('0');
  await page.goto(`/orders?nursery=${N}&status=awaiting_pickup`);
  await expect(rowOf(page, id)).toHaveCount(1);
  await page.goto(`/orders?nursery=${N}&status=custody`);
  await expect(rowOf(page, id)).toHaveCount(0);
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('1 天后转代管');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-06-07');

  await setToday(context, '2027-06-07');
  await page.goto(`/orders?nursery=${N}&status=custody`);
  await expect(rowOf(page, id).locator('.st')).toHaveText('代管');
  await expect(tab(page, '代管')).toContainText('1');
  await expect(tab(page, '待取')).toContainText('0');
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('代管第 1 个养护日');

  await setToday(context, '2027-02-28');
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.locator('#status-rules')).toHaveText(`状态按 ${V1} 判断：约定取回日之后第 1～7 个养护日待取，第 8 个起代管。`);
  await context.close();
});

test('AC5：06-03～06-05 参展暂停，06-09 待取（顺延 3 天），06-10 代管', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-05-10', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, front, '2027-06-02');
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-03', returnsOn: '2027-06-05' })).status).toBe(201);
  const page = await context.newPage();
  await setToday(context, '2027-06-09');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-06-10（因参展暂停顺延 3 天）');
  await setToday(context, '2027-06-10');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  await context.close();
});

test('AC6：跨 3 月 1 日的单子 03-02 出园预览整张按新口径，代管从 02-26 起算，合计 50.0', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-02-10', pickupDate: '2027-02-20', pots: [['30', '2.00']] });
  const context = await loggedIn(browser, front, '2027-03-02');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(rulesRegion(page)).toContainText('本单代管从 2027-02-26 起算（约定取回日 2027-02-20 之后第 6 个养护日）');
  await expect(rangeRows(page).nth(1)).toContainText('2027-02-26 至 2027-03-02');
  await expect(rangeRows(page).nth(1)).toContainText('5 天');
  await expect(rangeRows(page).nth(1)).toContainText('代管加价 ×2');
  await expect(page.locator('.total')).toContainText('养护日 20 个');
  await expect(page.locator('.total')).toContainText('预计合计 50.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await context.close();
});

test('AC7：主管 07-06 打开详情与确认页为代管第 30 个养护日，确认被拒（最早可转 07-07），单子保持代管', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-05-10', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, boss, '2027-06-01');
  await addNotices(context, id, ['2027-06-01', '2027-06-06']);
  await setToday(context, '2027-07-06');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('代管第 30 个养护日');
  await transferRegion(page).getByRole('button', { name: '转为待处置' }).click();
  await expect(page.locator('#transfer-status')).toContainText(`代管第 30 个养护日（按 ${V2}，代管从 2027-06-07 起算）`);
  await page.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  const alert = transferRegion(page).getByRole('alert');
  await expect(alert).toContainText('没有转为待处置，单子保持“代管”。');
  await expect(alert).toContainText('最早可转日期 2027-07-07');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  await context.close();
});

test('AC8、AC9：续寄日 03-05 的原单预览与确认后的结算都按新口径并写明续寄日', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-02-20', pickupDate: '2027-02-25', pots: [['36', '4.00']] });
  const context = await loggedIn(browser, front, '2027-03-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/renew`);
  await expect(page.locator('#renew-boundary')).toHaveText('续寄日（即原单出园日）在 2027-09-01 及以后，原单按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认续寄”无关。');
  const preview = page.getByRole('region', { name: '原单结算预览' });
  await expect(rulesRegion(preview)).toContainText(V2);
  await expect(rulesRegion(preview)).toContainText('续寄日 2027-03-05 在 2027-03-01 及以后');
  await expect(rulesRegion(preview)).toContainText('本单代管从 2027-03-03 起算');
  await expect(preview.locator('.summary-line')).toContainText('第 2 版');
  await expect(page.locator('#new-order-rules')).toHaveText('新单是一张独立的单子，日后出园时按它自己的出园日判断口径。');
  await page.getByLabel('新约定取回日').fill('2027-04-05');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.getByRole('status')).toContainText(`续自 ${id}`);
  await page.goto(`/orders/${id}/settlement`);
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(rulesRegion(page)).toContainText('续寄日 2027-03-05 在 2027-03-01 及以后');
  await expect(potRow(page, 1)).toContainText('×1.5（大盆）');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await context.close();
});

test('AC10、AC-108、LF-009：列表、详情、登记出园、续寄、结算页上都没有选择口径的控件', async ({ browser, nursery }) => {
  const N = nursery();
  const open = await createSystemOrder(N, { checkIn: '2027-02-20', pickupDate: '2027-02-25' });
  const closed = await createSystemOrder(N, { checkIn: '2027-02-20', pickupDate: '2027-02-25' });
  const context = await loggedIn(browser, front, '2027-03-02');
  expect((await apiPost(context, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-03-01' })).status).toBe(201);
  const page = await context.newPage();
  for (const path of [`/orders?nursery=${N}`, `/orders/${open}`, `/orders/${open}/checkout`, `/orders/${open}/renew`, `/orders/${closed}/settlement`, `/orders/${closed}`]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    for (const role of ['combobox', 'radio', 'checkbox', 'switch']) {
      await expect(page.getByRole(role, { name: /口径|版本/ }), `${path} ${role}`).toHaveCount(0);
    }
    await expect(page.locator('main select, main input[type=radio], main input[type=checkbox]').filter({ hasText: /口径/ })).toHaveCount(0);
  }
  // 出园日 03-01 的结算只能按新口径得出；未列出的查询参数不能改版本
  expect((await apiGet(context, `/api/v1/orders/${closed}/settlement`)).body.settlement.rules.version).toBe(2);
  expect((await apiGet(context, `/api/v1/orders/${open}/checkout-preview?checkOut=2027-03-01&version=1`)).status).toBe(400);
  await context.close();
});

test('AC11：03-02 补登出园日：02-28 按老口径（×1），改为 03-01 按新口径（×1.5）；按 02-28 确认后结算页为老口径', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-02-01', pickupDate: '2027-02-15', pots: [['36', '4.00']] });
  const context = await loggedIn(browser, front, '2027-03-02');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  const date = page.getByLabel('出园日');
  await date.fill('2027-02-28');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(rulesRegion(page)).toContainText(V1);
  await expect(rulesRegion(page)).toContainText('本单代管从 2027-02-23 起算（约定取回日 2027-02-15 之后第 8 个养护日）');
  await expect(potRow(page, 1).locator('td').nth(3)).toHaveText('×1');
  await date.fill('2027-03-01');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(potRow(page, 1).locator('td').nth(3)).toHaveText('×1.5（大盆）');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await date.fill('2027-02-28');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(rulesRegion(page)).toContainText(V1);
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(rulesRegion(page)).toContainText(V1);
  await expect(potRow(page, 1).locator('td').nth(3)).toHaveText('×1');
  await expect(rangeRows(page).last()).toContainText('2027-02-23 至 2027-02-28');
  await context.close();
});

test('AC12、AC-101、AC-104：约定取回日 02-10 的单在 02-17、02-28、03-01 的详情；在养的单没有转待处置区', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-02-03', pickupDate: '2027-02-10', pots: [['36', '3.00']] });
  const boarding = await createSystemOrder(N, { checkIn: '2027-02-03', pickupDate: '2027-03-20' });
  const jump = await createSystemOrder(N, { checkIn: '2027-02-03', pickupDate: '2027-02-22' });
  const context = await loggedIn(browser, front, '2027-02-17');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('过约定取回日第 7 天，1 天后转代管');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-02-18');
  await expect(page.locator('#status-rules')).toHaveText(`状态按 ${V1} 判断：约定取回日之后第 1～7 个养护日待取，第 8 个起代管。`);
  await expect(transferRegion(page)).toContainText(`现在是待取，转为代管后才能转入待处置。下面的日期按 ${V1} 推算。`);
  await expect(transferRegion(page)).toContainText('还没有进入代管 · 最早可转日期 2027-03-20');
  await expect(transferRegion(page).getByRole('button', { name: '转为待处置' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '盆栽' })).not.toContainText('大盆 ×1.5');
  await page.goto(`/orders/${boarding}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('在养');
  await expect(transferRegion(page)).toHaveCount(0);

  await setToday(context, '2027-02-28');
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('代管第 11 个养护日');
  await expect(page.locator('#custody-change')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('3 月 1 日起');
  await page.goto(`/orders/${jump}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-03-02');

  await setToday(context, '2027-03-01');
  await page.goto(`/orders/${id}`);
  await expect(page.locator('.page-head')).toContainText('代管第 14 个养护日');
  await expect(page.locator('#status-rules')).toHaveText(`状态按 ${V2} 判断：约定取回日之后第 1～5 个养护日待取，第 6 个起代管。`);
  await expect(page.locator('#custody-change')).toHaveText('按新口径，代管从 2027-02-16 起算（老口径下为 2027-02-18）。');
  await expect(transferRegion(page)).toContainText('现在代管第 14 个养护日 · 最早可转日期 2027-03-18');
  await expect(page.getByRole('region', { name: '盆栽' })).toContainText('大盆 ×1.5');
  await page.goto(`/orders/${jump}`);
  await expect(page.locator('.page-head')).toContainText('代管第 2 个养护日');
  await expect(page.locator('#custody-change')).toHaveText('按新口径，代管从 2027-02-28 起算（老口径下为 2027-03-02）。');
  await context.close();
});

test('AC-105：02-25 转入待处置的单子，03-01 仍在“待处置”筛选中，转入日期不变', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-01-02', pickupDate: '2027-01-15' });
  const context = await loggedIn(browser, boss, '2027-01-15');
  await addNotices(context, id, ['2027-01-15', '2027-01-25']);
  await setToday(context, '2027-02-25');
  expect((await apiPost(context, `/api/v1/orders/${id}/transfer`)).status).toBe(200);
  await setToday(context, '2027-03-01');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}&status=pending_disposal`);
  await expect(rowOf(page, id).locator('.st')).toHaveText('待处置');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '待处置' })).toContainText(`2027-02-25 由主管 ${boss.name} 转入待处置。`);
  await expect(page.locator('#custody-change')).toHaveCount(0);
  await context.close();
});

test('AC-106：06-08（代管第 2 个养护日）补登 06-03～06-05 的暂停被拒：状态不能退回', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-05-10', pickupDate: '2027-06-01' });
  const context = await loggedIn(browser, front, '2027-06-08');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/pauses/new`);
  await page.locator('#pause-start').fill('2027-06-03');
  await page.locator('#pause-return').fill('2027-06-05');
  await page.getByRole('button', { name: '登记', exact: true }).click();
  await expect(page.locator('#pause-error')).toContainText('状态不能退回，不受理。');
  await expect(page.locator('#pause-error')).toContainText('6 月 10 日');
  await context.close();
});

test('AC-107：02-25 续寄的原单按老口径；新单 03-10 出园按新口径', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-02-01', pickupDate: '2027-02-10', pots: [['36', '4.00']] });
  const context = await loggedIn(browser, front, '2027-02-25');
  const r = await apiPost(context, `/api/v1/orders/${id}/renewal`, { renewOn: '2027-02-25', newPickupDate: '2027-03-05' });
  expect(r.status).toBe(201);
  const newId = r.body.newOrder.id;
  await setToday(context, '2027-03-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/settlement`);
  await expect(rulesRegion(page)).toContainText(V1);
  await expect(rulesRegion(page)).toContainText('续寄日 2027-02-25 早于 2027-03-01');
  await page.goto(`/orders/${newId}/checkout`);
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(potRow(page, 1)).toContainText('×1.5（大盆）');
  await context.close();
});
