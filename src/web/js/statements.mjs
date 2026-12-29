// 月度对账单（005 计划 6.1；规格 FR-010～FR-066、FR-080～FR-082、LF-002～LF-009）。
// 地址上的查询串原样交给 GET /api/v1/statements，由接口校验与判断权限；页面不改按缺省显示（FR-015）。
// 导出用页面上已取到的同一份数据写文件（AC9）。

import { h, clear, enc, append } from './dom.mjs';
import { get } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { fullDate, yearMonth } from './format.mjs';
import {
  paramProblemText, deniedText, addMonthsText, GAP_REASON, gapText, sectionTitle, settleText, lateTag, lateLine, fillText, groupSizeText, totalLabel,
} from './statement-text.mjs';
import { downloadStatement } from './statement-export.mjs';

const main = document.getElementById('main');
let me = null;
let current = null;

const COLS = 11;
const isZero = (v) => /^-?0(\.0+)?$/.test(v);
const amountCell = (v) => h('td', { class: `num${isZero(v) ? ' zero' : ''}` }, v);

function head() {
  return [
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, '对账单'),
    h('div', { class: 'page-head' }, h('div', {},
      h('h1', {}, '月度对账单'),
      h('span', { class: 'muted' }, '选一个苗圃、一个月份，列出这个月结算的寄养单与应收合计。出园的按出园日归月，续寄的原单按续寄日归月；金额取确认时保存的结算，不重算。'))),
  ];
}

function deniedCard(error, extra = null) {
  const t = deniedText(error);
  const link = error?.reason === 'other_nursery'
    ? h('a', { class: 'btn primary', href: `/statements?nursery=${enc(error.ownNursery)}` }, `查看 ${error.ownNursery} 的对账单`)
    : h('a', { class: 'btn', href: '/orders' }, '回到寄养单列表');
  return h('div', { class: 'card denied' }, h('div', { class: 'empty' },
    h('div', { class: 'icon', 'aria-hidden': 'true' }, '🔒'), h('h1', {}, t.title), h('p', {}, t.text), extra, link));
}

function go(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  history.pushState(null, '', s ? `/statements?${s}` : '/statements');
  render();
}

/** 苗圃、月份选择与导出按钮。selected 为 null 时不预选（条件不合要求时）。 */
function controls(options, selected, { exportable }) {
  const isSupervisor = me.account.role === 'supervisor';
  const placeholder = (text) => h('option', { value: '', disabled: true, selected: true }, text);
  const nursery = h('select', { id: 'st-nursery', class: 'sm', disabled: isSupervisor },
    selected ? null : placeholder('请选择苗圃'),
    options.nurseries.map((n) => h('option', { value: n, selected: selected?.nursery === n }, n)));
  const months = [];
  for (let m = options.months.to; m >= options.months.from; m = addMonthsText(m, -1)) months.push(m);
  const month = h('select', { id: 'st-month', class: 'sm' },
    selected ? null : placeholder('请选择月份'),
    months.map((m) => h('option', { value: m, selected: selected?.month === m }, `${yearMonth(m)}${m === options.months.to ? '（本月）' : ''}`)));
  const change = () => go({ nursery: isSupervisor ? null : nursery.value, month: month.value });
  nursery.addEventListener('change', change);
  month.addEventListener('change', change);
  const button = h('button', { type: 'button', class: 'btn primary', id: 'st-export', disabled: !exportable }, '导出 Excel（.xlsx）');
  const status = h('div', { id: 'st-export-status', class: 'small muted', role: 'status' });
  button.addEventListener('click', () => {
    if (!current) return;
    status.textContent = downloadStatement(current, me);
  });
  return h('div', { class: 'card' }, h('div', { class: 'st-ctl' },
    h('label', { class: 'inl', for: 'st-nursery' }, '苗圃'), nursery,
    isSupervisor ? h('span', { class: 'muted small' }, `只能查看本苗圃（${options.nurseries[0]}）`) : null,
    h('label', { class: 'inl', for: 'st-month' }, '月份'), month,
    h('span', { class: 'grow' }),
    h('div', { class: 'export-cell' }, button, status)));
}

function tiles(s) {
  const tile = (cls, k, v, sub) => h('div', { class: `tile${cls}` }, h('dt', {}, k), h('dd', {}, v, sub ? h('div', { class: 'sub' }, sub) : null));
  const m = s.summary;
  return h('section', { 'aria-label': '对账单概要' }, h('dl', { class: 'sum-tiles' },
    tile(' main', '应收合计（元）', m.total),
    tile('', '结算的单子', `${m.count} 张`, `出园 ${m.checkoutCount}，续寄原单 ${m.renewalCount}`),
    tile(m.gapCount ? ' bad' : '', '断号', `${m.gapCount} 个`, `其中作废 ${m.voidGapCount}`),
    tile('', '一起结账', `${m.groupCount} 组`, `共 ${m.groupOrderCount} 张`),
    tile('', '参展暂停扣掉', `${m.pauseDays} 天`, '只列天数，不列金额')));
}

