// 结算明细（FR-065、FR-019；LF-010、LF-011、002 LF-012）：逐盆明细、合计、养护日、加价日与参展暂停、可展开的每日明细。
// 出园预览、续寄预览、结算页共用。老结算与没有暂停日的结算不带 pauseDays、pots[].pause，按 0 处理（计划 5.4）。

import { h, parts } from './dom.mjs';
import { weekday } from './format.mjs';
import { settlementNoteParts, shortVer } from './rules-text.mjs';

const RANGE_TAG = {
  normal: ['tag', '普通'],
  custody_surcharge: ['tag sur', '代管加价 ×2'],
  disposal_surcharge: ['tag dc', '待处置加价 ×2'],
  minimum_fill: ['tag fill', '整单不足 3 个养护日，按 3 个计，补足的天不加价'],
  pause: ['tag pause', '参展暂停 · 不计费'],
};
const DAILY_TAG = {
  normal: null,
  custody_surcharge: ['tag sur', '代管加价'],
  disposal_surcharge: ['tag dc', '待处置加价'],
  minimum_fill: ['tag fill', '保底'],
  pause: ['tag pause', '参展暂停 · 不计费'],
};
const ROW_CLASS = { normal: '', custody_surcharge: 'sur', disposal_surcharge: 'sur', minimum_fill: 'fill', pause: 'pause' };

const daysTimes = (part) => (part.days > 0 ? `${part.days} 天 × ${part.unitPrice}` : '—');

function potTable(s) {
  return h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '逐盆明细' },
    h('thead', {}, h('tr', {},
      h('th', {}, '盆'), h('th', { class: 'num' }, '盆径'), h('th', { class: 'num' }, '日单价（元）'), h('th', {}, '倍率'),
      h('th', { class: 'num' }, '普通养护日'), h('th', { class: 'num' }, '加价养护日（×2）'), h('th', { class: 'num' }, '保底补足'),
      h('th', { class: 'num' }, '参展暂停（不计费）'), h('th', { class: 'num' }, '金额（元，不取整）'))),
    h('tbody', {}, s.pots.map((p) => {
      const surcharge = { days: p.custodySurcharge.days + p.disposalSurcharge.days, unitPrice: p.custodySurcharge.unitPrice };
      return h('tr', {},
        h('td', {}, `第 ${p.seq} 盆`),
        h('td', { class: 'num' }, `${p.diameterCm} 厘米`),
        h('td', { class: 'num' }, p.dailyPrice),
        h('td', {}, p.isLarge ? '×1.5（大盆）' : '×1'),
        h('td', { class: 'num' }, daysTimes(p.normal)),
        h('td', { class: 'num' }, daysTimes(surcharge)),
        h('td', { class: 'num' }, daysTimes(p.minimumFill)),
        h('td', { class: 'num' }, p.pause?.days ? `${p.pause.days} 天` : '—'),
        h('td', { class: 'num' }, h('b', {}, p.amount)));
    })),
    h('tfoot', {}, h('tr', {}, h('td', { colspan: '8' }, '逐盆金额相加'), h('td', { class: 'num' }, s.potsSum)))));
}

export function summaryText(s) {
  const fill = s.minimumFillDays > 0 ? `，保底补足 ${s.minimumFillDays} 个` : '';
  const pauseDays = s.pauseDays ?? 0;
  if (pauseDays > 0) {
    return `${s.checkIn} 进园当天不计，${s.checkOut} 出园当天计，共 ${s.careDays + pauseDays} 天；其中参展暂停 ${pauseDays} 天不计，养护日 ${s.careDays} 个${fill}，其中加价 ${s.surchargeDays} 天；逐盆相加 ${s.potsSum} 元，只取整一次，四舍五入到角`;
  }
  return `养护日 ${s.careDays} 个（${s.checkIn} 进园当天不计，${s.checkOut} 出园当天计）${fill}，其中加价 ${s.surchargeDays} 天；逐盆相加 ${s.potsSum} 元，四舍五入到角`;
}

