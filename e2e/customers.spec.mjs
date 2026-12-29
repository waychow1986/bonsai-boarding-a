// 004：客户资料的显示、登记校验、续寄沿用、转苗圃不变、一次性补录（计划 8.2 customers.spec.mjs；AC1～AC4、AC-105～AC-110、AC-116）。
// 每个用例自取测试苗圃（nursery 夹具）与随机电话；列表断言都带苗圃条件，只核对自己造的数据。
import { expect } from '@playwright/test';
import {
  test, createAccount, createOrder, createSystemOrder, cleanup, loggedIn, apiPost, rowOf, backfill, registerOrder, randomPhone,
} from './support.mjs';

let front;
let boss;

test.beforeAll(async () => {
  front = await createAccount('cu', 'front', '客户前台');
  boss = await createAccount('cz', 'supervisor', '客户主管');
});
test.afterAll(async () => { await cleanup([], [front, boss]); });

const TODAY = '2027-06-15';

test('AC1、AC3、AC1（细化）：按登记规则建单——缺项、错项被拒并说明；成功的单在列表与详情显示姓名与完整电话', async ({ browser, nursery }) => {
  const N = nursery();
  const phone = randomPhone();
  const base = { nursery: N, orderedOn: '2027-06-01', checkIn: '2027-06-02', pickupDate: '2027-07-01', pots: [{ diameterCm: '25', dailyPrice: '4.00' }] };
  const cases = [
    [{ ...base, customerPhone: phone }, '没有登记：缺少客户姓名（customerName）'],
    [{ ...base, customerName: '   ', customerPhone: phone }, '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）'],
    [{ ...base, customerName: '张'.repeat(51), customerPhone: phone }, '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）'],
    [{ ...base, customerName: '周萍' }, '没有登记：缺少客户电话（customerPhone）'],
    [{ ...base, customerName: '周萍', customerPhone: phone.slice(0, 10) }, '没有登记：客户电话须为 11 位数字（customerPhone）'],
    [{ ...base, customerName: '周萍', customerPhone: `${phone.slice(0, 3)}-${phone.slice(3)}` }, '没有登记：客户电话须为 11 位数字（customerPhone）'],
  ];
  for (const [body, message] of cases) {
    const r = await registerOrder(body);
    expect(r.status, message).toBe(422);
    expect(r.body.error.message).toBe(message);
    expect(JSON.stringify(r.body)).not.toContain(phone.slice(3));
  }
  const ok = await registerOrder({ ...base, customerName: ' 周萍 ', customerPhone: phone });
  expect(ok.status).toBe(201);
  const id = ok.body.order.id;
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr')).toHaveCount(1, { timeout: 15_000 });
  const headers = await page.getByRole('table', { name: '寄养单列表' }).locator('thead th').allTextContents();
  expect(headers.slice(0, 12)).toEqual(['寄养单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '出园日', '盆数', '状态', '进度', '最近通知', '操作']);
  await expect(rowOf(page, id).locator('td').nth(1)).toHaveText('周萍');
  await expect(rowOf(page, id).locator('td').nth(2)).toHaveText(phone);
  await page.goto(`/orders/${id}`);
  const region = page.getByRole('region', { name: '客户' });
  await expect(region).toContainText('客户姓名周萍');
  await expect(region).toContainText(`客户电话${phone}`);
  await expect(region.locator('input, textarea, select')).toHaveCount(0);
  await context.close();
});

test('AC-109、R1、LF-006：没有客户资料的单子，列表与详情为“—”并说明，按电话查不到', async ({ browser, nursery }) => {
  const N = nursery();
  const id = await createOrder(N, `${N}-NC`, { checkIn: '2027-06-01', pickupDate: '2027-07-01' });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders?nursery=${N}`);
  await expect(rowOf(page, id).locator('td').nth(1)).toHaveText('—');
  await expect(rowOf(page, id).locator('td').nth(2)).toHaveText('—');
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('region', { name: '客户' })).toContainText('客户姓名—客户电话—');
  await expect(page.locator('#customer-note')).toHaveText('这张单还没有补录客户资料，按客户电话查不到。客户资料由运维补录，网页上不能填写。');
  await context.close();
});

test('AC2、AC-116、AC-109：续寄页显示“客户（沿用原单）”只读，续出的新单沿用；没有资料的原单续出的新单为“—”', async ({ browser, nursery }) => {
  const N = nursery();
  const phone = randomPhone('137');
  const withC = await createOrder(N, `${N}-C1`, { checkIn: '2027-06-01', pickupDate: '2027-06-20', customer: { name: '吴桂兰', phone } });
  const noC = await createOrder(N, `${N}-C2`, { checkIn: '2027-06-01', pickupDate: '2027-06-20' });
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  await page.goto(`/orders/${withC}/renew`);
  const kept = page.getByRole('region', { name: '客户（沿用原单）' });
  await expect(kept).toContainText('客户姓名吴桂兰');
  await expect(kept).toContainText(`客户电话${phone}`);
  await expect(kept).toContainText('续寄产生的新单沿用原单的客户姓名和电话，这里不能修改。');
  await expect(kept.locator('input, textarea, select')).toHaveCount(0);
  await page.getByLabel('新约定取回日').fill('2027-07-15');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/JY27${N}\\d{4}$`));
  const newId = decodeURIComponent(new URL(page.url()).pathname.split('/').pop());
  await expect(page.getByRole('region', { name: '客户' })).toContainText(`客户姓名吴桂兰客户电话${phone}`);
  await page.goto(`/orders?nursery=${N}&phone=${phone}`);
  await expect(rowOf(page, newId).locator('td').nth(2)).toHaveText(phone);

  await page.goto(`/orders/${noC}/renew`);
  await expect(page.getByRole('region', { name: '客户（沿用原单）' })).toContainText('原单没有客户资料，续寄出的新单同样没有。');
  await page.getByLabel('新约定取回日').fill('2027-07-15');
  await page.getByRole('button', { name: '确认续寄' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/JY27${N}\\d{4}$`));
  await expect(page.getByRole('region', { name: '客户' })).toContainText('客户姓名—客户电话—');
  await context.close();
});

test('AC-110：有客户资料的单子转苗圃换号后，新单号详情与按电话查询显示的资料不变', async ({ browser, nursery }) => {
  const FROM = nursery();
  const TO = nursery();
  await createSystemOrder(TO, { orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-12-01' });
  const phone = randomPhone('136');
  const id = await createSystemOrder(FROM, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-08-01', customer: { name: '郑秀英', phone } });
  const context = await loggedIn(browser, front, TODAY);
  const mv = await apiPost(context, `/api/v1/orders/${id}/move`, { toNursery: TO });
  expect(mv.status).toBe(200);
  const newId = mv.body.order.id;
  expect(newId).not.toBe(id);
  const page = await context.newPage();
  await page.goto(`/orders/${newId}`);
  await expect(page.getByRole('region', { name: '客户' })).toContainText(`客户姓名郑秀英客户电话${phone}`);
  await page.goto(`/orders?nursery=${TO}&phone=${phone}`);
  await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr')).toHaveCount(1);
  await expect(rowOf(page, newId)).toContainText('郑秀英');
  await context.close();
});

test('AC4、AC4（细化）：10 行补录（8 行正确、第 6 行单号不存在、第 9 行电话 10 位），8 张按电话能查到，问题清单不回显姓名电话', async ({ browser, nursery }) => {
  const N = nursery();
  const ids = [];
  for (let i = 1; i <= 9; i += 1) ids.push(await createOrder(N, `${N}-B${i}`, { checkIn: `2027-05-0${i}`, pickupDate: '2027-07-01' }));
  const phones = ids.map(() => randomPhone('135'));
  const rows = ids.map((id, i) => [id, `补录客户${i}`, phones[i]]);
  rows[6][2] = phones[6].slice(0, 10); // 插入第 6 行后为表格第 9 行：电话 10 位
  rows.splice(4, 0, [`${N}-NOPE`, '查无此单', randomPhone('135')]); // 第 6 行：单号不存在
  const r = await backfill(`单号,客户姓名,客户电话\r\n${rows.map((x) => x.join(',')).join('\r\n')}\r\n`);
  expect(r).toEqual({
    exitCode: 1,
    lines: ['共 10 行数据：已写入 8 张单，未写入 2 行。', '未写入的行：', `第 6 行　${N}-NOPE　单号不存在`, `第 9 行　${ids[6]}　客户电话须为 11 位数字`],
  });
  expect(r.lines.join('')).not.toMatch(/补录客户|查无此单|135\d{4}/);
  const context = await loggedIn(browser, front, TODAY);
  const page = await context.newPage();
  for (const i of [0, 3, 8]) {
    await page.goto(`/orders?nursery=${N}&phone=${phones[i]}`);
    await expect(page.getByRole('table', { name: '寄养单列表' }).locator('tbody tr td:first-child a')).toHaveText([ids[i]]);
    await expect(rowOf(page, ids[i])).toContainText(`补录客户${i}`);
  }
  await page.goto(`/orders/${ids[6]}`);
  await expect(page.locator('#customer-note')).toBeVisible();
  await context.close();
});

test('AC-105～AC-108、AC-106：已有资料不覆盖、重复单号都不写、姓名为空、停用原单号、已结束与已作废照常写入、表头不对整个不处理', async ({ browser, nursery }) => {
  const N = nursery();
  const TO = nursery();
  await createSystemOrder(TO, { orderedOn: '2027-01-01', checkIn: '2027-01-01', pickupDate: '2027-12-01' });
  const has = randomPhone('133');
  await createOrder(N, `${N}-H`, { checkIn: '2027-05-01', pickupDate: '2027-07-01', customer: { name: '原有客户', phone: has } });
  await createOrder(N, `${N}-D`, { checkIn: '2027-05-01', pickupDate: '2027-07-01' });
  await createOrder(N, `${N}-E`, { checkIn: '2027-05-01', pickupDate: '2027-07-01' });
  const closed = await createOrder(N, `${N}-CL`, { checkIn: '2027-05-01', pickupDate: '2027-06-01' });
  const voided = await createOrder(N, `${N}-VO`, { checkIn: '2027-05-01', pickupDate: '2027-06-01' });
  const moving = await createSystemOrder(N, { orderedOn: '2027-05-01', checkIn: '2027-05-01', pickupDate: '2027-08-01' });
  const context = await loggedIn(browser, boss, TODAY);
  expect((await apiPost(context, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-10' })).status).toBe(201);
  expect((await apiPost(context, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
  const moved = (await apiPost(context, `/api/v1/orders/${moving}/move`, { toNursery: TO })).body.order.id;

  const header = await backfill(`单号,姓名,电话\n${N}-D,甲,${randomPhone()}\n`);
  expect(header).toEqual({ exitCode: 1, lines: ['补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。'] });

  const p = [randomPhone('131'), randomPhone('131'), randomPhone('131'), randomPhone('131'), randomPhone('131'), randomPhone('131')];
  const csv = ['单号,客户姓名,客户电话', `${N}-H,新客户,${p[0]}`, `${N}-D,甲,${p[1]}`, `${N}-D,乙,${p[2]}`, `${N}-E,,${p[3]}`,
    `${moving},丙,${p[4]}`, `${closed},已结束客户,${p[5]}`, `${voided},"作废,客户",${randomPhone('131')}`].join('\n');
  const r = await backfill(csv);
  expect(r.lines).toEqual([
    '共 7 行数据：已写入 2 张单，未写入 5 行。',
    '未写入的行：',
    `第 2 行　${N}-H　这张单已有客户资料，不覆盖`,
    `第 3 行　${N}-D　同一单号在表格中出现多次（第 3、4 行），都不写入`,
    `第 4 行　${N}-D　同一单号在表格中出现多次（第 3、4 行），都不写入`,
    `第 5 行　${N}-E　客户姓名为空或超过 50 个字`,
    `第 6 行　${moving}　单号 ${moving} 已转苗圃改为 ${moved}，请按新单号补录`,
  ]);
  const page = await context.newPage();
  await page.goto(`/orders/${N}-H`);
  await expect(page.getByRole('region', { name: '客户' })).toContainText(`客户姓名原有客户客户电话${has}`);
  await page.goto(`/orders?nursery=${N}`);
  await expect(rowOf(page, closed)).toContainText('已结束客户');
  await expect(rowOf(page, voided)).toContainText('作废,客户');
  await expect(rowOf(page, `${N}-D`).locator('td').nth(1)).toHaveText('—');
  await context.close();
});
