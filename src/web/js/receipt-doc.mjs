// 交接凭条的唯一一份结构与文字（007 计划 4.4～4.6、6.3；008 计划 4.4、4.5、6.3）：凭条页（传入 dom.h）与服务端下载文件（传入 htmlEl）共用。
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

// ---------- 不能生成、不能重打的原因（007 R9；008 计划 6.3） ----------

export const RECEIPT_FINANCE_TEXT = '财务账号只能查看，不能生成凭条。';

const VERBS = { generate: '生成', reprint: '重打', both: '生成或重打', download: '下载' };
const PREFIXES = { generate: '生成凭条：', reprint: '重打凭条：', both: '', download: '下载凭条：' };

/**
 * denied = { reason, checkOut?, orderNursery?, accountNursery? }。
 * verb：'generate'（缺省，现有句子逐字不变）、'reprint'、'both'（凭条页“不能生成或重打凭条”）、'download'（009：按记录下载留底）。
 * prefix 为 true 时加“生成凭条：”“重打凭条：”或“下载凭条：”（详情页原因区）；'both' 不加前缀。
 */
export function receiptDenyText(denied, { prefix = false, verb = 'generate' } = {}) {
  if (!denied) return '';
  const v = VERBS[verb];
  const text = {
    finance: () => `财务账号只能查看，不能${v}凭条。`,
    no_nursery: () => `你的账号没有登记所属苗圃，不能${v}凭条。请联系运维为账号登记所属苗圃。`,
    voided: () => `这张单已作废，不能${v}凭条。`,
    closed: () => `这张单已结束（${longDate(denied.checkOut)}出园结算），不能${v}凭条。`,
    other_nursery: () => `这张单在苗圃 ${denied.orderNursery}，你的账号所属苗圃是 ${denied.accountNursery}，只能为本苗圃的寄养单${v}凭条。`,
  }[denied.reason]?.() ?? '';
  return prefix && text ? `${PREFIXES[verb]}${text}` : text;
}

/** 详情页原因区：从没生成过的单子不能重打（AC5）。 */
export const REPRINT_NOT_GENERATED_TEXT = '重打凭条：这张单还没有生成过凭条。第一次给客户凭条请点“生成凭条”。';

// ---------- 重打（008 计划 6.3）：标记、记录类别、最近一次给出的凭条、提示 ----------

/** 凭条两联上的重打标记，也用于凭条页标题旁的标签。 */
export const reprintMarkText = (n) => `第 ${n} 次打印`;

/** 记录表“类别”列：record = { kind, reprintNo }。 */
export const recordKindText = (record) => (record.kind === 'reprint' ? `重打 · ${reprintMarkText(record.reprintNo)}` : '生成');

/** 最近一次给出的凭条是哪一张：latest = { kind, reprintNo }。 */
export const latestReceiptText = (latest) => (latest.kind === 'reprint' ? recordKindText(latest) : '生成的凭条，没有“第 N 次打印”标记');

/** “最近一次给出的凭条”一行，分三段：前缀、加粗的哪一张、交接时点与累计次数。 */
export function latestReceiptLine(latest, reprintCount, timeZone) {
  return ['最近一次给出的凭条：', latestReceiptText(latest), `，交接时点 ${handoverText(latest.handoverAt, timeZone)}。这张单累计重打 ${reprintCount} 次。`];
}

export const LATEST_HINT = '客户拿来的凭条：没有“第 N 次打印”的是生成的凭条，按交接时点对照；印了“第 N 次打印”的，N 就是第几次重打，可在下表下载那一次的凭条对照。';
export const REPRINT_HINT = '客户的凭条丢了或弄脏了，要补一张：请点“重打凭条”（交接时点不变，凭条两联标题下印“第 N 次打印”）。“生成凭条”会生成一张交接时点为现在的新凭条。';

// ---------- 重打留底（009 计划 6.3） ----------

/** 上线日 2027-07-01 → “2027 年 7 月 1 日”（规格 A-1：年、月、日与数字之间有空格，与凭条上的写法不同）。 */
export function copiesSinceText(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  return `${y} 年 ${m} 月 ${d} 日`;
}