function totalLine(s, preview) {
  return h('div', { class: 'total' },
    h('span', { class: 'muted' }, summaryText(s)),
    h('span', { class: 'amt-label' }, preview ? '预计合计 ' : '合计 ', h('span', { class: 'amt' }, s.total), ' 元',
      s.rules ? [' ', parts([shortVer(s.rules)])] : null));
}

/**
 * 结算明细顶部的口径说明条（003 规格 FR-013；区域“口径版本”）：左侧版本标签，右侧两句说明。
 * basis：'checkOut'（出园日）或 'renewOn'（续寄日）。
 */
export function rulesNote(s, basis = 'checkOut') {
  const r = s.rules;
  const note = settlementNoteParts(s, basis);
  return h('section', { class: `rules-note v${r.version}`, role: 'region', 'aria-label': '口径版本' },
    h('div', {}, parts([{ ver: r.version, text: r.name }])),
    h('div', {}, h('p', {}, parts(note.first)), h('p', { class: 'small muted' }, parts(note.second))));
}

function rangeLabel(r) {
  if (r.type === 'minimum_fill') return '保底补足';
  return r.from === r.to ? r.from : `${r.from} 至 ${r.to}`;
}

function rangesTable(s) {
  return h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '养护日、加价日与参展暂停' },
    h('thead', {}, h('tr', {}, h('th', {}, '日期'), h('th', { class: 'num' }, '天数'), h('th', {}, '计费'))),
    h('tbody', {}, s.ranges.length === 0
      ? h('tr', {}, h('td', { colspan: '3', class: 'muted' }, '没有养护日。'))
      : s.ranges.map((r) => h('tr', { class: ROW_CLASS[r.type] },
        h('td', {}, rangeLabel(r)), h('td', { class: 'num' }, `${r.days} 天`),
        h('td', {}, h('span', { class: RANGE_TAG[r.type][0] }, RANGE_TAG[r.type][1])))))));
}

let dailySeq = 0;
function dailyBlock(s) {
  dailySeq += 1;
  const id = `daily-${dailySeq}`;
  const table = h('div', { class: 'table-wrap', id, hidden: true }, h('table', { 'aria-label': '每日明细' },
    h('thead', {}, h('tr', {}, h('th', {}, '日期'), h('th', {}, '类型'), s.pots.map((p) => h('th', { class: 'num' }, `第 ${p.seq} 盆（元）`)))),
    h('tbody', {}, s.daily.map((d) => {
      const tag = DAILY_TAG[d.type];
      return h('tr', { class: ROW_CLASS[d.type] },
        h('td', {}, d.date ? `${d.date} ${weekday(d.date)}` : `保底补足第 ${d.fillIndex} 天`),
        h('td', {}, tag ? h('span', { class: tag[0] }, tag[1]) : ''),
        d.amounts.map((a) => h('td', { class: 'num' }, a)));
    }))));
  const label = `展开每日明细（${s.daily.length} 行）`;
  const button = h('button', {
    type: 'button', class: 'btn', 'aria-expanded': 'false', 'aria-controls': id,
    onclick() {
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!open));
      table.hidden = open;
    },
  }, label);
  return [h('p', { class: 'legend' }, button), table];
}

/**
 * 返回口径说明条与两张卡片：逐盆明细与合计；养护日与加价日（含每日明细）。
 * basis 见 rulesNote；rulesNote 为 false 时不带说明条（续寄页把说明条放在折叠明细之外）。
 */
export function settlementCards(s, { preview = false, basis = 'checkOut', rulesNote: withNote = true } = {}) {
  return [
    withNote && s.rules ? rulesNote(s, basis) : null,
    h('section', { class: 'card', 'aria-label': '逐盆明细与合计' }, h('h2', {}, '逐盆明细'), potTable(s), totalLine(s, preview)),
    h('section', { class: 'card', 'aria-label': '养护日、加价日与参展暂停' }, h('h2', {}, '养护日、加价日与参展暂停'), rangesTable(s), dailyBlock(s),
      h('p', { class: 'muted small' }, '加价日：处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。节假日照常计费。参展暂停的日子（开始日、回园日都算）不计养护日，既不计费也不加价。')),
  ];
}
