// 009 重打凭条逐次留底（计划 8.2 E-C1～E-C15）：详情页“凭条生成记录”的留底列与按记录下载、下载页、凭条页提示、打印样式。
// 每个用例自取测试苗圃与一次性账号、自己造数、结束时清理；断言只核对本用例造的数据。期望文字用同一个 receipt-doc.mjs 算出。
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  test, BASE, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, generateAt, reprintAt, pdfPages,
  seedLegacyReceiptRecords, downloadCopy, copiesSinceText,
} from './support.mjs';
import {
  handoverText, receiptDenyText, reprintFlash, reprintMarkText, recordsNote, endedRecordsNote, receiptPageHeightMm,
  THEN_ID_NOTE, NO_COPY_TEXT, RECEIPT_COPY_NOTE, REPRINT_FAILED_TEXT, reprintNotFoundText, copyNotKeptText, copyStatusText,
  COPY_DENIED_NOTE, COPY_READ_FAILED_TEXT, copyLinkTitle,
} from '../src/web/js/receipt-doc.mjs';
import { FINANCE_NOTE } from '../src/web/js/pause-text.mjs';

const CUSTOMER = { name: '留底客户', phone: '13912340009' };
const DAY = '2027-06-20';
const GEN = '2027-06-20T14:32:10+08:00';
const GEN_ISO = '2027-06-20T06:32:10.000Z';
/** 两盆的在养单：进园 6/1、约定取回 7/20。 */
const boardingOrder = (N, over = {}) => createSystemOrder(N, {
  orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '6.35'], ['25.5', '3.15']], customer: CUSTOMER, ...over,
});
const panel = async (context, id) => (await apiGet(context, `/api/v1/orders/${encodeURIComponent(id)}`)).body.receipt;
const recordsCard = (page) => page.getByRole('region', { name: '凭条生成记录' });
const recordRows = (page) => page.getByRole('table', { name: '凭条生成记录' }).locator('tbody tr');
/** 第 n 次重打那一行（类别标签为“重打 · 第 n 次打印”）。 */
const reprintRow = (page, n) => recordRows(page).filter({ has: page.locator('.tag.rp', { hasText: new RegExp(`^重打 · 第 ${n} 次打印$`) }) });
const copyLink = (page, name) => recordsCard(page).getByRole('link', { name: `下载 ${name}`, exact: true });

