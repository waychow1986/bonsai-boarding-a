// 第 3 版口径（2027-09-01 起，第 1～3 个养护日待取、第 4 个起代管；006 计划 8.2 端到端 E-1～E-12）。
// 只经页面断言，造数用造数入口，业务日期用测试时钟；每个用例用 nursery 夹具自取测试苗圃，结束时清理。
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  test, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, rowOf, readXlsx, randomPhone,
} from './support.mjs';

const V2 = '新口径（第 2 版，2027 年 3 月 1 日起）';
const V3 = '第 3 版口径（2027 年 9 月 1 日起）';
const V3_RULE = `状态按 ${V3} 判断：约定取回日之后第 1～3 个养护日待取，第 4 个起代管。`;

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('v3q', 'front', '三版前台');
  boss = await createAccount('v3z', 'supervisor', '三版主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

const potRow = (page, n) => page.getByRole('table', { name: '逐盆明细' }).locator('tbody tr').nth(n - 1);
const rangeRows = (page) => page.getByRole('table', { name: '养护日、加价日与参展暂停' }).locator('tbody tr');
const rulesRegion = (page) => page.getByRole('region', { name: '口径版本' });
const steps = (page) => page.getByRole('list', { name: '状态进度' }).getByRole('listitem');
const transferRegion = (page) => page.getByRole('region', { name: '转待处置' });
const heading = (page) => page.getByRole('heading', { level: 1 });
const tab = (page, label) => page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: new RegExp(`^${label} `) });

async function addNotices(context, id, dates) {
  for (const d of dates) {
    await setToday(context, d);
    expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: d })).status).toBe(201);
  }
}

/** AC9 后半句与 AC11 用的待处置单：约定取回日 07-20，07-20 与 07-25 通知，按第 2 版在 08-25 转入。 */
async function disposalOrder(context, N) {
  const id = await createSystemOrder(N, { checkIn: '2027-07-01', pickupDate: '2027-07-20' });
  await addNotices(context, id, ['2027-07-20', '2027-07-25']);
  await setToday(context, '2027-08-25');
  expect((await apiPost(context, `/api/v1/orders/${id}/transfer`)).status).toBe(200);
  return id;
}

test('E-1 AC1、FR-021：约定取回日 09-10，09-13 列表与详情为待取，09-14 为代管', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const context = await loggedIn(browser, front, '2027-09-13');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.locator('#status-rules')).toHaveText(V3_RULE);
  await expect(rowOf(page, id).locator('.st')).toHaveText('待取');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('待取');
  await expect(page.locator('.page-head')).toContainText('1 天后转代管');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-09-14');
  await expect(page.locator('#status-rules')).toHaveText(V3_RULE);

  await setToday(context, '2027-09-14');
  await page.goto(`/orders?nursery=${N}`);
  await expect(rowOf(page, id).locator('.st')).toHaveText('代管');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('代管');
  await expect(page.locator('.page-head')).toContainText('代管第 1 个养护日');
  await context.close();
});

