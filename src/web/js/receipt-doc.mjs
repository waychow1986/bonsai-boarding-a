// 交接凭条的唯一一份结构与文字（007 计划 4.4～4.6、6.3）：凭条页（传入 dom.h）与服务端下载文件（传入 htmlEl）共用。
// 本模块不依赖浏览器接口；日期时间用标准 Intl.DateTimeFormat('zh-CN')，浏览器与 Node.js 都自带，不引入日期库。

const part = (parts, type) => parts.find((p) => p.type === type).value;

/** 交接时点、生成时刻：苗圃时区的当地时间到分钟，“2027年6月20日 14:32”（秒舍去）。 */
export function handoverText(at, timeZone) {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(at));
  return `${part(parts, 'year')}年${part(parts, 'month')}月${part(parts, 'day')}日 ${part(parts, 'hour')}:${part(parts, 'minute')}`;
}

const LONG_DATE = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });

/** 日历日 2027-07-20 → “2027年7月20日”（约定取回日、已结束原因中的出园日）。 */
export function longDate(date) {
  const parts = LONG_DATE.formatToParts(new Date(`${date}T00:00:00Z`));
  return `${part(parts, 'year')}年${part(parts, 'month')}月${part(parts, 'day')}日`;
}

// ---------- 不能生成的原因（R9） ----------

export const RECEIPT_FINANCE_TEXT = '财务账号只能查看，不能生成凭条。';

/** denied = { reason, checkOut?, orderNursery?, accountNursery? }；prefix 为 true 时加“生成凭条：”（详情页原因区）。 */
export function receiptDenyText(denied, { prefix = false } = {}) {
  if (!denied) return '';
  const text = {
    finance: () => RECEIPT_FINANCE_TEXT,
    no_nursery: () => '你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。',
    voided: () => '这张单已作废，不能生成凭条。',
    closed: () => `这张单已结束（${longDate(denied.checkOut)}出园结算），不能生成凭条。`,
    other_nursery: () => `这张单在苗圃 ${denied.orderNursery}，你的账号所属苗圃是 ${denied.accountNursery}，只能为本苗圃的寄养单生成凭条。`,
  }[denied.reason]?.() ?? '';
  return prefix && text ? `生成凭条：${text}` : text;
}

// ---------- 版面（4.6）：竖向尺寸与 receipt.css 一致，纸长由此算出 ----------

/** 系统单号 12 个字符（4 位苗圃代码）以内为普通排法，更长时用两行排法。 */
export const isLongId = (id) => String(id).length > 12;

/**
 * 与 receipt.css 中固定的毫米高度对应（改一处必须同时改另一处，E-3 与单元测试守护）：
 * fixed = 首行 4 + 标题（上边距 1 + 7）+ 三行取值 3×5 + “每盆盆径” 4.5 + 撕线 8 + 交接联名称 4 + 后四位 8 + 约定取回日 5 + 页脚（上边距 2 + 6.5）
 */
export const RECEIPT_LAYOUT_MM = Object.freeze({ margin: 5, fixed: 65, potRow: 4.5, longExtra: 9, slack: 4 });

/** 纸长（毫米）：上下页边距 + 固定部分 + 盆径行（两列）+ 长单号多出的两行 + 余量。 */
export function receiptPageHeightMm(potCount, long = false) {
  const L = RECEIPT_LAYOUT_MM;
  return 2 * L.margin + L.fixed + Math.ceil(potCount / 2) * L.potRow + (long ? L.longExtra : 0) + L.slack;
}

/** 这张凭条的 @page 规则：纸宽 76 毫米、纸长按盆数算出、页边距 5 毫米。 */
export function receiptPageRule(receipt) {
  return `@page { size: 76mm ${receiptPageHeightMm(receipt.potCount, isLongId(receipt.orderId))}mm; margin: 5mm; }`;
}

// ---------- 凭条元素树（4.5） ----------

export const RECEIPT_TITLE = '盆栽交接凭条';
export const RECEIPT_FOOT = '凭此联取回盆栽，遗失请到前台补打';

/** el(tag, attrs, ...children) 与 dom.h 同签名。 */
export function receiptTree(receipt, el) {
  const long = isLongId(receipt.orderId);
  return el('article', { class: long ? 'rc rc-long' : 'rc', 'aria-label': RECEIPT_TITLE },
    el('section', { class: 'rc-keep', 'aria-label': '留存联' },
      el('div', { class: 'rc-head' }, el('span', { class: 'rc-part' }, '留存联 · 苗圃留存'), el('span', { class: 'rc-no' }, receipt.receiptNo)),
      el('h2', { class: 'rc-title' }, RECEIPT_TITLE),
      el('dl', { class: 'rc-kv' },
        el('dt', {}, '交接时点'), el('dd', { class: 'rc-time' }, handoverText(receipt.generatedAt, receipt.timeZone)),
        el('dt', { class: 'rc-id-k' }, '寄养单号'), el('dd', { class: 'rc-id' }, receipt.orderId),
        el('dt', {}, '盆数'), el('dd', { class: 'rc-count' }, `${receipt.potCount} 盆`)),
      el('div', { class: 'rc-pots-h' }, '每盆盆径'),
      el('ul', { class: 'rc-pots' }, receipt.pots.map((p) => el('li', {},
        el('span', {}, `第 ${p.seq} 盆`), el('span', {}, `${p.diameterCm} 厘米`))))),
    el('div', { class: 'rc-tear' }, '沿此撕开'),
    el('section', { class: 'rc-give', 'aria-label': '交接联' },
      el('div', { class: 'rc-part' }, '交接联 · 客户保留'),
      el('dl', { class: 'rc-kv' },
        el('dt', { class: 'rc-last4-k' }, '单号后四位'), el('dd', { class: 'rc-last4' }, receipt.last4),
        el('dt', {}, '约定取回日'), el('dd', { class: 'rc-pickup' }, longDate(receipt.pickupDate)))),
    el('footer', { class: 'rc-foot' }, RECEIPT_FOOT));
}

// ---------- 下载文件（服务端用） ----------

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** 字符串版建元素：文字与属性值一律转义；标签名、属性名只来自本模块的常量。 */
export function htmlEl(tag, attrs = {}, ...children) {
  const attrText = Object.entries(attrs ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(v)}"`))
    .join('');
  const inner = children.flat(Infinity)
    .filter((c) => c !== undefined && c !== null && c !== false)
    .map((c) => (c instanceof RawHtml ? c.html : escapeHtml(c)))
    .join('');
  return new RawHtml(`<${tag}${attrText}>${inner}</${tag}>`);
}

class RawHtml {
  constructor(html) { this.html = html; }
  toString() { return this.html; }
}

/** 下载文件全文：只含凭条本身，样式内嵌，没有脚本、外部资源与地址。 */
export function receiptFileHtml(receipt, css) {
  return '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n'
    + `<title>${escapeHtml(`〔寄养〕${RECEIPT_TITLE} · ${receipt.orderId}`)}</title>\n`
    + `<style>\n${css}\n${receiptPageRule(receipt)}\n</style>\n</head>\n`
    + `<body class="rc-file">\n${receiptTree(receipt, htmlEl).html}\n</body>\n</html>\n`;
}
