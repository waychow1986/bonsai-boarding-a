// 007 交接凭条（计划 8.2 E-1～E-11）：详情页生成入口、凭条页、打印版式、下载文件、生成记录、不能生成的情况。
// 每个用例自取测试苗圃与一次性账号、自己造数、结束时清理；断言只核对本用例造的数据。期望的日期时间文字用同一个 receipt-doc.mjs 算出。
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  test, BASE, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, receiptCount, generateAt, pdfPages, pdfFillBoxesMm,
} from './support.mjs';
import {
  handoverText, longDate, receiptDenyText, receiptPageHeightMm, receiptInfoText, endedRecordsNote, RECEIPT_LAYOUT_MM, recordsNote, DENIED_NOTE,
} from '../src/web/js/receipt-doc.mjs';
import { FINANCE_NOTE } from '../src/web/js/pause-text.mjs';

const TZ_OF = async (context, id) => (await apiGet(context, `/api/v1/orders/${id}`)).body.receipt.timeZone;
const CUSTOMER = { name: '凭条客户', phone: '13912345678' };
const DAY = '2027-06-20';
const AT = '2027-06-20T14:32:10+08:00';
/** 两盆的在养单：进园 6/1、约定取回 7/20。 */
const boardingOrder = (N, over = {}) => createSystemOrder(N, {
  orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '6.35'], ['25.5', '3.15']], customer: CUSTOMER, ...over,
});

/** 凭条上逐项文字（不含交接时点）。 */
async function receiptFields(page) {
  const rc = page.locator('.paper .rc');
  return {
    no: await rc.locator('.rc-no').textContent(),
    title: await rc.locator('.rc-title').textContent(),
    id: await rc.locator('.rc-id').textContent(),
    count: await rc.locator('.rc-count').textContent(),
    pots: await rc.locator('.rc-pots li').allInnerTexts(),
    tear: await rc.locator('.rc-tear').textContent(),
    last4: await rc.locator('.rc-last4').textContent(),
    pickup: await rc.locator('.rc-pickup').textContent(),
    foot: await rc.locator('.rc-foot').textContent(),
  };
}

const expectedFields = (id, pots, pickupDate) => ({
  no: `PZ-${id}`, title: '盆栽交接凭条', id, count: `${pots.length} 盆`,
  pots: pots.map((p) => `第 ${p.seq} 盆\n${p.diameterCm} 厘米`), tear: '沿此撕开', last4: id.slice(-4), pickup: longDate(pickupDate),
  foot: '凭此联取回盆栽，遗失请到前台补打',
});

