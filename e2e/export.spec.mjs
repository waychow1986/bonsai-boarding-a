// 004：导出（计划 8.2 export.spec.mjs；AC12～AC16、AC18、AC-101～AC-104、AC-118，直接请求导出页 6.3）。
// 每个用例自取测试苗圃与随机电话；导出条件都带苗圃，只核对自己造的数据。下载文件写到 Playwright 的临时目录，在用例中解开检查。
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  test, BASE, createAccount, createOrder, createOrderBatch, cleanup, loggedIn, apiGet, readXlsx, randomPhone,
} from './support.mjs';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('xq', 'front', '导出前台');
  boss = await createAccount('xz', 'supervisor', '导出主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

const TODAY = '2027-06-15';
const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];
const exportButton = (page) => page.getByRole('button', { name: /导出 Excel|正在导出…/ });
const pager = (page) => page.getByRole('navigation', { name: '分页' });

async function fileOf(download) {
  return readXlsx(await readFile(await download.path()));
}

/** 按同样条件经列表接口逐页取出单号（屏幕上的顺序）。 */
async function listedIds(context, query, pageSize = 100) {
  const ids = [];
  for (let p = 1; ; p += 1) {
    const r = await apiGet(context, `/api/v1/orders?${query}&pageSize=${pageSize}&page=${p}`);
    expect(r.status).toBe(200);
    ids.push(...r.body.items.map((i) => i.id));
    if (p >= r.body.totalPages) return ids;
  }
}

/** 44 张有客户资料的批量单 + 1 张没有资料的单 = 45 张。 */
async function data45(N, phone) {
  await createOrderBatch(N, 44, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '批量导出', phone } });
  await createOrder(N, `${N}-NONE`, { checkIn: '2027-06-03', pickupDate: '2027-07-02', pots: [['25', '4.00'], ['30', '5.00']] });
}

test('AC12、AC14、AC15、AC-102：主管在 45 张、每页 20 条、第 1 页时导出：45 行、单号与顺序同屏幕、七列表头、电话脱敏、没有资料两格为空', async ({ browser, nursery }) => {
  const N = nursery();
  const phone = randomPhone('138');
  await data45(N, phone);
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(pager(page)).toContainText('共 45 条，第 1–20 条，每页 20 条');
  await expect(page.locator('#export-help')).toHaveText('导出当前查询结果的全部 45 张单，不只是这一页');
  const waiting = page.waitForEvent('download');
  await exportButton(page).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe(`寄养单_${TODAY}.xlsx`);
  const { sheetName, rows, files } = await fileOf(download);
  expect(sheetName).toBe('寄养单');
  expect(rows[0]).toEqual(HEADER);
  expect(rows.length).toBe(46);
  expect(rows.every((r) => r.length === 7)).toBe(true);
  expect(rows.slice(1).map((r) => r[0])).toEqual(await listedIds(context, `nursery=${N}`, 20));
  const none = rows.find((r) => r[0] === `${N}-NONE`);
  expect(none).toEqual([`${N}-NONE`, null, null, N, '2027-06-03', '2027-07-02', 2]);
  const one = rows.find((r) => r[0] === `${N}-00001`);
  expect(one).toEqual([`${N}-00001`, '批量导出', `${phone.slice(0, 3)}****${phone.slice(-4)}`, N, '2027-06-01', '2027-07-01', 1]);
  expect(Object.values(files).join('')).not.toContain(phone);
  await expect(page.locator('#export-status')).toContainText(`导出完成：寄养单_${TODAY}.xlsx，共 45 行数据`);
  await expect(page.locator('#export-status')).toContainText('文件中的客户电话已脱敏');
  // 页面上的电话不受影响
  await expect(page.getByRole('table', { name: '寄养单列表' })).toContainText(phone);
  await page.getByRole('button', { name: '关闭提示' }).click();
  await expect(page.locator('#export-status')).toBeEmpty();
  await context.close();
});

test('AC-101：查询结果为 0 张时不下载，提示没有可导出的单子', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrder(N, `${N}-1`, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '甲', phone: '13800001111' } });
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(`/orders?nursery=${N}&phone=2222`);
  await exportButton(page).click();
  await expect(page.locator('#export-status')).toContainText('没有可导出的单子');
  await expect(page.locator('#export-status')).toContainText('查出 0 张寄养单，没有生成文件');
  await expect(exportButton(page)).toBeEnabled();
  expect(downloads).toBe(0);
  await context.close();
});