/** 记录表下方的说明（FR-012、R6）。 */
export const recordsNote = (since) => '生成和重打的记录全部保留，最近的在前。每次重打都留一份底，下载到的是那一次给出的凭条原样，不会被后来的重打或生成替换；'
  + `${copiesSinceText(since)}以前的重打没有留底，不能下载。生成的凭条不另存留底，最近一次给出的凭条请在凭条页“下载留底”。`;

/** “留底”格：上线前的重打、生成记录的提示、下载链接文字与提示。 */
export const NO_COPY_TEXT = '上线前的重打没有留底';
export const GENERATE_NO_COPY_TITLE = '生成的凭条不另存留底';
export const copyLinkText = (name) => `下载 ${name}`;
export const copyLinkTitle = (n) => `下载${reprintMarkText(n)}的凭条（重打那一刻的原样）`;

/** 类别格下的“当时单号”与表下说明（FR-011）。 */
export const thenIdText = (id) => `当时单号 ${id}`;
export const THEN_ID_NOTE = '“当时单号”：重打后转过苗圃、改过单号的，下载到的凭条印的是当时的单号。';

/** 地址中的第几次重打（009 计划 4.4）：不超过 9 位、不以 0 开头的正整数返回整数，否则 null。 */
export function parseReprintNo(text) {
  return typeof text === 'string' && /^[1-9][0-9]{0,8}$/.test(text) ? Number(text) : null;
}

/** 没有这条重打记录（FR-020 第 1 条、4.4）：n 为解析出的整数；不是正整数时为 null，不回显地址原文。 */
export const reprintNotFoundText = (id, n) => (n === null || n === undefined
  ? `寄养单 ${id} 没有这一次重打的记录（第几次须为正整数）。`
  : `寄养单 ${id} 没有第 ${n} 次重打的记录。`);

/** 上线前的重打没有留底（FR-020 第 2 条）。 */
export const copyNotKeptText = (n, since) => `第 ${n} 次重打在 ${copiesSinceText(since)}以前（本功能上线前），当时没有留底，不能下载。`;

/** 按记录下载页（6.2）的各句。 */
export const COPY_PAGE_TITLE = '〔寄养〕下载凭条留底';
export const copyDownloadedText = (name) => `已下载 ${name}。下载不算生成或重打，凭条记录与重打次数不变。`;
export const copyStatusText = (name) => `已下载 ${name}。`;
export const COPY_DENIED_NOTE = '没有下载到文件；凭条记录与重打次数不变。';
export const COPY_READ_FAILED_TEXT = '读取这一次的留底时出错，请稍后再试。凭条记录与重打次数不变。';
export const COPY_NO_ORDER_TEXT = '没有这张寄养单，请检查单号。';

/** 凭条页“下载留底”说明下的一行（FR-028）。 */
export const RECEIPT_COPY_NOTE = '这里下载的是最近一次给出的凭条。以前某一次重打的凭条，请在详情页“凭条生成记录”里下载那一条。';

/** 已结束、已作废的单子在记录表下方加的一句（009 FR-014）。 */
export const endedRecordsNote = (code) => `这张单已${code === 'voided' ? '作废' : '结束'}，不能再生成或重打凭条，也不能下载以前的凭条；以前的记录照常显示。`;

/** 刚生成、刚重打后凭条页的成功提示。 */
export const generateFlash = (r) => `已生成凭条，交接时点 ${handoverText(r.generatedAt, r.timeZone)}，已记入这张单的凭条生成记录。`;
export const reprintFlash = (r, copyFileName) => `已重打凭条（${reprintMarkText(r.reprintNo)}）。交接时点仍为 ${handoverText(r.generatedAt, r.timeZone)}，已记入这张单的凭条生成记录，并留了一份底（${copyFileName}），以后可在记录里再下载这一次的凭条。请打印后交给客户。`;

