// 005 月度对账单（AC1～AC6、AC9、AC11～AC13、AC-101～AC-108、AC-111）：财务、主管、没有所属苗圃的主管、前台。
// 每个用例自取测试苗圃、自建账号，断言只核对自己造的数据（对账单一律带 nursery 条件）。
import { expect } from '@playwright/test';
import {
  test, createAccount, createSystemOrder, createOrder, createOrderBatch, cleanup, loggedIn, setToday, apiPost, apiGet, setSerial, readXlsxCells,
} from './support.mjs';

const CUSTOMER = { name: '对账测试客户', phone: '13755501234' };

/** 在 N 造一张对账单的全部情形（1 月）；M 为转苗圃的转入苗圃。返回各单号。 */
async function seed(browser, N, M, front, boss) {
  const f = await loggedIn(browser, front, '2027-01-02');
  const b = await loggedIn(browser, boss, '2027-01-02');
  const ids = {};
  await createSystemOrder(M, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10' });
  const sys = (o) => createSystemOrder(N, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10', customer: CUSTOMER, ...o });
  ids.a1 = await sys({ checkIn: '2027-01-24', pickupDate: '2027-01-31' });
  ids.a2 = await sys({});
  ids.a3 = await sys({ pickupDate: '2027-01-05' });
  ids.a4 = await sys({ pots: [['40', '6.35'], ['25', '3.15']] });
  ids.a5 = await sys({ checkIn: '2027-02-01', pickupDate: '2027-02-08' });
  ids.a6 = await sys({});
  await setSerial(N, 2027, 7);
  ids.a8 = await sys({ checkIn: '2027-01-12', pickupDate: '2027-01-20', pots: [['25', '3.15']] });
  ids.a9 = await sys({ checkIn: '2027-01-14', pickupDate: '2027-01-20', pots: [['40', '10.00']] });
  ids.a10 = await sys({ checkIn: '2027-01-14', pickupDate: '2027-01-20' });
  ids.old = await createOrder(N, `${N}-OLD1`, { checkIn: '2027-01-05', pickupDate: '2027-01-08' });
  ids.y26 = await createSystemOrder(N, { orderedOn: '2026-12-20', checkIn: '2026-12-21', pickupDate: '2026-12-28' });
  const post = async (ctx, today, path, data) => { await setToday(ctx, today); const r = await apiPost(ctx, path, data); expect(r.status, `${path} ${JSON.stringify(r.body)}`).toBeLessThan(300); return r.body; };
  await post(f, '2027-02-02', `/api/v1/orders/${ids.a1}/checkout`, { checkOut: '2027-01-31' });
  await post(b, '2027-01-15', `/api/v1/orders/${ids.a2}/void`, { reason: '登记重复' });
  await post(f, '2027-01-10', `/api/v1/orders/${ids.a4}/checkout`, { checkOut: '2027-01-10' });
  ids.a5new = (await post(f, '2027-02-10', `/api/v1/orders/${ids.a5}/renewal`, { renewOn: '2027-02-10', newPickupDate: '2027-02-20' })).newOrder.id;
  ids.b2 = (await post(f, '2027-01-08', `/api/v1/orders/${ids.a6}/move`, { toNursery: M })).order.id;
  await post(f, '2027-01-20', `/api/v1/orders/${ids.b2}/checkout`, { checkOut: '2027-01-20' });
  await post(f, '2027-01-13', `/api/v1/orders/${ids.a8}/checkout`, { checkOut: '2027-01-13' });
  ids.group = (await post(f, '2027-01-28', '/api/v1/checkout-groups', { orderIds: [ids.a9, ids.a10], checkOut: '2027-01-28' })).group;
  await post(f, '2027-01-09', `/api/v1/orders/${ids.old}/checkout`, { checkOut: '2027-01-09' });
  await post(f, '2027-01-05', `/api/v1/orders/${ids.y26}/checkout`, { checkOut: '2027-01-05' });
  await f.close();
  await b.close();
  return ids;
}

const stmtTable = (page) => page.getByRole('table', { name: '对账单' });
const rowOfId = (page, id) => stmtTable(page).locator('tbody tr').filter({ has: page.getByRole('link', { name: id, exact: true }) });
const gapRow = (page, id) => stmtTable(page).locator('tbody tr.gap').filter({ hasText: id });

test('AC1～AC6、AC9、AC-104～AC-106、AC-111：财务看 1 月对账单、拆分、断号、一起结账与导出', async ({ browser, nursery }) => {
  const N = nursery();
  const M = nursery();
  const front = await createAccount('qt', 'front', '对账前台');
  const boss = await createAccount('zg', 'supervisor', '对账主管');
  const fin = await createAccount('cw', 'finance', '对账财务');
  try {
    const ids = await seed(browser, N, M, front, boss);
    const ctx = await loggedIn(browser, fin, '2027-03-05', { acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto('/orders');
    await expect(page.locator('#topbar')).toContainText('财务');
    await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '对账单' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '月度对账单' })).toBeVisible();
    await page.goto(`/statements?nursery=${N}&month=2027-01`);
    await expect(page.getByRole('heading', { level: 2, name: `${N} · 2027 年 1 月 对账单` })).toBeVisible();

    // AC5：分段与顺序
    const segs = stmtTable(page).locator('tr.seg');
    await expect(segs).toHaveText([
      `2026 年系统单号（JY26${N}0001 起）· 本月 ${ids.y26} ～ ${ids.y26}`,
      `2027 年系统单号（JY27${N}0001 起）· 本月 ${ids.a1} ～ ${ids.a10}`,
      '旧单号（不做断号判断）',
    ]);
    const firstCells = await stmtTable(page).locator('tbody tr:not(.seg) td:first-child').allInnerTexts();
    expect(firstCells.map((t) => t.replace(/^⚠\s*/, '').split('\n')[0].replace('旧单号', '').trim())).toEqual([
      ids.y26, ids.a1, `JY27${N}0002`, `JY27${N}0003`, ids.a4, `JY27${N}0005`, `JY27${N}0006`, `JY27${N}0007`, ids.a8, ids.a9, ids.a10, ids.old,
    ]);
    await expect(rowOfId(page, ids.old)).toContainText('旧单号');

    // AC6：断号行
    await expect(gapRow(page, `JY27${N}0002`)).toHaveClass(/gap void/);
    await expect(gapRow(page, `JY27${N}0002`)).toContainText('断号 · 作废 · 2027 年 1 月 15 日 由 对账主管 作废，原因：登记重复');
    await expect(gapRow(page, `JY27${N}0002`).locator('s')).toHaveText(`JY27${N}0002`);
    await expect(gapRow(page, `JY27${N}0003`)).toContainText('断号 · 尚未结算 · 当前状态：代管');
    await expect(gapRow(page, `JY27${N}0005`)).toContainText('断号 · 在其他月份结算 · 结算在 2027 年 2 月');
    await expect(gapRow(page, `JY27${N}0006`)).toContainText(`断号 · 转苗圃停用 · 2027 年 1 月 8 日 转苗圃，改为 ${ids.b2}`);
    await expect(gapRow(page, `JY27${N}0007`)).toContainText('断号 · 号码未使用');
    await expect(stmtTable(page).locator('tbody tr.gap')).toHaveCount(5);

    // AC4：拆分
    const a4 = rowOfId(page, ids.a4).locator('td');
    await expect(a4.nth(2)).toHaveText('66.50');
    await expect(a4.nth(3)).toHaveText('22.225');
    await expect(a4.nth(4)).toHaveText('0.00');
    await expect(a4.nth(6)).toHaveText('-0.025');
    await expect(a4.nth(8)).toHaveText('88.7');
    const a8 = rowOfId(page, ids.a8).locator('td');
    await expect(a8.nth(2)).toHaveText('3.15');
    await expect(a8.nth(5)).toHaveText('2 天 · 6.30');
    await expect(a8.nth(6)).toHaveText('0.05');
    await expect(a8.nth(8)).toHaveText('9.5');

    // AC3：补登
    await expect(rowOfId(page, ids.a1)).toContainText('出园 · 2027 年 1 月 31 日');
    await expect(rowOfId(page, ids.a1)).toContainText('2 月 2 日补登');
    await expect(page.locator('#st-late')).toContainText(`${ids.a1}　出园 2027 年 1 月 31 日，2027 年 2 月 2 日确认`);

    // AC1：合计 = 各行应收相加；概要
    const api = await apiGet(ctx, `/api/v1/statements?nursery=${N}&month=2027-01`);
    const rows = api.body.sections.flatMap((x) => x.rows).filter((x) => x.type === 'order');
    const jiao = rows.reduce((a, r) => a + Math.round(Number(r.total) * 10), 0);
    const total = `${Math.floor(jiao / 10)}.${jiao % 10}`;
    await expect(stmtTable(page).locator('tfoot')).toContainText(`合计（${rows.length} 张；断号行不计入）`);
    await expect(stmtTable(page).locator('tfoot td.amt')).toHaveText(total);
    const summary = page.getByRole('region', { name: '对账单概要' });
    await expect(summary).toContainText(`应收合计（元）${total}`);
    await expect(summary).toContainText(`结算的单子${rows.length} 张出园 ${rows.length}，续寄原单 0`);
    await expect(summary).toContainText('断号5 个其中作废 1');
    await expect(summary).toContainText('一起结账1 组共 2 张');

    // AC7（对账单部分）：同一标识、点标识标亮、“本月一起结账”
    const g = ids.group;
    for (const id of [ids.a9, ids.a10]) {
      await expect(rowOfId(page, id)).toContainText(`${g.id}2 张共 ${g.total} 元`);
    }
    await expect(rowOfId(page, ids.a8).getByRole('button', { name: /一起结账/ })).toHaveCount(0);
    await rowOfId(page, ids.a9).getByRole('button', { name: `一起结账 ${g.id}` }).click();
    await expect(rowOfId(page, ids.a9)).toHaveClass(/hl/);
    await expect(rowOfId(page, ids.a10)).toHaveClass(/hl/);
    await expect(rowOfId(page, ids.a8)).not.toHaveClass(/hl/);
    await expect(page.getByRole('region', { name: '本月一起结账' })).toContainText(`= ${g.total}`);

    // AC-105：页面上没有客户姓名与电话
    await expect(page.locator('main')).not.toContainText(CUSTOMER.name);
    await expect(page.locator('main')).not.toContainText(CUSTOMER.phone);

    // AC9：导出与屏幕逐项相同
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#st-export').click()]);
    expect(download.suggestedFilename()).toBe(`对账单_${N}_2027-01.xlsx`);
    await expect(page.locator('#st-export-status')).toContainText(`已导出 对账单_${N}_2027-01.xlsx`);
    const x = readXlsxCells(await streamToBuffer(await download.createReadStream()));
    expect(x.sheetName).toBe('对账单');
    expect(x.files['xl/worksheets/sheet1.xml']).toContain('<pane ySplit="4" topLeftCell="A5"');
    expect(x.rows[0][0].v).toBe(`对账单 · ${N} · 2027-01`);
    expect(x.rows[1][0].v).toMatch(/^导出时间 \d{4}-\d{2}-\d{2} \d{2}:\d{2} · 导出人 对账财务$/);
    expect(x.rows[3].map((c) => c?.v)).toEqual(['单号', '单号类别', '结算', '结算日期', '确认日期', '普通养护费', '大盆多出来的', '代管和待处置加价',
      '保底补足天数', '保底补足金额', '取整差', '参展暂停扣掉天数', '应收', '一起结账标识', '一起结账组总额', '断号原因', '断号说明']);
    expect(x.rows[3][0].s).toBe(1);
    // 逐行与屏幕表格比较（分段行、单子行、断号行的先后与内容）
    const screen = await stmtTable(page).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => ({
      cls: tr.className, cells: [...tr.children].map((td) => td.innerText.trim()),
    })));
    const fileRows = x.rows.slice(4, -1);
    expect(fileRows.length).toBe(screen.length);
    screen.forEach((sr, i) => {
      const fr = fileRows[i];
      if (sr.cls.includes('seg')) { expect(fr[0].v).toBe(sr.cells[0]); return; }
      if (sr.cls.includes('gap')) {
        expect(fr[0].v).toBe(sr.cells[0].replace(/^⚠\s*/, ''));
        expect(`断号 · ${fr[15].v} · ${fr[16].v}`).toBe(sr.cells[1]);
        if (fr[15].v === '作废') expect(fr[15].s).toBe(2);
        return;
      }
      expect(sr.cells[0].startsWith(fr[0].v)).toBe(true);
      expect([fr[5].v, fr[6].v, fr[7].v, fr[10].v, fr[12].v]).toEqual([sr.cells[2], sr.cells[3], sr.cells[4], sr.cells[6], sr.cells[8]]);
      expect(`${fr[8].v} 天 · ${fr[9].v}`).toBe(sr.cells[5]);
      expect(`${fr[11].v} 天`).toBe(sr.cells[7]);
      expect([fr[5].t, fr[12].t]).toEqual(['n', 'n']);
      if (fr[13]) expect(sr.cells[9]).toContain(fr[13].v);
      if (fr[14]) expect(sr.cells[9]).toContain(`共 ${fr[14].v} 元`);
    });
    const last = x.rows.at(-1);
    expect(last[0].v).toBe(`合计（${rows.length} 张；断号行不计入）`);
    expect(last[12].v).toBe(total);
    expect(JSON.stringify(x.files)).not.toContain(CUSTOMER.phone);
    expect(JSON.stringify(x.files)).not.toContain(CUSTOMER.name);

    // AC2：单号链接打开结算页，合计与行应收相同
    await rowOfId(page, ids.a4).getByRole('link', { name: ids.a4, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${ids.a4}/settlement$`));
    await expect(page.locator('.total')).toContainText('合计 88.7 元');

    // AC6：点“在其他月份结算”的月份跳到那个月；AC3：2 月含续寄原单、不含 1 月 31 日出园的单
    await page.goBack();
    await gapRow(page, `JY27${N}0005`).getByRole('link', { name: '2027 年 2 月' }).click();
    await expect(page).toHaveURL(new RegExp(`/statements\\?nursery=${N}&month=2027-02$`));
    await expect(rowOfId(page, ids.a5)).toContainText('续寄 · 2027 年 2 月 10 日');
    await expect(rowOfId(page, ids.a5)).toContainText(`续成 ${ids.a5new}`);
    await expect(rowOfId(page, ids.a1)).toHaveCount(0);
    await expect(page.getByRole('region', { name: '对账单概要' })).toContainText('出园 0，续寄原单 1');

    // AC-111：转入苗圃的对账单写原单号
    await page.goto(`/statements?nursery=${M}&month=2027-01`);
    await expect(rowOfId(page, ids.b2)).toContainText(`原单号 ${ids.a6}（转苗圃改号）`);
    await ctx.close();
  } finally {
    await cleanup([], [front, boss, fin]);
  }
});

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

test('AC-101～AC-103、AC-107、AC-108：缺省、可选月份、本月、条件不合要求、没有单子的月份与导出', async ({ browser, nursery }) => {
  const N = nursery();
  const fin = await createAccount('cw2', 'finance', '财务二');
  const front = await createAccount('qt2', 'front', '前台二');
  try {
    // 自己造一张 1 月的结算，可选月份因此至少从 2027 年 1 月起（不依赖环境中的其他数据）
    const id = await createSystemOrder(N, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10' });
    const f = await loggedIn(browser, front, '2027-01-10');
    expect((await apiPost(f, `/api/v1/orders/${id}/checkout`, { checkOut: '2027-01-10' })).status).toBe(201);
    await f.close();
    const ctx = await loggedIn(browser, fin, '2027-03-05', { acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto('/statements');
    const api = await apiGet(ctx, '/api/v1/statements');
    await expect(page.locator('#st-nursery')).toHaveValue(api.body.options.nurseries[0]);
    await expect(page.locator('#st-month')).toHaveValue('2027-02');
    const months = await page.locator('#st-month option').evaluateAll((os) => os.map((o) => o.value));
    expect(months[0]).toBe('2027-03');
    expect(months.every((m) => m <= '2027-03')).toBe(true);
    await expect(page.locator('#st-month option').first()).toHaveText('2027 年 3 月（本月）');

    await page.goto(`/statements?nursery=${N}&month=2027-03`);
    await expect(page.locator('#st-current-note')).toHaveText('本月还没有结束，对账单截至今天（2027 年 3 月 5 日），之后结算的单子还会加进来。');
    await expect(page.getByRole('heading', { name: '2027 年 3 月这个苗圃没有结算的单子' })).toBeVisible();
    await expect(page.locator('main')).toContainText('应收合计 0.0 元');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#st-export').click()]);
    expect(download.suggestedFilename()).toBe(`对账单_${N}_2027-03.xlsx`);
    const chunks = [];
    for await (const c of await download.createReadStream()) chunks.push(c);
    const x = readXlsxCells(Buffer.concat(chunks));
    expect(x.rows.length).toBe(5);
    expect(x.rows[4][0].v).toBe('合计（0 张；断号行不计入）');
    expect(x.rows[4][12].v).toBe('0.0');

    const cases = [
      [`nursery=${N}&month=2027-04`, '月份不合要求：晚于本月'],
      [`nursery=${N}&month=1999-12`, '月份不合要求：早于系统中最早有结算的月份'],
      [`nursery=${N}&month=2027-13`, '月份不合要求：须为 YYYY-MM 格式的年月（条件：月份）'],
      ['nursery=&month=2027-01', '苗圃不合要求：为空（条件：苗圃）'],
      [`nursery=${N}&nursery=${N}`, '苗圃不合要求：重复出现（条件：苗圃）'],
      ['nursery=TZZZZZZQ&month=2027-01', '苗圃不合要求：不是可选的苗圃（条件：苗圃）'],
      ['foo=1', '条件不合要求：有不认识的条件 foo'],
    ];
    for (const [qs, text] of cases) {
      await page.goto(`/statements?${qs}`);
      const alert = page.getByRole('alert').filter({ hasText: '对账单条件不合要求' });
      await expect(alert, qs).toContainText(text);
      await expect(page.locator('#st-export')).toBeDisabled();
      await expect(stmtTable(page)).toHaveCount(0);
      await expect(page.getByRole('region', { name: '对账单概要' })).toHaveCount(0);
      await expect(alert).not.toContainText('TZZZZZZQ');
    }
    await ctx.close();
  } finally {
    await cleanup([], [fin, front]);
  }
});

test('AC-104：160 张单一页列出，滚动后表头仍可见', async ({ browser, nursery }) => {
  const N = nursery();
  const fin = await createAccount('cw3', 'finance', '财务三');
  const front = await createAccount('qt3', 'front', '前台三');
  try {
    await createOrderBatch(N, 160, { checkIn: '2027-01-03', pickupDate: '2027-01-10' });
    const f = await loggedIn(browser, front, '2027-01-10');
    for (let i = 1; i <= 160; i += 1) {
      const r = await apiPost(f, `/api/v1/orders/${N}-${String(i).padStart(5, '0')}/checkout`, { checkOut: '2027-01-10' });
      expect(r.status).toBe(201);
    }
    await f.close();
    const ctx = await loggedIn(browser, fin, '2027-03-05');
    const page = await ctx.newPage();
    await page.goto(`/statements?nursery=${N}&month=2027-01`);
    await expect(stmtTable(page).locator('tbody tr:not(.seg)')).toHaveCount(160);
    await expect(page.getByRole('navigation', { name: '分页' })).toHaveCount(0);
    const header = stmtTable(page).locator('thead tr').first();
    const wrap = page.locator('.stmt-wrap');
    await wrap.scrollIntoViewIfNeeded();
    const before = await header.boundingBox();
    await wrap.evaluate((e) => { e.scrollTop = 3000; });
    await page.waitForTimeout(200);
    const after = await header.boundingBox();
    expect(Math.abs(after.y - before.y)).toBeLessThan(2);
    await expect(header).toBeInViewport();
    await ctx.close();
  } finally {
    await cleanup([], [fin, front]);
  }
});

test('AC11、AC12、AC13、FR-082：主管只看本苗圃、没有所属苗圃的主管、前台；查看与导出不改结算', async ({ browser, nursery }) => {
  const N = nursery();
  const O = nursery();
  const boss = await createAccount('zg4', 'supervisor', '主管四', { nursery: N });
  const boss0 = await createAccount('zg0', 'supervisor', '主管无苗圃');
  const front = await createAccount('qt4', 'front', '前台四');
  try {
    const id = await createSystemOrder(N, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10', customer: CUSTOMER });
    const other = await createSystemOrder(O, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10' });
    const open = await createSystemOrder(N, { orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-05' });
    const f = await loggedIn(browser, front, '2027-01-10');
    for (const x of [id, other]) expect((await apiPost(f, `/api/v1/orders/${x}/checkout`, { checkOut: '2027-01-10' })).status).toBe(201);
    await f.close();

    const ctx = await loggedIn(browser, boss, '2027-02-05', { acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(`/orders/${id}/settlement`);
    await expect(page.locator('.total')).toContainText('合计');
    const settlementBefore = await page.locator('main').innerText();
    await page.goto('/statements');
    await expect(page.locator('#st-nursery')).toHaveValue(N);
    await expect(page.locator('#st-nursery')).toBeDisabled();
    await expect(page.locator('#st-month')).toHaveValue('2027-01');
    await expect(page.getByText(`只能查看本苗圃（${N}）`)).toBeVisible();
    await expect(rowOfId(page, id)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#st-export').click()]);
    expect(download.suggestedFilename()).toBe(`对账单_${N}_2027-01.xlsx`);
    await page.goto(`/statements?nursery=${O}&month=2027-01`);
    await expect(page.getByRole('heading', { level: 1, name: '只能查看本苗圃的对账单' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText(other);
    await expect(page.locator('#st-export')).toBeDisabled();
    await expect(page.getByRole('link', { name: `查看 ${N} 的对账单` })).toBeVisible();
    let downloaded = false;
    page.on('download', () => { downloaded = true; });
    await page.goto(`/statements/export?nursery=${O}&month=2027-01`);
    await expect(page.getByRole('heading', { level: 1, name: '不能导出' })).toBeVisible();
    await expect(page.getByRole('link', { name: '查看本苗圃的对账单' })).toBeVisible();
    expect(downloaded).toBe(false);
    // AC13：查看、导出后结算明细不变
    await page.goto(`/orders/${id}/settlement`);
    await expect(page.locator('.total')).toContainText('合计');
    expect(await page.locator('main').innerText()).toBe(settlementBefore);
    // AC11：主管在其他功能上照旧（列表看其他苗圃、作废、转待处置的入口）
    await page.goto(`/orders?nursery=${O}`);
    await expect(page.getByRole('link', { name: other, exact: true })).toBeVisible();
    await page.goto(`/orders/${open}`);
    await expect(page.getByRole('link', { name: '作废' })).toBeVisible();
    await expect(page.getByRole('button', { name: '转为待处置' })).toBeEnabled();
    await ctx.close();

    const c0 = await loggedIn(browser, boss0, '2027-02-05');
    const p0 = await c0.newPage();
    await p0.goto(`/statements?nursery=${N}&month=2027-01`);
    await expect(p0.getByRole('heading', { level: 1, name: '看不到任何苗圃的对账单' })).toBeVisible();
    await expect(p0.locator('main')).not.toContainText(id);
    await expect(p0.locator('#st-export')).toHaveCount(0);
    await c0.close();

    const cf = await loggedIn(browser, front, '2027-02-05');
    const pf = await cf.newPage();
    await pf.goto('/orders');
    await expect(pf.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '对账单' })).toHaveCount(0);
    await pf.goto(`/statements?nursery=${N}&month=2027-01`);
    await expect(pf.getByRole('heading', { level: 1, name: '不能查看对账单' })).toBeVisible();
    await expect(pf.locator('main')).not.toContainText(id);
    let fd = false;
    pf.on('download', () => { fd = true; });
    await pf.goto(`/statements/export?nursery=${N}&month=2027-01`);
    await expect(pf.getByRole('heading', { level: 1, name: '不能导出' })).toBeVisible();
    await expect(pf.getByRole('link', { name: '回到寄养单列表' })).toBeVisible();
    expect(fd).toBe(false);
    await cf.close();
  } finally {
    await cleanup([], [boss, boss0, front]);
  }
});
