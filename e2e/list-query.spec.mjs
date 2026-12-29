// 004：按客户电话查、每页条数、排序、条件保持与不合要求的提示（计划 8.2 list-query.spec.mjs；AC5～AC11、AC17、AC19、AC-111～AC-115）。
// 每个用例自取测试苗圃与随机电话；列表一律带苗圃条件，只核对自己造的数据。
import { expect } from '@playwright/test';
import { test, createAccount, createOrder, createOrderBatch, cleanup, loggedIn, apiPost, rowOf, randomPhone } from './support.mjs';

let front;

test.beforeAll(async () => { front = await createAccount('lq', 'front', '查询前台'); });
test.afterAll(async () => { await cleanup([], [front]); });

const TODAY = '2027-06-15';
const table = (page) => page.getByRole('table', { name: '寄养单列表' });
const listed = (page) => table(page).locator('tbody tr td:first-child a');
const tab = (page, name) => page.getByRole('tablist', { name: '状态筛选' }).getByRole('tab', { name: new RegExp(`^${name}`) });

/** 一位客户 3 张单（在养、待取、已结束），后四位相同的另一位客户 1 张，后四位不同 1 张，没有资料 1 张。 */
async function phoneData(N, context) {
  const a = randomPhone('138');
  const b = `139${String(Number(a.slice(3, 7)) + 1).padStart(4, '0').slice(-4)}${a.slice(-4)}`;
  const c = `${a.slice(0, 7)}${String((Number(a.slice(-4)) + 1) % 10000).padStart(4, '0')}`;
  const A = { name: '刘建华', phone: a };
  const ids = {
    a1: await createOrder(N, `${N}-A1`, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: A }),
    a2: await createOrder(N, `${N}-A2`, { checkIn: '2027-05-20', pickupDate: '2027-06-12', customer: A }),
    a3: await createOrder(N, `${N}-A3`, { checkIn: '2027-05-01', pickupDate: '2027-05-20', customer: A }),
    b1: await createOrder(N, `${N}-B1`, { checkIn: '2027-06-02', pickupDate: '2027-07-01', customer: { name: '马丽', phone: b } }),
    c1: await createOrder(N, `${N}-C1`, { checkIn: '2027-06-03', pickupDate: '2027-07-01', customer: { name: '高强', phone: c } }),
    n1: await createOrder(N, `${N}-N1`, { checkIn: '2027-06-04', pickupDate: '2027-07-01' }),
  };
  expect((await apiPost(context, `/api/v1/orders/${ids.a3}/checkout`, { checkOut: '2027-05-25' })).status).toBe(201);
  return { a, b, c, ids };
}

test('AC5、AC6、AC-114、AC-113：完整号码查出这位客户的全部单子；后四位查出不同客户的单子并标出命中；计数随电话变化', async ({ browser, nursery }) => {
  const N = nursery();
  const context = await loggedIn(browser, front, TODAY);
  const { a, b, ids } = await phoneData(N, context);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(tab(page, '全部')).toHaveText('全部 6');
  await page.getByRole('textbox', { name: '客户电话' }).fill(a);
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page).toHaveURL(new RegExp(`phone=${a}`));
  await expect.poll(async () => (await listed(page).allTextContents()).sort()).toEqual([ids.a1, ids.a2, ids.a3].sort());
  for (const id of [ids.a1, ids.a2, ids.a3]) await expect(rowOf(page, id).locator('mark')).toHaveText(a);
  // AC-113：计数只统计电话相符的单子，切换状态标签时计数不变
  await expect(tab(page, '全部')).toHaveText('全部 3');
  await expect(tab(page, '在养')).toHaveText('在养 1');
  await expect(tab(page, '待取')).toHaveText('待取 1');
  await expect(tab(page, '已结束')).toHaveText('已结束 1');
  await tab(page, '待取').click();
  await expect.poll(() => listed(page).allTextContents()).toEqual([ids.a2]);
  await expect(tab(page, '全部')).toHaveText('全部 3');

  await page.goto(`/orders?nursery=${N}`);
  await page.getByRole('textbox', { name: '客户电话' }).fill(` ${a.slice(-4)} `);
  await page.getByRole('button', { name: '查找' }).click();
  await expect.poll(async () => (await listed(page).allTextContents()).sort()).toEqual([ids.a1, ids.a2, ids.a3, ids.b1].sort());
  await expect(rowOf(page, ids.b1)).toContainText('马丽');
  await expect(rowOf(page, ids.b1).locator('td').nth(2)).toHaveText(b);
  await expect(rowOf(page, ids.b1).locator('mark')).toHaveText(a.slice(-4));
  await expect(rowOf(page, ids.a1)).toContainText('刘建华');
  await expect(tab(page, '全部')).toHaveText('全部 4');
  await context.close();
});

