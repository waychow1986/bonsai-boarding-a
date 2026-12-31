// 007 计划 4.4～4.6、6.3：日期时间文字（U-3）、凭条元素树（U-4）、下载文件（U-5）、纸长（U-6）、原因句（U-7）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  handoverText, longDate, receiptDenyText, isLongId, receiptPageHeightMm, receiptPageRule, receiptTree, htmlEl, receiptFileHtml,
  RECEIPT_LAYOUT_MM,
} from '../src/web/js/receipt-doc.mjs';
import { FINANCE_NOTE } from '../src/web/js/pause-text.mjs';

const CSS = readFileSync(new URL('../src/web/receipt.css', import.meta.url), 'utf8');
const receipt = (over = {}) => ({
  orderId: 'JY27QS0008', receiptNo: 'PZ-JY27QS0008', last4: '0008', generatedAt: '2027-06-20T06:32:59.000Z', timeZone: 'Asia/Shanghai',
  pickupDate: '2027-07-20', potCount: 3, pots: [{ seq: 1, diameterCm: '40' }, { seq: 2, diameterCm: '25' }, { seq: 3, diameterCm: '35.5' }],
  fileName: 'JY27QS0008_hx.html', ...over,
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
  assert.equal(FINANCE_NOTE, '财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条。');
});
