// 参展暂停（AC-01～AC-14、AC-101～AC-107、状态不能退回）：登记、修改回园日、撤销、状态与计费、结算明细、出园日落在暂停中。
import { test, expect } from '@playwright/test';
import {
  newNursery, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, rowOf,
} from './support.mjs';

const N = newNursery();
let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('pq', 'front', '暂停前台');
  boss = await createAccount('pz', 'supervisor', '暂停主管');
});
test.afterAll(async () => { await cleanup([N], [front, boss]); });

const AB = [['40', '6.35'], ['25', '3.15']];

async function registerOnPage(page, id, startsOn, returnsOn) {
  await page.goto(`/orders/${id}/pauses/new`);
  await page.locator('#pause-start').fill(startsOn);
  await page.locator('#pause-return').fill(returnsOn);
  await page.getByRole('button', { name: '登记', exact: true }).click();
}

test('AC-01、AC-101：前台登记后详情显示起止与登记人；参展中标签 7/5、7/10 显示，7/11 不显示，撤销后不显示', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2027-06-10', pickupDate: '2027-07-20', pots: AB });
  const context = await loggedIn(browser, front, '2027-06-20');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await page.getByRole('link', { name: '登记参展暂停' }).click();
  await expect(page.locator('#pause-start')).toBeVisible();
  await page.locator('#pause-start').fill('2027-07-01');
  await page.locator('#pause-return').fill('2027-07-10');
  await expect(page.locator('main')).toContainText('首尾都算，共 10 天');
  await page.getByRole('button', { name: '登记', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  const card = page.getByRole('region', { name: '参展暂停' });
  const row = card.getByRole('table', { name: '参展暂停记录' }).locator('tbody tr').first();
  await expect(row).toContainText('2027-07-01');
  await expect(row).toContainText('2027-07-10');
  await expect(row).toContainText('10 天');
  await expect(row).toContainText(front.name);
  await expect(row).toContainText('未开始');
  await expect(card).toContainText('2027 年已登记 1 / 2 次');

  for (const [day, shown] of [['2027-07-05', true], ['2027-07-10', true], ['2027-07-11', false]]) {
    await setToday(context, day);
    await page.goto(`/orders?nursery=${N}`);
    const tag = rowOf(page, id).getByText('参展中 · 7 月 10 日回园');
    await page.goto(`/orders/${id}`);
    if (shown) {
      await expect(page.locator('#pause-banner')).toContainText('参展中 · 7 月 10 日回园');
      await page.goto(`/orders?nursery=${N}`);
      await expect(tag).toBeVisible();
    } else {
      await expect(page.locator('#pause-banner')).toHaveCount(0);
      await page.goto(`/orders?nursery=${N}`);
      await expect(tag).toHaveCount(0);
    }
  }
  // 撤销后不再显示
  await setToday(context, '2027-07-05');
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses/1/revoke`)).status).toBe(200);
  await page.goto(`/orders/${id}`);
  await expect(page.locator('#pause-banner')).toHaveCount(0);
  await context.close();
});

test('AC-02、AC-03、AC-105：15 天、同年第 3 次、倒置与重叠、早于进园日都不受理并列出原因，没有保存', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2027-05-02', pickupDate: '2028-06-01' });
  const context = await loggedIn(browser, front, '2027-05-20');
  const page = await context.newPage();
  const errors = page.locator('#pause-error [role=alert]');

  await registerOnPage(page, id, '2027-07-01', '2027-07-15');
  await expect(errors).toContainText('不受理，没有保存');
  await expect(errors).toContainText('单次暂停不能超过 14 天');
  await expect(page.locator('#pause-return')).toHaveClass(/bad/);
  await expect(page.locator('#pause-return')).toHaveValue('2027-07-15');

  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-03', returnsOn: '2027-06-05' })).status).toBe(201);
  await registerOnPage(page, id, '2027-06-04', '2027-06-02');
  await expect(errors.locator('li')).toHaveText(['回园日期不能早于开始日期。', '与已登记的 6 月 3 日至 6 月 5 日暂停重叠，两次暂停的日期不能重叠。']);
  await registerOnPage(page, id, '2027-05-01', '2027-05-03');
  await expect(errors).toContainText('早于进园日');

  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-12-30', returnsOn: '2028-01-02' })).status).toBe(201);
  await registerOnPage(page, id, '2027-09-01', '2027-09-02');
  await expect(errors).toContainText('2027 年的参展暂停已登记 2 次');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('table', { name: '参展暂停记录' }).locator('tbody tr')).toHaveCount(2);
  // 开始日在 2028 年的可以受理
  await registerOnPage(page, id, '2028-03-01', '2028-03-02');
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(page.getByRole('table', { name: '参展暂停记录' }).locator('tbody tr')).toHaveCount(3);
  await context.close();
});

test('AC-04：待处置、已结束、已作废的单子不能登记暂停，页面说明原因', async ({ browser }) => {
  const pending = await createSystemOrder(N, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const closed = await createSystemOrder(N, { checkIn: '2027-06-01', pickupDate: '2027-06-10' });
  const voided = await createSystemOrder(N, { checkIn: '2027-06-01', pickupDate: '2027-07-10' });
  const b = await loggedIn(browser, boss, '2027-06-01');
  await apiPost(b, `/api/v1/orders/${pending}/notices`, { date: '2027-06-01' });
  await setToday(b, '2027-06-06');
  await apiPost(b, `/api/v1/orders/${pending}/notices`, { date: '2027-06-06' });
  await setToday(b, '2027-07-09');
  expect((await apiPost(b, `/api/v1/orders/${pending}/transfer`)).status).toBe(200);
  expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-07-09' })).status).toBe(201);
  expect((await apiPost(b, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
  await b.close();
  const context = await loggedIn(browser, front, '2027-07-10');
  const page = await context.newPage();
  for (const [id, text] of [[pending, '单子当前为“待处置”，不能申请参展暂停'], [closed, '单子当前为“已结束”，不能申请参展暂停'], [voided, '单子已作废']]) {
    await page.goto(`/orders/${id}`);
    const card = page.getByRole('region', { name: '参展暂停' });
    await expect(card.getByRole('button', { name: '登记参展暂停' })).toBeDisabled();
    await expect(card).toContainText(text);
    await page.goto(`/orders/${id}/pauses/new`);
    await expect(page.getByRole('alert')).toContainText(text);
    await expect(page.locator('#pause-start')).toHaveCount(0);
    expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-07-20', returnsOn: '2027-07-21' })).status).toBe(409);
  }
  await context.close();
});

test('AC-05～AC-07：暂停 6/3–6/5（6/2 登记），6/11 待取、6/12 代管第 1 个养护日；7/11 最早可转 7 月 12 日', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2026-05-02', pickupDate: '2026-06-01' });
  const context = await loggedIn(browser, front, '2026-06-02');
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2026-06-03', returnsOn: '2026-06-05' })).status).toBe(201);
  for (const d of ['2026-06-01', '2026-06-06']) { await setToday(context, d); await apiPost(context, `/api/v1/orders/${id}/notices`, { date: d }); }
  const page = await context.newPage();
  await setToday(context, '2026-06-01');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(page.getByRole('region', { name: '寄养信息' })).toContainText('约定取回日2026-06-01');
  await setToday(context, '2026-06-11');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('待取');
  await expect(page.locator('.page-head')).toContainText('过约定取回日第 10 天，1 天后转代管'); // 003 计划 8.4（D-5）
  await expect(page.getByRole('list', { name: '状态进度' }).getByRole('listitem').nth(2)).toHaveText('代管预计 2026-06-12（因参展暂停顺延 3 天）');
  await setToday(context, '2026-06-12');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('代管');
  await expect(page.locator('.page-head')).toContainText('代管第 1 个养护日');
  await expect(page.getByRole('list', { name: '状态进度' })).toContainText('因参展暂停顺延 3 天');
  await context.close();

  const b = await loggedIn(browser, boss, '2026-07-11');
  const bp = await b.newPage();
  await bp.goto(`/orders/${id}/transfer`);
  await expect(bp.locator('main')).toContainText('最早可转日期 2026-07-12'); // 003 计划 8.4（D-7）
  await bp.getByRole('button', { name: '确认转为待处置' }).click();
  await expect(bp.getByRole('alert').filter({ hasText: '没有转为待处置' })).toBeVisible();
  expect((await apiGet(b, `/api/v1/orders/${id}`)).body.order.status.code).toBe('custody');
  await b.close();
});

test('状态不能退回：代管中的单子 6/10 补登 6/3–6/5 的暂停被拒，说明代管开始日将顺延到 6 月 12 日，没有新增记录', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2026-05-02', pickupDate: '2026-06-01' });
  const context = await loggedIn(browser, front, '2026-06-10');
  const page = await context.newPage();
  await registerOnPage(page, id, '2026-06-03', '2026-06-05');
  const errors = page.locator('#pause-error [role=alert]');
  await expect(errors).toContainText('代管开始日将顺延到 6 月 12 日');
  await expect(errors).toContainText('单子会从“代管”退回“待取”');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '参展暂停' })).toContainText('这张单还没有登记参展暂停');
  await context.close();
});

test('AC-08、AC-11：出园预览、结算页三张表标出参展暂停；续寄预览同样', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: AB });
  const other = await createSystemOrder(N, { checkIn: '2027-03-03', pickupDate: '2027-03-10', pots: AB });
  const context = await loggedIn(browser, front, '2027-03-04');
  for (const oid of [id, other]) expect((await apiPost(context, `/api/v1/orders/${oid}/pauses`, { startsOn: '2027-03-05', returnsOn: '2027-03-07' })).status).toBe(201);
  await setToday(context, '2027-03-10');
  const page = await context.newPage();
  const check = async () => {
    const pots = page.getByRole('table', { name: '逐盆明细' });
    await expect(pots.getByRole('columnheader', { name: '参展暂停（不计费）' })).toBeVisible();
    await expect(pots.locator('tbody tr').first()).toContainText('3 天');
    await expect(page.locator('.total').first()).toContainText('其中参展暂停 3 天不计，养护日 4 个');
    await expect(page.locator('.total').first()).toContainText('50.7');
    const ranges = page.getByRole('table', { name: '养护日、加价日与参展暂停' }).locator('tbody tr');
    await expect(ranges).toHaveCount(3);
    await expect(ranges.nth(1)).toContainText('2027-03-05 至 2027-03-07');
    await expect(ranges.nth(1)).toContainText('参展暂停 · 不计费');
    await page.getByRole('button', { name: /展开每日明细/ }).first().click();
    const daily = page.getByRole('table', { name: '每日明细' }).first().locator('tbody tr');
    for (const n of [1, 2, 3]) {
      await expect(daily.nth(n)).toContainText('参展暂停 · 不计费');
      await expect(daily.nth(n)).toContainText('0.00');
    }
  };
  await page.goto(`/orders/${id}/checkout`);
  await check();
  await page.getByRole('button', { name: '确认出园并结算' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/settlement$`));
  await check();
  await page.goto(`/orders/${other}/renew`);
  await expect(page.getByRole('region', { name: '原单结算预览' })).toContainText('参展暂停 3 天不计');
  await page.getByRole('button', { name: '展开原单结算明细' }).click();
  await check();
  await context.close();
});

