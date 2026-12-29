// 寄养单列表（FR-020～FR-026、FR-047、FR-061；LF-001～LF-005；004：FR-020～FR-024、FR-030～FR-037、FR-040～FR-049、LF-001～LF-008）。
// 地址栏的查询串原样交给列表接口。004 起页内切换（history.pushState）：点状态标签、翻页、查找、改排序或每页条数时只重画列表区域，
// 标题行与导出状态块不动，进行中的导出不受影响（R3、D-3）。

import { h, clear, enc, parts } from './dom.mjs';
import { statusRulesParts } from './rules-text.mjs';
import { get } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { badge, progressNodes } from './progress.mjs';
import { dash, monthDay } from './format.mjs';
import { activePauseLabel } from './pause-text.mjs';
import {
  SORT_OPTIONS, DEFAULT_SORT, PAGE_SIZES, DEFAULT_PAGE_SIZE, PHONE_PROBLEM, paramProblemText, phoneMatchRange, conditionSummary,
} from './list-text.mjs';
import { rememberListSearch } from './list-memory.mjs';
import { createExporter } from './export-run.mjs';

const TABS = [
  ['all', '全部'], ['boarding', '在养'], ['awaiting_pickup', '待取'], ['custody', '代管'], ['pending_disposal', '待处置'], ['closed', '已结束'],
  ['voided', '已作废'],
];
const STATUS_LABEL = Object.fromEntries(TABS);
const HOT = new Set(['custody', 'pending_disposal']);
const EXPORT_KEYS = ['status', 'nursery', 'id', 'phone', 'sort'];
const DEFAULTS = { sort: DEFAULT_SORT, pageSize: DEFAULT_PAGE_SIZE, page: '1' };
const main = document.getElementById('main');

let current = new URLSearchParams(location.search);
let listCtrl = null;
let listState = { ok: false, total: 0 };
let isSupervisor = false;
let isFinance = false;
let exportButton;
let exportHelp;
let exporter;
let card;
/** 最近一次成功取到的苗圃清单：条件不合要求时接口不返回苗圃清单，查询条件一行仍用它画苗圃框。 */
let knownNurseries = [];

/** 改条件：值为空或等于缺省值时从地址中去掉；改了状态、苗圃、单号、电话、每页条数、排序中的任一项时回到第 1 页（FR-034）。 */
function hrefWith(changes) {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === undefined || v === '' || DEFAULTS[k] === String(v)) p.delete(k);
    else p.set(k, v);
  }
  if (Object.keys(changes).some((k) => k !== 'page')) p.delete('page');
  const s = p.toString();
  return s ? `/orders?${s}` : '/orders';
}

function navigate(href) {
  if (href === location.pathname + location.search) return;
  history.pushState(null, '', href);
  load().then(() => {
    // 页内切换后像翻到新页一样回到列表顶部（只在列表顶部已滚出视口时）
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
  });
}

/**
 * 站内列表链接：左键单击时页内切换；其余（新标签页打开等）照常按 href。
 * changes 不为 null 时，点击那一刻按当前地址重新算出目标（上一次切换的结果还没画出来时点击，也不丢刚选的条件）。
 */
function navLink(attrs, changes, ...children) {
  return h('a', {
    ...attrs,
    href: changes ? hrefWith(changes) : attrs.href,
    'data-nav': '',
    onclick(event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(changes ? hrefWith(changes) : attrs.href);
    },
  }, ...children);
}

function tabs(counts) {
  const active = current.get('status') ?? 'all';
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': '状态筛选' },
    TABS.map(([code, label]) => navLink({
      role: 'tab',
      class: [code === active ? 'on' : '', HOT.has(code) ? 'hot' : ''].join(' ').trim(),
      'aria-selected': code === active ? 'true' : 'false',
    }, { status: code === 'all' ? null : code }, label, counts ? [' ', h('span', { class: 'cnt' }, counts[code])] : null)));
}

