// 009 计划 8.2 单元（U-C1～U-C5）：第几次重打的取值与提示、留底文件名、“下载”版原因句、页面文字、详情 receipt 的记录。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseReprintNo, reprintCopyFileName } from '../src/domain/receipt.mjs';
import {
  reprintNotFoundText, receiptDenyText, copiesSinceText, recordsNote, NO_COPY_TEXT, thenIdText, THEN_ID_NOTE, copyLinkText, copyLinkTitle,
  RECEIPT_COPY_NOTE, copyNotKeptText, copyDownloadedText, copyStatusText, COPY_DENIED_NOTE, COPY_READ_FAILED_TEXT, COPY_NO_ORDER_TEXT,
  COPY_PAGE_TITLE, GENERATE_NO_COPY_TITLE,
} from '../src/web/js/receipt-doc.mjs';
import { receiptPanelView } from '../src/server/views.mjs';

test('U-C1 parseReprintNo 与“没有这条重打记录”的两句', () => {
  for (const [t, n] of [['1', 1], ['12', 12], ['999999999', 999999999]]) assert.equal(parseReprintNo(t), n);
  for (const t of ['0', '-1', '01', '1.0', '1e3', 'abc', '', '1234567890', ' 1', '1 ', '请致电', undefined, null, 3]) {
    assert.equal(parseReprintNo(t), null, String(t));
  }
  assert.equal(reprintNotFoundText('JY27QS0001', 5), '寄养单 JY27QS0001 没有第 5 次重打的记录。');
  const other = reprintNotFoundText('JY27QS0001', null);
  assert.equal(other, '寄养单 JY27QS0001 没有这一次重打的记录（第几次须为正整数）。');
  assert.equal(reprintNotFoundText('JY27QS0001', parseReprintNo('请致电 400')), other, '不含地址中的文字');
});

test('U-C2 留底文件名', () => {
  assert.equal(reprintCopyFileName('JY27QS0019', 1), 'JY27QS0019_hx_R1.html');
  assert.equal(reprintCopyFileName('JY26QS0001', 2), 'JY26QS0001_hx_R2.html');
});

test('U-C3 “下载”版原因句；不给 verb 时与现有逐字相同', () => {
  const cases = [
    [{ reason: 'finance' }, '财务账号只能查看，不能下载凭条。'],
    [{ reason: 'no_nursery' }, '你的账号没有登记所属苗圃，不能下载凭条。请联系运维为账号登记所属苗圃。'],
    [{ reason: 'voided' }, '这张单已作废，不能下载凭条。'],
    [{ reason: 'closed', checkOut: '2027-06-02' }, '这张单已结束（2027年6月2日出园结算），不能下载凭条。'],
    [{ reason: 'other_nursery', orderNursery: 'LS', accountNursery: 'QS' }, '这张单在苗圃 LS，你的账号所属苗圃是 QS，只能为本苗圃的寄养单下载凭条。'],
  ];
  for (const [d, t] of cases) {
    assert.equal(receiptDenyText(d, { verb: 'download' }), t);
    assert.equal(receiptDenyText(d, { verb: 'download', prefix: true }), `下载凭条：${t}`);
    assert.equal(receiptDenyText(d), t.replace('下载凭条', '生成凭条'));
  }
});

