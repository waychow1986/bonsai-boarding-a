// 一起结账结果页 /checkout-groups/{id}（005 计划 6.5；FR-100、LF-012）。

import { h, clear, enc } from './dom.mjs';
import { get } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { fullDate, yearMonth } from './format.mjs';
import { doneNote } from './group-text.mjs';

const main = document.getElementById('main');
const m = /^\/checkout-groups\/([^/]+)/.exec(location.pathname);
const groupId = m ? decodeURIComponent(m[1]) : '';

async function render() {
  const res = await get(`/api/v1/checkout-groups/${enc(groupId)}`);
  if (!res.ok) {
    pageError(main, '没有这次一起结账', res.data?.error?.message ?? '系统出错了，请稍后再试。');
    return;
  }
  const g = res.data.group;
  document.title = `一起结账 ${g.id} · 苗圃寄养`;
  clear(main);
  main.append(
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › 一起结账'),
    h('div', { class: 'alert ok', role: 'status' },
      h('b', {}, `已一起结账：${g.orders.length} 张单都已结束`), `。出园日 ${fullDate(g.checkOut)}，一起结账标识 `,
      h('span', { class: 'gtag g0' }, g.id), `，这一组的总额 `, h('b', {}, `${g.total} 元`), '。'),
    h('section', { class: 'card', 'aria-label': '这一组的单子' }, h('h2', {}, '这一组的单子'),
      h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '这一组的单子' },
        h('thead', {}, h('tr', {}, h('th', {}, '单号'), h('th', {}, '客户姓名'), h('th', { class: 'num' }, '养护日'), h('th', { class: 'num' }, '应收（元）'), h('th', {}, ''))),
        h('tbody', {}, g.orders.map((o) => h('tr', {},
          h('td', {}, h('span', { class: 'ono' }, o.id)), h('td', {}, o.customerName ?? '—'), h('td', { class: 'num' }, `${o.careDays} 天`),
          h('td', { class: 'num amt' }, o.total),
          h('td', {}, h('a', { href: `/orders/${enc(o.id)}/settlement`, 'aria-label': `查看结算明细 ${o.id}` }, '查看结算明细'))))),
        h('tfoot', {}, h('tr', {}, h('td', { colspan: 3 }, `一起结账 ${g.orders.length} 张，各单应收相加`), h('td', { class: 'num amt' }, `${g.total} 元`), h('td', {}))))),
      h('p', { class: 'muted small' }, doneNote(g.nursery, yearMonth(g.checkOut.slice(0, 7))))),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '/orders' }, '回到寄养单列表')),
  );
}

loadTopbar().then(render);