test('E-2 AC2：经页面登记 09-11～09-13 参展暂停，09-16 待取（顺延 3 天），09-17 代管', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const context = await loggedIn(browser, front, '2027-09-10');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/pauses/new`);
  await page.locator('#pause-start').fill('2027-09-11');
  await page.locator('#pause-return').fill('2027-09-13');
  await page.getByRole('button', { name: '登记', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await setToday(context, '2027-09-16');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('待取');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-09-17（因参展暂停顺延 3 天）');
  await setToday(context, '2027-09-17');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('代管');
  await context.close();
});

test('E-3 AC3、AC8：09-20 登记出园，预览与确认后合计 104.0、第 3 版，结算明细写明按第 3 版', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const context = await loggedIn(browser, front, '2027-09-20');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(page.locator('#checkout-boundary')).toHaveText('出园日在 2027-09-01 及以后的单子按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。');
  await expect(page.locator('.total')).toContainText('养护日 19 个');
  await expect(page.locator('.total')).toContainText('预计合计 104.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 3 版');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.locator('.total')).toContainText('合计 104.0 元');
  await expect(page.locator('.total .amt-label .ver.v3')).toHaveText('第 3 版');
  await expect(rulesRegion(page)).toHaveClass(/rules-note v3/);
  await expect(rulesRegion(page)).toContainText(`这张单按 ${V3} 计算：出园日 2027-09-20 在 2027-09-01 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。`);
  await expect(rulesRegion(page)).toContainText('大盆：盆径 35 厘米及以上 ×1.5；约定取回日之后第 1～3 个养护日待取，第 4 个起代管。本单代管从 2027-09-14 起算（约定取回日 2027-09-10 之后第 4 个养护日）。');
  await expect(rangeRows(page).last()).toContainText('2027-09-14 至 2027-09-20');
  await expect(rangeRows(page).last()).toContainText('7 天');
  await expect(potRow(page, 1)).toContainText('104.00');
  await page.goto(`/orders/${id}`);
  await expect(page.locator('#status-rules')).toHaveText(`这张单已结算，按 ${V3} 计算（按出园日判断）。`);
  await expect(page.getByRole('region', { name: '结算' })).toContainText(`按 ${V3} 计算。`);
  await context.close();
});

test('E-4 AC4、AC-101：出园日 09-01 预览 140.0 第 3 版；改为 08-31 为 124.0 第 2 版；按 08-31 确认后结算页为第 2 版', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-08-01', pickupDate: '2027-08-25' });
  const context = await loggedIn(browser, front, '2027-09-02');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  const date = page.getByLabel('出园日');
  await date.fill('2027-09-01');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(rulesRegion(page)).toContainText(V3);
  await expect(page.locator('.total')).toContainText('预计合计 140.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 3 版');
  await expect(rangeRows(page).last()).toContainText('2027-08-29 至 2027-09-01');
  await date.fill('2027-08-31');
  await page.getByRole('button', { name: '重新计算' }).click();
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(page.locator('.total')).toContainText('预计合计 124.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(rulesRegion(page)).toContainText(V2);
  await expect(page.locator('.total')).toContainText('合计 124.0 元');
  await expect(page.locator('.total .amt-label')).toContainText('第 2 版');
  await context.close();
});

test('E-5 AC5：续寄日 09-01 原单按第 3 版 140.0；两张同电话单 09-01 一起结账各 140.0、组总额 280.0', async ({ browser, nursery }) => {
  const N = nursery();
  const r = await createSystemOrder(N, { checkIn: '2027-08-01', pickupDate: '2027-08-25' });
  const context = await loggedIn(browser, front, '2027-09-01');
  const page = await context.newPage();
  await page.goto(`/orders/${r}/renew`);
  await expect(page.locator('#renew-boundary')).toHaveText('续寄日（即原单出园日）在 2027-09-01 及以后，原单按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认续寄”无关。');
  const preview = page.getByRole('region', { name: '原单结算预览' });
  await expect(rulesRegion(preview)).toContainText('续寄日 2027-09-01 在 2027-09-01 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。');
  await expect(preview.locator('.summary-line')).toContainText('第 3 版');
  await expect(preview).toContainText('140.0');
  await page.getByLabel('新约定取回日').fill('2027-09-30');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page.getByRole('status')).toContainText(`续自 ${r}`);
  await page.goto(`/orders/${r}/settlement`);
  await expect(rulesRegion(page)).toContainText(V3);
  await expect(page.locator('.total')).toContainText('合计 140.0 元');

  const customer = { name: '三版一起', phone: randomPhone() };
  const a = await createSystemOrder(N, { checkIn: '2027-08-01', pickupDate: '2027-08-25', customer });
  const b = await createSystemOrder(N, { checkIn: '2027-08-01', pickupDate: '2027-08-25', customer });
  await page.goto(`/orders/${a}/checkout`);
  const card = page.getByRole('region', { name: '和同一客户的其他单子一起结账' });
  await card.getByRole('checkbox', { name: `一起结账 ${b}` }).check();
  await expect(page.getByRole('heading', { name: /结算预览（2 张一起结账）/ })).toContainText('第 3 版');
  await expect(page.locator('#group-sum')).toHaveText('一起结账 2 张，各单应收相加 280.0 元');
  await page.getByRole('button', { name: '确认 2 张一起出园并结算' }).click();
  await expect(page).toHaveURL(/\/checkout-groups\//);
  await expect(page.getByRole('status').filter({ hasText: '已一起结账' })).toContainText('这一组的总额 280.0 元');
  for (const id of [a, b]) {
    await page.goto(`/orders/${id}/settlement`);
    await expect(rulesRegion(page)).toContainText(V3);
    await expect(page.locator('.total')).toContainText('合计 140.0 元');
  }
  await context.close();
});

test('E-6 AC9：约定取回日 08-27，08-31 待取、09-01 与 09-15 代管；08-25 转入的待处置单前后都在“待处置”', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createSystemOrder(N, { checkIn: '2027-08-01', pickupDate: '2027-08-27' });
  const context = await loggedIn(browser, boss, '2027-08-20');
  const disposal = await disposalOrder(context, N);
  const page = await context.newPage();
  const expectOn = async (today, code, label) => {
    await setToday(context, today);
    await page.goto(`/orders?nursery=${N}`);
    await expect(rowOf(page, id).locator('.st')).toHaveText(label);
    await expect(rowOf(page, disposal).locator('.st')).toHaveText('待处置');
    await page.goto(`/orders?nursery=${N}&status=pending_disposal`);
    await expect(rowOf(page, disposal)).toHaveCount(1);
    await expect(tab(page, '待处置')).toContainText('1');
    await page.goto(`/orders/${id}`);
    await expect(heading(page)).toContainText(label);
    return code;
  };
  await expectOn('2027-08-31', 'awaiting_pickup', '待取');
  await expectOn('2027-09-01', 'custody', '代管');
  await expect(page.locator('.page-head')).toContainText('代管第 2 个养护日');
  await expectOn('2027-09-15', 'custody', '代管');
  await context.close();
});

test('E-7 AC10：主管 10-13 最早可转 10-14、确认被拒仍代管；10-14 确认成功', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const context = await loggedIn(browser, boss, '2027-09-10');
  await addNotices(context, id, ['2027-09-10', '2027-09-20']);
  await setToday(context, '2027-10-13');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(transferRegion(page)).toContainText('现在代管第 30 个养护日 · 最早可转日期 2027-10-14');
  await transferRegion(page).getByRole('button', { name: '转为待处置' }).click();
  await expect(page.locator('#transfer-status')).toContainText(`代管第 30 个养护日（按 ${V3}，代管从 2027-09-14 起算）`);
  await page.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(transferRegion(page).getByRole('alert')).toContainText('最早可转日期 2027-10-14');
  await expect(heading(page)).toContainText('代管');
  await setToday(context, '2027-10-14');
  await page.goto(`/orders/${id}`);
  await transferRegion(page).getByRole('button', { name: '转为待处置' }).click();
  await page.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(heading(page)).toContainText('待处置');
  await context.close();
});

test('E-8 AC11、AC-108：今天 09-14，各标签列出的单与计数和逐张状态一致；主管按“代管”导出的单号与列表相同、电话脱敏', async ({ browser, nursery }) => {
  const N = nursery();
  const customer = { name: '三版导出', phone: randomPhone('138') };
  const mk = (pickupDate) => createSystemOrder(N, { checkIn: '2027-09-01', pickupDate, customer });
  const A = await mk('2027-09-20');
  const B = await mk('2027-09-12');
  const C = await mk('2027-09-10');
  const D = await mk('2027-09-09'); // 按第 2 版 09-14 仍是待取，按第 3 版是代管
  const F = await mk('2027-09-10');
  const context = await loggedIn(browser, boss, '2027-08-20', { acceptDownloads: true });
  const E = await disposalOrder(context, N);
  await setToday(context, '2027-09-05');
  expect((await apiPost(context, `/api/v1/orders/${F}/checkout`, { checkOut: '2027-09-05' })).status).toBe(201);
  await setToday(context, '2027-09-14');
  const page = await context.newPage();
  const expected = { 在养: [A], 待取: [B], 代管: [C, D], 待处置: [E], 已结束: [F] };
  const codes = { 在养: 'boarding', 待取: 'awaiting_pickup', 代管: 'custody', 待处置: 'pending_disposal', 已结束: 'closed' };
  for (const [label, ids] of Object.entries(expected)) {
    await page.goto(`/orders?nursery=${N}`);
    await tab(page, label).click();
    await expect(page).toHaveURL(new RegExp(`status=${codes[label]}`));
    await expect(tab(page, label)).toContainText(String(ids.length));
    const rows = page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
    await expect(rows).toHaveCount(ids.length);
    for (const id of ids) await expect(rowOf(page, id).locator('.st')).toHaveText(label);
  }
  await page.goto(`/orders?nursery=${N}&status=custody`);
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: /导出 Excel/ }).click();
  const { rows } = readXlsx(await readFile(await (await waiting).path()));
  expect(rows.slice(1).map((r) => r[0]).sort()).toEqual([C, D].sort());
  for (const r of rows.slice(1)) expect(r[2]).toBe(`${customer.phone.slice(0, 3)}****${customer.phone.slice(-4)}`);
  await context.close();
});

test('E-9 AC12：前台、主管在列表、详情、登记出园、续寄、结算明细上都找不到选择口径版本的入口', async ({ browser, nursery }) => {
  const N = nursery();
  const open = await createSystemOrder(N, { checkIn: '2027-08-20', pickupDate: '2027-08-27' });
  const closed = await createSystemOrder(N, { checkIn: '2027-08-20', pickupDate: '2027-08-27' });
  for (const account of [front, boss]) {
    const context = await loggedIn(browser, account, '2027-09-05');
    if (account === front) expect((await apiPost(context, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-09-02' })).status).toBe(201);
    const page = await context.newPage();
    for (const path of [`/orders?nursery=${N}`, `/orders/${open}`, `/orders/${open}/checkout`, `/orders/${open}/renew`, `/orders/${closed}/settlement`, `/orders/${closed}`]) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      for (const role of ['combobox', 'listbox', 'radio', 'checkbox', 'switch', 'button', 'link', 'menuitem', 'option']) {
        await expect(page.getByRole(role, { name: /口径|版本/ }), `${account.role} ${path} ${role}`).toHaveCount(0);
      }
    }
    await context.close();
  }
});

test('E-10 AC-104：约定取回日 08-29，08-31 预计 09-04，09-01 预计 09-02，09-02 代管', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-08-01', pickupDate: '2027-08-29' });
  const context = await loggedIn(browser, front, '2027-08-31');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('待取');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-09-04');
  await expect(page.locator('#status-rules')).toHaveText(`状态按 ${V2} 判断：约定取回日之后第 1～5 个养护日待取，第 6 个起代管。`);
  await setToday(context, '2027-09-01');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('待取');
  await expect(steps(page).nth(2)).toHaveText('代管预计 2027-09-02');
  await setToday(context, '2027-09-02');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('代管');
  await context.close();
});

test('E-11 AC-105：今天 09-15 登记 09-12～09-14 暂停被拒（状态不能退回），详情仍代管', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-09-01', pickupDate: '2027-09-10' });
  const context = await loggedIn(browser, front, '2027-09-15');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/pauses/new`);
  await page.locator('#pause-start').fill('2027-09-12');
  await page.locator('#pause-return').fill('2027-09-14');
  await page.getByRole('button', { name: '登记', exact: true }).click();
  await expect(page.locator('#pause-error')).toContainText('状态不能退回，不受理。');
  await expect(page.locator('#pause-error')).toContainText('9 月 17 日');
  await page.goto(`/orders/${id}`);
  await expect(heading(page)).toContainText('代管');
  await context.close();
});

test('E-12 FR-021：今天 09-05，约定取回日 08-27 的单详情显示第 3、2 版代管开始日对比', async ({ browser, nursery }) => {
  const id = await createSystemOrder(nursery(), { checkIn: '2027-08-01', pickupDate: '2027-08-27' });
  const context = await loggedIn(browser, front, '2027-09-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.locator('#custody-change')).toHaveText('按第 3 版口径，代管从 2027-08-31 起算（第 2 版口径下为 2027-09-02）。');
  await expect(page.locator('#status-rules')).toHaveText(V3_RULE);
  await context.close();
});
