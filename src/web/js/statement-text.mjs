// 对账单页与导出共用的文字（005 计划 6.1、6.2、4.10）：日期与月份显示、断号说明、条件不合要求的原因、导出文件的各行。
// 本模块不依赖浏览器接口，单元测试直接导入。不回显地址上的条件原值；不含客户姓名与电话（R4）。

import { fullDate, yearMonth, monthDay } from './format.mjs';

/** '2027-01' 加 n 个月。 */
export function addMonthsText(month, n) {
  const [y, m] = month.split('-').map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${String(Math.floor(k / 12)).padStart(4, '0')}-${String((k % 12) + 1).padStart(2, '0')}`;
}

export const PARAM_LABEL = { nursery: '苗圃', month: '月份' };

const SHAPE = { empty: '为空', duplicated: '重复出现' };

/** 400 时每条原因的文字（months：可选范围 { from, to }）。 */
export function paramProblemText(p, months) {
  if (p.reason === 'unknown') return `条件不合要求：有不认识的条件 ${p.name}`;
  const label = PARAM_LABEL[p.name] ?? p.name;
  const cond = `（条件：${label}）`;
  if (SHAPE[p.reason]) return `${label}不合要求：${SHAPE[p.reason]}${cond}`;
  if (p.reason === 'not_found') return `${label}不合要求：不是可选的苗圃${cond}`;
  if (p.reason === 'invalid_month') return `${label}不合要求：须为 YYYY-MM 格式的年月${cond}`;
  const range = months ? `（可选 ${yearMonth(months.from)}至 ${yearMonth(months.to)}）` : '';
  if (p.reason === 'before_first') return `${label}不合要求：早于系统中最早有结算的月份${range}${cond}`;
  if (p.reason === 'after_current') return `${label}不合要求：晚于本月${range}${cond}`;
  return `${label}不合要求${cond}`;
}

/** 不能查看对账单时的卡片（LF-008）：{ title, text }。 */
export function deniedText(error) {
  switch (error?.reason) {
    case 'role':
      return { title: '不能查看对账单', text: '对账单只有财务和苗圃主管可以查看。当前登录的账号看不到任何对账单中的单子与金额。' };
    case 'no_nursery':
      return { title: '看不到任何苗圃的对账单', text: '你的主管账号还没有登记所属苗圃，看不到任何苗圃的对账单。所属苗圃由运维设定，请联系运维。' };
    case 'other_nursery':
      return { title: '只能查看本苗圃的对账单', text: `你是苗圃 ${error.ownNursery} 的主管，只能查看本苗圃的对账单，页面上不显示其他苗圃的单子与金额。` };
    default:
      return { title: '不能查看对账单', text: error?.message ?? '系统出错了，请稍后再试。' };
  }
}

export const GAP_REASON = { voided: '作废', other_month: '在其他月份结算', unsettled: '尚未结算', moved: '转苗圃停用', unused: '号码未使用' };

/** 断号说明（页面与导出同一句）。 */
export function gapText(row) {
  switch (row.reason) {
    case 'voided': return `${fullDate(row.voided.on)} 由 ${row.voided.byName} 作废，原因：${row.voided.reason}`;
    case 'other_month': return `结算在 ${yearMonth(row.month)}`;
    case 'unsettled': return `当前状态：${row.status.label}`;
    case 'moved': return `${fullDate(row.moved.on)} 转苗圃，改为 ${row.moved.currentId}`;
    default: return '这个号没有给过任何单子';
  }
}

/** 分段标题。 */
export function sectionTitle(section) {
  if (section.kind === 'legacy') return '旧单号（不做断号判断）';
  return `${section.year} 年系统单号（${section.firstId} 起）· 本月 ${section.minId} ～ ${section.maxId}`;
}

export const KIND_TEXT = { checkout: '出园', renewal: '续寄' };

/** “出园 · 2027 年 6 月 20 日”。 */
export const settleText = (row) => `${KIND_TEXT[row.kind]} · ${fullDate(row.settledOn)}`;

/** 行内补登标记“7 月 2 日补登”。 */
export const lateTag = (row) => `${monthDay(row.confirmedOn)}补登`;

/** 页面上方补登提示的每一项。 */
export const lateLine = (e) => `${e.id}　${KIND_TEXT[e.kind] ?? '出园'} ${fullDate(e.settledOn)}，${fullDate(e.confirmedOn)}确认`;

export const fillText = (days, amount) => `${days} 天 · ${amount}`;

/** 一起结账格下方“2 张共 88.5 元”。 */
export const groupSizeText = (g) => `${g.size} 张共 ${g.total} 元`;

export const totalLabel = (count) => `合计（${count} 张；断号行不计入）`;

export const exportDoneText = (fileName, s) => `已导出 ${fileName}：${s.summary.count} 张单、${s.summary.gapCount} 行断号、应收合计 ${s.summary.total} 元。文件中没有客户姓名与电话。`;

// ---------- 导出文件（计划 4.10；FR-071） ----------

export const SHEET_HEADER = ['单号', '单号类别', '结算', '结算日期', '确认日期', '普通养护费', '大盆多出来的', '代管和待处置加价',
  '保底补足天数', '保底补足金额', '取整差', '参展暂停扣掉天数', '应收', '一起结账标识', '一起结账组总额', '断号原因', '断号说明'];
export const SHEET_WIDTHS = [16, 10, 8, 12, 12, 12, 12, 16, 12, 12, 10, 16, 10, 16, 14, 14, 40];

const amount = (v, bold = false) => ({ v, num: true, style: bold ? 'amountBold' : 'amount' });
const jiao = (v, bold = false) => ({ v, num: true, style: bold ? 'jiaoBold' : 'jiao' });
const int = (v, bold = false) => ({ v: String(v), num: true, style: bold ? 'intBold' : 'int' });

function orderCells(row) {
  const b = row.breakdown;
  const parts = b
    ? [amount(b.normal), amount(b.largeExtra), amount(b.surcharge), int(b.minimumFill.days), amount(b.minimumFill.amount), amount(b.rounding), int(b.pauseDays)]
    : ['—', '—', '—', '—', '—', '—', '—'];
  return [
    row.id, row.idSource === 'legacy' ? '旧单号' : '系统单号', KIND_TEXT[row.kind], row.settledOn, row.confirmedOn,
    ...parts, jiao(row.total), row.group ? row.group.id : null, row.group ? jiao(row.group.total) : null, null, null,
  ];
}

function gapCells(row) {
  const reason = row.reason === 'voided' ? { v: GAP_REASON.voided, style: 'boldRed' } : GAP_REASON[row.reason];
  return [row.id, '系统单号', null, null, null, null, null, null, null, null, null, null, null, null, null, reason, gapText(row)];
}

/**
 * 一张对账单写成文件的各行（与页面行的先后相同）：{ fileName, sheetName, preamble, header, widths, rows }。
 * rows 的每项为 { cells, style? }；exportedAt 为“YYYY-MM-DD HH:mm”（苗圃所在地时区），exporterName 为当前账号姓名。
 */
export function statementSheet(statement, { exportedAt, exporterName }) {
  const s = statement;
  const rows = [];
  for (const section of s.sections) {
    rows.push({ cells: [sectionTitle(section)], style: 'bold' });
    for (const row of section.rows) rows.push({ cells: row.type === 'gap' ? gapCells(row) : orderCells(row) });
  }
  const t = s.totals;
  rows.push({
    cells: [totalLabel(s.summary.count), null, null, null, null, amount(t.normal, true), amount(t.largeExtra, true), amount(t.surcharge, true),
      int(t.minimumFillDays, true), amount(t.minimumFill, true), amount(t.rounding, true), int(t.pauseDays, true), jiao(t.total, true)],
    style: 'bold',
  });
  return {
    fileName: `对账单_${s.nursery ?? '无'}_${s.month}.xlsx`,
    sheetName: '对账单',
    preamble: [[`对账单 · ${s.nursery ?? '—'} · ${s.month}`], [`导出时间 ${exportedAt} · 导出人 ${exporterName}`], []],
    header: SHEET_HEADER,
    widths: SHEET_WIDTHS,
    rows,
  };
}