/** 在详情页点“重打凭条”（业务时钟为 instant），等凭条页出现。 */
async function clickReprint(page, context, id, instant) {
  await setToday(context, instant);
  await page.goto(`/orders/${id}`);
  await page.getByRole('button', { name: '重打凭条' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt$`));
  await expect(page.locator('.paper .rc')).toBeVisible();
}

/** 在详情页点某条记录的下载链接：得到下载、没有确认框、地址不变；返回文件名与字节。 */
async function clickCopy(page, name) {
  const url = page.url();
  let dialogs = 0;
  const onDialog = (d) => { dialogs += 1; d.dismiss(); };
  page.on('dialog', onDialog);
  const [download] = await Promise.all([page.waitForEvent('download'), copyLink(page, name).click()]);
  page.off('dialog', onDialog);
  expect(dialogs, '不弹确认').toBe(0);
  expect(page.url(), '不打开预览页').toBe(url);
  await expect(page.locator('#copy-download-status')).toHaveText(copyStatusText(name));
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** 在断网的新页面打开下载文件：只有一张凭条、两处标记、没有按钮链接脚本、没有发出请求。返回该页面（调用方关闭）。 */
async function openOffline(browser, bytes, n) {
  const ctx = await browser.newContext({ offline: true });
  const page = await ctx.newPage();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.setContent(bytes.toString('utf8'));
  await expect(page.locator('.rc')).toHaveCount(1);
  await expect(page.locator('.rc-mark-keep')).toHaveText(reprintMarkText(n));
  await expect(page.locator('.rc-mark-give')).toHaveText(reprintMarkText(n));
  await expect(page.locator('button, a, script, link, img')).toHaveCount(0);
  await expect(page.locator('.rc-tear')).toHaveText('沿此撕开');
  expect(requests, '没有发出请求').toEqual([]);
  return { page, close: () => ctx.close() };
}

test('E-C1（AC1、AC4、AC-104、AC-106、LF-002、LF-007、LF-010）：前台重打两次，凭条页提示带留底文件名；详情页按记录下载，字节与当次的下载留底相同', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp1', 'front', '留底前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    await context.addInitScript(() => { window.print = () => {}; });
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const tz = (await panel(context, id)).timeZone;
    const page = await context.newPage();
    const atIssue = {};
    for (const [n, t] of [[1, '2027-06-21T09:15:00+08:00'], [2, '2027-06-22T10:05:00+08:00']]) {
      await clickReprint(page, context, id, t);
      const name = `${id}_hx_R${n}.html`;
      await expect(page.getByRole('status').first()).toHaveText(reprintFlash({ generatedAt: GEN_ISO, timeZone: tz, reprintNo: n }, name));
      await expect(page.getByRole('status').first().locator('b')).toHaveText(`已重打凭条（${reprintMarkText(n)}）。`);
      await expect(page.locator('#receipt-copy-note')).toHaveText(RECEIPT_COPY_NOTE);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^下载留底/ }).click()]);
      expect(dl.suggestedFilename()).toBe(`${id}_hx.html`);
      atIssue[n] = await readFile(await dl.path());
    }
    await setToday(context, '2027-06-22');
    await page.goto(`/orders/${id}`);
    const card = recordsCard(page);
    await expect(card.getByRole('columnheader')).toHaveText(['时刻', '类别', '操作人', '留底']);
    await expect(page.locator('#receipt-records-count')).toHaveText('共 3 条');
    await expect(recordRows(page).locator('td.copy-cell')).toHaveText([`下载 ${id}_hx_R2.html`, `下载 ${id}_hx_R1.html`, '—']);
    await expect(recordRows(page).last().locator('td.copy-cell span')).toHaveAttribute('title', '生成的凭条不另存留底');
    await expect(copyLink(page, `${id}_hx_R1.html`)).toHaveAttribute('href', `/orders/${id}/receipt-reprints/1`);
    await expect(copyLink(page, `${id}_hx_R1.html`)).toHaveAttribute('title', copyLinkTitle(1));
    for (const n of [1, 2]) {
      const got = await clickCopy(page, `${id}_hx_R${n}.html`);
      expect(got.name).toBe(`${id}_hx_R${n}.html`);
      expect(got.bytes.equals(atIssue[n]), `R${n} 与第 ${n} 次重打后的下载留底逐字节相同`).toBe(true);
      const off = await openOffline(browser, got.bytes, n);
      await expect(off.page.locator('.rc-id')).toHaveText(id);
      await expect(off.page.locator('.rc-time')).toHaveText(handoverText(GEN_ISO, tz));
      await off.close();
    }
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C2（AC2、AC7）：之后再重打、再生成，R1 的字节不变；下载前后记录条数与重打次数不变；凭条页与下载留底是最近一次给出的凭条', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp2', 'front', '不变前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, id, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
    const page = await context.newPage();
    await page.goto(`/orders/${id}`);
    const first = await clickCopy(page, `${id}_hx_R1.html`);
    expect((await reprintAt(context, id, '2027-06-21T10:00:00+08:00', DAY)).status).toBe(201);
    expect((await generateAt(context, id, '2027-06-21T11:00:00+08:00', DAY)).status).toBe(201);
    const before = await panel(context, id);
    await page.goto(`/orders/${id}`);
    const again = await clickCopy(page, `${id}_hx_R1.html`);
    expect(again.bytes.equals(first.bytes), '与之前下载的完全相同').toBe(true);
    const after = await panel(context, id);
    expect([after.records.length, after.reprintCount]).toEqual([before.records.length, before.reprintCount]);
    expect([after.records.length, after.reprintCount]).toEqual([4, 2]);
    await page.goto(`/orders/${id}/receipt`);
    await expect(page.locator('.paper .rc')).toBeVisible();
    await expect(page.locator('.paper .rc-mark-keep')).toHaveCount(0);
    await expect(page.locator('.rc-time')).toHaveText(handoverText('2027-06-21T03:00:00Z', after.timeZone));
    const latest = await context.request.get(`/api/v1/orders/${id}/receipt/file`);
    expect(await latest.text()).not.toContain('次打印');
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C3（AC3、LF-003）：重打后转苗圃再转回，转入苗圃的前台下载此前的重打：注明“当时单号”，文件名与凭条印的都是当时的单号', async ({ browser, nursery }) => {
  const A = nursery();
  const B = nursery();
  const front = await createAccount('cp3', 'front', '往返前台', { nursery: A });
  try {
    await boardingOrder(A); // 转回 A 时 A 须已有寄养单
    await boardingOrder(B); // 转到 B 时 B 须已有寄养单
    const oldId = await boardingOrder(A);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, oldId, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, oldId, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
    const mid = (await apiPost(context, `/api/v1/orders/${oldId}/move`, { toNursery: B })).body.order.id;
    const back = await apiPost(context, `/api/v1/orders/${mid}/move`, { toNursery: A });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    const nowId = back.body.order.id;
    expect(new Set([oldId, mid, nowId]).size).toBe(3);
    const page = await context.newPage();
    await page.goto(`/orders/${nowId}`);
    await expect(reprintRow(page, 1).locator('.then-id')).toHaveText(`当时单号 ${oldId}`);
    await expect(recordsCard(page)).toContainText(THEN_ID_NOTE);
    const got = await clickCopy(page, `${oldId}_hx_R1.html`);
    expect(got.name).toBe(`${oldId}_hx_R1.html`);
    const html = got.bytes.toString('utf8');
    expect(html).toContain(`<title>〔寄养〕盆栽交接凭条 · ${oldId}</title>`);
    expect(html).not.toContain(nowId);
    const fp = await browser.newPage();
    await fp.setContent(html);
    await expect(fp.locator('.rc-id')).toHaveText(oldId);
    await expect(fp.locator('.rc-no')).toHaveText(`PZ-${oldId}`);
    await fp.close();
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

/** 直接打开下载页，等结果卡片。 */
async function openCopyPage(page, id, n) {
  await page.goto(`/orders/${encodeURIComponent(id)}/receipt-reprints/${n}`);
  await expect(page.locator('#copy-result')).toBeVisible();
  await expect(page).toHaveTitle(/^〔寄养〕/);
}

test('E-C4（AC5、LF-004、FR-014）：出园结算、作废后：重打不可用，每条重打的下载按钮灰掉并说明原因；下载页与下载留底都下载不到；记录照常列出', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp4', 'front', '结束前台', { nursery: N });
  const boss = await createAccount('cz4', 'supervisor', '结束主管', { nursery: N });
  try {
    const closed = await boardingOrder(N);
    const voided = await boardingOrder(N);
    const b = await loggedIn(browser, boss, DAY);
    for (const id of [closed, voided]) {
      expect((await generateAt(b, id, GEN, DAY)).status).toBe(201);
      expect((await reprintAt(b, id, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
      expect((await reprintAt(b, id, '2027-06-20T15:30:00+08:00', DAY)).status).toBe(201);
    }
    expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: DAY })).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status).toBe(200);
    await b.close();
    const context = await loggedIn(browser, front, DAY);
    const page = await context.newPage();
    for (const [id, code, denied] of [[closed, 'closed', { reason: 'closed', checkOut: DAY }], [voided, 'voided', { reason: 'voided' }]]) {
      await page.goto(`/orders/${id}`);
      await expect(page.getByRole('button', { name: '重打凭条' })).toBeDisabled();
      await expect(recordRows(page)).toHaveCount(3);
      const buttons = recordsCard(page).locator('td.copy-cell button');
      await expect(buttons).toHaveCount(2);
      for (let i = 0; i < 2; i += 1) {
        await expect(buttons.nth(i)).toBeDisabled();
        await expect(buttons.nth(i)).toHaveText('下载');
        await expect(buttons.nth(i)).toHaveAttribute('title', receiptDenyText(denied, { verb: 'download' }));
      }
      await expect(recordsCard(page).locator('a.dl')).toHaveCount(0);
      await expect(page.locator('#download-deny-note')).toHaveText(receiptDenyText(denied, { verb: 'download', prefix: true }));
      await expect(recordsCard(page)).toContainText(endedRecordsNote(code));
      await openCopyPage(page, id, 1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('不能下载凭条');
      await expect(page.locator('#copy-reason')).toHaveText(receiptDenyText(denied, { verb: 'download' }));
      await expect(page.locator('#copy-result')).toContainText(COPY_DENIED_NOTE);
      await expect(page.getByRole('link', { name: '返回寄养单详情' })).toHaveAttribute('href', `/orders/${id}`);
      await expect(page.locator('.rc')).toHaveCount(0);
      await page.goto(`/orders/${id}/receipt`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('不能生成或重打凭条');
      expect((await context.request.get(`/api/v1/orders/${id}/receipt/file`)).status()).toBe(409);
    }
    await context.close();
  } finally {
    await cleanup([], [front, boss]);
  }
});

test('E-C5（AC6、FR-019）：财务、没有所属苗圃的前台与主管、别的苗圃的前台：下载按钮灰掉、原因逐字；下载页同一原因；接口原因与下载留底相同', async ({ browser, nursery }) => {
  const N = nursery();
  const M = nursery();
  const front = await createAccount('cp5', 'front', '本苗圃前台', { nursery: N });
  const fin = await createAccount('cf5', 'finance', '看单财务');
  const frontNo = await createAccount('cp5n', 'front', '无苗圃前台');
  const bossNo = await createAccount('cz5n', 'supervisor', '无苗圃主管');
  const otherFront = await createAccount('cp5o', 'front', '别处前台', { nursery: M });
  try {
    const id = await boardingOrder(N);
    const c = await loggedIn(browser, front, DAY);
    expect((await generateAt(c, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(c, id, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    await c.close();
    const cases = [
      [fin, { reason: 'finance' }],
      [frontNo, { reason: 'no_nursery' }],
      [bossNo, { reason: 'no_nursery' }],
      [otherFront, { reason: 'other_nursery', orderNursery: N, accountNursery: M }],
    ];
    for (const [account, denied] of cases) {
      const context = await loggedIn(browser, account, DAY);
      const page = await context.newPage();
      await page.goto(`/orders/${id}`);
      const button = reprintRow(page, 1).locator('td.copy-cell button');
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute('title', receiptDenyText(denied, { verb: 'download' }));
      await expect(page.locator('#download-deny-note')).toHaveText(receiptDenyText(denied, { verb: 'download', prefix: true }));
      if (account === fin) await expect(page.locator('#action-notes')).toHaveText(FINANCE_NOTE);
      await openCopyPage(page, id, 1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('不能下载凭条');
      await expect(page.locator('#copy-reason')).toHaveText(receiptDenyText(denied, { verb: 'download' }));
      const viaCopy = await downloadCopy(context, id, 1);
      const viaLatest = await apiGet(context, `/api/v1/orders/${id}/receipt/file`);
      expect(viaCopy.json.error.reason).toBe(viaLatest.body.error.reason);
      expect(viaCopy.status).toBe(viaLatest.status);
      await context.close();
    }
  } finally {
    await cleanup([], [front, fin, frontNo, bossNo, otherFront]);
  }
});

test('E-C6（AC8、LF-001、LF-006）：生成 1 次、重打 4 次：共 5 条最近的在前，4 条重打各下载各自那一次，“第 1 次打印”仍可下载；说明为全部保留', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp6', 'front', '五条前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const times = ['2027-06-21T09:00:00+08:00', '2027-06-22T10:01:00+08:00', '2027-06-23T11:02:00+08:00', '2027-06-24T12:03:00+08:00'];
    for (const t of times) expect((await reprintAt(context, id, t)).status).toBe(201);
    await setToday(context, '2027-06-24');
    const { timeZone: tz, copiesSince } = await panel(context, id);
    const page = await context.newPage();
    await page.goto(`/orders/${id}`);
    await expect(page.locator('#receipt-records-count')).toHaveText('共 5 条');
    const who = `${front.name}（${front.login}）`;
    await expect(recordRows(page)).toHaveText([
      ...[4, 3, 2, 1].map((n) => `${handoverText(times[n - 1], tz)}重打 · 第 ${n} 次打印${who}下载 ${id}_hx_R${n}.html`),
      `${handoverText(GEN_ISO, tz)}生成${who}—`,
    ]);
    for (const n of [4, 3, 2, 1]) {
      const got = await clickCopy(page, `${id}_hx_R${n}.html`);
      const html = got.bytes.toString('utf8');
      expect(html.split(reprintMarkText(n)).length - 1, `R${n} 两处标记`).toBe(2);
      for (const k of [1, 2, 3, 4].filter((x) => x !== n)) expect(html).not.toContain(reprintMarkText(k));
    }
    await expect(page.locator('#records-note')).toHaveText(recordsNote(copiesSince));
    await expect(page.locator('body')).not.toContainText('只保留最近 3 条');
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C7（AC9）：上线前的生成与重打照常列出、注明没有留底、没有下载入口；同一张单上线后的重打可以下载；直接打开上线前那条为“这次重打没有留底”', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp7', 'front', '上线前前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    const since = (await panel(context, id)).copiesSince;
    const d = new Date(`${since}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    const day = d.toISOString().slice(0, 10);
    await seedLegacyReceiptRecords(id, [
      { kind: 'generate', at: `${day}T09:00:00+08:00` }, { kind: 'reprint', at: `${day}T10:00:00+08:00` }, { kind: 'reprint', at: `${day}T11:00:00+08:00` },
    ]);
    const page = await context.newPage();
    await clickReprint(page, context, id, '2027-06-21T09:00:00+08:00');
    await page.goto(`/orders/${id}`);
    await expect(recordRows(page)).toHaveCount(4);
    await expect(reprintRow(page, 3).locator('td.copy-cell')).toHaveText(`下载 ${id}_hx_R3.html`);
    for (const n of [1, 2]) {
      const cell = reprintRow(page, n).locator('td.copy-cell');
      await expect(cell).toHaveText(NO_COPY_TEXT);
      await expect(cell.locator('a, button')).toHaveCount(0);
    }
    await expect(page.locator('#records-note')).toContainText(`${copiesSinceText(since)}以前的重打没有留底，不能下载。`);
    await clickCopy(page, `${id}_hx_R3.html`);
    await openCopyPage(page, id, 1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('这次重打没有留底');
    await expect(page.locator('#copy-reason')).toHaveText(copyNotKeptText(1, since));
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C8（AC-103、LF-005）：15 条全部列出，区域内滚动、表头固定；8 条不出现区域内滚动', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp8', 'front', '多条前台', { nursery: N });
  try {
    const many = await boardingOrder(N);
    const eight = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    for (const [id, reprints] of [[many, 14], [eight, 7]]) {
      expect((await generateAt(context, id, '2027-06-20T08:00:00+08:00')).status).toBe(201);
      for (let i = 1; i <= reprints; i += 1) {
        const t = new Date(Date.parse('2027-06-20T08:00:00+08:00') + i * 600_000).toISOString();
        expect((await reprintAt(context, id, t)).status).toBe(201);
      }
    }
    await setToday(context, DAY);
    const page = await context.newPage();
    await page.goto(`/orders/${many}`);
    await expect(recordRows(page)).toHaveCount(15);
    await expect(page.locator('#receipt-records-count')).toHaveText('共 15 条');
    await expect(recordsCard(page).getByRole('button', { name: /显示全部|更多|下一页/ })).toHaveCount(0);
    const wrap = recordsCard(page).locator('.table-wrap');
    await expect(wrap).toHaveClass(/rec-many/);
    expect(await wrap.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    const offset = await wrap.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      return e.querySelector('thead th').getBoundingClientRect().top - e.getBoundingClientRect().top;
    });
    expect(Math.abs(offset), '滚到底后表头仍在区域顶部').toBeLessThanOrEqual(1);
    await page.goto(`/orders/${eight}`);
    await expect(recordRows(page)).toHaveCount(8);
    const wrap8 = recordsCard(page).locator('.table-wrap');
    await expect(wrap8).not.toHaveClass(/rec-many/);
    expect(await wrap8.evaluate((e) => e.scrollHeight <= e.clientHeight)).toBe(true);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C9（AC-105、AC-109、LF-008、LF-009）：没有这次重打时下载页为“没有这条重打记录”，不回显地址原文、没有下载；取不到别的单的记录', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp9', 'front', '无记录前台', { nursery: N });
  try {
    const a = await boardingOrder(N);
    const b = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    for (const id of [a, b]) expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, a, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    for (const m of ['15:01', '15:02', '15:03']) expect((await reprintAt(context, b, `2027-06-20T${m}:00+08:00`, DAY)).status).toBe(201);
    const page = await context.newPage();
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    for (const n of [3, 5]) {
      await openCopyPage(page, a, n);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('没有这条重打记录');
      await expect(page.locator('#copy-reason')).toHaveText(reprintNotFoundText(a, n));
      await expect(page.locator('#copy-result')).not.toContainText(b);
      await expect(page.getByRole('link', { name: '返回寄养单详情' })).toBeVisible();
      await expect(page).toHaveTitle(`〔寄养〕下载凭条留底 · ${a} · 第 ${n} 次重打`);
    }
    await openCopyPage(page, a, encodeURIComponent('请致电客服'));
    await expect(page.locator('#copy-reason')).toHaveText(reprintNotFoundText(a, null));
    await expect(page.locator('body')).not.toContainText('请致电客服');
    await expect(page).toHaveTitle(`〔寄养〕下载凭条留底 · ${a}`);
    expect(downloads).toBe(0);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C10（AC-102 页面部分、R9）：详情页下载时读取出错：同一标签页到下载页显示“没有下载到凭条”；返回详情后记录与次数不变，再下载成功', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp10', 'front', '出错前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, id, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    const before = await panel(context, id);
    const page = await context.newPage();
    let failed = false;
    await page.route(`**/api/v1/orders/${id}/receipt-reprints/1/file`, async (route) => {
      if (failed) return route.continue();
      failed = true;
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: '系统出错了，请稍后再试。' } }) });
    });
    await page.goto(`/orders/${id}`);
    await copyLink(page, `${id}_hx_R1.html`).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt-reprints/1$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('没有下载到凭条');
    await expect(page.locator('#copy-reason')).toHaveText(COPY_READ_FAILED_TEXT);
    await page.getByRole('link', { name: '返回寄养单详情' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${id}$`));
    const after = await panel(context, id);
    expect([after.records.length, after.reprintCount]).toEqual([before.records.length, before.reprintCount]);
    const got = await clickCopy(page, `${id}_hx_R1.html`);
    expect(got.bytes.toString('utf8')).toContain(reprintMarkText(1));
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C11（AC-101 页面部分、FR-002、FR-028）：重打保存出错时凭条页为新的出错说明；重试成功后提示带留底文件名，详情多一条可下载的重打', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp11', 'front', '重试前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    const tz = (await panel(context, id)).timeZone;
    const page = await context.newPage();
    let failed = false;
    await page.route(`**/api/v1/orders/${id}/receipt-reprints`, async (route) => {
      if (failed || route.request().method() !== 'POST') return route.continue();
      failed = true;
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal_error', message: '系统出错了，请稍后再试。' } }) });
    });
    await page.goto(`/orders/${id}`);
    await page.getByRole('button', { name: '重打凭条' }).click();
    await expect(page.locator('#receipt-error')).toHaveText(`凭条没有重打。${REPRINT_FAILED_TEXT}`);
    expect((await panel(context, id)).reprintCount).toBe(0);
    await page.getByRole('button', { name: '重试' }).click();
    await expect(page.getByRole('status').first()).toHaveText(reprintFlash({ generatedAt: GEN_ISO, timeZone: tz, reprintNo: 1 }, `${id}_hx_R1.html`));
    await page.goto(`/orders/${id}`);
    await expect(copyLink(page, `${id}_hx_R1.html`)).toBeVisible();
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});

test('E-C12（AC-107、AC-108、AC-111）：带查询参数 400 不回显原值；成功、被拒、400、401 都带版本头；未登录打开下载页先登录，回来后下载', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp12', 'front', '接口前台', { nursery: N });
  const fin = await createAccount('cf12', 'finance', '接口财务');
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY);
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, id, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    const path = `/api/v1/orders/${id}/receipt-reprints/1/file`;
    const bad = await context.request.get(`${path}?x=VALUE123`);
    expect(bad.status()).toBe(400);
    const badText = await bad.text();
    expect(JSON.parse(badText).error.params).toEqual([{ name: 'x', reason: 'unknown' }]);
    expect(badText).not.toContain('VALUE123');
    const ok = await downloadCopy(context, id, 1);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-disposition']).toContain(`filename="${id}_hx_R1.html"`);
    const f = await loggedIn(browser, fin, DAY);
    const denied = await downloadCopy(f, id, 1);
    await f.close();
    const anon = await browser.newContext({ baseURL: BASE });
    const unauth = await anon.request.get(path);
    for (const [label, status, headers] of [['成功', ok.status, ok.headers], ['被拒', denied.status, denied.headers],
      ['400', bad.status(), bad.headers()], ['401', unauth.status(), unauth.headers()]]) {
      expect(headers['x-receipt-ver'], label).toBe('1');
      expect(status, label).toBe({ 成功: 200, 被拒: 403, 400: 400, 401: 401 }[label]);
    }
    const page = await anon.newPage();
    await page.goto(`/orders/${id}/receipt-reprints/1`);
    await expect(page).toHaveURL(/\/login\?reason=required&next=/);
    await page.getByLabel('账号').fill(front.login);
    await page.getByLabel('密码').fill(front.password);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '登录' }).click()]);
    expect(download.suggestedFilename()).toBe(`${id}_hx_R1.html`);
    await expect(page).toHaveURL(new RegExp(`/orders/${id}/receipt-reprints/1$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('已下载凭条留底');
    await expect(page.getByRole('button', { name: '再下载一次' })).toBeVisible();
    await anon.close();
    await context.close();
  } finally {
    await cleanup([], [front, fin]);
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

/** 打印媒体下：两处标记的位置、黑色实线框、凭条内没有溢出（与 008 E-R3 相同的断言）。 */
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

test('E-C13（AC1 细化、LF-007、8.3）：1 盆、13 盆、长单号的留底断网打开打印：1 页、纸宽 76 毫米、纸长与当次下载留底相同、页边距 5 毫米、标记位置不变', async ({ browser, nursery }) => {
  const N4 = nursery(4);
  const N16 = nursery(16);
  const f4 = await createAccount('cp13a', 'front', '版式前台', { nursery: N4 });
  const f16 = await createAccount('cp13b', 'front', '版式前台长', { nursery: N16 });
  const pots13 = Array.from({ length: 13 }, (_, i) => [String([40, 25, 18, 35.5, 120.5][i % 5]), '1.00']);
  try {
    const cases = [
      { label: '4 位苗圃 1 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: [['40', '1.00']] }), pots: 1, long: false },
      { label: '4 位苗圃 13 盆', account: f4, id: await createSystemOrder(N4, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: false },
      { label: '16 位苗圃 13 盆', account: f16, id: await createSystemOrder(N16, { checkIn: '2027-06-01', pickupDate: '2027-07-20', pots: pots13 }), pots: 13, long: true },
    ];
    for (const c of cases) {
      const context = await loggedIn(browser, c.account, DAY);
      expect((await generateAt(context, c.id, GEN, DAY)).status).toBe(201);
      expect((await reprintAt(context, c.id, '2027-06-21T09:00:00+08:00', DAY)).status).toBe(201);
      const latest = await (await context.request.get(`/api/v1/orders/${c.id}/receipt/file`)).text();
      const copy = await downloadCopy(context, c.id, 1);
      expect(copy.status).toBe(200);
      const html = copy.body.toString('utf8');
      expect(html).toContain('margin: 5mm;');
      const want = receiptPageHeightMm(c.pots, c.long, true);
      const heights = [];
      for (const [kind, text] of [['留底', html], ['下载留底', latest]]) {
        const off = await browser.newContext({ offline: true });
        const fp = await off.newPage();
        await fp.setContent(text);
        if (kind === '留底') {
          const rules = await fp.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules])
            .filter((r) => r.type === CSSRule.PAGE_RULE).map((r) => ({ margin: r.style.margin, size: r.style.size })));
          expect(rules).toContainEqual({ margin: '5mm', size: `76mm ${want}mm` });
          await checkMarkLayout(fp, `${c.label} 留底`);
        }
        heights.push(await printedHeight(fp, `${c.label} ${kind}`));
        await off.close();
      }
      expect(Math.abs(heights[0] - want), `${c.label} 纸长 ${heights[0]}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(heights[0] - heights[1]), `${c.label} 与当次下载留底尺寸相同`).toBeLessThanOrEqual(0.01);
      await context.close();
    }
  } finally {
    await cleanup([], [f4, f16]);
  }
});

test('E-C14（AC4）：本苗圃主管在养、待取、代管、待处置的单子上都能按记录下载', async ({ browser, nursery }) => {
  const N = nursery();
  const boss = await createAccount('cz14', 'supervisor', '各状态主管', { nursery: N });
  try {
    const today = '2027-07-09';
    const boarding = await createSystemOrder(N, { checkIn: '2027-06-01', pickupDate: '2027-07-20' });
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
    const page = await b.newPage();
    for (const [id, code] of [[boarding, 'boarding'], [awaiting, 'awaiting_pickup'], [custody, 'custody'], [pending, 'pending_disposal']]) {
      expect((await apiGet(b, `/api/v1/orders/${id}`)).body.order.status.code).toBe(code);
      expect((await generateAt(b, id, '2027-07-09T10:00:00+08:00', today)).status).toBe(201);
      expect((await reprintAt(b, id, '2027-07-09T10:30:00+08:00', today)).status).toBe(201);
      await page.goto(`/orders/${id}`);
      const got = await clickCopy(page, `${id}_hx_R1.html`);
      expect(got.bytes.toString('utf8'), code).toContain(reprintMarkText(1));
    }
    await b.close();
  } finally {
    await cleanup([], [boss]);
  }
});

test('E-C15（LF-002）：手机竖屏 390 宽：有上线后重打记录的详情页不横向滚动，记录表四列都在卡片内', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('cp15', 'front', '手机前台', { nursery: N });
  try {
    const id = await boardingOrder(N);
    const context = await loggedIn(browser, front, DAY, { viewport: { width: 390, height: 844 } });
    expect((await generateAt(context, id, GEN, DAY)).status).toBe(201);
    expect((await reprintAt(context, id, '2027-06-20T15:00:00+08:00', DAY)).status).toBe(201);
    const page = await context.newPage();
    await page.goto(`/orders/${id}`);
    await expect(copyLink(page, `${id}_hx_R1.html`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const wrap = recordsCard(page).locator('.table-wrap');
    expect(await wrap.evaluate((e) => e.scrollWidth - e.clientWidth), '记录表不用左右滑动').toBeLessThanOrEqual(0);
    const inCard = await recordsCard(page).evaluate((card) => {
      const c = card.getBoundingClientRect();
      const link = card.querySelector('a.dl').getBoundingClientRect();
      return link.left >= c.left && link.right <= c.right;
    });
    expect(inCard, '下载链接在卡片内').toBe(true);
    await context.close();
  } finally {
    await cleanup([], [front]);
  }
});