/** 重画前读出查询条件一行里还没提交的输入（用户在上一次切换还没画完时已经开始输入），重画后原样放回。 */
function unsubmittedInputs() {
  const out = {};
  for (const el of card?.querySelectorAll('form.toolbar input[data-initial]') ?? []) {
    if (el.value !== el.dataset.initial) out[el.name] = el.value;
  }
  return out;
}

function toolbar(nurseries, problems = [], carry = {}) {
  const selected = current.get('nursery') ?? '';
  // 地址上的苗圃始终在框里并选中（即使不在清单里），改正其他条件再查时不会把苗圃条件悄悄去掉
  const options = selected && !nurseries.includes(selected) ? [...nurseries, selected] : nurseries;
  const phoneBad = problems.some((p) => p.name === 'phone');
  const select = h('select', { name: 'nursery', 'aria-label': '苗圃', title: '苗圃' },
    h('option', { value: '' }, '全部苗圃'),
    options.map((n) => h('option', { value: n, selected: n === selected }, n)));
  const input = h('input', {
    type: 'text', name: 'id', 'aria-label': '寄养单号', placeholder: '按完整寄养单号查找（原单号也能查到）', value: carry.id ?? current.get('id') ?? '',
    'data-initial': current.get('id') ?? '',
  });
  const phone = h('input', {
    type: 'text', name: 'phone', inputmode: 'numeric', autocomplete: 'off', maxlength: 20, 'aria-label': '客户电话',
    placeholder: '客户电话：11 位手机号或后四位', value: carry.phone ?? current.get('phone') ?? '', 'data-initial': current.get('phone') ?? '',
    class: phoneBad ? 'bad' : null, 'aria-invalid': phoneBad ? 'true' : null, 'aria-describedby': phoneBad ? 'phone-error' : null,
  });
  const anyCondition = ['status', 'nursery', 'id', 'phone'].some((k) => current.get(k));
  const form = h('form', {
    class: 'toolbar', role: 'search',
    onsubmit(event) {
      event.preventDefault();
      navigate(hrefWith({ nursery: select.value, id: input.value.trim(), phone: phone.value.trim() }));
    },
  }, select, input,
  h('span', { class: 'phone-field' }, phone, phoneBad ? h('span', { class: 'ferr', id: 'phone-error' }, PHONE_PROBLEM) : null),
  h('button', { class: 'btn', type: 'submit' }, '查找'),
  anyCondition ? navLink({ class: 'small' }, { status: null, id: null, nursery: null, phone: null }, '清除条件') : null);
  select.addEventListener('change', () => form.requestSubmit());
  return form;
}

function listControls(data) {
  const sort = h('select', { name: 'sort', 'aria-label': '排序', onchange: () => navigate(hrefWith({ sort: sort.value })) },
    SORT_OPTIONS.map(([k, label]) => h('option', { value: k, selected: k === (current.get('sort') ?? DEFAULT_SORT) }, label)));
  const size = h('select', { name: 'pageSize', 'aria-label': '每页条数', onchange: () => navigate(hrefWith({ pageSize: size.value })) },
    PAGE_SIZES.map((n) => h('option', { value: n, selected: Number(n) === data.pageSize }, n)));
  return h('span', { class: 'list-ctrls' },
    h('label', { class: 'inl' }, '排序 ', sort),
    h('label', { class: 'inl' }, '每页 ', size, ' 条'));
}

function conditionTags() {
  const tags = [];
  const status = current.get('status');
  if (status && status !== 'all') tags.push(`状态：${STATUS_LABEL[status] ?? status}`);
  if (current.get('nursery')) tags.push(`苗圃：${current.get('nursery')}`);
  if (current.get('id')) tags.push(`单号：${current.get('id')}`);
  const phone = (current.get('phone') ?? '').trim();
  if (phone) tags.push(phone.length === 4 ? `电话后四位：${phone}` : `客户电话：${phone}`);
  return tags;
}

