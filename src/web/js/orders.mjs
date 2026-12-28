// 寄养单列表（FR-020～FR-026；LF-003、LF-004、LF-014）。地址栏的查询串原样交给列表接口。

import { h, clear, enc } from './dom.mjs';
import { get } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { badge, progressNodes } from './progress.mjs';
import { dash } from './format.mjs';

const TABS = [
  ['all', '全部'], ['boarding', '在养'], ['awaiting_pickup', '待取'], ['custody', '代管'], ['pending_disposal', '待处置'], ['closed', '已结束'],
];
const HOT = new Set(['custody', 'pending_disposal']);
const main = document.getElementById('main');
const current = new URLSearchParams(location.search);

function hrefWith(changes) {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null || v === undefined || v === '') p.delete(k);
    else p.set(k, v);
  }
  const s = p.toString();
  return s ? `/orders?${s}` : '/orders';
}

function tabs(counts) {
  const active = current.get('status') ?? 'all';
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': '状态筛选' },
    TABS.map(([code, label]) => h('a', {
      role: 'tab',
      href: hrefWith({ status: code === 'all' ? null : code, page: null }),
      class: [code === active ? 'on' : '', HOT.has(code) ? 'hot' : ''].join(' ').trim(),
      'aria-selected': code === active ? 'true' : 'false',
    }, label, counts ? [' ', h('span', { class: 'cnt' }, counts[code])] : null)));
}

function toolbar(nurseries) {
  const selected = current.get('nursery') ?? '';
  const select = h('select', { name: 'nursery', 'aria-label': '苗圃', title: '苗圃' },
    h('option', { value: '' }, '全部苗圃'),
    nurseries.map((n) => h('option', { value: n, selected: n === selected }, n)));
  const input = h('input', { type: 'text', name: 'id', 'aria-label': '寄养单号', placeholder: '按寄养单号查找，如 JY27QS0008', value: current.get('id') ?? '' });
  const form = h('form', {
    class: 'toolbar', role: 'search',
    onsubmit(event) {
      event.preventDefault();
      location.assign(hrefWith({ nursery: select.value, id: input.value.trim(), page: null }));
    },
  }, select, input, h('button', { class: 'btn', type: 'submit' }, '查找'),
  current.get('id') || current.get('nursery') ? h('a', { class: 'small', href: hrefWith({ id: null, nursery: null, page: null }) }, '清除条件') : null,
  h('span', { class: 'muted small ml-auto sort-note' }, '排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）'));
  select.addEventListener('change', () => form.requestSubmit());
  return form;
}

function lastNotice(row) {
  if (!row.noticeCount) return h('span', { class: 'muted' }, '未记录');
  return `${row.lastNoticeDate}（共 ${row.noticeCount} 次）`;
}

function table(items) {
  return h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '寄养单列表' },
    h('thead', {}, h('tr', {}, ['寄养单号', '苗圃', '进园日', '约定取回日', '出园日', '盆数', '状态', '进度', '最近通知'].map((t) => h('th', {}, t)),
      h('th', {}, h('span', { class: 'sr-only' }, '操作')))),
    h('tbody', {}, items.map((row) => h('tr', {},
      h('td', {}, h('a', { href: `/orders/${enc(row.id)}` }, row.id), row.renewedFrom ? h('span', { class: 'tag' }, `续自 ${row.renewedFrom}`) : null),
      h('td', {}, row.nursery),
      h('td', {}, row.checkIn),
      h('td', {}, row.pickupDate),
      h('td', {}, dash(row.checkOut)),
      h('td', { class: 'num' }, row.potCount),
      h('td', {}, badge(row.status)),
      h('td', { class: 'small' }, progressNodes(row.status)),
      h('td', { class: 'small' }, lastNotice(row)),
      h('td', {}, h('a', { href: `/orders/${enc(row.id)}`, 'aria-label': `查看 ${row.id}` }, '查看')))))));
}

function pager(data) {
  const info = h('span', { class: 'muted' }, `共 ${data.total} 条，第 ${data.from}–${data.to} 条，每页 ${data.pageSize} 条`);
  const links = [];
  for (let n = 1; n <= data.totalPages; n += 1) {
    links.push(n === data.page
      ? h('span', { class: 'cur', 'aria-current': 'page', 'aria-label': `第 ${n} 页` }, n)
      : h('a', { href: hrefWith({ page: n === 1 ? null : n }), 'aria-label': `第 ${n} 页` }, n));
  }
  return h('nav', { class: 'pager', 'aria-label': '分页' }, info, links);
}

function emptyState() {
  const id = current.get('id');
  const text = id ? ['没有找到寄养单号为 ', h('b', {}, id), ' 的单子。请检查单号是否输入完整。'] : ['没有符合条件的寄养单。'];
  return h('div', { class: 'empty', role: 'status' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🪴'), h('p', {}, text),
    h('a', { class: 'btn', href: '/orders' }, '查看全部寄养单'));
}

async function render() {
  await loadTopbar();
  const res = await get(`/api/v1/orders${location.search}`);
  clear(main);
  const head = h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, '寄养单'),
    h('span', { class: 'muted' }, '状态按“今天”的日期自动算出；转待处置只能由主管操作。')));
  const card = h('div', { class: 'card' });
  main.append(head, card);
  if (!res.ok) {
    card.append(tabs(null), toolbar([]),
      h('div', { class: 'alert err', role: 'alert' }, res.data?.error?.message ?? '系统出错了，请稍后再试。'),
      h('p', {}, h('a', { class: 'btn', href: '/orders' }, '查看全部寄养单')));
    return;
  }
  const data = res.data;
  card.append(tabs(data.counts), toolbar(data.nurseries));
  if (data.items.length === 0) card.append(emptyState());
  else card.append(table(data.items));
  card.append(pager(data), h('p', { class: 'muted small' }, '“全部”包含已结束的单子。新寄养单按现有登记做法登记，网页中新单只通过续寄产生。'));
}

render();