test('AC13、LF-011：前台的导出按钮不可用并说明；直接打开导出地址看到“不能导出”且没有下载；直接请求导出接口 403', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrder(N, `${N}-1`, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, front, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(`/orders?nursery=${N}`);
  const button = page.getByRole('button', { name: '导出 Excel' });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleDescription('只有主管可以导出');
  await page.goto(`/exports/orders?nursery=${N}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('不能导出');
  await expect(page.getByRole('alert')).toHaveText('只有主管可以导出寄养单。当前登录的是前台账号，没有生成文件。');
  await expect(page.getByRole('link', { name: '回到寄养单列表' })).toHaveAttribute('href', `/orders?nursery=${N}`);
  const api = await apiGet(context, `/api/v1/exports/orders?nursery=${N}`);
  expect(api.status).toBe(403);
  expect(api.body.items).toBeUndefined();
  expect(downloads).toBe(0);
  await context.close();
});

test('AC18：未登录时打开导出地址跳到登录页并提示；直接请求导出接口 401', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, locale: 'zh-CN' });
  const page = await context.newPage();
  await page.goto('/exports/orders?status=closed');
  await expect(page).toHaveURL(/\/login\?reason=required&next=/);
  await expect(page.getByRole('alert')).toHaveText('请先登录。登录后才能查看寄养单。');
  const r = await context.request.get('/api/v1/exports/orders');
  expect(r.status()).toBe(401);
  await context.close();
});

test('第 6.3 节：直接请求导出——从列表地址改来的带 pageSize、page 照常导出全部；不认识的条件、不合要求的 pageSize、重复的 page 逐条提示且不下载', async ({ browser, nursery }) => {
  const N = nursery();
  await data45(N, randomPhone('139'));
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  const waiting = page.waitForEvent('download');
  await page.goto(`/exports/orders?nursery=${N}&pageSize=50&page=2`);
  const { rows } = await fileOf(await waiting);
  expect(rows.length).toBe(46);
  await expect(page.locator('#export-status')).toContainText('导出完成');
  downloads = 0;

  await page.goto(`/exports/orders?nursery=${N}&foo=1`);
  await expect(page.getByRole('alert')).toContainText('有不认识的条件 foo');

  let exportCalls = 0;
  page.on('request', (req) => { if (req.url().includes('/api/v1/exports/orders')) exportCalls += 1; });
  await page.goto(`/exports/orders?nursery=${N}&pageSize=abc`);
  await expect(page.getByRole('alert')).toContainText('列表条件不合要求');
  await expect(page.getByRole('alert')).toContainText('每页条数只能是 20、50、100（条件：每页条数）');
  await page.goto(`/exports/orders?nursery=${N}&page=0&page=0`);
  await expect(page.getByRole('alert')).toContainText('页码重复出现（条件：页码）');
  expect(exportCalls).toBe(0);
  expect(downloads).toBe(0);
  await context.close();
});

test('AC16（细化）、AC-103：进行中按钮为“正在导出…”不能再点；翻页、换条件不影响文件内容；打开详情取消导出，回到列表可再导出', async ({ browser, nursery }) => {
  const N = nursery();
  const phone = randomPhone('158');
  await createOrderBatch(N, 30, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '进行中', phone } });
  await createOrder(N, `${N}-X`, { checkIn: '2027-06-05', pickupDate: '2027-07-01', customer: { name: '别的客户', phone: randomPhone('159') } });
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/v1/exports/orders**', async (route) => { await gate; await route.continue(); });
  await page.goto(`/orders?nursery=${N}&phone=${phone}`);
  await expect(pager(page)).toContainText('共 30 条');
  const waiting = page.waitForEvent('download');
  await exportButton(page).click();
  await expect(exportButton(page)).toHaveText('正在导出…');
  await expect(exportButton(page)).toBeDisabled();
  await pager(page).getByRole('link', { name: '第 2 页' }).click();
  await expect(pager(page)).toContainText('第 21–30 条');
  await page.getByRole('textbox', { name: '客户电话' }).fill('');
  await page.getByRole('button', { name: '查找' }).click();
  await expect(pager(page)).toContainText('共 31 条');
  await page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: /^在养/ }).click();
  await expect(page).toHaveURL(/status=boarding/);
  release();
  const { rows } = await fileOf(await waiting);
  expect(rows.length).toBe(31);
  expect(rows.some((r) => r[0] === `${N}-X`)).toBe(false);
  await expect(exportButton(page)).toHaveText('导出 Excel');

  // AC-103：进行中打开单子详情，这次导出取消、不下载
  let release2;
  const gate2 = new Promise((resolve) => { release2 = resolve; });
  await page.unroute('**/api/v1/exports/orders**');
  await page.route('**/api/v1/exports/orders**', async (route) => { await gate2; await route.continue().catch(() => {}); });
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await exportButton(page).click();
  await expect(exportButton(page)).toHaveText('正在导出…');
  await page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr td:first-child a').first().click();
  await expect(page.getByRole('region', { name: '客户' })).toBeVisible();
  release2();
  await page.waitForTimeout(1500);
  expect(downloads).toBe(0);
  await page.unroute('**/api/v1/exports/orders**');
  await page.goBack();
  await expect(exportButton(page)).toHaveText('导出 Excel');
  await expect(exportButton(page)).toBeEnabled();
  const again = page.waitForEvent('download');
  await exportButton(page).click();
  expect((await fileOf(await again)).rows.length).toBeGreaterThan(1);
  await context.close();
});

test('AC-118：导出请求失败时不下载，提示导出没有完成，按钮恢复', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrder(N, `${N}-1`, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await page.goto(`/orders?nursery=${N}`);
  await page.route('**/api/v1/exports/orders**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"internal_error","message":"x"}}' }));
  await exportButton(page).click();
  await expect(page.locator('#export-status')).toContainText('导出没有完成：系统出错了。没有下载文件，可以再导出一次。');
  await expect(exportButton(page)).toHaveText('导出 Excel');
  await expect(exportButton(page)).toBeEnabled();
  await page.unroute('**/api/v1/exports/orders**');
  await page.route('**/api/v1/exports/orders**', (route) => route.abort('connectionreset'));
  await exportButton(page).click();
  await expect(page.locator('#export-status')).toContainText('导出没有完成：网络连接出错');
  await expect(exportButton(page)).toBeEnabled();
  expect(downloads).toBe(0);
  await context.close();
});

test('AC16、AC-104：5000 张（再加 1 张，5001 张）从点导出到下载在 60 秒内，文件行数齐全，没有上限提示', async ({ browser, nursery }) => {
  test.setTimeout(180_000);
  const N = nursery();
  await createOrderBatch(N, 5000, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '大量', phone: randomPhone('188') } });
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(pager(page)).toContainText('共 5000 条');
  let started = Date.now();
  let waiting = page.waitForEvent('download', { timeout: 60_000 });
  await exportButton(page).click();
  let file = await fileOf(await waiting);
  expect(Date.now() - started).toBeLessThan(60_000);
  expect(file.rows.length).toBe(5001);

  await createOrder(N, `${N}-EXTRA`, { checkIn: '2027-06-02', pickupDate: '2027-07-01' });
  await page.reload();
  await expect(pager(page)).toContainText('共 5001 条');
  started = Date.now();
  waiting = page.waitForEvent('download', { timeout: 60_000 });
  await exportButton(page).click();
  file = await fileOf(await waiting);
  expect(Date.now() - started).toBeLessThan(60_000);
  expect(file.rows.length).toBe(5002);
  await expect(page.locator('main')).not.toContainText(/上限|缩小条件/);
  await context.close();
});

test('AC16（第 3 项）：CPU 降速 4 倍时导出 5000 张，点击到下载之间没有超过 200 毫秒的长任务；写文件时点“下一页” 1 秒内到第 2 页', async ({ browser, nursery }) => {
  test.setTimeout(180_000);
  const N = nursery();
  await createOrderBatch(N, 5000, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '降速', phone: randomPhone('189') } });
  const context = await loggedIn(browser, boss, TODAY, { acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(pager(page)).toContainText('共 5000 条');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    window.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__longTasks.push({ startTime: e.startTime, duration: e.duration });
    }).observe({ type: 'longtask', buffered: false });
    window.__clickAt = performance.now();
  });
  const waiting = page.waitForEvent('download', { timeout: 120_000 });
  await exportButton(page).click();
  await page.waitForFunction(() => {
    const p = document.querySelector('#export-status progress');
    return (p && p.value > 0) || document.querySelector('#export-status .done');
  }, null, { polling: 20 });
  await pager(page).getByRole('link', { name: '下一页' }).click();
  await expect(pager(page)).toContainText('第 21–40 条', { timeout: 1_000 });
  const { rows } = await fileOf(await waiting);
  expect(rows.length).toBe(5001);
  const tasks = await page.evaluate(() => window.__longTasks.filter((t) => t.startTime >= window.__clickAt));
  expect(tasks.filter((t) => t.duration > 200), JSON.stringify(tasks)).toEqual([]);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await context.close();
});
