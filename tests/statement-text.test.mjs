// 005 计划 6.1、6.2、4.10、8.2：对账单页与导出共用的文字（AC9、AC-107、FR-071～FR-073、FR-115）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullDate, yearMonth, monthDay, localMinute } from '../src/web/js/format.mjs';
import {
  gapText, paramProblemText, statementSheet, sectionTitle, settleText, lateTag, lateLine, SHEET_HEADER, deniedText,
} from '../src/web/js/statement-text.mjs';

test('日期显示经 Intl.DateTimeFormat：fullDate、yearMonth、monthDay、localMinute', () => {
  assert.equal(fullDate('2027-06-10'), '2027 年 6 月 10 日');
  assert.equal(yearMonth('2027-06'), '2027 年 6 月');
  assert.equal(yearMonth('2026-12'), '2026 年 12 月');
  assert.equal(monthDay('2027-07-02'), '7 月 2 日');
  assert.equal(localMinute(new Date('2027-07-05T02:32:59Z'), 'Asia/Shanghai'), '2027-07-05 10:32');
  assert.equal(localMinute(new Date('2027-07-04T16:00:00Z'), 'Asia/Shanghai'), '2027-07-05 00:00');
});

test('gapText 五种原因逐字', () => {
  assert.equal(gapText({ reason: 'voided', voided: { on: '2027-06-03', byName: '李主管', reason: '客户取消' } }), '2027 年 6 月 3 日 由 李主管 作废，原因：客户取消');
  assert.equal(gapText({ reason: 'other_month', month: '2027-05' }), '结算在 2027 年 5 月');
  assert.equal(gapText({ reason: 'unsettled', status: { code: 'custody', label: '代管' } }), '当前状态：代管');
  assert.equal(gapText({ reason: 'moved', moved: { on: '2027-06-01', currentId: 'JY27LS0031' } }), '2027 年 6 月 1 日 转苗圃，改为 JY27LS0031');
  assert.equal(gapText({ reason: 'unused' }), '这个号没有给过任何单子');
});

test('paramProblemText 逐条（不含原值）', () => {
  const m = { from: '2026-11', to: '2027-07' };
  assert.equal(paramProblemText({ name: 'nursery', reason: 'not_found' }, m), '苗圃不合要求：不是可选的苗圃（条件：苗圃）');
  assert.equal(paramProblemText({ name: 'nursery', reason: 'empty' }, m), '苗圃不合要求：为空（条件：苗圃）');
  assert.equal(paramProblemText({ name: 'nursery', reason: 'duplicated' }, m), '苗圃不合要求：重复出现（条件：苗圃）');
  assert.equal(paramProblemText({ name: 'month', reason: 'invalid_month' }, m), '月份不合要求：须为 YYYY-MM 格式的年月（条件：月份）');
  assert.equal(paramProblemText({ name: 'month', reason: 'before_first' }, m), '月份不合要求：早于系统中最早有结算的月份（可选 2026 年 11 月至 2027 年 7 月）（条件：月份）');
  assert.equal(paramProblemText({ name: 'month', reason: 'after_current' }, m), '月份不合要求：晚于本月（可选 2026 年 11 月至 2027 年 7 月）（条件：月份）');
  assert.equal(paramProblemText({ name: 'month', reason: 'empty' }, m), '月份不合要求：为空（条件：月份）');
  assert.equal(paramProblemText({ name: 'month', reason: 'duplicated' }, m), '月份不合要求：重复出现（条件：月份）');
  assert.equal(paramProblemText({ name: 'foo', reason: 'unknown' }, m), '条件不合要求：有不认识的条件 foo');
});

test('分段标题、结算格、补登', () => {
  assert.equal(sectionTitle({ kind: 'system', year: 2027, firstId: 'JY27QS0001', minId: 'JY27QS0004', maxId: 'JY27QS0012' }), '2027 年系统单号（JY27QS0001 起）· 本月 JY27QS0004 ～ JY27QS0012');
  assert.equal(sectionTitle({ kind: 'legacy' }), '旧单号（不做断号判断）');
  assert.equal(settleText({ kind: 'renewal', settledOn: '2027-02-10' }), '续寄 · 2027 年 2 月 10 日');
  assert.equal(lateTag({ confirmedOn: '2027-02-02' }), '2 月 2 日补登');
  assert.equal(lateLine({ id: 'JY27QS0001', kind: 'checkout', settledOn: '2027-01-31', confirmedOn: '2027-02-02' }), 'JY27QS0001　出园 2027 年 1 月 31 日，2027 年 2 月 2 日确认');
  assert.equal(deniedText({ reason: 'no_nursery' }).title, '看不到任何苗圃的对账单');
});

