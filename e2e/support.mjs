// 端到端用例的辅助函数（计划 7.5）：每个用例文件自取测试苗圃与账号，自己造数、自己清理。
// 列表一律带 nursery 条件，断言只核对自己造的数据。

import { randomBytes } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { expect, test as base } from '@playwright/test';

export const BASE = process.env.AIDH_SERVICE_WEB_URL;
const TOKEN = process.env.AIDH_SECRET_TEST_HOOK_TOKEN;
if (!BASE || !TOKEN) throw new Error('需要环境变量 AIDH_SERVICE_WEB_URL 与 AIDH_SECRET_TEST_HOOK_TOKEN');

const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function rand(n) {
  const bytes = randomBytes(n);
  return Array.from(bytes, (b) => ALNUM[b % ALNUM.length]).join('');
}

/** 测试苗圃代码：T 加 len − 1 位随机字符（len 为 4～16，缺省 6；007 计划第 2 节第 5 步）。 */
export const newNursery = (len = 6) => `T${rand(len - 1)}`;

/**
 * 每个用例自取测试苗圃：`nursery()` 生成一个只属于本用例的苗圃代码，用例结束后（不论通过与否）
 * 按生成顺序清理（转苗圃的用例先生成原苗圃，再生成转入苗圃）。用例之间不共用苗圃，任意顺序、并行或单独执行都成立。
 */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  nursery: async ({}, use) => {
    const made = [];
    await use((len = 6) => { const n = newNursery(len); made.push(n); return n; });
    await cleanup(made, []);
  },
});