test('U-C4 页面文字逐字；源文件中不再有“只保留最近 3 条”', () => {
  assert.equal(copiesSinceText('2027-07-01'), '2027 年 7 月 1 日');
  assert.equal(copiesSinceText('2027-12-31'), '2027 年 12 月 31 日');
  assert.ok(recordsNote('2027-07-01').includes('；2027 年 7 月 1 日以前的重打没有留底，不能下载。'));
  assert.equal(NO_COPY_TEXT, '上线前的重打没有留底');
  assert.equal(GENERATE_NO_COPY_TITLE, '生成的凭条不另存留底');
  assert.equal(thenIdText('JY27QS0019'), '当时单号 JY27QS0019');
  assert.equal(THEN_ID_NOTE, '“当时单号”：重打后转过苗圃、改过单号的，下载到的凭条印的是当时的单号。');
  assert.equal(copyLinkText('JY27QS0019_hx_R1.html'), '下载 JY27QS0019_hx_R1.html');
  assert.equal(copyLinkTitle(2), '下载第 2 次打印的凭条（重打那一刻的原样）');
  assert.equal(RECEIPT_COPY_NOTE, '这里下载的是最近一次给出的凭条。以前某一次重打的凭条，请在详情页“凭条生成记录”里下载那一条。');
  assert.equal(copyNotKeptText(1, '2027-07-01'), '第 1 次重打在 2027 年 7 月 1 日以前（本功能上线前），当时没有留底，不能下载。');
  assert.equal(copyDownloadedText('A_hx_R1.html'), '已下载 A_hx_R1.html。下载不算生成或重打，凭条记录与重打次数不变。');
  assert.equal(copyStatusText('A_hx_R1.html'), '已下载 A_hx_R1.html。');
  assert.equal(COPY_DENIED_NOTE, '没有下载到文件；凭条记录与重打次数不变。');
  assert.equal(COPY_READ_FAILED_TEXT, '读取这一次的留底时出错，请稍后再试。凭条记录与重打次数不变。');
  assert.equal(COPY_NO_ORDER_TEXT, '没有这张寄养单，请检查单号。');
  assert.ok(COPY_PAGE_TITLE.startsWith('〔寄养〕'));
  for (const f of ['../src/web/js/receipt-doc.mjs', '../src/web/js/order.mjs']) {
    assert.ok(!readFileSync(new URL(f, import.meta.url), 'utf8').includes('只保留最近 3 条'), f);
  }
});

test('U-C5 receiptPanelView：copiesSince 原样；idAt、copy、copyFileName；条数不截断', () => {
  const order = { id: 'JY27QS0022', nursery: 'QS', checkIn: '2027-06-01', pickupDate: '2027-07-20', checkOut: null, transferredOn: null, voidedOn: null };
  const at = (i) => new Date(Date.UTC(2027, 5, 20, 1, i));
  const records = [];
  records.push({ seq: 1, kind: 'generate', at: at(0), byLogin: 'a', byName: 'A', reprintNo: null, handoverAt: null, idAt: null, hasCopy: false });
  records.push({ seq: 2, kind: 'reprint', at: at(1), byLogin: 'a', byName: 'A', reprintNo: 1, handoverAt: at(0), idAt: null, hasCopy: false });
  records.push({ seq: 3, kind: 'reprint', at: at(2), byLogin: 'a', byName: 'A', reprintNo: 2, handoverAt: at(0), idAt: 'JY27QS0019', hasCopy: true });
  records.push({ seq: 4, kind: 'generate', at: at(3), byLogin: 'a', byName: 'A', reprintNo: null, handoverAt: null, idAt: 'JY27QS0022', hasCopy: false });
  for (let i = 5; i <= 15; i += 1) {
    records.push({ seq: i, kind: 'reprint', at: at(i), byLogin: 'a', byName: 'A', reprintNo: i - 2, handoverAt: at(3), idAt: 'JY27QS0022', hasCopy: true });
  }
  records.reverse();
  const v = receiptPanelView({ role: 'front', nursery: 'QS' }, order, '2027-06-21', records, 'Asia/Shanghai', 13, '2027-06-01');
  assert.equal(v.copiesSince, '2027-06-01');
  assert.equal(v.records.length, 15);
  const bySeq = (s) => v.records[15 - s];
  assert.deepEqual([bySeq(1).idAt, bySeq(1).copy, bySeq(1).copyFileName], [null, null, null]);
  assert.deepEqual([bySeq(2).idAt, bySeq(2).copy, bySeq(2).copyFileName], [null, 'none', null]);
  assert.deepEqual([bySeq(3).idAt, bySeq(3).copy, bySeq(3).copyFileName], ['JY27QS0019', 'kept', 'JY27QS0019_hx_R2.html']);
  assert.deepEqual([bySeq(4).copy, bySeq(4).copyFileName], [null, null]);
  assert.equal(bySeq(15).copyFileName, 'JY27QS0022_hx_R13.html');
  // 取值与账号无关；能否下载看 canGenerate／deniedReason
  const fin = receiptPanelView({ role: 'finance', nursery: null }, order, '2027-06-21', records, 'Asia/Shanghai', 13, '2027-06-01');
  assert.deepEqual(fin.records, v.records);
  assert.deepEqual([fin.canGenerate, fin.deniedReason], [false, 'finance']);
});