test('AC7、AC7（细化）：电话不是 11 位也不是 4 位时提示、输入框保留并标为不合要求、不显示列表', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrder(N, `${N}-X`, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '甲', phone: randomPhone() } });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  for (const bad of ['123', '13800', 'abcd']) {
    await page.goto(`/orders?nursery=${N}`);
    await page.getByRole('textbox', { name: '客户电话' }).fill(bad);
    await page.getByRole('button', { name: '查找' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('列表条件不合要求');
    await expect(alert).toContainText('客户电话须为 11 位手机号或手机号后四位数字（条件：客户电话）');
    await expect(alert).not.toContainText(bad);
    const box = page.getByRole('textbox', { name: '客户电话' });
    await expect(box).toHaveValue(bad);
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#phone-error')).toHaveText('客户电话须为 11 位手机号或手机号后四位数字');
    await expect(table(page)).toHaveCount(0);
    await expect(page.getByRole('tablist', { name: '状态筛选' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '导出 Excel' })).toBeDisabled();
  }
  await context.close();
});

test('AC7（改正再查）：条件不合要求时苗圃框仍选中地址上的苗圃，改正电话再查后苗圃条件不丢', async ({ browser, nursery }) => {
  const N = nursery();
  const other = nursery();
  const phone = randomPhone('137');
  const mine = await createOrder(N, `${N}-K`, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '甲', phone } });
  // 另一个苗圃里后四位相同的单子：苗圃条件丢了就会被查出来
  const elsewhere = await createOrder(other, `${other}-K`, { checkIn: '2027-06-01', pickupDate: '2027-07-01', customer: { name: '乙', phone: `139${phone.slice(3, 7) === '0000' ? '0001' : '0000'}${phone.slice(-4)}` } });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}&phone=123`);
  await expect(page.getByRole('alert')).toContainText('列表条件不合要求');
  const select = page.getByRole('combobox', { name: '苗圃' });
  await expect(select).toHaveValue(N);
  await page.getByRole('textbox', { name: '客户电话' }).fill(phone.slice(-4));
  await page.getByRole('button', { name: '查找' }).click();
  await expect(page).toHaveURL(new RegExp(`nursery=${N}`));
  await expect(page).toHaveURL(new RegExp(`phone=${phone.slice(-4)}`));
  await expect.poll(() => listed(page).allTextContents()).toEqual([mine]);
  await expect(rowOf(page, elsewhere)).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '苗圃' })).toHaveValue(N);
  await context.close();
});

test('AC8：120 张单，打开为每页 20；选 50 第 1 页 50 行共 3 页；选 100 第 1 页 100 行共 2 页', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrderBatch(N, 120, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  const size = page.getByRole('combobox', { name: '每页条数' });
  await expect(size).toHaveValue('20');
  expect(await size.locator('option').allTextContents()).toEqual(['20', '50', '100']);
  await expect(listed(page)).toHaveCount(20);
  const pager = page.getByRole('navigation', { name: '分页' });
  await size.selectOption('50');
  await expect(page).toHaveURL(/pageSize=50/);
  await expect(listed(page)).toHaveCount(50);
  await expect(pager).toContainText('共 120 条，第 1–50 条，每页 50 条');
  await expect(pager.getByLabel('第 3 页')).toBeVisible();
  await expect(pager.getByLabel('第 4 页')).toHaveCount(0);
  await size.selectOption('100');
  await expect(listed(page)).toHaveCount(100);
  await expect(pager).toContainText('共 120 条，第 1–100 条，每页 100 条');
  await expect(pager.getByLabel('第 2 页')).toBeVisible();
  await expect(pager.getByLabel('第 3 页')).toHaveCount(0);
  await context.close();
});

test('AC9、AC-111、AC-115：选定状态、苗圃、电话、每页条数、排序后翻页条件不丢；改条件回第 1 页；刷新保持；详情返回带回；退出再登录为缺省', async ({ browser, nursery }) => {
  const N = nursery();
  const phone = randomPhone('186');
  await createOrderBatch(N, 120, { checkIn: '2027-06-01', pickupDate: '2027-06-10', customer: { name: '批量客户', phone } });
  await createOrder(N, `${N}-OTHER`, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto('/orders');
  await page.getByRole('combobox', { name: '苗圃' }).selectOption(N);
  await expect(page).toHaveURL(new RegExp(`nursery=${N}`));
  await tab(page, '待取').click();
  await expect(page).toHaveURL(/status=awaiting_pickup/);
  await page.getByRole('textbox', { name: '客户电话' }).fill(phone.slice(-4));
  await page.getByRole('button', { name: '查找' }).click();
  await page.getByRole('combobox', { name: '每页条数' }).selectOption('50');
  await page.getByRole('combobox', { name: '排序' }).selectOption('checkin_asc');
  await expect(page).toHaveURL(/sort=checkin_asc/);
  const pager = page.getByRole('navigation', { name: '分页' });
  const expectKept = async (from, to) => {
    await expect(pager).toContainText(`共 120 条，第 ${from}–${to} 条，每页 50 条`);
    await expect(page.getByRole('combobox', { name: '苗圃' })).toHaveValue(N);
    await expect(tab(page, '待取')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('textbox', { name: '客户电话' })).toHaveValue(phone.slice(-4));
    await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('50');
    await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_asc');
    for (const id of await listed(page).allTextContents()) expect(id.startsWith(`${N}-0`)).toBe(true);
    await expect(table(page).locator('tbody tr').filter({ hasNotText: '待取' })).toHaveCount(0);
  };
  await pager.getByRole('link', { name: '第 2 页' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expectKept(51, 100);
  await pager.getByRole('link', { name: '第 1 页' }).click();
  await expectKept(1, 50);
  // AC-111：在第 3 页时改排序回到第 1 页；刷新后条件与页码不变
  await pager.getByRole('link', { name: '第 3 页' }).click();
  await expect(pager).toContainText('第 101–120 条');
  await page.reload();
  await expect(pager).toContainText('第 101–120 条');
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_asc');
  await page.getByRole('combobox', { name: '排序' }).selectOption('checkin_desc');
  await expect(page).not.toHaveURL(/page=/);
  await expect(pager).toContainText('第 1–50 条');
  // AC-115：翻到第 2 页后打开详情，再经“寄养单”链接返回
  await pager.getByRole('link', { name: '第 2 页' }).click();
  await expect(pager).toContainText('第 51–100 条');
  const listUrl = page.url();
  await listed(page).first().click();
  await expect(page.getByRole('region', { name: '客户' })).toBeVisible();
  await page.getByRole('navigation', { name: '面包屑' }).getByRole('link', { name: '寄养单' }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(pager).toContainText('第 51–100 条');
  // 退出再登录：打开列表为缺省条件
  await page.getByRole('button', { name: '退出' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('账号').fill(front.login);
  await page.getByLabel('密码').fill(front.password);
  await page.getByRole('button', { name: '登录' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_desc');
  await expect(page.getByRole('combobox', { name: '每页条数' })).toHaveValue('20');
  await expect(tab(page, '全部')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: '客户电话' })).toHaveValue('');
  await context.close();
});

test('AC10、AC-112：缺省进园日从新到旧（各页连起来不升高），同日按单号升序；切从旧到新相反', async ({ browser, nursery }) => {
  const N = nursery();
  const made = [];
  for (let i = 0; i < 24; i += 1) {
    const day = String(1 + (i % 12) * 2).padStart(2, '0');
    made.push({ id: await createOrder(N, `${N}-${String.fromCharCode(90 - i)}`, { checkIn: `2027-05-${day}`, pickupDate: '2027-07-01' }), checkIn: `2027-05-${day}` });
  }
  const expectedDesc = [...made].sort((x, y) => (x.checkIn !== y.checkIn ? (x.checkIn < y.checkIn ? 1 : -1) : (x.id < y.id ? -1 : 1))).map((x) => x.id);
  const expectedAsc = [...made].sort((x, y) => (x.checkIn !== y.checkIn ? (x.checkIn < y.checkIn ? -1 : 1) : (x.id < y.id ? -1 : 1))).map((x) => x.id);
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.getByRole('combobox', { name: '排序' })).toHaveValue('checkin_desc');
  expect(await page.getByRole('combobox', { name: '排序' }).locator('option').allTextContents()).toEqual(['进园日：从新到旧', '进园日：从旧到新', '按状态']);
  await expect(listed(page)).toHaveCount(20);
  const p1 = await listed(page).allTextContents();
  await page.getByRole('navigation', { name: '分页' }).getByRole('link', { name: '第 2 页' }).click();
  await expect(listed(page)).toHaveCount(4);
  expect([...p1, ...await listed(page).allTextContents()]).toEqual(expectedDesc);
  await page.reload();
  await expect(listed(page)).toHaveText(expectedDesc.slice(20));
  await page.goto(`/orders?nursery=${N}`);
  await page.getByRole('combobox', { name: '排序' }).selectOption('checkin_asc');
  await expect(listed(page)).toHaveText(expectedAsc.slice(0, 20));
  await expect(page.locator('.sort-note')).toHaveCount(0);
  await context.close();
});

test('AC11：选“按状态”后按待处置 → 代管 → 待取 → 在养 → 已结束排列，并显示排序说明', async ({ browser, nursery }) => {
  const N = nursery();
  const context = await loggedIn(browser, front, TODAY);
  const { ids } = await phoneData(N, context);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await page.getByRole('combobox', { name: '排序' }).selectOption('status');
  await expect(page).toHaveURL(/sort=status/);
  // 待取（a2）→ 在养（按约定取回日，再按单号：a1、b1、c1、n1 同为 07-01）→ 已结束（a3）
  await expect(listed(page)).toHaveText([ids.a2, ids.a1, ids.b1, ids.c1, ids.n1, ids.a3]);
  await expect(page.locator('.sort-note')).toContainText('待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废');
  await context.close();
});

test('AC17、AC17（细化）：地址上每页条数、排序、页码不合要求时逐条提示并指明条件，不显示列表', async ({ browser, nursery }) => {
  const N = nursery();
  await createOrder(N, `${N}-1`, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  const cases = [
    [`/orders?nursery=${N}&pageSize=30`, ['每页条数只能是 20、50、100（条件：每页条数）']],
    [`/orders?nursery=${N}&sort=pickup`, ['排序只能是“进园日从新到旧”“进园日从旧到新”“按状态”（条件：排序）']],
    [`/orders?nursery=${N}&page=0`, ['页码须为正整数（条件：页码）']],
    [`/orders?nursery=${N}&page=9`, ['页码超出总页数（共 1 页）（条件：页码）']],
    [`/orders?nursery=${N}&pageSize=30&sort=pickup&page=0`, ['每页条数只能是 20、50、100（条件：每页条数）', '排序只能是“进园日从新到旧”“进园日从旧到新”“按状态”（条件：排序）', '页码须为正整数（条件：页码）']],
  ];
  for (const [path, items] of cases) {
    await page.goto(path);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('列表条件不合要求');
    await expect(alert.getByRole('listitem')).toHaveText(items);
    await expect(alert).not.toContainText('pickup');
    await expect(table(page)).toHaveCount(0);
  }
  await context.close();
});

test('AC19：状态、苗圃、完整单号（含曾用单号）照常可用，与电话同时使用时结果同时满足全部条件', async ({ browser, nursery }) => {
  const N = nursery();
  const context = await loggedIn(browser, front, TODAY);
  const { a, c, ids } = await phoneData(N, context);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}&id=${ids.a1}`);
  await expect(listed(page)).toHaveText([ids.a1]);
  await page.goto(`/orders?nursery=${N}&id=${ids.a1}&phone=${c}`);
  await expect(page.getByRole('status').filter({ hasText: '没有找到寄养单号为' })).toBeVisible();
  await page.goto(`/orders?nursery=${N}&status=boarding&phone=${a}`);
  await expect(listed(page)).toHaveText([ids.a1]);
  await page.goto(`/orders?nursery=${N}&status=boarding&phone=${a.slice(-4)}`);
  await expect.poll(async () => (await listed(page).allTextContents()).sort()).toEqual([ids.a1, ids.b1].sort());
  await page.goto(`/orders?nursery=${N}&status=boarding`);
  await expect.poll(async () => (await listed(page).allTextContents()).sort()).toEqual([ids.a1, ids.b1, ids.c1, ids.n1].sort());
  await expect(tab(page, '全部')).toHaveText('全部 6');
  await context.close();
});