test('E-1（AC1、AC4～AC7、AC10、AC15）：前台在详情页点“生成凭条”，同一标签页打开凭条页；凭条各处文字；没有金额、条码、客户；“打印”调用浏览器打印', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf1', 'front', '凭条前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    await context.addInitScript(() => {
      window.__prints = 0;
      window.print = () => { window.__prints += 1; };
    });
    const page = await context.newPage();
    let popups = 0;
    context.on('page', () => { popups += 1; });
    await page.goto(`/orders/${id}`);
    const buttons = page.locator('.page-head .actions > *');
    // 008：按钮行最后是“重打凭条”（没生成过，禁用），“生成凭条”在它前面、可点
    const generateBtn = buttons.nth(await buttons.count() - 2);
    await expect(generateBtn).toHaveText('生成凭条');
    await expect(generateBtn).toBeEnabled();
    await expect(buttons.last()).toHaveText('重打凭条');
    await expect(buttons.last()).toBeDisabled();
    await expect(page.locator('#action-notes p', { hasText: /^生成凭条：/ })).toHaveCount(0);
    const detail = (await apiGet(context, `/api/v1/orders/${id}`)).body;

    await setToday(context, AT);
    await page.getByRole('button', { name: '生成凭条' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
    await expect(page.locator('.paper .rc')).toBeVisible();
    expect(popups, '没有打开新标签页').toBe(0);
    expect(await page.evaluate(() => window.__prints), '不自动弹出打印').toBe(0);
    await expect(page).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${id}`);
    const at = handoverText('2027-06-20T06:32:10Z', detail.receipt.timeZone);
    await expect(page.getByRole('status').first()).toHaveText(`已生成凭条，交接时点 ${at}，已记入这张单的凭条生成记录。`);
    await expect(page.locator('.rc-time')).toHaveText(at);
    expect(await receiptFields(page)).toEqual(expectedFields(id, detail.order.pots, detail.order.pickupDate));
    expect(detail.order.pots.map((p) => p.diameterCm)).toEqual(['40', '25.5']);
    // 留存联在上、交接联在下；凭条上没有金额、条码、客户
    await expect(page.getByRole('region', { name: '留存联' })).toContainText(`PZ-${id}`);
    await expect(page.getByRole('region', { name: '交接联' })).toHaveText(`交接联 · 客户保留单号后四位${id.slice(-4)}约定取回日${longDate('2027-07-20')}`);
    const rcText = await page.locator('.paper .rc').innerText();
    for (const bad of ['元', '6.35', '3.15', CUSTOMER.name, CUSTOMER.phone]) expect(rcText, bad).not.toContain(bad);
    expect(rcText.replaceAll(id, ''), '不印苗圃（系统单号中含苗圃代码，去掉单号后再看）').not.toContain(N);
    expect(rcText).toContain(id);
    await expect(page.locator('.paper .rc').locator('svg, canvas, img')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(CUSTOMER.phone);
    // 操作区
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`盆栽交接凭条 · ${id}`);
    await expect(page.getByRole('button', { name: `下载留底（${id}_hx.html）` })).toBeVisible();
    await expect(page.getByRole('link', { name: '返回寄养单详情' })).toHaveAttribute('href', `/orders/${id}`);
    await page.getByRole('button', { name: '打印' }).click();
    expect(await page.evaluate(() => window.__prints)).toBe(1);
    expect(await receiptCount(context, id)).toBe(1);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-2（AC2）：下载留底的文件名为“单号_hx.html”；脱离系统打开后与凭条页内容一致；字体栈；下载不另记', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf2', 'front', '下载前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, AT, DAY)).status).toBe(201);
    const page = await context.newPage();
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.locator('.paper .rc')).toBeVisible();
    const pageText = await page.locator('.paper .rc').innerText();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: `下载留底（${id}_hx.html）` }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`${id}_hx.html`);
    await expect(page.locator('#receipt-download-status')).toHaveText(`已下载 ${id}_hx.html。`);
    const html = await readFile(await download.path(), 'utf8');

    const offline = await browser.newContext({ locale: 'zh-CN' });
    let requests = 0;
    await offline.route('**/*', (route) => { requests += 1; return route.abort(); });
    const filePage = await offline.newPage();
    await filePage.setContent(html);
    await expect(filePage).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${id}`);
    expect(await filePage.locator('.rc').innerText()).toBe(pageText);
    expect(await filePage.locator('.rc').evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"Source Han Sans SC",/);
    expect(await page.locator('.paper .rc').evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"Source Han Sans SC",/);
    await expect(filePage.locator('button, a, script')).toHaveCount(0);
    expect(requests, '文件不引用任何外部资源').toBe(0);
    expect(await receiptCount(context, id)).toBe(1);
    await offline.close();
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

const MM = 96 / 25.4;
const MARK = '.rc { background: #123456 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }';
const MARK_RGB = [0.0706, 0.2039, 0.3373];

/** 打印 PDF：只有 1 页、宽 76 毫米；凭条矩形只有一个，左上角距纸边 5 毫米、宽 66 毫米、不超出右边与下边距。返回纸长（毫米）。 */
async function checkPrintedPdf(page, label) {
  await page.addStyleTag({ content: MARK });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const info = pdfPages(pdf);
  expect(info.pages, `${label} 只有 1 页`).toBe(1);
  expect(Math.abs(info.widthPt - 215.43), `${label} 纸宽 76 毫米（${info.widthPt} pt）`).toBeLessThanOrEqual(0.5);
  const boxes = pdfFillBoxesMm(pdf, MARK_RGB);
  expect(boxes.length, `${label} 凭条矩形只有一个`).toBe(1);
  const [b] = boxes;
  expect(Math.abs(b.left - 5), `${label} 左边 ${b.left}`).toBeLessThanOrEqual(0.3);
  expect(Math.abs(b.top - 5), `${label} 上边 ${b.top}`).toBeLessThanOrEqual(0.3);
  expect(Math.abs(b.width - 66), `${label} 宽 ${b.width}`).toBeLessThanOrEqual(0.3);
  expect(b.right, `${label} 右边`).toBeLessThanOrEqual(71.3);
  expect(b.bottom, `${label} 下边`).toBeLessThanOrEqual(info.heightMm - 5);
  return info.heightMm;
}

/** 打印媒体下：凭条内没有溢出；每一行的高度等于样式表里的固定高度（没有换行）。 */
async function checkNoWrap(page, long, label) {
  const result = await page.locator('.rc').evaluate((rc, isLong) => {
    const mm = 96 / 25.4;
    const h = (sel) => [...rc.querySelectorAll(sel)].map((e) => e.getBoundingClientRect().height / mm);
    const overflow = [...rc.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 0.5 && getComputedStyle(e).display !== 'inline')
      .map((e) => e.className || e.tagName);
    return {
      overflow,
      head: h('.rc-head')[0], title: h('.rc-title')[0], dt: h('.rc-keep .rc-kv dt'), pots: h('.rc-pots li'), tear: h('.rc-tear')[0],
      last4: h('.rc-last4')[0], foot: h('.rc-foot')[0], noTop: rc.querySelector('.rc-no').getBoundingClientRect().top - rc.getBoundingClientRect().top,
      rc: rc.getBoundingClientRect().height / mm, long: isLong,
    };
  }, long);
  expect(result.overflow, `${label} 没有溢出`).toEqual([]);
  const near = (v, want, what) => expect(Math.abs(v - want), `${label} ${what}：${v} 毫米`).toBeLessThanOrEqual(0.15);
  near(result.head, long ? 8 : 4, '首行');
  near(result.title, 7, '标题');
  result.dt.forEach((v, i) => near(v, 5, `取值行 ${i + 1}`));
  result.pots.forEach((v, i) => near(v, 4.5, `盆径行 ${i + 1}`));
  near(result.tear, 8, '撕线');
  near(result.last4, 8, '后四位');
  near(result.foot, 6.5, '页脚');
  if (long) expect(result.noTop, `${label} 长单号的编号在第二行`).toBeGreaterThan(3.5 * MM - 1);
  return result.rc;
}

test('E-3（AC8、LF-005）：凭条页与下载文件打印为 76 毫米纸宽、5 毫米页边距、只有一页；盆多变长；长单号不换行不溢出', async ({ browser, nursery }) => {
  const N4 = nursery(4);
  const N16 = nursery(16);
  const f4 = await createAccount('rf3a', 'front', '版式前台', { nursery: N4 });
  const f16 = await createAccount('rf3b', 'front', '版式前台长', { nursery: N16 });
  const pots13 = Array.from({ length: 13 }, (_, i) => [String([40, 25, 18, 35.5, 120.5][i % 5]), '1.00']);
  try {
    const cases = [
      { label: '4 位苗圃 1 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '1.00']] }), pots: 1, long: false },
      { label: '4 位苗圃 13 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: false },
      { label: '16 位苗圃 13 盆', account: f16, id: await createSystemOrder(N16, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: true },
    ];
    const heights = {};
    for (const c of cases) {
      expect(c.id.length, c.label).toBe(c.long ? 24 : 12);
      const context = await loggedIn(browser, c.account, DAY, { bypassCSP: true });
      expect((await generateAt(context, c.id, AT, DAY)).status).toBe(201);
      const page = await context.newPage();
      await page.goto(`/orders/${c.id}/receipt`);
      await expect(page.locator('.paper .rc')).toBeVisible();
      await expect(page.locator('.rc-no')).toHaveText(`PZ-${c.id}`);
      if (c.long) await expect(page.locator('.rc')).toHaveClass('rc rc-long');
      // 样式表：@page 的页边距 5mm；本凭条的纸长规则已插入
      const pageRules = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules])
        .filter((r) => r.type === CSSRule.PAGE_RULE).map((r) => ({ margin: r.style.margin, size: r.style.size })));
      expect(pageRules).toContainEqual({ margin: '5mm', size: '' });
      expect(pageRules).toContainEqual({ margin: '5mm', size: `76mm ${receiptPageHeightMm(c.pots, c.long)}mm` });
      // 打印媒体：页面中只有 .paper 内的凭条可见
      await page.emulateMedia({ media: 'print' });
      for (const sel of ['#topbar', 'nav.crumb', '.receipt-tools', 'h1', '#receipt-print', '#receipt-note']) {
        await expect(page.locator(sel).first(), `${c.label} 打印时 ${sel} 不可见`).toBeHidden();
      }
      await expect(page.locator('.paper .rc')).toBeVisible();
      const rcMm = await checkNoWrap(page, c.long, `${c.label} 凭条页`);
      const L = RECEIPT_LAYOUT_MM;
      expect(Math.abs(rcMm - (L.fixed + Math.ceil(c.pots / 2) * L.potRow + (c.long ? L.longExtra : 0))), `${c.label} 凭条高度 ${rcMm}`).toBeLessThanOrEqual(0.5);
      await page.emulateMedia({ media: null }); // 恢复缺省：page.pdf 按打印媒体（设为 screen 会按屏幕样式打印）
      heights[c.label] = await checkPrintedPdf(page, `${c.label} 凭条页`);
      expect(Math.abs(heights[c.label] - receiptPageHeightMm(c.pots, c.long)), `${c.label} 纸长`).toBeLessThanOrEqual(0.5);

      // 下载文件单独打开打印
      const file = await context.request.get(`/api/v1/orders/${c.id}/receipt/file`);
      expect(file.status()).toBe(200);
      const filePage = await browser.newPage();
      await filePage.setContent(await file.text());
      await filePage.emulateMedia({ media: 'print' });
      await checkNoWrap(filePage, c.long, `${c.label} 下载文件`);
      await filePage.emulateMedia({ media: null });
      const fileHeight = await checkPrintedPdf(filePage, `${c.label} 下载文件`);
      expect(Math.abs(fileHeight - heights[c.label])).toBeLessThanOrEqual(0.5);
      await filePage.close();
      await context.close();
    }
    expect(heights['4 位苗圃 13 盆']).toBeGreaterThan(heights['4 位苗圃 1 盆']);
  } finally {
    await cleanup([], [f4, f16]);
  }
});

/** 在详情页点“生成凭条”（业务时钟为 instant），等凭条页出现。 */
async function clickGenerate(page, context, id, instant) {
  await setToday(context, instant);
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '生成凭条' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
  await expect(page.locator('.paper .rc')).toBeVisible();
}

const recordRows = (page) => page.getByRole('table', { name: '凭条生成记录' }).locator('tbody tr');

test('E-4（AC9、AC16、R7、R8）：同一单 4 个时刻各生成一次；刷新不算再次生成；详情只显示最近 3 次；财务、别的苗圃前台看到相同记录；出园后仍显示', async ({ browser, nursery }) => {
  const N = nursery();
  const L = nursery();
  const front = await createAccount('rf4', 'front', '补打前台', { nursery: N });
  const otherFront = await createAccount('rf4o', 'front', '别苗圃前台', { nursery: L });
  const fin = await createAccount('rf4c', 'finance', '看记录财务');
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    const page = await context.newPage();
    const tz = await TZ_OF(context, id);
    const times = ['2027-06-20T09:00:00+08:00', '2027-06-20T10:01:30+08:00', '2027-06-21T11:02:00+08:00', '2027-06-22T08:03:59+08:00'];
    let first = null;
    for (const t of times) {
      await clickGenerate(page, context, id, t);
      await expect(page.locator('.rc-time')).toHaveText(handoverText(new Date(t), tz));
      const fields = await receiptFields(page);
      if (first) expect(fields, '除交接时点外与前一次相同').toEqual(first);
      first = fields;
    }
    const last = handoverText(new Date(times[3]), tz);
    // 刷新、重新打开：交接时点不变、不另记
    await setToday(context, '2027-06-23T10:00:00+08:00');
    await page.reload();
    await expect(page.locator('.rc-time')).toHaveText(last);
    await expect(page.getByRole('status').first()).toHaveText(receiptInfoText({ generatedAt: times[3], timeZone: tz, reprintNo: null }));
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.locator('.rc-time')).toHaveText(last);

    await page.goto(`/orders/${id}`);
    const card = page.getByRole('region', { name: '凭条生成记录' });
    // 009：记录全部列出（4 条），多一列“留底”，生成记录为“—”
    await expect(card.getByRole('columnheader')).toHaveText(['时刻', '类别', '操作人', '留底']);
    await expect(recordRows(page)).toHaveCount(4);
    const expectedRows = times.slice().reverse().map((t) => `${handoverText(new Date(t), tz)}生成${front.name}（${front.login}）—`);
    await expect(recordRows(page)).toHaveText(expectedRows);
    const since = (await apiGet(context, `/api/v1/orders/${id}`)).body.receipt.copiesSince;
    await expect(card).toContainText(recordsNote(since));

    const look = async (account, label) => {
      const ctx = await loggedIn(browser, account, '2027-06-23');
      const p = await ctx.newPage();
      await p.goto(`/orders/${id}`);
      await expect(recordRows(p), label).toHaveText(expectedRows);
      await expect(p.getByRole('button', { name: '生成凭条' }), label).toBeDisabled();
      await expect(p.getByRole('region', { name: '凭条生成记录' }).locator('button, a'), `${label} 只读`).toHaveCount(0);
      await ctx.close();
    };
    await look(fin, '财务');
    await look(otherFront, '别的苗圃前台');
    await setToday(context, '2027-06-23');
    expect((await apiPost(context, `/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-23' })).status).toBe(201);
    await look(fin, '出园后财务');
    await page.goto(`/orders/${id}`);
    await expect(recordRows(page)).toHaveText(expectedRows);
    await expect(page.getByRole('region', { name: '凭条生成记录' })).toContainText(endedRecordsNote('closed'));
    await context.close();
  } finally {
    await cleanup([], [front, otherFront, fin]);
  }
});

test('E-5（AC11）：已登记苗圃的主管生成、打印、下载凭条', async ({ browser, nursery }) => {
  const N = nursery();
  const boss = await createAccount('rz5', 'supervisor', '凭条主管', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, boss, DAY);
    await context.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints += 1; }; });
    const page = await context.newPage();
    await clickGenerate(page, context, id, AT);
    await expect(page.locator('.rc-no')).toHaveText(`PZ-${id}`);
    await page.getByRole('button', { name: '打印' }).click();
    expect(await page.evaluate(() => window.__prints)).toBe(1);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^下载留底/ }).click()]);
    expect(download.suggestedFilename()).toBe(`${id}_hx.html`);
    expect(await receiptCount(context, id)).toBe(1);
    await page.goto(`/orders/${id}`);
    await expect(recordRows(page)).toHaveText([`${handoverText('2027-06-20T06:32:10Z', await TZ_OF(context, id))}生成${boss.name}（${boss.login}）—`]);
    await context.close();
  } finally {
    await cleanup([], [boss]);
  }
});

/** 不能生成：详情页按钮禁用与原因；直接打开凭条地址只有原因；读与下载接口拿不到凭条；记录条数不变。 */
async function expectDenied(browser, account, id, { note, reason, count }) {
  const context = await loggedIn(browser, account, DAY);
  const page = await context.newPage();
  await page.goto(`/orders/${id}`);
  await expect(page.getByRole('button', { name: '生成凭条' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '生成凭条' })).toHaveAttribute('title', reason);
  if (note === 'finance') await expect(page.locator('#action-notes')).toHaveText(FINANCE_NOTE);
  else {
    // 008：“生成凭条：…”一行按文字定位，下一行是“重打凭条：…”
    await expect(page.locator('#action-notes p', { hasText: /^生成凭条：/ })).toHaveText(`生成凭条：${reason}`);
    await expect(page.locator('#reprint-deny-note')).toHaveText(`重打凭条：${reason.replaceAll('生成', '重打')}`);
  }
  await page.goto(`/orders/${id}/receipt`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('不能生成或重打凭条');
  await expect(page.locator('#receipt-reason')).toHaveText(reason.replaceAll('生成', '生成或重打'));
  await expect(page.locator('main')).toContainText(DENIED_NOTE);
  await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
  await expect(page).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${id}`);
  await expect(page.locator('.rc')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '打印' })).toHaveCount(0);
  const mainText = await page.locator('main').innerText();
  for (const bad of ['厘米', '盆数', longDate('2027-07-20'), '2027-07-20', CUSTOMER.name, CUSTOMER.phone]) expect(mainText, bad).not.toContain(bad);
  for (const path of [`/api/v1/orders/${id}/receipt`, `/api/v1/orders/${id}/receipt/file`]) {
    const r = await context.request.get(path);
    expect([403, 409], path).toContain(r.status());
    expect(await r.text(), path).not.toContain('pots');
  }
  expect((await apiPost(context, `/api/v1/orders/${id}/receipts`, {})).status).not.toBe(201);
  await context.close();
  const ctx = await loggedIn(browser, account, DAY);
  expect(await receiptCount(ctx, id), '记录条数不变').toBe(count);
  await ctx.close();
}

test('E-6（AC3、AC12～AC14）：财务、没有所属苗圃的前台与主管、已作废、已结束、别的苗圃都不能生成；先生成过再作废或出园同样', async ({ browser, nursery }) => {
  const N = nursery();
  const L = nursery();
  const front = await createAccount('rf6', 'front', '本苗圃前台', { nursery: N });
  const boss = await createAccount('rz6', 'supervisor', '本苗圃主管', { nursery: N });
  const frontNo = await createAccount('rf6w', 'front', '未登记前台');
  const bossNo = await createAccount('rz6w', 'supervisor', '未登记主管');
  const fin = await createAccount('rc6', 'finance', '财务');
  const bossL = await createAccount('rz6l', 'supervisor', '别苗圃主管', { nursery: L });
  try {
    const open = await boardingOrder(N);
    const closed = await boardingOrder(N);
    const voided = await boardingOrder(N);
    const otherVoided = await boardingOrder(L);
    const b = await loggedIn(browser, boss, DAY);
    for (const id of [closed, voided]) expect((await generateAt(b, id, AT, DAY)).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-19' })).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
    await b.close();
    const bl = await loggedIn(browser, bossL, DAY);
    expect((await apiPost(bl, `/api/v1/orders/${otherVoided}/void`, { reason: '登记错误' })).status).toBe(200);
    await bl.close();

    await expectDenied(browser, fin, open, { note: 'finance', reason: receiptDenyText({ reason: 'finance' }), count: 0 });
    for (const acc of [frontNo, bossNo]) {
      await expectDenied(browser, acc, open, { reason: receiptDenyText({ reason: 'no_nursery' }), count: 0 });
    }
    await expectDenied(browser, front, voided, { reason: receiptDenyText({ reason: 'voided' }), count: 1 });
    await expectDenied(browser, boss, closed, { reason: receiptDenyText({ reason: 'closed', checkOut: '2027-06-19' }), count: 1 });
    await expectDenied(browser, bossL, open, {
      reason: receiptDenyText({ reason: 'other_nursery', orderNursery: N, accountNursery: L }), count: 0,
    });
    // 已作废 + 别的苗圃：只写“已作废”
    await expectDenied(browser, front, otherVoided, { reason: receiptDenyText({ reason: 'voided' }), count: 0 });
  } finally {
    await cleanup([], [front, boss, frontNo, bossNo, fin, bossL]);
  }
});

test('E-7（AC-102、AC16）：能生成但没生成过：凭条页提示“这张单还没有生成过凭条”，没有打印与下载；详情页只写“还没有生成过凭条。”', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf7', 'front', '没生成前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    const page = await context.newPage();
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('这张单还没有生成过凭条');
    await expect(page.locator('main')).toContainText('请在寄养单详情页点“生成凭条”。');
    await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
    await expect(page.getByRole('button', { name: '打印' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /下载留底/ })).toHaveCount(0);
    await expect(page).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${id}`);
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('region', { name: '凭条生成记录' })).toHaveText('凭条生成记录还没有生成过凭条。');
    expect(await receiptCount(context, id)).toBe(0);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-8（AC-103）：生成失败时凭条页显示“凭条没有生成”与“重试”，没有凭条、不留记录；重试成功后出现凭条、多一条记录', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf8', 'front', '重试前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, AT);
    const page = await context.newPage();
    const url = `**/api/v1/orders/${id}/receipts`;
    // 浏览器端拦截第一次生成请求，模拟服务出错（服务没有收到这次请求）
    await page.route(url, (route) => route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: '系统出错了，请稍后再试。' } }),
    }), { times: 1 });
    await page.goto(`/orders/${id}`);
    await page.getByRole('button', { name: '生成凭条' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
    await expect(page.locator('#receipt-error')).toHaveText('凭条没有生成。保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('.rc')).toHaveCount(0);
    await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
    expect(await receiptCount(context, id)).toBe(0);
    await page.getByRole('button', { name: '重试' }).click();
    await expect(page.locator('.paper .rc')).toBeVisible();
    await expect(page.locator('.rc-time')).toHaveText(handoverText('2027-06-20T06:32:10Z', await TZ_OF(context, id)));
    expect(await receiptCount(context, id)).toBe(1);
    // 刷新凭条页不再显示失败，也不再生成
    await page.reload();
    await expect(page.locator('.paper .rc')).toBeVisible();
    expect(await receiptCount(context, id)).toBe(1);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-9（AC-106）：转苗圃改号后凭条印新单号，记录随单子；原单号打开凭条地址显示“单号已停用”', async ({ browser, nursery }) => {
  const A = nursery();
  const B = nursery();
  const frontA = await createAccount('rf9a', 'front', '原苗圃前台', { nursery: A });
  const frontB = await createAccount('rf9b', 'front', '转入苗圃前台', { nursery: B });
  try {
    await boardingOrder(B);
    const oldId = await boardingOrder(A);
    const a = await loggedIn(browser, frontA, DAY);
    expect((await generateAt(a, oldId, AT, DAY)).status).toBe(201);
    const mv = await apiPost(a, `/api/v1/orders/${oldId}/move`, { toNursery: B });
    expect(mv.status).toBe(200);
    const newId = mv.body.order.id;
    expect(newId).not.toBe(oldId);
    await a.close();

    const context = await loggedIn(browser, frontB, DAY);
    const page = await context.newPage();
    await page.goto(`/orders/${newId}`);
    const tz = await TZ_OF(context, newId);
    // 009：类别格另含“当时单号 {原单号}”，留底格为“—”
    await expect(recordRows(page)).toHaveText([`${handoverText('2027-06-20T06:32:10Z', tz)}生成当时单号 ${oldId}${frontA.name}（${frontA.login}）—`]);
    await page.goto(`/orders/${newId}/receipt`);
    await expect(page.locator('.rc-id')).toHaveText(newId);
    await expect(page.locator('.rc-no')).toHaveText(`PZ-${newId}`);
    await expect(page.locator('.rc-last4')).toHaveText(newId.slice(-4));
    await page.goto(`/orders/${oldId}/receipt`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('单号已停用');
    await expect(page.getByRole('link', { name: `查看 ${newId}` })).toBeVisible();
    await expect(page.locator('.rc')).toHaveCount(0);
    await expect(page).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${oldId}`);
    await context.close();
  } finally {
    await cleanup([], [frontA, frontB]);
  }
});