async function hook(method, path, body) {
  const res = await fetch(new URL(path, BASE), {
    method,
    headers: { 'x-test-token': TOKEN, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

/** 建一个一次性账号；密码只在内存中。nursery（005、007）：前台或主管的所属苗圃（只能是测试苗圃）。 */
export async function createAccount(suffix, role, name, { nursery } = {}) {
  const account = { login: `test-e2e-${rand(6).toLowerCase()}-${suffix}`, name, role, password: rand(20) };
  const r = await hook('POST', '/api/test/accounts', { ...account, ...(nursery ? { nursery } : {}) });
  expect(r.status, '建测试账号').toBeLessThan(300);
  return account;
}

/** 客户资料（004）：customer 为 { name, phone } 时带上，不给时建“没有客户资料”的单子。 */
const customerFields = (customer) => (customer ? { customerName: customer.name, customerPhone: customer.phone } : {});

/** 在测试苗圃中建单。pots 为 [[盆径, 日单价], …]。 */
export async function createOrder(nursery, id, { orderedOn, checkIn, pickupDate, pots = [['25', '4.00']], customer = null }) {
  const r = await hook('POST', '/api/test/orders', {
    id, nursery, orderedOn: orderedOn ?? checkIn, checkIn, pickupDate,
    pots: pots.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice })), ...customerFields(customer),
  });
  expect(r.status, `建测试寄养单 ${id}：${JSON.stringify(r.body)}`).toBe(201);
  return id;
}

/** 在测试苗圃中建一张系统给号的单（不带 id，与运维登记同一给号规则），返回系统给出的单号（002 计划 7.2）。 */
export async function createSystemOrder(nursery, { orderedOn, checkIn, pickupDate, pots = [['25', '4.00']], customer = null }) {
  const r = await hook('POST', '/api/test/orders', {
    nursery, orderedOn: orderedOn ?? checkIn, checkIn, pickupDate,
    pots: pots.map(([diameterCm, dailyPrice]) => ({ diameterCm, dailyPrice })), ...customerFields(customer),
  });
  expect(r.status, `建系统给号的测试寄养单：${JSON.stringify(r.body)}`).toBe(201);
  return r.body.order.id;
}

/** 一次建 count 张 legacy 单（单号 {nursery}-00001 起，004 造数入口）。 */
export async function createOrderBatch(nursery, count, { checkIn, pickupDate, customer = null }) {
  const r = await hook('POST', '/api/test/order-batches', { nursery, count, checkIn, pickupDate, ...customerFields(customer) });
  expect(r.status, `批量建单：${JSON.stringify(r.body)}`).toBe(201);
  return r.body;
}

/** 用补录脚本的同一套逻辑处理一段 CSV 文字（004 造数入口），返回 { exitCode, lines }。 */
export async function backfill(csv) {
  const r = await hook('POST', '/api/test/customer-backfills', { csv });
  expect(r.status, `补录：${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}

/** 按登记脚本的规则建单（requireCustomer: true），返回 { status, body }，不断言。 */
export async function registerOrder(body) {
  return hook('POST', '/api/test/orders', { ...body, requireCustomer: true });
}

/** 一个只属于本用例的 11 位手机号（前 3 位固定，后 8 位随机），后四位另给。 */
export function randomPhone(prefix = '139') {
  const digits = Array.from(randomBytes(8), (b) => String(b % 10)).join('');
  return `${prefix}${digits}`;
}

/** 把测试苗圃某一年已用到的流水设为 last（造“流水已编到 n”）。 */
export async function setSerial(nursery, year, last) {
  const r = await hook('PUT', `/api/test/serials/${nursery}/${year}`, { last });
  expect(r.status, '设流水').toBe(200);
}

/** 清理：按给定顺序清苗圃（转过苗圃时先清原苗圃，再清转入苗圃），再删账号。 */
export async function cleanup(nurseries, accounts) {
  for (const n of nurseries) await hook('DELETE', `/api/test/nurseries/${n}`);
  for (const a of accounts) await hook('DELETE', `/api/test/accounts/${encodeURIComponent(a.login)}`);
}

const headers = (today, authNow) => ({
  'X-Test-Token': TOKEN,
  ...(today ? { 'X-Test-Now': today } : {}),
  ...(authNow ? { 'X-Test-Auth-Now': authNow } : {}),
});

/** 建一个浏览器上下文并登录（经接口），业务日期为 today。 */
export async function loggedIn(browser, account, today, extra = {}) {
  const context = await browser.newContext({ baseURL: BASE, locale: 'zh-CN', viewport: { width: 1366, height: 900 }, ...extra });
  await context.setExtraHTTPHeaders(headers(today));
  const r = await context.request.post('/api/v1/session', { data: { login: account.login, password: account.password } });
  expect(r.status(), '登录').toBe(200);
  return context;
}

/** 只改业务时钟 X-Test-Now，不重新登录（计划 7.2）。 */
export async function setToday(context, today) {
  await context.setExtraHTTPHeaders(headers(today));
}

/** 只给锁定、空闲用例用：设定登录时钟 X-Test-Auth-Now。 */
export async function setAuthNow(context, iso, today = null) {
  await context.setExtraHTTPHeaders(headers(today, iso));
}

/** 以 context 的会话调接口（带当前的测试头）。 */
export async function apiPost(context, path, data = {}) {
  const r = await context.request.post(path, { data });
  return { status: r.status(), body: await r.json().catch(() => null) };
}

export async function apiGet(context, path) {
  const r = await context.request.get(path);
  return { status: r.status(), body: await r.json().catch(() => null) };
}

/** 顶栏仍显示该账号：没有被当作空闲退出。 */
export async function expectSignedIn(page, account) {
  await expect(page.locator('#topbar')).toContainText(`${account.name}（${account.login}）`);
}

/** 列表某一行（按单号）。 */
export function rowOf(page, id) {
  return page.getByRole('table', { name: '寄养单列表' }).getByRole('row').filter({ has: page.getByRole('link', { name: id, exact: true }) });
}

/**
 * 读导出的 .xlsx（004）：解开不压缩的 ZIP，返回 { files: { 部件名: 文字 }, sheetName, rows }，
 * rows 为工作表各行的单元格数组（按列字母放到对应位置，没写的格子为 null）。
 */
export function readXlsx(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocd, '是 ZIP 文件').toBeGreaterThan(0);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const lnl = buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    files[name] = buf.subarray(off + 30 + lnl, off + 30 + lnl + size).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;
  }
  const sheetName = /<sheet name="([^"]*)"/.exec(files['xl/workbook.xml'] ?? '')?.[1] ?? null;
  const unescape = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rows = [];
  for (const [, inner] of (files['xl/worksheets/sheet1.xml'] ?? '').matchAll(/<row [^>]*>(.*?)<\/row>/g)) {
    const row = [];
    for (const [, ref, body] of inner.matchAll(/<c r="([A-Z]+)\d+"[^>]*>(.*?)<\/c>/g)) {
      const col = [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = /<t[^>]*>(.*?)<\/t>/.exec(body);
      const v = /<v>(.*?)<\/v>/.exec(body);
      row[col] = t ? unescape(t[1]) : Number(v[1]);
    }
    rows.push(Array.from({ length: Math.max(row.length, 7) }, (_, i) => (row[i] === undefined ? null : row[i])));
  }
  return { files, sheetName, rows };
}

/**
 * 读导出的 .xlsx 的单元格（005）：返回 { files, sheetName, rows }，rows[i][j] 为 { v, t, s }（v 为文字或数值文字，t 为 'n'／'s'，s 为样式编号），
 * 没写的格子为 null。数值按文件中的原样文字返回，不经浮点。
 */
export function readXlsxCells(buf) {
  const { files, sheetName } = readXlsx(buf);
  const unescape = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rows = [];
  for (const [, r, inner] of (files['xl/worksheets/sheet1.xml'] ?? '').matchAll(/<row r="(\d+)"[^>]*>(.*?)<\/row>/g)) {
    const row = [];
    for (const [, ref, attrs, body] of inner.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(.*?)<\/c>/g)) {
      const col = [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = /<t[^>]*>(.*?)<\/t>/.exec(body);
      const s = /s="(\d+)"/.exec(attrs);
      row[col] = t ? { v: unescape(t[1]), t: 's', s: s ? Number(s[1]) : 0 } : { v: /<v>(.*?)<\/v>/.exec(body)[1], t: 'n', s: s ? Number(s[1]) : 0 };
    }
    rows[Number(r) - 1] = Array.from({ length: 17 }, (_, i) => row[i] ?? null);
  }
  return { files, sheetName, rows: Array.from(rows, (x) => x ?? Array(17).fill(null)) };
}

// ---------- 007 交接凭条 ----------

/** 详情接口中这张单的凭条生成记录条数（009 起为全部记录）。 */
export async function receiptCount(context, id) {
  const r = await apiGet(context, `/api/v1/orders/${encodeURIComponent(id)}`);
  expect(r.status, '读详情').toBe(200);
  return r.body.receipt.records.length;
}

/** 以 instant（如 2027-06-20T14:32:10+08:00）为生成时刻调生成接口；之后把业务时钟恢复为 restore（不给则保持 instant）。 */
export async function generateAt(context, id, instant, restore = null) {
  await setToday(context, instant);
  const r = await apiPost(context, `/api/v1/orders/${encodeURIComponent(id)}/receipts`, {});
  if (restore) await setToday(context, restore);
  return r;
}

/** 008：以 instant 为重打时刻调重打接口；之后把业务时钟恢复为 restore（不给则保持 instant）。 */
export async function reprintAt(context, id, instant, restore = null) {
  await setToday(context, instant);
  const r = await apiPost(context, `/api/v1/orders/${encodeURIComponent(id)}/receipt-reprints`, {});
  if (restore) await setToday(context, restore);
  return r;
}

// ---------- 009 重打留底 ----------

export { copiesSinceText } from '../src/web/js/receipt-doc.mjs';

/**
 * 009 计划 7.6：经只供测试的入口给测试苗圃的单子补“上线前”的生成与重打记录（没有留底）。
 * records = [{ kind: 'generate' | 'reprint', at, handoverAt? }]，时刻须早于上线日（详情 receipt.copiesSince）当天 0 点。
 */
export async function seedLegacyReceiptRecords(id, records) {
  const r = await hook('POST', `/api/test/orders/${encodeURIComponent(id)}/legacy-receipt-records`, { records });
  expect(r.status, `补上线前的凭条记录：${JSON.stringify(r.body)}`).toBe(201);
  return r.body;
}

/** 009：以 context 的会话按记录下载第 n 次重打的留底，返回状态、响应头、正文字节（失败时另有 JSON 错误体）。 */
export async function downloadCopy(context, id, n) {
  const r = await context.request.get(`/api/v1/orders/${encodeURIComponent(id)}/receipt-reprints/${n}/file`);
  const body = await r.body();
  let json = null;
  try { json = JSON.parse(body.toString('utf8')); } catch { json = null; }
  return { status: r.status(), headers: r.headers(), body, json };
}

const PT_TO_MM = 25.4 / 72;

/** PDF 的页数与第一页纸张大小（毫米）。 */
export function pdfPages(buffer) {
  const text = buffer.toString('latin1');
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  const box = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(text);
  const [x0, y0, x1, y1] = box.slice(1).map(Number);
  return { pages, widthPt: x1 - x0, heightPt: y1 - y0, widthMm: (x1 - x0) * PT_TO_MM, heightMm: (y1 - y0) * PT_TO_MM };
}

/**
 * 读出 PDF 中以 rgb 颜色填充的矩形，换算成以纸面左上角为原点的毫米坐标（007 计划 7.5）。
 * 只用 Node.js 自带 zlib：解开各内容流，按 q/Q 保存与恢复、cm 累乘变换，找出填充色为 rgb 之后的 re 矩形。
 */
export function pdfFillBoxesMm(buffer, rgb) {
  const text = buffer.toString('latin1');
  const { heightPt } = pdfPages(buffer);
  const boxes = [];
  const mul = (m, n) => [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
  ];
  const at = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
  const same = (a) => a && a.length === 3 && a.every((v, i) => Math.abs(v - rgb[i]) < 0.003);
  const re = /stream\r?\n/g;
  let found;
  while ((found = re.exec(text))) {
    const start = found.index + found[0].length;
    const end = text.indexOf('endstream', start);
    let content;
    try { content = inflateSync(buffer.subarray(start, end)).toString('latin1'); } catch { continue; }
    let ctm = [1, 0, 0, 1, 0, 0];
    let fill = null;
    const stack = [];
    let operands = [];
    let rect = null;
    for (const token of content.split(/\s+/).filter(Boolean)) {
      if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(token)) { operands.push(Number(token)); continue; }
      switch (token) {
        case 'q': stack.push({ ctm, fill }); break;
        case 'Q': ({ ctm, fill } = stack.pop() ?? { ctm, fill }); break;
        case 'cm': ctm = mul(operands.slice(-6), ctm); break;
        case 'rg': fill = operands.slice(-3); break;
        case 're': rect = { args: operands.slice(-4), ctm, fill }; break;
        case 'f': case 'f*': case 'F':
          if (rect && same(rect.fill)) {
            const [x, y, w, h] = rect.args;
            const pts = [at(rect.ctm, x, y), at(rect.ctm, x + w, y + h)];
            const xs = pts.map((p) => p[0] * PT_TO_MM);
            const ys = pts.map((p) => (heightPt - p[1]) * PT_TO_MM);
            boxes.push({ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), width: Math.abs(xs[1] - xs[0]) });
          }
          rect = null;
          break;
        default: if (token !== 'W' && token !== 'W*') rect = null; // 剪裁路径（re W* n）等不是填充
      }
      operands = [];
    }
  }
  return boxes;
}
