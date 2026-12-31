// 008 重打凭条（计划 8.2 E-R1～E-R12）：详情页“重打凭条”、凭条页与下载文件上的“第 N 次打印”、记录表、不能重打的情况。
// 每个用例自取测试苗圃与一次性账号、自己造数、结束时清理；断言只核对本用例造的数据。期望文字用同一个 receipt-doc.mjs 算出。
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  test, BASE, createAccount, createOrder, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, generateAt, reprintAt,
  pdfPages, rowOf, rand,
} from './support.mjs';
import {
  handoverText, longDate, receiptDenyText, receiptPageHeightMm, reprintFlash, receiptInfoText, latestReceiptLine, reprintMarkText,
  LATEST_HINT, REPRINT_HINT, REPRINT_NOT_GENERATED_TEXT, recordsNote, endedRecordsNote, DENIED_NOTE, NOT_GENERATED_TEXT, REPRINT_FAILED_TEXT,
} from '../src/web/js/receipt-doc.mjs';
import { FINANCE_NOTE } from '../src/web/js/pause-text.mjs';

const CUSTOMER = { name: '重打客户', phone: '13912340008' };
const DAY = '2027-06-20';
const GEN = '2027-06-20T14:32:10+08:00';
const GEN_ISO = '2027-06-20T06:32:10.000Z';
/** 两盆的在养单：进园 6/1、约定取回 7/20。 */
const boardingOrder = (N, over = {}) => createSystemOrder(N, {
  orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '6.35'], ['25.5', '3.15']], customer: CUSTOMER, ...over,
});
const panel = async (context, id) => (await apiGet(context, `/api/v1/orders/${encodeURIComponent(id)}`)).body.receipt;
const recordRows = (page) => page.getByRole('table', { name: '凭条生成记录' }).locator('tbody tr');
const at = (iso, tz) => handoverText(iso, tz);

