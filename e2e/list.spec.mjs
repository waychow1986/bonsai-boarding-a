// AC5、AC-109、AC-110、AC-111、AC-112、AC-114：列表的状态筛选、排序、分页、苗圃与单号、条件不合要求。
import { test, expect } from '@playwright/test';
import { newNursery, createAccount, createOrder, cleanup, loggedIn, setToday, apiPost, rowOf } from './support.mjs';

const N = newNursery();
const N2 = newNursery();
const P = newNursery();
const ids = {};
let front;
let boss;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  front = await createAccount('qiantai', 'front', '测前台');
  boss = await createAccount('zhuguan', 'supervisor', '测主管');
  const mk = async (key, nursery, checkIn, pickupDate) => { ids[key] = await createOrder(nursery, `${nursery}-${key}`, { checkIn, pickupDate }); };
  await mk('E', N, '2027-05-20', '2027-06-01');
  await mk('D', N, '2027-05-21', '2027-06-01');
  await mk('C', N, '2027-06-20', '2027-07-04'); // 003 计划 8.4：07-09 在两版下都仍为待取
  await mk('B', N, '2027-06-25', '2027-07-05');
  await mk('A', N, '2027-07-01', '2027-07-20');
  await mk('G', N, '2027-06-20', '2027-07-08');
  await mk('F', N, '2027-05-01', '2027-05-25');
  await mk('X', N2, '2027-05-20', '2027-06-01');
  await mk('Y', N2, '2027-07-01', '2027-07-20');
  for (let i = 1; i <= 27; i += 1) await createOrder(P, `${P}-${String(i).padStart(2, '0')}`, { checkIn: '2027-07-01', pickupDate: '2027-07-20' });
  const ctx = await loggedIn(browser, boss, '2027-06-01');
  expect((await apiPost(ctx, `/api/v1/orders/${ids.E}/notices`, { date: '2027-06-01' })).status).toBe(201);
  await setToday(ctx, '2027-06-06');
  expect((await apiPost(ctx, `/api/v1/orders/${ids.E}/notices`, { date: '2027-06-06' })).status).toBe(201);
  await setToday(ctx, '2027-07-09');
  expect((await apiPost(ctx, `/api/v1/orders/${ids.E}/transfer`)).status).toBe(200);
  expect((await apiPost(ctx, `/api/v1/orders/${ids.G}/checkout`, { checkOut: '2027-07-08' })).status).toBe(201);
  expect((await apiPost(ctx, `/api/v1/orders/${ids.F}/checkout`, { checkOut: '2027-06-01' })).status).toBe(201);
  await ctx.close();
});
test.afterAll(async () => { await cleanup([N, N2, P], [front, boss]); });

const dataRows = (page) => page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr');
const listedIds = async (page) => (await dataRows(page).locator('td:first-child a').allTextContents());

test('AC-109、AC5：全部按状态排序，每行显示状态；全部包含已结束', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(dataRows(page).locator('td:first-child a')).toHaveText(['E', 'D', 'C', 'B', 'A', 'G', 'F'].map((k) => ids[k]));
  const labels = { E: '待处置', D: '代管', C: '待取', B: '待取', A: '在养', G: '已结束', F: '已结束' };
  for (const [k, label] of Object.entries(labels)) await expect(rowOf(page, ids[k]).locator('.st')).toHaveText(label);
  await expect(rowOf(page, ids.E)).toContainText('7 月 9 日 转入待处置');
  await expect(rowOf(page, ids.E)).toContainText('2027-06-06（共 2 次）');
  await expect(rowOf(page, ids.G)).toContainText('7 月 8 日 出园结算');
  await expect(rowOf(page, ids.A)).toContainText('未记录');
  const tabs = page.getByRole('tablist', { name: '状态筛选' });
  for (const [name, count] of [['全部', 7], ['在养', 1], ['待取', 2], ['代管', 1], ['待处置', 1], ['已结束', 2]]) {
    await expect(tabs.getByRole('tab', { name: new RegExp(`^${name}`) })).toHaveText(`${name} ${count}`);
  }
  // AC-114：不显示客户姓名、电话
  await expect(page.getByText(/客户|电话/)).toHaveCount(0);
  await context.close();
});

test('AC5：筛选“代管”“待处置”只列出且列全该状态的单子', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: /^代管/ }).click();
  await expect(page).toHaveURL(/status=custody/);
  await expect.poll(() => listedIds(page)).toEqual([ids.D]);
  await page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: /^待处置/ }).click();
  await expect(page).toHaveURL(/status=pending_disposal/);
  await expect.poll(() => listedIds(page)).toEqual([ids.E]);
  await context.close();
});

test('AC-111：苗圃筛选、与状态组合、单号查找与查无结果', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto('/orders');
  await page.getByRole('combobox', { name: '苗圃' }).selectOption(N2);
  await expect(page).toHaveURL(new RegExp(`nursery=${N2}`));
  await expect.poll(async () => (await listedIds(page)).sort()).toEqual([ids.X, ids.Y].sort());
  await page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: /^代管/ }).click();
  await expect.poll(() => listedIds(page)).toEqual([ids.X]);
  await page.goto('/orders');
  await page.getByRole('textbox', { name: '寄养单号' }).fill(ids.B);
  await page.getByRole('button', { name: '查找' }).click();
  await expect.poll(() => listedIds(page)).toEqual([ids.B]);
  const missing = `${N}-NOPE`;
  await page.getByRole('textbox', { name: '寄养单号' }).fill(missing);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page.getByRole('status').filter({ hasText: '没有找到寄养单号为' })).toContainText(missing);
  await expect(dataRows(page)).toHaveCount(0);
  await context.close();
});

test('AC-110：27 条分两页，每页 20 条', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${P}`);
  const pager = page.getByRole('navigation', { name: '分页' });
  await expect(pager).toContainText('共 27 条，第 1–20 条，每页 20 条');
  await expect(dataRows(page)).toHaveCount(20);
  await pager.getByRole('link', { name: '第 2 页' }).click();
  await expect(pager).toContainText('共 27 条，第 21–27 条，每页 20 条');
  await expect(dataRows(page)).toHaveCount(7);
  await context.close();
});

test('AC-112：条件不合要求时提示哪一项、不显示列表、不回显原值', async ({ browser }) => {
  const context = await loggedIn(browser, front, '2027-07-09');
  const page = await context.newPage();
  const cases = [
    [`/orders?nursery=${N}&status=QQZZ`, '状态', 'QQZZ'],
    [`/orders?nursery=${N}&page=0`, '页码', null],
    [`/orders?nursery=${N}&page=9`, '页码', null],
    ['/orders?nursery=ZQXV', '苗圃', 'ZQXV'],
    [`/orders?nursery=${N}&id=`, '寄养单号', null],
    [`/orders?nursery=${N}&status=custody&status=closed`, '状态', null],
  ];
  for (const [path, name, raw] of cases) {
    await page.goto(path);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('列表条件不合要求');
    await expect(alert).toContainText(name);
    if (raw) await expect(alert).not.toContainText(raw);
    await expect(page.getByRole('table', { name: '寄养单列表' })).toHaveCount(0);
  }
  await context.close();
});