const statement = {
  nursery: 'QS', month: '2027-06',
  summary: { count: 2, gapCount: 1, total: '97.7' },
  totals: { normal: '69.65', largeExtra: '22.225', surcharge: '0.00', minimumFillDays: 2, minimumFill: '6.30', rounding: '0.025', pauseDays: 1, total: '98.2' },
  sections: [
    { kind: 'system', year: 2027, firstId: 'JY27QS0001', minId: 'JY27QS0001', maxId: 'JY27QS0003', rows: [
      { type: 'order', id: 'JY27QS0001', idSource: 'system', kind: 'checkout', settledOn: '2027-06-10', confirmedOn: '2027-06-10', total: '88.7',
        breakdown: { normal: '66.50', largeExtra: '22.225', surcharge: '0.00', minimumFill: { days: 0, amount: '0.00' }, rounding: '-0.025', pauseDays: 1 },
        group: { id: 'HJ270610QS01', size: 2, total: '98.2' } },
      { type: 'gap', id: 'JY27QS0002', reason: 'voided', voided: { on: '2027-06-03', byName: '李主管', reason: '登记错误' } },
      { type: 'order', id: 'JY27QS0003', idSource: 'system', kind: 'renewal', settledOn: '2027-06-10', confirmedOn: '2027-07-01', total: '9.5',
        breakdown: { normal: '3.15', largeExtra: '0.00', surcharge: '0.00', minimumFill: { days: 2, amount: '6.30' }, rounding: '0.05', pauseDays: 0 },
        group: null },
    ] },
    { kind: 'legacy', rows: [] },
  ],
};

test('statementSheet：文件名、工作表、标题行、17 列表头、逐格值与样式、合计', () => {
  const sh = statementSheet(statement, { exportedAt: '2027-07-05 10:32', exporterName: '王财务' });
  assert.equal(sh.fileName, '对账单_QS_2027-06.xlsx');
  assert.equal(sh.sheetName, '对账单');
  assert.deepEqual(sh.preamble, [['对账单 · QS · 2027-06'], ['导出时间 2027-07-05 10:32 · 导出人 王财务'], []]);
  assert.equal(SHEET_HEADER.length, 17);
  assert.deepEqual(sh.header.slice(0, 5), ['单号', '单号类别', '结算', '结算日期', '确认日期']);
  assert.deepEqual(sh.header.slice(-4), ['一起结账标识', '一起结账组总额', '断号原因', '断号说明']);
  const [seg, r1, gap, r3, seg2, total] = sh.rows;
  assert.deepEqual(seg, { cells: ['2027 年系统单号（JY27QS0001 起）· 本月 JY27QS0001 ～ JY27QS0003'], style: 'bold' });
  assert.deepEqual(r1.cells, ['JY27QS0001', '系统单号', '出园', '2027-06-10', '2027-06-10',
    { v: '66.50', num: true, style: 'amount' }, { v: '22.225', num: true, style: 'amount' }, { v: '0.00', num: true, style: 'amount' },
    { v: '0', num: true, style: 'int' }, { v: '0.00', num: true, style: 'amount' }, { v: '-0.025', num: true, style: 'amount' },
    { v: '1', num: true, style: 'int' }, { v: '88.7', num: true, style: 'jiao' }, 'HJ270610QS01', { v: '98.2', num: true, style: 'jiao' }, null, null]);
  assert.equal(gap.cells[0], 'JY27QS0002');
  assert.equal(gap.cells[1], '系统单号');
  assert.deepEqual(gap.cells[15], { v: '作废', style: 'boldRed' });
  assert.equal(gap.cells[16], '2027 年 6 月 3 日 由 李主管 作废，原因：登记错误');
  assert.equal(gap.cells.length, 17);
  assert.deepEqual(r3.cells.slice(2, 5), ['续寄', '2027-06-10', '2027-07-01']);
  assert.equal(r3.cells[13], null);
  assert.deepEqual(seg2.cells, ['旧单号（不做断号判断）']);
  assert.equal(total.style, 'bold');
  assert.equal(total.cells[0], '合计（2 张；断号行不计入）');
  assert.deepEqual(total.cells[8], { v: '2', num: true, style: 'intBold' });
  assert.deepEqual(total.cells[12], { v: '98.2', num: true, style: 'jiaoBold' });
  const text = JSON.stringify(sh);
  assert.ok(!/customer|客户|电话|@/.test(text), '没有客户姓名或电话的字段');
});

test('statementSheet：没有单子时只有标题、表头与合计 0', () => {
  const empty = {
    nursery: 'QS', month: '2027-07', summary: { count: 0, gapCount: 0, total: '0.0' }, sections: [],
    totals: { normal: '0.00', largeExtra: '0.00', surcharge: '0.00', minimumFillDays: 0, minimumFill: '0.00', rounding: '0.00', pauseDays: 0, total: '0.0' },
  };
  const sh = statementSheet(empty, { exportedAt: '2027-07-05 10:32', exporterName: '甲' });
  assert.equal(sh.rows.length, 1);
  assert.equal(sh.rows[0].cells[0], '合计（0 张；断号行不计入）');
  assert.deepEqual(sh.rows[0].cells[12], { v: '0.0', num: true, style: 'jiaoBold' });
});