function groupButton(g, colorOf) {
  return h('button', {
    type: 'button', class: `gtag g${colorOf(g.id)}`, 'aria-pressed': 'false', 'aria-label': `一起结账 ${g.id}`, 'data-group': g.id,
    onclick: () => highlight(g.id),
  }, g.id);
}

function highlight(id) {
  const btns = main.querySelectorAll('button.gtag');
  const on = [...btns].some((b) => b.dataset.group === id && b.getAttribute('aria-pressed') === 'true');
  for (const b of btns) b.setAttribute('aria-pressed', String(!on && b.dataset.group === id));
  for (const tr of main.querySelectorAll('tr[data-group]')) tr.classList.toggle('hl', !on && tr.dataset.group === id);
}

function gapRow(row, nursery) {
  const voided = row.reason === 'voided';
  const detail = row.reason === 'other_month'
    ? ['结算在 ', h('a', { href: `/statements?nursery=${enc(nursery)}&month=${enc(row.month)}` }, yearMonth(row.month))]
    : gapText(row);
  return h('tr', { class: `gap${voided ? ' void' : ''}` },
    h('td', {}, voided ? h('span', { 'aria-hidden': 'true' }, '⚠ ') : null, h('s', {}, row.id)),
    h('td', { colspan: COLS - 1 }, h('span', { class: 'why' }, `断号 · ${GAP_REASON[row.reason]}`), ' · ', detail));
}

function orderRow(row, colorOf) {
  const b = row.breakdown;
  const href = `/orders/${enc(row.id)}/settlement`;
  return h('tr', { 'data-group': row.group?.id ?? null },
    h('td', {}, h('a', { class: 'ono', href }, row.id), row.idSource === 'legacy' ? h('span', { class: 'tag' }, '旧单号') : null,
      row.formerIds.map((f) => h('div', { class: 'sub' }, `原单号 ${f.id}（转苗圃改号）`))),
    h('td', { class: 'settle' }, settleText(row),
      row.kind === 'renewal' && row.renewedTo ? h('div', { class: 'sub' }, `续成 ${row.renewedTo}`) : null,
      row.late ? h('div', { class: 'late' }, lateTag(row)) : null),
    b ? [amountCell(b.normal), amountCell(b.largeExtra), amountCell(b.surcharge),
      h('td', { class: `num${b.minimumFill.days ? '' : ' zero'}` }, fillText(b.minimumFill.days, b.minimumFill.amount)),
      amountCell(b.rounding), h('td', { class: `num${b.pauseDays ? '' : ' zero'}` }, `${b.pauseDays} 天`)]
      : Array.from({ length: 6 }, () => h('td', { class: 'num zero' }, '—')),
    h('td', { class: 'num amt' }, row.total),
    h('td', {}, row.group ? [groupButton(row.group, colorOf), h('div', { class: 'sub' }, groupSizeText(row.group))] : null),
    h('td', {}, h('a', { class: 'small', href }, '结算明细')));
}

function table(s, colorOf) {
  const th = (text, attrs = {}) => h('th', { rowspan: 2, scope: 'col', ...attrs }, text);
  const t = s.totals;
  return h('div', { class: 'stmt-wrap', tabindex: '0', 'aria-label': '对账单表格（可滚动）' }, h('table', { class: 'stmt', 'aria-label': '对账单' },
    h('thead', {},
      h('tr', {}, th('单号'), th('结算'), h('th', { class: 'grp', colspan: 5, scope: 'colgroup' }, '应收拆开（五项相加 = 应收）'),
        th('参展暂停扣掉', { class: 'num' }), th('应收（元）', { class: 'num' }), th('一起结账'), th('结算明细')),
      h('tr', {}, ['普通养护费', '大盆多出来的', '代管和待处置加价', '保底补足', '取整差'].map((x) => h('th', { class: 'num', scope: 'col' }, x)))),
    h('tbody', {}, s.sections.map((sec) => [
      h('tr', { class: 'seg' }, h('th', { colspan: COLS, scope: 'row' }, sectionTitle(sec))),
      sec.rows.map((row) => (row.type === 'gap' ? gapRow(row, s.nursery) : orderRow(row, colorOf))),
    ])),
    h('tfoot', {}, h('tr', {},
      h('td', { colspan: 2 }, totalLabel(s.summary.count)),
      h('td', { class: 'num' }, t.normal), h('td', { class: 'num' }, t.largeExtra), h('td', { class: 'num' }, t.surcharge),
      h('td', { class: 'num' }, fillText(t.minimumFillDays, t.minimumFill)), h('td', { class: 'num' }, t.rounding),
      h('td', { class: 'num' }, `${t.pauseDays} 天`), h('td', { class: 'num amt' }, t.total), h('td', { colspan: 2 })))));
}