function resultLine(data) {
  const tags = conditionTags();
  return h('div', { class: 'result-line' },
    h('span', {}, '共 ', h('b', {}, data.total), ' 张', data.total ? ` · 第 ${data.from}–${data.to} 张` : ''),
    h('span', { class: 'conds' }, tags.length
      ? ['查找条件：', tags.map((t) => h('span', { class: 'tag' }, t))]
      : h('span', { class: 'muted' }, '没有查找条件')),
    h('span', { class: 'grow' }),
    listControls(data));
}

function lastNotice(row) {
  if (!row.noticeCount) return h('span', { class: 'muted' }, '未记录');
  return `${row.lastNoticeDate}（共 ${row.noticeCount} 次）`;
}

/** 客户电话：11 位连写（R5），按电话查时标出命中部分（FR-024）；没有资料为“—”（R1）。 */
function phoneCell(phone) {
  if (!phone) return h('span', { class: 'cust-none' }, '—');
  const range = phoneMatchRange(current.get('phone'), phone);
  if (!range) return h('span', { class: 'ono' }, phone);
  return h('span', { class: 'ono' }, phone.slice(0, range[0]), h('mark', {}, phone.slice(range[0], range[1])), phone.slice(range[1]));
}

function table(items) {
  return h('div', { class: 'table-wrap' }, h('table', { class: 'list', 'aria-label': '寄养单列表' },
    h('thead', {}, h('tr', {},
      ['寄养单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '出园日'].map((t) => h('th', {}, t)),
      h('th', { class: 'num' }, '盆数'),
      ['状态', '进度', '最近通知'].map((t) => h('th', {}, t)),
      h('th', {}, h('span', { class: 'sr-only' }, '操作')))),
    h('tbody', {}, items.map((row) => h('tr', { class: row.status.code === 'voided' ? 'void' : null },
      h('td', { class: 'wrap' }, h('a', { class: 'ono', href: `/orders/${enc(row.id)}` }, row.id), idNotes(row)),
      h('td', {}, row.customerName ?? h('span', { class: 'cust-none' }, '—')),
      h('td', {}, phoneCell(row.customerPhone)),
      h('td', {}, row.nursery),
      h('td', {}, row.checkIn),
      h('td', {}, row.pickupDate),
      h('td', {}, dash(row.checkOut)),
      h('td', { class: 'num' }, row.potCount),
      h('td', {}, badge(row.status)),
      h('td', { class: 'small wrap' }, progressNodes(row.status)),
      h('td', { class: 'small' }, lastNotice(row)),
      h('td', {}, h('a', { href: `/orders/${enc(row.id)}`, 'aria-label': `查看 ${row.id}` }, '查看')))))));
}

/** 单号下方：旧单号、续自、参展中、按原单号找到（LF-003～LF-005）。 */
function idNotes(row) {
  const notes = [];
  if (row.foundBy) {
    notes.push(h('div', { class: 'small found-by' }, h('span', { class: 'renamed' },
      `按原单号找到：${row.foundBy.formerId} 已于 ${monthDay(row.foundBy.movedOn)}转苗圃改为 ${row.foundBy.currentId}`)));
  }
  if (row.idSource === 'legacy') notes.push(h('div', { class: 'muted small' }, '旧单号'));
  if (row.renewedFrom) notes.push(h('div', { class: 'muted small' }, `续自 ${row.renewedFrom}`));
  if (row.activePause) notes.push(h('div', {}, h('span', { class: 'tag pause' }, activePauseLabel(row.activePause))));
  return notes;
}

/** 页码：不多于 7 页时全列；否则第 1 页、最后一页与当前页前后各 2 页，中间用“…”（FR-070）。 */
function pageNumbers(page, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const shown = new Set([1, total]);
  for (let n = page - 2; n <= page + 2; n += 1) if (n >= 1 && n <= total) shown.add(n);
  return [...shown].sort((a, b) => a - b);
}

function pager(data) {
  const info = h('span', { class: 'muted' }, `共 ${data.total} 条，第 ${data.from}–${data.to} 条，每页 ${data.pageSize} 条`);
  const pageChange = (n) => ({ page: n === 1 ? null : n });
  const items = [info];
  items.push(data.page > 1 ? navLink({}, pageChange(data.page - 1), '上一页') : h('span', { class: 'dis', 'aria-disabled': 'true' }, '上一页'));
  let last = 0;
  for (const n of pageNumbers(data.page, data.totalPages)) {
    if (n - last > 1) items.push(h('span', { class: 'gap', 'aria-hidden': 'true' }, '…'));
    items.push(n === data.page
      ? h('span', { class: 'cur', 'aria-current': 'page', 'aria-label': `第 ${n} 页` }, n)
      : navLink({ 'aria-label': `第 ${n} 页` }, pageChange(n), n));
    last = n;
  }
  items.push(data.page < data.totalPages ? navLink({}, pageChange(data.page + 1), '下一页') : h('span', { class: 'dis', 'aria-disabled': 'true' }, '下一页'));
  if (data.totalPages > 7) items.push(jumpForm(data.totalPages));
  return h('nav', { class: 'pager', 'aria-label': '分页' }, items);
}

function jumpForm(totalPages) {
  const input = h('input', { type: 'text', inputmode: 'numeric', name: 'jump', 'aria-label': '跳到第几页', class: 'jump' });
  const err = h('span', { class: 'ferr', role: 'alert' });
  return h('form', {
    class: 'inline-form jump-form',
    onsubmit(event) {
      event.preventDefault();
      const v = input.value.trim();
      const n = Number(v);
      if (!/^\d+$/.test(v) || n < 1 || n > totalPages) {
        err.textContent = `请输入 1～${totalPages} 的页码`;
        return;
      }
      navigate(hrefWith({ page: n === 1 ? null : n }));
    },
  }, '跳到第 ', input, ' 页 ', h('button', { class: 'btn small', type: 'submit' }, '跳转'), err);
}

function emptyState() {
  const id = current.get('id');
  const phone = (current.get('phone') ?? '').trim();
  const status = current.get('status');
  let text;
  if (id) text = ['没有找到寄养单号为 ', h('b', {}, id), ' 的单子。请检查单号是否输入完整。'];
  else if (phone) {
    text = [phone.length === 4 ? '没有客户电话后四位为 ' : '没有客户电话为 ', h('b', {}, phone), ' 的寄养单',
      status && status !== 'all' ? `（当前只看“${STATUS_LABEL[status] ?? status}”，可以切到“全部”再看）` : '', '。'];
  } else text = ['没有符合条件的寄养单。'];
  return h('div', { class: 'empty', role: 'status' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🪴'), h('p', {}, text),
    phone ? h('p', { class: 'small' }, '还没有补录客户资料的单子按电话查不到，可以改用寄养单号查找。') : null,
    navLink({ class: 'btn', href: '/orders' }, null, '查看全部寄养单'));
}

/** 条件不合要求（FR-023、FR-035、LF-004）：只保留查询条件一行与提示，不显示状态标签、结果行与表格。 */
function problemsBlock(params) {
  return h('div', { class: 'alert err', role: 'alert' },
    h('b', {}, '列表条件不合要求'), '，列表没有显示：',
    h('ul', {}, params.map((p) => h('li', {}, paramProblemText(p)))),
    h('div', { class: 'small hint-after' }, '请改正上面的条件后重新查找，或 ', navLink({ href: '/orders' }, null, '查看全部寄养单'), '。'));
}

function updateExportControls() {
  if (!exportButton) return;
  const busy = exporter?.busy;
  exportButton.textContent = busy ? '正在导出…' : '导出 Excel';
  if (!isSupervisor) return;
  exportButton.disabled = busy || !listState.ok;
  exportHelp.textContent = listState.ok ? `导出当前查询结果的全部 ${listState.total} 张单，不只是这一页` : '列表条件不合要求，不能导出';
}

function head() {
  const status = h('div', { id: 'export-status', role: 'status', 'aria-live': 'polite' });
  if (isSupervisor) {
    exportHelp = h('span', { class: 'btn-help', id: 'export-help' }, '');
    exportButton = h('button', { type: 'button', class: 'btn primary', id: 'export-btn', disabled: true, 'aria-describedby': 'export-help' }, '导出 Excel');
    exporter = createExporter({ statusEl: status, onBusy: updateExportControls });
    exportButton.addEventListener('click', () => {
      const snap = new URLSearchParams();
      for (const k of EXPORT_KEYS) if (current.get(k) !== null) snap.set(k, current.get(k));
      exporter.run(snap, conditionSummary(snap));
    });
  } else {
    exportHelp = h('span', { class: 'btn-help', id: 'export-why' }, '只有主管可以导出');
    exportButton = h('button', { type: 'button', class: 'btn', disabled: true, 'aria-describedby': 'export-why' }, '导出 Excel');
  }
  return [
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, '寄养单'), h('span', { class: 'muted' }, '状态按“今天”的日期自动算出；转待处置只能由主管操作。')),
      h('div', { class: 'head-actions' }, exportButton, exportHelp)),
    isFinance ? h('div', { class: 'alert info finance-note', id: 'finance-note', role: 'note' }, '财务账号可以查看所有苗圃的寄养单（只读），不能办理寄养单业务。') : null,
    status,
  ];
}