/** 在详情页点“重打凭条”（业务时钟为 instant），等凭条页出现。没有确认框。 */
async function clickReprint(page, context, id, instant) {
  await setToday(context, instant);
  await page.goto(`/orders/${id}`);
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs += 1; d.dismiss(); });
  await page.getByRole('button', { name: '重打凭条' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
  await expect(page.locator('.paper .rc')).toBeVisible();
  expect(dialogs, '点了就重打，不弹确认').toBe(0);
}

/** 凭条两处标记的文字与位置（DOM 先后）。 */
async function expectMarks(page, n) {
  const text = reprintMarkText(n);
  await expect(page.locator('.rc-mark-keep')).toHaveText(text);
  await expect(page.locator('.rc-mark-give')).toHaveText(text);
  const order = await page.locator('.rc').evaluate((rc) => {
    const all = [...rc.querySelectorAll('*')];
    const i = (sel, root = rc) => all.indexOf(root.querySelector(sel));
    const give = rc.querySelector('.rc-give');
    return {
      title: i('.rc-title'), keep: i('.rc-mark-keep'), kv: i('.rc-keep .rc-kv'),
      part: i('.rc-part', give), giveMark: i('.rc-mark-give'), last4: i('.rc-last4'), keepIn: rc.querySelector('.rc-keep').contains(rc.querySelector('.rc-mark-keep')),
    };
  });
  expect(order.keepIn, '标记在留存联内').toBe(true);
  expect(order.title < order.keep && order.keep < order.kv, `留存联：标题 → 标记 → 取值 ${JSON.stringify(order)}`).toBe(true);
  expect(order.part < order.giveMark && order.giveMark < order.last4, `交接联：联名 → 标记 → 后四位 ${JSON.stringify(order)}`).toBe(true);
}

test('E-R1（AC1、AC2、AC-102、AC-105）：前台点“重打凭条”，不弹确认、同一标签页到凭条页；第 1 次打印、交接时点不变；打印与下载', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp1', 'front', '重打前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    await context.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints += 1; }; });
    const tz = (await panel(context, id)).timeZone;
    const page = await context.newPage();
    let popups = 0;
    context.on('page', () => { popups += 1; });
    await page.goto(`/orders/${id}`);
    const buttons = page.locator('.page-head .actions > *');
    await expect(buttons.last()).toHaveText('重打凭条');
    await expect(buttons.last()).toBeEnabled();
    await expect(buttons.last()).toHaveClass(/primary/);
    await expect(buttons.nth(await buttons.count() - 2)).toHaveText('生成凭条');
    await expect(page.locator('#reprint-hint')).toHaveText(REPRINT_HINT);
    await expect(page.getByRole('note').filter({ has: page.locator('#reprint-hint') })).toBeVisible();
    await expect(page.locator('#reprint-deny-note')).toHaveCount(0);

    const reprintTime = '2027-06-21T09:15:40+08:00';
    await clickReprint(page, context, id, reprintTime);
    expect(popups, '没有打开新标签页').toBe(0);
    expect(await page.evaluate(() => window.__prints), '不自动弹出打印').toBe(0);
    const receipt = { generatedAt: GEN_ISO, timeZone: tz, reprintNo: 1 };
    await expect(page.getByRole('status').first()).toHaveText(reprintFlash(receipt, `${id}_hx_R1.html`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`盆栽交接凭条 · ${id} ${reprintMarkText(1)}`);
    await expect(page.locator('h1 .tag.rp')).toHaveText('第 1 次打印');
    await expect(page.locator('.rc-time')).toHaveText(at(GEN_ISO, tz));
    await expectMarks(page, 1);
    await expect(page.getByRole('region', { name: '交接联' }))
      .toHaveText(`交接联 · 客户保留第 1 次打印单号后四位${id.slice(-4)}约定取回日${longDate('2027-07-20')}`);
    const rcText = await page.locator('.paper .rc').innerText();
    expect(rcText, '不印重打时刻').not.toContain(at(new Date(reprintTime).toISOString(), tz));
    expect(rcText).not.toContain('09:15');

    await page.getByRole('button', { name: '打印' }).click();
    expect(await page.evaluate(() => window.__prints)).toBe(1);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `下载留底（${id}_hx.html）` }).click()]);
    expect(download.suggestedFilename()).toBe(`${id}_hx.html`);
    const html = await readFile(await download.path(), 'utf8');
    const offline = await browser.newContext({ locale: 'zh-CN' });
    let requests = 0;
    await offline.route('**/*', (route) => { requests += 1; return route.abort(); });
    const filePage = await offline.newPage();
    await filePage.setContent(html);
    await expect(filePage).toHaveTitle(`〔寄养〕盆栽交接凭条 · ${id}`);
    expect(await filePage.locator('.rc').innerText()).toBe(rcText);
    await expectMarks(filePage, 1);
    await expect(filePage.locator('button, a, script')).toHaveCount(0);
    expect(requests).toBe(0);
    await offline.close();
    const d = await panel(context, id);
    expect([d.reprintCount, d.records.length]).toEqual([1, 2]);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R2（AC2、AC3、AC7、AC8、AC-101）：同一单 4 个时刻重打 4 次：N 递增、交接时点不变；记录表只 3 行、生成那行已不在；打印下载刷新都不另记', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp2', 'front', '四次前台', { nursery: N });
  const boss = await createAccount('rz2', 'supervisor', '四次主管', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    await context.addInitScript(() => { window.print = () => {}; });
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const tz = (await panel(context, id)).timeZone;
    const page = await context.newPage();
    const times = ['2027-06-21T09:00:00+08:00', '2027-06-22T10:01:00+08:00', '2027-06-23T11:02:00+08:00', '2027-06-24T12:03:00+08:00'];
    for (const [i, t] of times.entries()) {
      await clickReprint(page, context, id, t);
      await expect(page.locator('h1 .tag.rp')).toHaveText(reprintMarkText(i + 1));
      await expectMarks(page, i + 1);
      await expect(page.locator('.rc-time')).toHaveText(at(GEN_ISO, tz));
    }
    await page.goto(`/orders/${id}`);
    const latest = { kind: 'reprint', reprintNo: 4, handoverAt: GEN_ISO };
    await expect(page.locator('#receipt-latest')).toHaveText(`${latestReceiptLine(latest, 4, tz).join('')}${LATEST_HINT}`);
    await expect(page.locator('#receipt-latest b')).toHaveText('重打 · 第 4 次打印');
    const card = page.getByRole('region', { name: '凭条生成记录' });
    // 009：记录全部列出（5 条），多一列“留底”：重打行为“下载 {单号}_hx_R{N}.html”，生成行在最后、为“—”
    await expect(card.getByRole('columnheader')).toHaveText(['时刻', '类别', '操作人', '留底']);
    const who = `${front.name}（${front.login}）`;
    const expected = [
      ...[4, 3, 2, 1].map((n) => `${at(new Date(times[n - 1]).toISOString(), tz)}重打 · 第 ${n} 次打印${who}下载 ${id}_hx_R${n}.html`),
      `${at(GEN_ISO, tz)}生成${who}—`,
    ];
    await expect(recordRows(page)).toHaveText(expected);
    await expect(recordRows(page).first().locator('.tag.rp')).toHaveText('重打 · 第 4 次打印');
    await expect(card.locator('.tag.gen')).toHaveCount(1);
    await expect(card).toContainText(recordsNote((await panel(context, id)).copiesSince));

    // 凭条页：刷新、打印、下载都不另记
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.getByRole('status').first()).toHaveText(receiptInfoText({ generatedAt: GEN_ISO, timeZone: tz, reprintNo: 4 }));
    await page.reload();
    await page.getByRole('button', { name: '打印' }).click();
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^下载留底/ }).click()]);
    await expect(page.locator('#receipt-download-status')).toHaveText(`已下载 ${id}_hx.html。`);
    const d = await panel(context, id);
    expect(d.reprintCount).toBe(4);
    expect(d.records.map((r) => r.reprintNo)).toEqual([4, 3, 2, 1, null]);
    await expect(page.locator('h1 .tag.rp')).toHaveText(reprintMarkText(4));
    // 主管看到同样的记录
    const b = await loggedIn(browser, boss, DAY);
    const bp = await b.newPage();
    await bp.goto(`/orders/${id}`);
    await expect(recordRows(bp)).toHaveText(expected);
    await b.close();
    await context.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});