function groupsCard(s, colorOf) {
  if (!s.groups.length) return null;
  return h('section', { class: 'card', 'aria-label': '本月一起结账' }, h('h2', {}, `本月一起结账（${s.groups.length} 组）`),
    h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '本月一起结账的组' },
      h('thead', {}, h('tr', {}, h('th', {}, '一起结账标识'), h('th', {}, '出园日'), h('th', {}, '一起结的单子'), h('th', { class: 'num' }, '这一组的总额（元）'))),
      h('tbody', {}, s.groups.map((g) => h('tr', { 'data-group': g.id },
        h('td', {}, groupButton(g, colorOf)),
        h('td', {}, fullDate(g.checkOut)),
        h('td', {}, g.orders.map((o, i) => [i ? '；' : '', h('span', { class: 'ono' }, o.id), ' ', h('span', { class: 'muted' }, o.total)])),
        h('td', { class: 'num amt' }, `${g.orders.map((o) => o.total).join(' + ')} = `, h('b', {}, g.total))))))));
}

function statementView(s) {
  const colorIndex = new Map(s.groups.map((g, i) => [g.id, i % 6]));
  const colorOf = (id) => colorIndex.get(id) ?? 0;
  const nurseryText = s.nursery ?? '—';
  const empty = s.summary.count === 0;
  return [
    h('h2', { class: 'st-title' }, `${nurseryText} · ${yearMonth(s.month)} 对账单`),
    s.isCurrentMonth ? h('div', { class: 'alert info', id: 'st-current-note', role: 'status' },
      `本月还没有结束，对账单截至今天（${fullDate(s.today)}），之后结算的单子还会加进来。`) : null,
    s.lateEntries.length ? h('div', { class: 'alert warn', id: 'st-late', role: 'note' },
      `本月有 ${s.lateEntries.length} 张月底后补登的单子，如果本月已经对过账，请核对这张单：`,
      h('ul', {}, s.lateEntries.map((e) => h('li', {}, lateLine(e))))) : null,
    tiles(s),
    empty
      ? h('div', { class: 'card' }, h('div', { class: 'empty', role: 'status' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🧾'),
        h('h2', {}, `${yearMonth(s.month)}这个苗圃没有结算的单子`), h('p', {}, '应收合计 ', h('b', {}, '0.0'), ' 元'),
        h('p', { class: 'muted small' }, '没有单子时仍可以导出，文件里只有标题、表头与合计 0。')))
      : h('div', { class: 'card' },
        h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'sw-gap' }), '断号行（不计入合计）'),
          h('span', {}, h('i', { class: 'sw-void' }), '作废的号（醒目显示）'),
          h('span', {}, '一起结账：同一标识的几张单是一起结的，点标识可以把这一组标亮'),
          h('span', { class: 'grow' }),
          h('span', {}, '每行应收 = 五项相加；拆开的金额不取整，按实际位数显示')),
        h('p', { class: 'muted small' }, '对账单按单号对账，不显示客户姓名与电话；查看或导出对账单不改变任何单子的结算。一页列出全部单子，表头随滚动固定。'),
        table(s, colorOf)),
    groupsCard(s, colorOf),
    h('p', { class: 'muted small' }, '查看或导出对账单不改变任何单子的结算；点单号或“结算明细”可以打开这张单确认时保存的结算，金额与这里的应收相同。'),
  ];
}

async function render() {
  current = null;
  const res = await get(`/api/v1/statements${location.search}`);
  clear(main);
  const err = res.data?.error;
  if (res.status === 403) {
    if (err?.reason === 'role') { main.append(deniedCard(err)); return; }
    main.append(...head());
    if (err?.reason === 'other_nursery') {
      main.append(h('div', { class: 'card' }, h('div', { class: 'st-ctl' },
        h('span', {}, `苗圃 ${err.ownNursery}（只能查看本苗圃）`), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn primary', id: 'st-export', disabled: true }, '导出 Excel（.xlsx）'))));
    }
    main.append(deniedCard(err));
    return;
  }
  main.append(...head());
  if (res.status === 400 && err?.options) {
    main.append(controls(err.options, null, { exportable: false }),
      h('div', { class: 'alert err', role: 'alert' }, h('b', {}, '对账单条件不合要求'),
        h('ul', {}, err.params.map((p) => h('li', {}, paramProblemText(p, err.options.months)))),
        h('div', { class: 'small' }, '请重新选择苗圃与月份。没有显示任何单子与金额。')));
    return;
  }
  if (!res.ok) {
    main.append(h('div', { class: 'alert err', role: 'alert' }, err?.message ?? '系统出错了，请稍后再试。'));
    return;
  }
  current = res.data;
  document.title = `${current.nursery ?? ''} ${yearMonth(current.month)} 对账单 · 苗圃寄养`;
  append(main, [controls(current.options, current, { exportable: !!current.nursery }), statementView(current)]);
}

window.addEventListener('popstate', render);
loadTopbar('statements').then((m) => { me = m; return render(); });
