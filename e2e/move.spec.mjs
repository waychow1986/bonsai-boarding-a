// 转苗圃（AC-27～AC-31、AC-108）：下拉框只列已有苗圃、确认前不显示具体新单号、换号与停用、按原单号查到、旧单不换号、不能转的状态。
// 只转到本文件自己生成的测试苗圃；清理时先清原苗圃，再清转入苗圃（计划 7.5、7.6）。
// 每个用例自己生成原苗圃与转入苗圃（support.mjs 的 nursery 夹具，先生成的先清理），流水断言只依赖本用例造的单子。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, createOrder, setSerial, cleanup, loggedIn, setToday, apiPost, apiGet, rowOf } from './support.mjs';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('mq', 'front', '转苗圃前台');
  boss = await createAccount('mz', 'supervisor', '转苗圃主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

/** 生成本用例的原苗圃与转入苗圃；在转入苗圃建一张单，让它成为“系统中已有的苗圃”。 */
async function nurseryPair(nursery) {
  const from = nursery();
  const to = nursery();
  await createSystemOrder(to, { orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-12-01' });
  return { FROM: from, TO: to };
}

test('AC-27、AC-28、AC-30、AC-108：前台转苗圃换号，原单号停用，按原单号查到，按苗圃筛选按当前苗圃', async ({ browser, nursery }) => {
  const { FROM, TO } = await nurseryPair(nursery);
  const id = await createSystemOrder(FROM, { orderedOn: '2027-03-01', checkIn: '2027-03-02', pickupDate: '2027-09-30' });
  await setSerial(TO, 2027, 12);
  const context = await loggedIn(browser, front, '2027-07-05');
  expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: '2027-07-01' })).status).toBe(201);
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-04-18', returnsOn: '2027-04-25' })).status).toBe(201);
  await setToday(context, '2028-01-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await page.getByRole('link', { name: '转苗圃' }).click();
  const select = page.getByRole('combobox', { name: '转入苗圃' });
  // allTextContents 不自动等待：先等页面把下拉框画出来，再读选项
  await expect(select).toBeVisible();
  const options = await select.locator('option').allTextContents();
  expect(options).toContain(TO);
  expect(options).not.toContain(FROM);
  expect(options[0]).toBe('请选择');
  await expect(page.getByRole('textbox')).toHaveCount(0);
  // 不选就确认：不受理
  await page.getByRole('button', { name: '确认转苗圃' }).click();
  await expect(page.locator('#move-error [role=alert]')).toContainText('请选择转入苗圃。');
  await select.selectOption(TO);
  await expect(page.locator('main')).toContainText('年份仍取这张单的下单日期（2027 年）');
  await expect(page.locator('main')).not.toContainText(`JY27${TO}0013`);
  await page.getByRole('button', { name: '确认转苗圃' }).click();
  const newId = `JY27${TO}0013`;
  await expect(page).toHaveURL(new RegExp(`/orders/${newId}$`));
  await expect(page.getByRole('status').filter({ hasText: '已转到苗圃' })).toContainText(`已转到苗圃 ${TO}，单号改为 ${newId}`);
  await expect(page.locator('.page-head')).toContainText(`原单号 ${id}，1 月 5 日转苗圃后改为 ${newId}`);
  const info = page.getByRole('region', { name: '寄养信息' });
  await expect(info).toContainText(`苗圃${TO}`);
  await expect(info).toContainText(`原单号 ${id}（已停用）`);
  await expect(info).toContainText(`由 ${front.name} 从苗圃 ${FROM} 转入 ${TO}`);
  await expect(info).toContainText('进园日2027-03-02');
  await expect(info).toContainText('约定取回日2027-09-30');
  await expect(page.getByRole('table', { name: '参展暂停记录' })).toContainText('2027-04-18');
  await expect(page.getByRole('region', { name: /取回通知/ })).toContainText('2027-07-01');

  // 按原单号查找
  await page.goto(`/orders?id=${id}`);
  await expect(rowOf(page, newId)).toContainText(`按原单号找到：${id} 已于 1 月 5 日转苗圃改为 ${newId}`);
  // 按停用单号打开详情：说明并给出新单号链接
  await page.goto(`/orders/${id}`);
  await expect(page.locator('main')).toContainText(`单号 ${id} 已于 1 月 5 日转苗圃改为 ${newId}`);
  await expect(page.getByRole('link', { name: `查看 ${newId}` })).toBeVisible();
  // 按苗圃筛选：转入苗圃能看到，原苗圃看不到（原苗圃再建一张单，停用号不再给）
  const next = await createSystemOrder(FROM, { orderedOn: '2027-08-01', checkIn: '2027-08-01', pickupDate: '2027-09-01' });
  expect(next).toBe(`JY27${FROM}0002`);
  await page.goto(`/orders?nursery=${TO}`);
  await expect(rowOf(page, newId)).toBeVisible();
  await page.goto(`/orders?nursery=${FROM}`);
  await expect(rowOf(page, newId)).toHaveCount(0);
  await context.close();
});

test('AC-29：上线前的旧单转苗圃后单号不变，详情与列表显示新苗圃', async ({ browser, nursery }) => {
  const { FROM, TO } = await nurseryPair(nursery);
  const id = await createOrder(FROM, `${FROM}-0942`, { orderedOn: '2026-09-01', checkIn: '2026-09-03', pickupDate: '2027-06-30' });
  const context = await loggedIn(browser, front, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders?id=${id}`);
  await expect(rowOf(page, id)).toContainText('旧单号');
  await page.goto(`/orders/${id}/move`);
  await expect(page.locator('main')).toContainText('转苗圃后单号不变');
  await page.getByRole('combobox', { name: '转入苗圃' }).selectOption(TO);
  await page.getByRole('button', { name: '确认转苗圃' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(page.getByRole('status').filter({ hasText: '已转到苗圃' })).toContainText(`已转到苗圃 ${TO}，单号不变`);
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText(`苗圃${TO}`);
  await page.goto(`/orders?nursery=${TO}`);
  await expect(rowOf(page, id)).toBeVisible();
  await context.close();
});

test('AC-31：待处置、已结束的单子不能转苗圃（按钮不可用并说明，直接提交被拒），苗圃与单号不变', async ({ browser, nursery }) => {
  const { FROM, TO } = await nurseryPair(nursery);
  const pending = await createSystemOrder(FROM, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const closed = await createSystemOrder(FROM, { checkIn: '2027-06-01', pickupDate: '2027-06-10' });
  const b = await loggedIn(browser, boss, '2027-06-01');
  await apiPost(b, `/api/v1/orders/${pending}/notices`, { date: '2027-06-01' });
  await setToday(b, '2027-06-06');
  await apiPost(b, `/api/v1/orders/${pending}/notices`, { date: '2027-06-06' });
  await setToday(b, '2027-07-09');
  expect((await apiPost(b, `/api/v1/orders/${pending}/transfer`)).status).toBe(200);
  expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-07-09' })).status).toBe(201);
  await b.close();
  const context = await loggedIn(browser, front, '2027-07-10');
  const page = await context.newPage();
  for (const [id, label] of [[pending, '待处置'], [closed, '已结束']]) {
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('button', { name: '转苗圃' })).toBeDisabled();
    await expect(page.locator('#action-notes')).toContainText(`单子当前为“${label}”，不能转苗圃`);
    const r = await apiPost(context, `/api/v1/orders/${id}/move`, { toNursery: TO });
    expect(r.status).toBe(409);
    const o = (await apiGet(context, `/api/v1/orders/${id}`)).body.order;
    expect([o.id, o.nursery]).toEqual([id, FROM]);
  }
  await context.close();
});