const PDF_MARK = '.rc { background: #123456 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }';

/** 打印成 PDF：只有 1 页、纸宽 76 毫米，返回纸长（毫米）。 */
async function printedHeight(page, label) {
  await page.addStyleTag({ content: PDF_MARK });
  const info = pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  expect(info.pages, `${label} 只有 1 页`).toBe(1);
  expect(Math.abs(info.widthPt - 215.43), `${label} 纸宽 76 毫米（${info.widthPt} pt）`).toBeLessThanOrEqual(0.5);
  return info.heightMm;
}

/** 打印媒体下：两处标记的位置、黑色实线框、凭条内没有溢出。 */
async function checkMarkLayout(page, label) {
  await page.emulateMedia({ media: 'print' });
  const r = await page.locator('.rc').evaluate((rc) => {
    const box = (sel) => rc.querySelector(sel).getBoundingClientRect();
    const give = rc.querySelector('.rc-give');
    const span = (sel) => getComputedStyle(rc.querySelector(`${sel} span`));
    const rcBox = rc.getBoundingClientRect();
    const inside = (b) => b.top >= rcBox.top - 0.5 && b.bottom <= rcBox.bottom + 0.5 && b.left >= rcBox.left - 0.5 && b.right <= rcBox.right + 0.5;
    return {
      keepBelowTitle: box('.rc-mark-keep').top >= box('.rc-title').bottom - 0.5,
      keepAboveKv: box('.rc-mark-keep').bottom <= box('.rc-keep .rc-kv').top + 0.5,
      giveBelowPart: box('.rc-mark-give').top >= give.querySelector('.rc-part').getBoundingClientRect().bottom - 0.5,
      giveAboveLast4: box('.rc-mark-give').bottom <= box('.rc-last4').top + 0.5,
      borders: ['.rc-mark-keep', '.rc-mark-give'].map((s) => [span(s).borderTopStyle, span(s).borderTopColor]),
      inside: inside(box('.rc-mark-keep')) && inside(box('.rc-mark-give')),
      overflowY: rc.scrollHeight <= rc.clientHeight + 0.5,
      overflowX: rc.scrollWidth <= rc.clientWidth + 0.5,
    };
  });
  expect(r, label).toEqual({
    keepBelowTitle: true, keepAboveKv: true, giveBelowPart: true, giveAboveLast4: true,
    borders: [['solid', 'rgb(0, 0, 0)'], ['solid', 'rgb(0, 0, 0)']], inside: true, overflowY: true, overflowX: true,
  });
  await page.emulateMedia({ media: null });
}

