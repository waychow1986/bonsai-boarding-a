// 007 计划 4.4～4.6、6.3；008 计划 4.4、4.5、6.3（U-R3～U-R7）：日期时间文字（U-3）、凭条元素树（U-4）、下载文件（U-5）、纸长（U-6）、原因句（U-7）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  handoverText, longDate, receiptDenyText, isLongId, receiptPageHeightMm, receiptPageRule, receiptTree, htmlEl, receiptFileHtml,
  RECEIPT_LAYOUT_MM, reprintMarkText, recordKindText, latestReceiptText, LATEST_HINT, REPRINT_HINT, REPRINT_NOT_GENERATED_TEXT,
  recordsNote, endedRecordsNote, reprintFlash, receiptInfoText, RECEIPT_TOOL_NOTE, DENIED_NOTE, NOT_GENERATED_TEXT, REPRINT_FAILED_TEXT,
  latestReceiptLine,
} from '../src/web/js/receipt-doc.mjs';
import { FINANCE_NOTE } from '../src/web/js/pause-text.mjs';

const CSS = readFileSync(new URL('../src/web/receipt.css', import.meta.url), 'utf8');
const receipt = (over = {}) => ({
  orderId: 'JY27QS0008', receiptNo: 'PZ-JY27QS0008', last4: '0008', generatedAt: '2027-06-20T06:32:59.000Z', timeZone: 'Asia/Shanghai',
  pickupDate: '2027-07-20', potCount: 3, pots: [{ seq: 1, diameterCm: '40' }, { seq: 2, diameterCm: '25' }, { seq: 3, diameterCm: '35.5' }],
  fileName: 'JY27QS0008_hx.html', reprintNo: null, ...over,
});
const text = (html) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

test('U-3 交接时点到分钟、秒舍去、按苗圃时区；跨日', () => {
  assert.equal(handoverText('2027-06-20T06:32:59Z', 'Asia/Shanghai'), '2027年6月20日 14:32');
  assert.equal(handoverText('2027-06-20T16:05:00Z', 'Asia/Shanghai'), '2027年6月21日 00:05');
  assert.equal(handoverText(new Date('2027-06-20T06:32:00Z'), 'UTC'), '2027年6月20日 06:32');
  assert.equal(longDate('2027-07-20'), '2027年7月20日');
  assert.equal(longDate('2027-12-01'), '2027年12月1日');
});

test('U-4 长单号判断：12 个字符以内普通，13 个起为长', () => {
  for (const id of ['QS-7', 'JY27QS0001', 'JY27TVQS0001']) assert.equal(isLongId(id), false, id);
  for (const id of ['JY27TVQS10001', 'JY27T123456789ABCDEF0001']) assert.equal(isLongId(id), true, id);
  assert.match(receiptTree(receipt({ orderId: 'JY27TVQS0001' }), htmlEl).html, /^<article class="rc" /);
  assert.match(receiptTree(receipt({ orderId: 'JY27T123456789ABCDEF0001' }), htmlEl).html, /^<article class="rc rc-long" /);
});

test('U-4 凭条文字逐字与先后', () => {
  const html = receiptTree(receipt(), htmlEl).html;
  assert.equal(text(html),
    '|留存联 · 苗圃留存|PZ-JY27QS0008|盆栽交接凭条|交接时点|2027年6月20日 14:32|寄养单号|JY27QS0008|盆数|3 盆|每盆盆径|'
    + '第 1 盆|40 厘米|第 2 盆|25 厘米|第 3 盆|35.5 厘米|沿此撕开|交接联 · 客户保留|单号后四位|0008|约定取回日|2027年7月20日|'
    + '凭此联取回盆栽，遗失请到前台补打|');
  assert.ok(html.includes('aria-label="留存联"') && html.includes('aria-label="交接联"'));
  for (const cls of ['rc-no', 'rc-title', 'rc-time', 'rc-id', 'rc-count', 'rc-pots', 'rc-tear', 'rc-last4', 'rc-pickup', 'rc-foot']) {
    assert.ok(html.includes(`class="${cls}"`), cls);
  }
});