test('AC-12、AC-103、AC-104、AC-13、AC-102：修改回园日、撤销确认页取消不变、确认后灰色“已撤销”、再登记一次', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2027-06-10', pickupDate: '2027-09-20' });
  const context = await loggedIn(browser, front, '2027-06-20');
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-07-01', returnsOn: '2027-07-10' })).status).toBe(201);
  await setToday(context, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await page.getByRole('link', { name: '修改 7 月 1 日起暂停的回园日' }).click();
  await expect(page.getByRole('textbox', { name: /原因/ })).toHaveCount(0);
  await page.locator('#pause-return').fill('2027-07-15');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.locator('#pause-error')).toContainText('单次暂停不能超过 14 天');
  await page.locator('#pause-return').fill('2027-07-14');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  const rows = page.getByRole('table', { name: '参展暂停记录' }).locator('tbody tr');
  await expect(rows.first()).toContainText('2027-07-14');

  // 撤销：确认页取消时不变
  await page.getByRole('link', { name: '撤销 7 月 1 日起的暂停' }).click();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('link', { name: '取消' }).click();
  await expect(rows.first()).toContainText('参展中');
  await page.getByRole('link', { name: '撤销 7 月 1 日起的暂停' }).click();
  await page.getByRole('button', { name: '确认撤销' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(rows.first()).toHaveClass(/revoked/);
  await expect(rows.first()).toContainText('已撤销');
  await expect(rows.first()).toContainText(`${front.name} 7 月 5 日 撤销`);
  await expect(page.getByRole('region', { name: '参展暂停' })).toContainText('2027 年已登记 0 / 2 次');
  // 撤销后可以再登记
  await registerOnPage(page, id, '2027-07-20', '2027-07-22');
  await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
  await expect(rows).toHaveCount(2);
  // 回园日当天不能再修改或撤销
  await setToday(context, '2027-07-22');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('table', { name: '参展暂停记录' })).toContainText('回园日当天及以后不能再修改或撤销');
  await expect(page.getByRole('link', { name: /撤销 7 月 20 日起/ })).toHaveCount(0);
  await context.close();
});