/** 再次打开凭条页时的提示（重打的、生成的两种）。 */
export function receiptInfoText(r) {
  const at = handoverText(r.generatedAt, r.timeZone);
  return r.reprintNo
    ? `这是这张单最近一次重打的凭条（${reprintMarkText(r.reprintNo)}，交接时点 ${at}）。刷新或重新打开本页不算再次重打；客户还要补一张时，请回详情页点“重打凭条”。`
    : `这是这张单最近一次生成的凭条（交接时点 ${at}）。刷新或重新打开本页不算再次生成；客户的凭条丢了或弄脏了要补一张时，请回详情页点“重打凭条”。`;
}

export const RECEIPT_TOOL_NOTE = '打印与下载都不算再次生成或重打，不另记记录，重打次数不变。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。';
export const DENIED_NOTE = '没有生成或重打凭条，也没有生成下载文件，没有留下记录。';
export const NOT_GENERATED_TEXT = '请在寄养单详情页点“生成凭条”。还没有生成过凭条的单子不能重打。';
export const REPRINT_FAILED_TEXT = '保存重打记录和留底时出错，这次没有记下，也没有留底，重打次数不变，没有凭条可打印或下载。请重试。';

// ---------- 版面（4.6）：竖向尺寸与 receipt.css 一致，纸长由此算出 ----------

/** 系统单号 12 个字符（4 位苗圃代码）以内为普通排法，更长时用两行排法。 */
export const isLongId = (id) => String(id).length > 12;

/**
 * 与 receipt.css 中固定的毫米高度对应（改一处必须同时改另一处，E-3 与单元测试守护）：
 * fixed = 首行 4 + 标题（上边距 1 + 7）+ 三行取值 3×5 + “每盆盆径” 4.5 + 撕线 8 + 交接联名称 4 + 后四位 8 + 约定取回日 5 + 页脚（上边距 2 + 6.5）
 * mark（008）= 重打标记两处：留存联（上边距 0.5 + 高 5 + 下边距 1.5）+ 交接联（上边距 1 + 高 5 + 下边距 0.5）
 */
export const RECEIPT_LAYOUT_MM = Object.freeze({ margin: 5, fixed: 65, potRow: 4.5, longExtra: 9, slack: 4, mark: 13.5 });

/** 纸长（毫米）：上下页边距 + 固定部分 + 盆径行（两列）+ 长单号多出的两行 + 重打标记两行 + 余量。 */
export function receiptPageHeightMm(potCount, long = false, reprinted = false) {
  const L = RECEIPT_LAYOUT_MM;
  return 2 * L.margin + L.fixed + Math.ceil(potCount / 2) * L.potRow + (long ? L.longExtra : 0) + (reprinted ? L.mark : 0) + L.slack;
}

/** 这张凭条的 @page 规则：纸宽 76 毫米、纸长按盆数（与有没有重打标记）算出、页边距 5 毫米。 */
export function receiptPageRule(receipt) {
  return `@page { size: 76mm ${receiptPageHeightMm(receipt.potCount, isLongId(receipt.orderId), Boolean(receipt.reprintNo))}mm; margin: 5mm; }`;
}

// ---------- 凭条元素树（4.5） ----------

export const RECEIPT_TITLE = '盆栽交接凭条';
export const RECEIPT_FOOT = '凭此联取回盆栽，遗失请到前台补打';

/** el(tag, attrs, ...children) 与 dom.h 同签名。重打的凭条（reprintNo 不为空）在标题后、交接联名称后各加一个标记（008 计划 4.4）。 */
export function receiptTree(receipt, el) {
  const long = isLongId(receipt.orderId);
  const mark = (where) => (receipt.reprintNo ? el('div', { class: `rc-mark rc-mark-${where}` }, el('span', {}, reprintMarkText(receipt.reprintNo))) : null);
  return el('article', { class: long ? 'rc rc-long' : 'rc', 'aria-label': RECEIPT_TITLE },
    el('section', { class: 'rc-keep', 'aria-label': '留存联' },
      el('div', { class: 'rc-head' }, el('span', { class: 'rc-part' }, '留存联 · 苗圃留存'), el('span', { class: 'rc-no' }, receipt.receiptNo)),
      el('h2', { class: 'rc-title' }, RECEIPT_TITLE),
      mark('keep'),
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
      mark('give'),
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
