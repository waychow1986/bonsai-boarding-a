// 结算页（FR-062、FR-065；LF-011）：原样显示确认时保存的结算。

import { h, append, clear, enc, orderIdFromPath, takeFlash, flashBar } from './dom.mjs';
import { get } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { badge } from './progress.mjs';
import { settlementCards } from './settlement-view.mjs';
import { groupBanner } from './order-parts.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const base = `/orders/${enc(id)}`;

async function render() {
  const [detail, res] = await Promise.all([get(`/api/v1/orders/${enc(id)}`), get(`/api/v1/orders/${enc(id)}/settlement`)]);
  if (!detail.ok) {
    pageError(main, '没有这张寄养单', `寄养单 ${id} 不存在，请检查单号。`);
    return;
  }
  const { order } = detail.data;
  if (!res.ok) {
    pageError(main, '还没有结算', `寄养单 ${id} 还没有登记出园，没有结算明细。`);
    return;
  }
  const s = res.data.settlement;
  document.title = `结算 ${order.id} · 苗圃寄养`;
  clear(main);
  append(main, [
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', h('a', { href: base }, order.id), ' › 出园结算'),
    h('div', { class: 'page-head' },
      h('div', { class: 'big' },
        h('h1', {}, `出园结算 · ${order.id} `, badge(order.status)),
        h('span', { class: 'muted' }, `进园 ${s.checkIn} · 约定取回 ${s.pickupDate} · 出园 ${s.checkOut}`)),
      h('div', { class: 'actions' }, h('a', { class: 'btn', href: base }, '返回单子详情'))),
    flashBar(takeFlash()),
    groupBanner(res.data.group, order.id, (x) => `/orders/${enc(x)}/settlement`),
    s.kind === 'renewal' && order.renewedTo
      ? h('div', { class: 'alert info' }, `本单在 ${s.checkOut} 办理续寄，按续寄日结算并结束；续成新单 `, h('a', { href: `/orders/${enc(order.renewedTo)}` }, order.renewedTo), '。')
      : null,
    ...settlementCards(s, { preview: false, basis: s.kind === 'renewal' ? 'renewOn' : 'checkOut' }),
    h('p', { class: 'muted small' }, '结算确认后不能撤销或修改。'),
  ]);
}

loadTopbar().then(render);