test('AC-14：出园日 7/5 落在暂停中不能出园并说明，7/10 回园日可以', async ({ browser }) => {
  const id = await createSystemOrder(N, { checkIn: '2027-06-10', pickupDate: '2027-07-20' });
  const context = await loggedIn(browser, front, '2027-06-20');
  expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-07-01', returnsOn: '2027-07-10' })).status).toBe(201);
  await setToday(context, '2027-07-05');
  const page = await context.newPage();
  await page.goto(`/orders/${id}/checkout`);
  await expect(page.getByRole('alert').filter({ hasText: '不能按这个出园日登记出园' })).toBeVisible();
  await expect(page.locator('#checkout-error')).toContainText('7 月 2 日至 7 月 9 日不能作为出园日');
  await expect(page.getByRole('button', { name: '确认出园并结算' })).toBeDisabled();
  await page.goto(`/orders/${id}/renew`);
  await expect(page.locator('#renew-on-error')).toContainText('不能作为续寄日');
  await expect(page.getByRole('button', { name: '确认续寄' })).toBeDisabled();
  await setToday(context, '2027-07-10');
  await page.goto(`/orders/${id}/checkout`);
  await expect(page.getByRole('button', { name: '确认出园并结算' })).toBeEnabled();
  await context.close();
});