async function load() {
  current = new URLSearchParams(location.search);
  listCtrl?.abort();
  const ctrl = new AbortController();
  listCtrl = ctrl;
  card.setAttribute('aria-busy', 'true');
  const res = await get(`/api/v1/orders${location.search}`, { signal: ctrl.signal });
  if (res.aborted || listCtrl !== ctrl) return;
  card.removeAttribute('aria-busy');
  const carry = unsubmittedInputs();
  clear(card);
  if (!res.ok) {
    listState = { ok: false, total: 0 };
    updateExportControls();
    const params = res.status === 400 && res.data?.error?.code === 'invalid_query' ? res.data.error.params ?? [] : null;
    if (params) {
      card.append(toolbar(knownNurseries, params, carry), problemsBlock(params));
    } else {
      card.append(toolbar(knownNurseries, [], carry), h('div', { class: 'alert err', role: 'alert' }, res.data?.error?.message ?? '系统出错了，请稍后再试。'),
        h('p', {}, h('a', { class: 'btn', href: '/orders' }, '查看全部寄养单')));
    }
    return;
  }
  const data = res.data;
  knownNurseries = data.nurseries;
  listState = { ok: true, total: data.total };
  updateExportControls();
  rememberListSearch(location.search);
  // 状态标签上方写明按哪一版口径判断（003 规格 FR-015、LF-004）
  card.append(h('p', { class: 'rules-line', id: 'status-rules' }, parts(statusRulesParts(data.rules))), tabs(data.counts), toolbar(data.nurseries, [], carry), resultLine(data));
  if ((current.get('sort') ?? DEFAULT_SORT) === 'status') {
    card.append(h('p', { class: 'muted small sort-note' }, '排序：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废，同一状态按约定取回日从早到晚（已结束按出园日、已作废按作废日期从近到远）'));
  }
  if (data.items.length === 0) card.append(emptyState());
  else card.append(table(data.items));
  card.append(pager(data), h('p', { class: 'muted small' }, '“全部”包含已结束和已作废的单子；已作废的单子不计入其他状态的数量。新寄养单由运维登记，网页中新单只通过续寄产生，单号由系统给出。'));
}

async function start() {
  const me = await loadTopbar();
  isSupervisor = me?.account?.role === 'supervisor';
  isFinance = me?.account?.role === 'finance';
  clear(main);
  card = h('div', { class: 'card', id: 'list-card' });
  main.append(...head().filter(Boolean), card);
  window.addEventListener('popstate', load);
  await load();
}

start();