test('U-4 没有金额、条码、苗圃、客户', () => {
  const html = receiptTree(receipt(), htmlEl).html;
  assert.ok(!html.includes('元'));
  assert.ok(!/<(svg|canvas|img)/.test(html));
  assert.ok(!html.includes('苗圃 ') && !html.includes('QS<') && !html.includes('客户姓名') && !html.includes('电话'));
});

test('U-4 文字转义', () => {
  const html = receiptTree(receipt({ orderId: 'A<b>&"\'1', receiptNo: 'PZ-A<b>' }), htmlEl).html;
  assert.ok(html.includes('A&lt;b&gt;&amp;&quot;&#39;1'));
  assert.ok(!html.includes('<b>'));
});

test('U-5 下载文件：标题、字体栈、纸张规则；不含脚本与外部资源', () => {
  const file = receiptFileHtml(receipt(), CSS);
  assert.ok(file.startsWith('<!doctype html>'));
  assert.ok(file.includes('<title>〔寄养〕盆栽交接凭条 · JY27QS0008</title>'));
  assert.match(file, /\.rc \{\s*font-family: "Source Han Sans SC",/);
  assert.match(file, /@page \{ size: 76mm \d+(\.\d+)?mm; margin: 5mm; \}/);
  assert.ok(file.includes('<body class="rc-file">'));
  for (const bad of ['<script', '<link', 'src=', 'href=', 'url(', '<img']) assert.ok(!file.includes(bad), bad);
});

test('U-6 纸长：1、2 盆相同，3 盆多一行；单调不减；长单号多 longExtra', () => {
  const L = RECEIPT_LAYOUT_MM;
  assert.equal(receiptPageHeightMm(1), receiptPageHeightMm(2));
  assert.equal(receiptPageHeightMm(3) - receiptPageHeightMm(2), L.potRow);
  for (let n = 1; n < 40; n += 1) assert.ok(receiptPageHeightMm(n + 1) >= receiptPageHeightMm(n));
  assert.equal(receiptPageHeightMm(5, true) - receiptPageHeightMm(5, false), L.longExtra);
  assert.equal(receiptPageHeightMm(2), 10 + 65 + 4.5 + 4);
  assert.equal(receiptPageRule(receipt()), '@page { size: 76mm 88mm; margin: 5mm; }');
  assert.equal(receiptPageRule(receipt({ orderId: 'JY27T123456789ABCDEF0001', potCount: 13 })), `@page { size: 76mm ${10 + 65 + 7 * 4.5 + 9 + 4}mm; margin: 5mm; }`);
});

test('U-6 receipt.css 的固定高度与 RECEIPT_LAYOUT_MM 一致', () => {
  const mm = (selector, prop) => {
    const rule = CSS.split('\n').find((l) => l.startsWith(`${selector} {`));
    assert.ok(rule, selector);
    const m = new RegExp(`(?:^|[ ;{])${prop}: ([0-9.]+)mm`).exec(rule);
    assert.ok(m, `${selector} ${prop}`);
    return Number(m[1]);
  };
  const fixed = mm('.rc .rc-head', 'height')
    + mm('.rc .rc-title', 'margin-top') + mm('.rc .rc-title', 'height')
    + 3 * mm('.rc .rc-kv dt', 'height')
    + mm('.rc .rc-pots-h', 'height')
    + mm('.rc .rc-tear', 'height')
    + mm('.rc .rc-give .rc-part', 'height')
    + mm('.rc .rc-give .rc-last4-k, .rc .rc-give .rc-last4', 'height')
    + mm('.rc .rc-kv dt', 'height')
    + mm('.rc .rc-foot', 'margin-top') + mm('.rc .rc-foot', 'height');
  assert.equal(fixed, RECEIPT_LAYOUT_MM.fixed);
  assert.equal(mm('.rc .rc-pots li', 'height'), RECEIPT_LAYOUT_MM.potRow);
  assert.equal(mm('.rc.rc-long .rc-head', 'height') - mm('.rc .rc-head', 'height') + mm('.rc .rc-kv dt', 'height'), RECEIPT_LAYOUT_MM.longExtra);
  assert.match(CSS, /^@page \{ margin: 5mm; \}$/m);
  assert.match(CSS, /width: 66mm;/);
});

test('U-7 原因句逐字；带前缀与不带前缀', () => {
  assert.equal(receiptDenyText({ reason: 'finance' }), '财务账号只能查看，不能生成凭条。');
  assert.equal(receiptDenyText({ reason: 'no_nursery' }), '你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。');
  assert.equal(receiptDenyText({ reason: 'voided' }), '这张单已作废，不能生成凭条。');
  assert.equal(receiptDenyText({ reason: 'closed', checkOut: '2027-06-02' }), '这张单已结束（2027年6月2日出园结算），不能生成凭条。');
  assert.equal(receiptDenyText({ reason: 'other_nursery', orderNursery: 'LS', accountNursery: 'QS' }),
    '这张单在苗圃 LS，你的账号所属苗圃是 QS，只能为本苗圃的寄养单生成凭条。');
  assert.equal(receiptDenyText({ reason: 'voided' }, { prefix: true }), '生成凭条：这张单已作废，不能生成凭条。');
  assert.equal(receiptDenyText(null), '');
  assert.equal(FINANCE_NOTE, '财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条、下载凭条。');
});

// ---------- 008 ----------

const GEN_TEXT = '|留存联 · 苗圃留存|PZ-JY27QS0008|盆栽交接凭条|交接时点|2027年6月20日 14:32|寄养单号|JY27QS0008|盆数|3 盆|每盆盆径|'
  + '第 1 盆|40 厘米|第 2 盆|25 厘米|第 3 盆|35.5 厘米|沿此撕开|交接联 · 客户保留|单号后四位|0008|约定取回日|2027年7月20日|'
  + '凭此联取回盆栽，遗失请到前台补打|';

test('U-R3 原因句三种动词与两种前缀逐字；缺省与现有逐字相同', () => {
  const cases = {
    finance: ['财务账号只能查看，不能', '凭条。'],
    no_nursery: ['你的账号没有登记所属苗圃，不能', '凭条。请联系运维为账号登记所属苗圃。'],
    voided: ['这张单已作废，不能', '凭条。'],
  };
  for (const [reason, [a, b]] of Object.entries(cases)) {
    assert.equal(receiptDenyText({ reason }), `${a}生成${b}`);
    assert.equal(receiptDenyText({ reason }, { verb: 'generate' }), `${a}生成${b}`);
    assert.equal(receiptDenyText({ reason }, { verb: 'reprint' }), `${a}重打${b}`);
    assert.equal(receiptDenyText({ reason }, { verb: 'both' }), `${a}生成或重打${b}`);
    assert.equal(receiptDenyText({ reason }, { prefix: true, verb: 'reprint' }), `重打凭条：${a}重打${b}`);
    assert.equal(receiptDenyText({ reason }, { prefix: true }), `生成凭条：${a}生成${b}`);
    assert.equal(receiptDenyText({ reason }, { prefix: true, verb: 'both' }), `${a}生成或重打${b}`);
  }
  assert.equal(receiptDenyText({ reason: 'closed', checkOut: '2027-06-02' }, { prefix: true, verb: 'reprint' }),
    '重打凭条：这张单已结束（2027年6月2日出园结算），不能重打凭条。');
  assert.equal(receiptDenyText({ reason: 'other_nursery', orderNursery: 'LS', accountNursery: 'QS' }, { verb: 'both' }),
    '这张单在苗圃 LS，你的账号所属苗圃是 QS，只能为本苗圃的寄养单生成或重打凭条。');
  assert.equal(REPRINT_NOT_GENERATED_TEXT, '重打凭条：这张单还没有生成过凭条。第一次给客户凭条请点“生成凭条”。');
});

test('U-R4 重打的凭条：两处“第 N 次打印”，位置在标题后、交接联名称后；不含重打时刻', () => {
  const html = receiptTree(receipt({ reprintNo: 2 }), htmlEl).html;
  assert.equal(text(html), GEN_TEXT
    .replace('|盆栽交接凭条|', '|盆栽交接凭条|第 2 次打印|')
    .replace('|交接联 · 客户保留|', '|交接联 · 客户保留|第 2 次打印|'));
  assert.ok(html.includes('<div class="rc-mark rc-mark-keep"><span>第 2 次打印</span></div>'));
  assert.ok(html.includes('<div class="rc-mark rc-mark-give"><span>第 2 次打印</span></div>'));
  assert.ok(html.indexOf('rc-mark-keep') > html.indexOf('rc-title') && html.indexOf('rc-mark-keep') < html.indexOf('rc-kv'));
  const give = html.slice(html.indexOf('aria-label="交接联"'));
  assert.ok(give.indexOf('rc-part') < give.indexOf('rc-mark-give') && give.indexOf('rc-mark-give') < give.indexOf('rc-last4'));
  assert.equal((html.match(/14:32/g) ?? []).length, 1, '只有交接时点一处时刻');
});

test('U-R4 生成的凭条与现有 U-4 全文逐字相同、没有标记', () => {
  const html = receiptTree(receipt(), htmlEl).html;
  assert.equal(text(html), GEN_TEXT);
  assert.ok(!html.includes('rc-mark'));
  assert.equal(receiptTree(receipt({ reprintNo: undefined }), htmlEl).html, html);
});

test('U-R5 下载文件：重打凭条标题、文件名与生成凭条相同；正文两处标记；纸长多 13.5 毫米', () => {
  const g = receiptFileHtml(receipt(), CSS);
  const r = receiptFileHtml(receipt({ reprintNo: 4 }), CSS);
  assert.ok(r.includes('<title>〔寄养〕盆栽交接凭条 · JY27QS0008</title>'));
  assert.equal((r.match(/第 4 次打印/g) ?? []).length, 2);
  assert.ok(!g.includes('次打印'));
  assert.ok(g.includes('@page { size: 76mm 88mm; margin: 5mm; }'));
  assert.ok(r.includes('@page { size: 76mm 101.5mm; margin: 5mm; }'));
});

test('U-R6 receipt.css 的标记高度与 RECEIPT_LAYOUT_MM.mark 一致；纸长差 13.5', () => {
  const rule = (selector) => {
    const line = CSS.split('\n').find((l) => l.startsWith(`${selector} {`));
    assert.ok(line, selector);
    return line;
  };
  const height = (sel) => Number(/(?:^|[ ;{])height: ([0-9.]+)mm/.exec(rule(sel))[1]);
  const margins = (sel) => {
    const m = /margin: ([0-9.]+)mm 0 ([0-9.]+)mm/.exec(rule(sel));
    assert.ok(m, `${sel} margin`);
    return [Number(m[1]), Number(m[2])];
  };
  const [kt, kb] = margins('.rc .rc-mark');
  const [gt, gb] = margins('.rc .rc-give .rc-mark');
  const keep = kt + height('.rc .rc-mark') + kb;
  const give = gt + height('.rc .rc-mark') + gb;
  assert.equal(keep, 7);
  assert.equal(give, 6.5);
  assert.equal(keep + give, RECEIPT_LAYOUT_MM.mark);
  assert.equal(RECEIPT_LAYOUT_MM.mark, 13.5);
  assert.equal(height('.rc .rc-mark span'), height('.rc .rc-mark'));
  assert.match(rule('.rc .rc-mark span'), /border: 0\.35mm solid #000;/);
  for (const n of [1, 2, 13]) {
    for (const long of [false, true]) assert.equal(receiptPageHeightMm(n, long, true) - receiptPageHeightMm(n, long, false), 13.5);
  }
  assert.equal(receiptPageRule(receipt({ reprintNo: 1, orderId: 'JY27T123456789ABCDEF0001', potCount: 13 })),
    `@page { size: 76mm ${10 + 65 + 7 * 4.5 + 9 + 4 + 13.5}mm; margin: 5mm; }`);
});

test('U-R7 页面文字逐字', () => {
  const tz = 'Asia/Shanghai';
  assert.equal(reprintMarkText(3), '第 3 次打印');
  assert.equal(recordKindText({ kind: 'generate', reprintNo: null }), '生成');
  assert.equal(recordKindText({ kind: 'reprint', reprintNo: 2 }), '重打 · 第 2 次打印');
  assert.equal(latestReceiptText({ kind: 'reprint', reprintNo: 4 }), '重打 · 第 4 次打印');
  assert.equal(latestReceiptText({ kind: 'generate', reprintNo: null }), '生成的凭条，没有“第 N 次打印”标记');
  const line = latestReceiptLine({ kind: 'reprint', reprintNo: 4, handoverAt: '2027-06-20T06:32:10Z' }, 4, tz);
  assert.deepEqual(line, ['最近一次给出的凭条：', '重打 · 第 4 次打印', '，交接时点 2027年6月20日 14:32。这张单累计重打 4 次。']);
  assert.equal(line.join(''), '最近一次给出的凭条：重打 · 第 4 次打印，交接时点 2027年6月20日 14:32。这张单累计重打 4 次。');
  assert.equal(LATEST_HINT, '客户拿来的凭条：没有“第 N 次打印”的是生成的凭条，按交接时点对照；印了“第 N 次打印”的，N 就是第几次重打，可在下表下载那一次的凭条对照。');
  assert.equal(REPRINT_HINT, '客户的凭条丢了或弄脏了，要补一张：请点“重打凭条”（交接时点不变，凭条两联标题下印“第 N 次打印”）。“生成凭条”会生成一张交接时点为现在的新凭条。');
  assert.equal(recordsNote('2027-07-01'), '生成和重打的记录全部保留，最近的在前。每次重打都留一份底，下载到的是那一次给出的凭条原样，不会被后来的重打或生成替换；2027 年 7 月 1 日以前的重打没有留底，不能下载。生成的凭条不另存留底，最近一次给出的凭条请在凭条页“下载留底”。');
  assert.equal(endedRecordsNote('closed'), '这张单已结束，不能再生成或重打凭条，也不能下载以前的凭条；以前的记录照常显示。');
  assert.equal(endedRecordsNote('voided'), '这张单已作废，不能再生成或重打凭条，也不能下载以前的凭条；以前的记录照常显示。');
  const rp = receipt({ reprintNo: 2 });
  assert.equal(reprintFlash(rp, 'JY27QS0008_hx_R2.html'), '已重打凭条（第 2 次打印）。交接时点仍为 2027年6月20日 14:32，已记入这张单的凭条生成记录，并留了一份底（JY27QS0008_hx_R2.html），以后可在记录里再下载这一次的凭条。请打印后交给客户。');
  assert.equal(receiptInfoText(rp), '这是这张单最近一次重打的凭条（第 2 次打印，交接时点 2027年6月20日 14:32）。刷新或重新打开本页不算再次重打；客户还要补一张时，请回详情页点“重打凭条”。');
  assert.equal(receiptInfoText(receipt()), '这是这张单最近一次生成的凭条（交接时点 2027年6月20日 14:32）。刷新或重新打开本页不算再次生成；客户的凭条丢了或弄脏了要补一张时，请回详情页点“重打凭条”。');
  assert.equal(RECEIPT_TOOL_NOTE, '打印与下载都不算再次生成或重打，不另记记录，重打次数不变。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。');
  assert.equal(DENIED_NOTE, '没有生成或重打凭条，也没有生成下载文件，没有留下记录。');
  assert.equal(NOT_GENERATED_TEXT, '请在寄养单详情页点“生成凭条”。还没有生成过凭条的单子不能重打。');
  assert.equal(REPRINT_FAILED_TEXT, '保存重打记录和留底时出错，这次没有记下，也没有留底，重打次数不变，没有凭条可打印或下载。请重试。');
});