test('E-10（AC1）：本苗圃待取、代管、待处置的单子都能生成', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf10', 'front', '各状态前台', { nursery: N });
  const boss = await createAccount('rz10', 'supervisor', '各状态主管', { nursery: N });
  try {
    const today = '2027-07-09';
    const awaiting = await createSystemOrder(N, { checkIn: '2027-06-20', pickupDate: '2027-07-05' });
    const custody = await createSystemOrder(N, { checkIn: '2027-05-20', pickupDate: '2027-06-10' });
    const pending = await createSystemOrder(N, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
    const b = await loggedIn(browser, boss, '2027-06-01');
    for (const d of ['2027-06-01', '2027-06-06']) {
      await setToday(b, d);
      expect((await apiPost(b, `/api/v1/orders/${pending}/notices`, { date: d })).status).toBe(201);
    }
    await setToday(b, today);
    expect((await apiPost(b, `/api/v1/orders/${pending}/transfer`, {})).status).toBe(200);
    await b.close();
    const context = await loggedIn(browser, front, today);
    const page = await context.newPage();
    for (const [id, code] of [[awaiting, 'awaiting_pickup'], [custody, 'custody'], [pending, 'pending_disposal']]) {
      expect((await apiGet(context, `/api/v1/orders/${id}`)).body.order.status.code).toBe(code);
      await clickGenerate(page, context, id, '2027-07-09T10:00:00+08:00');
      await expect(page.locator('.rc-id')).toHaveText(id);
      expect(await receiptCount(context, id)).toBe(1);
    }
    await context.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});

test('E-11（AC-107、AC-108）：未登录打开凭条地址跳登录页；三个接口带查询参数 400', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rf11', 'front', '参数前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const anon = await browser.newContext({ baseURL: BASE, locale: 'zh-CN' });
    const p = await anon.newPage();
    await p.goto(`/orders/${id}/receipt`);
    await expect(p).toHaveURL(new RegExp(`/login\\?reason=required&next=${encodeURIComponent(`/orders/${id}/receipt`)}`));
    expect((await anon.request.get(`/api/v1/orders/${id}/receipt`)).status()).toBe(401);
    await anon.close();
    const context = await loggedIn(browser, front, DAY);
    for (const [method, path] of [['POST', `/api/v1/orders/${id}/receipts?x=1`], ['GET', `/api/v1/orders/${id}/receipt?x=1`], ['GET', `/api/v1/orders/${id}/receipt/file?x=1`]]) {
      const r = method === 'POST' ? await context.request.post(path, { data: {} }) : await context.request.get(path);
      expect(r.status(), path).toBe(400);
      const body = await r.json();
      expect(body.error.code).toBe('invalid_query');
      expect(body.error.params).toEqual([{ name: 'x', reason: 'unknown' }]);
    }
    expect(await receiptCount(context, id)).toBe(0);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-13（LF-002 修复）：手机竖屏 390 宽，有生成记录的详情页不出现横向滚动，各卡片不伸出视口', async ({ browser, nursery }) => {
  const N = nursery();
  // 操作人列“姓名（账号）”取得较长，与核验时的“核验前台（test-verify-qiantai）”同量级或更长
  const front = await createAccount('rf13-narrow', 'front', '手机宽核对前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY, { viewport: { width: 390, height: 844 } });
    for (const t of ['2027-06-20T09:00:00+08:00', '2027-06-20T10:00:00+08:00', AT]) {
      expect((await generateAt(context, id, t)).status).toBe(201);
    }
    const page = await context.newPage();
    await page.goto(`/orders/${id}`);
    await expect(recordRows(page)).toHaveCount(3);
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth,
      right: Math.max(...[...document.querySelectorAll('main section.card')].map((e) => e.getBoundingClientRect().right)),
      tableRight: document.querySelector('#receipt-records table').getBoundingClientRect().right,
      cardRight: document.querySelector('#receipt-records').getBoundingClientRect().right,
    }));
    expect(m.sw, '页面不横向滚动').toBeLessThanOrEqual(m.vw);
    expect(m.right, '卡片不伸出视口').toBeLessThanOrEqual(m.vw);
    expect(m.tableRight, '记录表格在卡片之内').toBeLessThanOrEqual(m.cardRight);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});