test('E-R3（AC-105、S-5、LF-005、LF-008）：重打的 1 盆、13 盆、长单号凭条：凭条页与下载文件都打印为 1 页、纸长多 13.5 毫米；标记位置与实线框', async ({ browser, nursery }) => {
  const N4 = nursery(4);
  const N16 = nursery(16);
  const f4 = await createAccount('rp3a', 'front', '版式前台', { nursery: N4 });
  const f16 = await createAccount('rp3b', 'front', '版式前台长', { nursery: N16 });
  const pots13 = Array.from({ length: 13 }, (_, i) => [String([40, 25, 18, 35.5, 120.5][i % 5]), '1.00']);
  try {
    const cases = [
      { label: '4 位苗圃 1 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '1.00']] }), pots: 1, long: false },
      { label: '4 位苗圃 13 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: false },
      { label: '16 位苗圃 13 盆', account: f16, id: await createSystemOrder(N16, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: true },
    ];
    for (const c of cases) {
      const context = await loggedIn(browser, c.account, DAY, { bypassCSP: true });
      expect((await generateAt(context, c.id, GEN, DAY)).status).toBe(201);
      expect((await reprintAt(context, c.id, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
      const want = receiptPageHeightMm(c.pots, c.long, true);
      expect(want - receiptPageHeightMm(c.pots, c.long, false)).toBe(13.5);
      const page = await context.newPage();
      await page.goto(`/orders/${c.id}/receipt`);
      await expect(page.locator('.paper .rc-mark-keep')).toBeVisible();
      const pageRules = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules])
        .filter((r) => r.type === CSSRule.PAGE_RULE).map((r) => ({ margin: r.style.margin, size: r.style.size })));
      expect(pageRules).toContainEqual({ margin: '5mm', size: '' });
      expect(pageRules).toContainEqual({ margin: '5mm', size: `76mm ${want}mm` });
      await checkMarkLayout(page, `${c.label} 凭条页`);
      await page.emulateMedia({ media: 'print' });
      for (const sel of ['#topbar', 'nav.crumb', '.receipt-tools', 'h1', '#receipt-print']) {
        await expect(page.locator(sel).first(), `${c.label} 打印时 ${sel} 不可见`).toBeHidden();
      }
      await expect(page.locator('.paper .rc')).toBeVisible();
      await page.emulateMedia({ media: null });
      const h = await printedHeight(page, `${c.label} 凭条页`);
      expect(Math.abs(h - want), `${c.label} 纸长 ${h}`).toBeLessThanOrEqual(0.5);

      const file = await context.request.get(`/api/v1/orders/${c.id}/receipt/file`);
      expect(file.status()).toBe(200);
      const filePage = await browser.newPage();
      await filePage.setContent(await file.text());
      await checkMarkLayout(filePage, `${c.label} 下载文件`);
      const fh = await printedHeight(filePage, `${c.label} 下载文件`);
      expect(Math.abs(fh - want), `${c.label} 下载文件纸长 ${fh}`).toBeLessThanOrEqual(0.5);
      await filePage.close();
      await context.close();
    }
  } finally {
    await cleanup([], [f4, f16]);
  }
});

/** 不能重打：详情页按钮禁用与原因；直接打开凭条页只有原因；重打接口不是 201；记录与次数不变。denied 为原因对象（同 receiptDenyText）。 */
async function expectNoReprint(browser, account, id, denied, label) {
  const context = await loggedIn(browser, account, DAY);
  const page = await context.newPage();
  const before = JSON.stringify(await panel(context, id));
  await page.goto(`/orders/${id}`);
  const btn = page.locator('#receipt-reprint');
  await expect(btn, label).toBeDisabled();
  await expect(btn, label).toHaveText('重打凭条');
  await expect(btn, label).toHaveAttribute('title', receiptDenyText(denied, { verb: 'reprint' }));
  await expect(page.locator('#reprint-hint'), label).toHaveCount(0);
  if (denied.reason === 'finance') {
    await expect(page.locator('#action-notes'), label).toHaveText(FINANCE_NOTE);
    await expect(page.locator('#reprint-deny-note'), label).toHaveCount(0);
  } else {
    const gen = page.locator('#action-notes p', { hasText: /^生成凭条：/ });
    await expect(gen, label).toHaveText(receiptDenyText(denied, { prefix: true }));
    await expect(page.locator('#reprint-deny-note'), label).toHaveText(receiptDenyText(denied, { prefix: true, verb: 'reprint' }));
    // “重打凭条：…”紧跟在“生成凭条：…”之后
    await expect(page.locator('#action-notes p:has-text("生成凭条：") + p'), label).toHaveId('reprint-deny-note');
  }
  await page.goto(`/orders/${id}/receipt`);
  await expect(page.getByRole('heading', { level: 1 }), label).toHaveText('不能生成或重打凭条');
  await expect(page.locator('#receipt-reason'), label).toHaveText(receiptDenyText(denied, { verb: 'both' }));
  await expect(page.locator('main'), label).toContainText(DENIED_NOTE);
  await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
  await expect(page.locator('.rc')).toHaveCount(0);
  const mainText = await page.locator('main').innerText();
  for (const bad of ['厘米', '盆数', '次打印', longDate('2027-07-20'), CUSTOMER.name, CUSTOMER.phone]) expect(mainText, `${label} ${bad}`).not.toContain(bad);
  const r = await apiPost(context, `/api/v1/orders/${id}/receipt-reprints`, {});
  expect([403, 409], label).toContain(r.status);
  expect(JSON.stringify(r.body), label).not.toContain('generatedAt');
  expect(JSON.stringify(await panel(context, id)), `${label} 记录与次数不变`).toBe(before);
  await context.close();
}

test('E-R4（AC4、AC6）：财务、没有所属苗圃的前台与主管、已作废、已结束、别的苗圃都不能重打；原因与“生成凭条”相同', async ({ browser, nursery }) => {
  const N = nursery();
  const L = nursery();
  const front = await createAccount('rp4', 'front', '本苗圃前台', { nursery: N });
  const boss = await createAccount('rz4', 'supervisor', '本苗圃主管', { nursery: N });
  const frontNo = await createAccount('rp4n', 'front', '无苗圃前台');
  const bossNo = await createAccount('rz4n', 'supervisor', '无苗圃主管');
  const fin = await createAccount('rc4', 'finance', '财务');
  const frontL = await createAccount('rp4l', 'front', '别苗圃前台', { nursery: L });
  const bossL = await createAccount('rz4l', 'supervisor', '别苗圃主管', { nursery: L });
  try {
    const open = await boardingOrder(N);
    const closed = await boardingOrder(N);
    const voided = await boardingOrder(N);
    const b = await loggedIn(browser, boss, DAY);
    for (const id of [open, closed, voided]) expect((await generateAt(b, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(b, closed, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-20' })).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
    await b.close();

    await expectNoReprint(browser, fin, open, { reason: 'finance' }, '财务');
    await expectNoReprint(browser, frontNo, open, { reason: 'no_nursery' }, '没有所属苗圃的前台');
    await expectNoReprint(browser, bossNo, open, { reason: 'no_nursery' }, '没有所属苗圃的主管');
    await expectNoReprint(browser, front, voided, { reason: 'voided' }, '已作废');
    await expectNoReprint(browser, boss, closed, { reason: 'closed', checkOut: '2027-06-20' }, '已结束');
    for (const [acc, label] of [[frontL, '别的苗圃前台'], [bossL, '别的苗圃主管']]) {
      await expectNoReprint(browser, acc, open, { reason: 'other_nursery', orderNursery: N, accountNursery: L }, label);
    }
    // 已结束的单子：以前的记录照常显示（含重打），类别标签照常
    const c = await loggedIn(browser, front, DAY);
    const p = await c.newPage();
    await p.goto(`/orders/${closed}`);
    await expect(recordRows(p)).toHaveCount(2);
    await expect(recordRows(p).first().locator('.tag.rp')).toHaveText('重打 · 第 1 次打印');
    await expect(p.getByRole('region', { name: '凭条生成记录' })).toContainText(endedRecordsNote('closed'));
    await c.close();
  } finally {
    await cleanup([], [front, boss, frontNo, bossNo, fin, frontL, bossL]);
  }
});

test('E-R5（AC5、FR-018）：从没生成过的单不能重打：按钮禁用、原因、没有“最近一次给出的凭条”；凭条页“这张单还没有生成过凭条”', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp5', 'front', '没生成前台', { nursery: N });
  try {
    const never = await boardingOrder(N);
    const once = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, once, GEN, DAY)).status).toBe(201);
    const page = await context.newPage();
    await page.goto(`/orders/${once}`);
    await expect(page.locator('#receipt-reprint')).toBeEnabled();

    await page.goto(`/orders/${never}`);
    await expect(page.getByRole('button', { name: '生成凭条' })).toBeEnabled();
    await expect(page.locator('#receipt-reprint')).toBeDisabled();
    await expect(page.locator('#receipt-reprint')).toHaveAttribute('title', '这张单还没有生成过凭条。');
    await expect(page.locator('#reprint-deny-note')).toHaveText(REPRINT_NOT_GENERATED_TEXT);
    await expect(page.locator('#reprint-hint')).toHaveCount(0);
    await expect(page.locator('#receipt-latest')).toHaveCount(0);
    await expect(page.getByRole('region', { name: '凭条生成记录' })).toHaveText('凭条生成记录还没有生成过凭条。');
    await page.goto(`/orders/${never}/receipt`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('这张单还没有生成过凭条');
    await expect(page.locator('main')).toContainText(NOT_GENERATED_TEXT);
    await expect(page.getByRole('button', { name: '打印' })).toHaveCount(0);
    const r = await apiPost(context, `/api/v1/orders/${never}/receipt-reprints`, {});
    expect([r.status, r.body.error.code]).toEqual([409, 'receipt_not_generated']);
    expect((await panel(context, never)).reprintCount).toBe(0);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R6（AC9、AC-104）：重打后点“生成凭条”：新凭条没有标记、交接时点为点击时刻，次数不变；提示指向“重打凭条”；再重打 N 接着加 1', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp6', 'front', '再生成前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, id, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
    const tz = (await panel(context, id)).timeZone;
    const page = await context.newPage();
    const regen = '2027-06-22T08:05:00+08:00';
    const regenIso = new Date(regen).toISOString();
    await setToday(context, regen);
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole('button', { name: '生成凭条' })).toBeEnabled();
    await page.getByRole('button', { name: '生成凭条' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
    await expect(page.locator('.paper .rc')).toBeVisible();
    await expect(page.locator('.rc-time')).toHaveText(at(regenIso, tz));
    await expect(page.locator('.rc-mark')).toHaveCount(0);
    await expect(page.locator('h1 .tag')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`盆栽交接凭条 · ${id}`);
    await page.reload();
    await expect(page.getByRole('status').first()).toHaveText(receiptInfoText({ generatedAt: regenIso, timeZone: tz, reprintNo: null }));
    await expect(page.locator('main')).not.toContainText('要补打新的凭条，请回详情页再点“生成凭条”。');
    await page.goto(`/orders/${id}`);
    await expect(page.locator('#receipt-latest b')).toHaveText('生成的凭条，没有“第 N 次打印”标记');
    await expect(page.locator('#receipt-latest')).toContainText(`交接时点 ${at(regenIso, tz)}。这张单累计重打 1 次。`);
    await expect(recordRows(page).first().locator('.tag.gen')).toHaveText('生成');
    await expect(page.locator('#reprint-hint')).toHaveText(REPRINT_HINT);
    await expect(page.locator('main')).not.toContainText('再点“生成凭条”');

    await clickReprint(page, context, id, '2027-06-23T10:00:00+08:00');
    await expect(page.locator('h1 .tag.rp')).toHaveText(reprintMarkText(2));
    await expectMarks(page, 2);
    await expect(page.locator('.rc-time')).toHaveText(at(regenIso, tz));
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R7（AC-103 页面部分）：重打请求出错：凭条页“凭条没有重打”与“重试”，没有凭条；记录与次数不变；重试后为第 1 次打印', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp7', 'front', '出错前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const before = JSON.stringify(await panel(context, id));
    await setToday(context, '2027-06-21T09:00:00+08:00');
    const page = await context.newPage();
    // 浏览器端拦截第一次重打请求，模拟服务出错（服务没有收到这次请求）
    await page.route(`**/api/v1/orders/${id}/receipt-reprints`, (route) => route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: '系统出错了，请稍后再试。' } }),
    }), { times: 1 });
    await page.goto(`/orders/${id}`);
    await page.getByRole('button', { name: '重打凭条' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
    await expect(page.locator('#receipt-error')).toHaveText(`凭条没有重打。${REPRINT_FAILED_TEXT}`);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('.rc')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '打印' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /下载留底/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
    expect(JSON.stringify(await panel(context, id))).toBe(before);
    await page.getByRole('button', { name: '重试' }).click();
    await expect(page.locator('.paper .rc')).toBeVisible();
    await expectMarks(page, 1);
    expect((await panel(context, id)).reprintCount).toBe(1);
    await page.reload();
    await expect(page.locator('#receipt-error')).toHaveCount(0);
    expect((await panel(context, id)).reprintCount).toBe(1);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R8（AC-106、S-2）：打开详情页后单子被别人改了，再点原页面的“重打凭条”：作废、出园、转苗圃各自的画面；都不记录', async ({ browser, nursery }) => {
  const N = nursery();
  const L = nursery();
  const front = await createAccount('rp8', 'front', '原页面前台', { nursery: N });
  const boss = await createAccount('rz8', 'supervisor', '改单主管', { nursery: N });
  try {
    await boardingOrder(L); // 转入苗圃须已有寄养单
    const voided = await boardingOrder(N);
    const closed = await boardingOrder(N);
    const movedSys = await boardingOrder(N);
    const legacyId = `${N}-${rand(5)}`;
    await createOrder(N, legacyId, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20', customer: CUSTOMER });
    const ids = [voided, closed, movedSys, legacyId];
    const context = await loggedIn(browser, front, DAY);
    for (const id of ids) expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const pages = {};
    for (const id of ids) {
      pages[id] = await context.newPage();
      await pages[id].goto(`/orders/${id}`);
      await expect(pages[id].locator('#receipt-reprint')).toBeEnabled();
    }
    const b = await loggedIn(browser, boss, DAY);
    expect((await apiPost(b, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
    expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-20' })).status).toBe(201);
    const mv = await apiPost(b, `/api/v1/orders/${movedSys}/move`, { toNursery: L });
    expect(mv.status).toBe(200);
    const newId = mv.body.order.id;
    expect(newId).not.toBe(movedSys);
    const mvLegacy = await apiPost(b, `/api/v1/orders/${encodeURIComponent(legacyId)}/move`, { toNursery: L });
    expect([mvLegacy.status, mvLegacy.body.order.id]).toEqual([200, legacyId]);

    // ① 作废、出园结算：不能生成或重打
    for (const [id, denied] of [[voided, { reason: 'voided' }], [closed, { reason: 'closed', checkOut: '2027-06-20' }]]) {
      const p = pages[id];
      await p.locator('#receipt-reprint').click();
      await expect(p).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
      await expect(p.getByRole('heading', { level: 1 })).toHaveText('不能生成或重打凭条');
      await expect(p.locator('#receipt-reason')).toHaveText(receiptDenyText(denied, { verb: 'both' }));
      await expect(p.locator('.rc')).toHaveCount(0);
      const d = await panel(b, id);
      expect([d.reprintCount, d.records.length]).toEqual([0, 1]);
    }
    // ② 系统单号转到别的苗圃（换号）：凭条页为停用单号画面
    const p2 = pages[movedSys];
    await p2.locator('#receipt-reprint').click();
    await expect(p2).toHaveURL(new RegExp(`/orders/${movedSys}/receipt$`));
    await expect(p2.getByRole('heading', { level: 1 })).toHaveText('单号已停用');
    await expect(p2.getByRole('link', { name: `查看 ${newId}` })).toBeVisible();
    await expect(p2.locator('main')).not.toContainText('不能生成或重打凭条');
    expect([(await panel(b, newId)).reprintCount, (await panel(b, newId)).records.length]).toEqual([0, 1]);
    // ③ 旧单号转到别的苗圃（不换号）：别的苗圃的原因
    const p3 = pages[legacyId];
    await p3.locator('#receipt-reprint').click();
    await expect(p3.getByRole('heading', { level: 1 })).toHaveText('不能生成或重打凭条');
    await expect(p3.locator('#receipt-reason'))
      .toHaveText(receiptDenyText({ reason: 'other_nursery', orderNursery: L, accountNursery: N }, { verb: 'both' }));
    expect((await panel(b, legacyId)).reprintCount).toBe(0);
    await b.close();
    await context.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});

test('E-R9（AC10、AC-109）：重打前后详情页的状态、寄养信息、盆栽、客户、参展暂停、取回通知相同；列表中这张单的行相同', async ({ browser, nursery }) => {
  const N = nursery();
  const M = nursery(); // 本用例自造的另一个苗圃，保证“转苗圃”可用与否不受环境里别的苗圃增减影响
  const front = await createAccount('rp9', 'front', '不变前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    await boardingOrder(M);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await apiPost(context, `/api/v1/orders/${id}/notices`, { date: DAY })).status).toBe(201);
    expect((await apiPost(context, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-25', returnsOn: '2027-06-26' })).status).toBe(201);
    const page = await context.newPage();
    const snapshot = async () => {
      await page.goto(`/orders/${id}`);
      await expect(page.locator('#receipt-records')).toBeVisible();
      const texts = {};
      for (const [k, loc] of Object.entries({
        head: page.locator('.page-head .big'),
        progress: page.locator('div.card[aria-label="状态进度"]'),
        info: page.getByRole('region', { name: '寄养信息' }),
        pots: page.getByRole('region', { name: '盆栽', exact: true }),
        customer: page.getByRole('region', { name: '客户' }),
        pause: page.getByRole('region', { name: '参展暂停' }),
        notices: page.getByRole('region', { name: /^取回通知/ }),
      })) texts[k] = await loc.innerText();
      const api = (await apiGet(context, `/api/v1/orders/${id}`)).body;
      await page.goto(`/orders?nursery=${N}`);
      texts.row = await rowOf(page, id).innerText();
      // moveTargets 是库里全部别的苗圃，随同一环境上并行用例的造数、清理而变，不是本用例的数据：
      // 只核对本用例造的转入苗圃 M 在内、本苗圃不在内，其余字段整体比较。
      const { moveTargets, ...order } = api.order;
      expect(moveTargets).toContain(M);
      expect(moveTargets).not.toContain(N);
      return { texts, order: JSON.stringify(order), permissions: JSON.stringify(api.permissions) };
    };
    const before = await snapshot();
    expect(before.texts.customer).toContain(CUSTOMER.phone);
    await clickReprint(page, context, id, '2027-06-21T09:00:00+08:00');
    await setToday(context, DAY);
    expect(await snapshot()).toEqual(before);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R10（AC2 细化）：两个已登录的上下文同时重打同一张单：两张凭条的 N 不同', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp10', 'front', '并发前台', { nursery: N });
  const boss = await createAccount('rz10', 'supervisor', '并发主管', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const a = await loggedIn(browser, front, DAY);
    const b = await loggedIn(browser, boss, DAY);
    expect((await generateAt(a, id, GEN, DAY)).status).toBe(201);
    const [r1, r2] = await Promise.all([apiPost(a, `/api/v1/orders/${id}/receipt-reprints`, {}), apiPost(b, `/api/v1/orders/${id}/receipt-reprints`, {})]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect([r1.body.receipt.reprintNo, r2.body.receipt.reprintNo].sort()).toEqual([1, 2]);
    expect(r1.body.receipt.generatedAt).toBe(GEN_ISO);
    expect(r2.body.receipt.generatedAt).toBe(GEN_ISO);
    expect((await panel(a, id)).reprintCount).toBe(2);
    await a.close();
    await b.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});

test('E-R11（AC-107、AC-108）：重打接口带查询参数 400（有参数名、没有原值）；重打的凭条与下载文件没有客户、苗圃、操作人、金额与图形', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp11', 'front', '参数前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    for (const [qs, name] of [['?x=secret1', 'x'], ['?a=1&a=2', 'a'], ['?a=', 'a']]) {
      const r = await context.request.post(`/api/v1/orders/${id}/receipt-reprints${qs}`, { data: {} });
      expect(r.status(), qs).toBe(400);
      const body = await r.json();
      expect(body.error.code).toBe('invalid_query');
      expect(body.error.params.map((p) => p.name)).toEqual([name]);
      expect(JSON.stringify(body)).not.toContain('secret1');
    }
    expect((await panel(context, id)).reprintCount).toBe(0);
    expect((await reprintAt(context, id, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
    const page = await context.newPage();
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.locator('.paper .rc-mark-keep')).toBeVisible();
    const file = await (await context.request.get(`/api/v1/orders/${id}/receipt/file`)).text();
    for (const [label, text] of [['凭条页', await page.locator('.paper .rc').innerHTML()], ['下载文件', file]]) {
      for (const bad of [CUSTOMER.name, CUSTOMER.phone, front.name, front.login, '元', '6.35']) expect(text, `${label} ${bad}`).not.toContain(bad);
      expect(text.replaceAll(id, ''), `${label} 不印苗圃`).not.toContain(N);
      expect(/<(svg|canvas|img)/.test(text), `${label} 没有图形`).toBe(false);
    }
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-R12（AC1）：待取、代管、待处置单各生成一次后都能重打；主管重打、打印、下载', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('rp12', 'front', '各状态前台', { nursery: N });
  const boss = await createAccount('rz12', 'supervisor', '各状态主管', { nursery: N });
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
      expect((await generateAt(context, id, '2027-07-09T10:00:00+08:00', today)).status).toBe(201);
      await clickReprint(page, context, id, '2027-07-09T10:30:00+08:00');
      await expect(page.locator('.rc-id')).toHaveText(id);
      await expectMarks(page, 1);
    }
    await context.close();

    const bc = await loggedIn(browser, boss, today);
    await bc.addInitScript(() => { window.__prints = 0; window.print = () => { window.__prints += 1; }; });
    const bp = await bc.newPage();
    await clickReprint(bp, bc, awaiting, '2027-07-09T11:00:00+08:00');
    await expectMarks(bp, 2);
    await bp.getByRole('button', { name: '打印' }).click();
    expect(await bp.evaluate(() => window.__prints)).toBe(1);
    const [download] = await Promise.all([bp.waitForEvent('download'), bp.getByRole('button', { name: /^下载留底/ }).click()]);
    expect(download.suggestedFilename()).toBe(`${awaiting}_hx.html`);
    expect(await readFile(await download.path(), 'utf8')).toContain('第 2 次打印');
    const d = await panel(bc, awaiting);
    expect([d.reprintCount, d.records[0].byLogin, d.records[0].kind]).toEqual([2, boss.login, 'reprint']);
    await bc.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});
