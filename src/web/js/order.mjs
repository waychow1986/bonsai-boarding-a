// 单子详情（FR-030～FR-032、FR-040～FR-043、FR-051、FR-053、FR-055、FR-074；LF-005～LF-009、LF-013）。

import { h, append, clear, enc, orderIdFromPath, takeFlash, setFlash, flashBar } from './dom.mjs';
import { get, post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { badge, progressNodes, timelineList } from './progress.mjs';
import { dash } from './format.mjs';
import { transferCard, noticesTable } from './order-parts.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();

function takeBlocked() {
  try {
    const raw = sessionStorage.getItem('boarding.transferBlocked');
    sessionStorage.removeItem('boarding.transferBlocked');
    const value = raw ? JSON.parse(raw) : null;
    return value && value.id === id ? value.items : null;
  } catch {
    return null;
  }
}

function headActions(data) {
  const { order, permissions } = data;
  const base = `/orders/${enc(order.id)}`;
  if (permissions.canCheckout) {
    return h('div', { class: 'actions' },
      h('a', { class: 'btn primary', href: `${base}/checkout` }, '登记出园'),
      h('a', { class: 'btn', href: `${base}/renew` }, '办理续寄'));
  }
  return h('div', { class: 'actions' },
    order.settlementSummary ? h('a', { class: 'btn primary', href: `${base}/settlement` }, '查看结算明细') : null,
    h('button', { type: 'button', class: 'btn', 'aria-disabled': 'true', title: '已结束的单子不能再登记出园' }, '登记出园'),
    h('button', { type: 'button', class: 'btn', 'aria-disabled': 'true', title: '已结束的单子不能续寄' }, '办理续寄'),
    h('span', { class: 'muted small' }, '已结束的单子不能再登记出园或续寄。'));
}

function infoCard(order) {
  const rows = [
    ['苗圃', order.nursery], ['下单日期', order.orderedOn], ['进园日', order.checkIn], ['约定取回日', order.pickupDate], ['出园日', dash(order.checkOut)],
  ];
  return h('section', { class: 'card', 'aria-label': '寄养信息' }, h('h2', {}, '寄养信息'),
    h('dl', { class: 'kv' },
      rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
      order.renewedFrom ? [h('dt', {}, '续自'), h('dd', {}, h('a', { href: `/orders/${enc(order.renewedFrom)}` }, `续自 ${order.renewedFrom}`),
        h('span', { class: 'muted small kv-link' }, `（原单在 ${order.checkIn} 续寄结算）`))] : null,
      order.renewedTo ? [h('dt', {}, '续成'), h('dd', {}, h('a', { href: `/orders/${enc(order.renewedTo)}` }, `续成 ${order.renewedTo}`),
        h('span', { class: 'muted small kv-link' }, `（本单在 ${order.checkOut} 办理续寄）`))] : null));
}

function potsCard(order) {
  return h('section', { class: 'card', 'aria-label': '盆栽' }, h('h2', {}, `盆栽（${order.pots.length} 盆）`),
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '盆'), h('th', { class: 'num' }, '盆径'), h('th', { class: 'num' }, '日单价'))),
      h('tbody', {}, order.pots.map((p) => h('tr', {},
        h('td', {}, `第 ${p.seq} 盆`),
        h('td', { class: 'num' }, `${p.diameterCm} 厘米`, p.isLarge ? [' ', h('span', { class: 'tag big' }, '大盆 ×1.5')] : null),
        h('td', { class: 'num' }, `${p.dailyPrice} 元`)))))));
}

function pendingCard(order) {
  return h('section', { class: 'card', 'aria-label': '待处置' }, h('h2', {}, '待处置'),
    h('p', {}, `${order.transferInfo.on} 由主管 ${order.transferInfo.byName} 转入待处置。`),
    h('p', { class: 'muted small' }, '待处置的单子不会退回代管、待取或在养；从转入当天起，每个养护日按待处置加价（日单价 ×2，再乘大盆倍率）。仍可登记出园或办理续寄。'));
}

function settlementCard(order) {
  const s = order.settlementSummary;
  const fill = s.minimumFillDays ? `，保底补足 ${s.minimumFillDays} 个` : '';
  return h('section', { class: 'card', 'aria-label': '结算' }, h('h2', {}, '结算'),
    h('div', { class: 'total' },
      h('span', { class: 'muted' }, `${s.careDays} 个养护日${fill}，加价 ${s.surchargeDays} 天`),
      h('span', { class: 'amt-label' }, '合计 ', h('span', { class: 'amt' }, s.total), ' 元')),
    h('p', { class: 'actions end' }, h('a', { href: `/orders/${enc(order.id)}/settlement` }, '查看结算明细 ›')));
}

function noticeCard(data, rerender) {
  const { order, permissions, today } = data;
  const section = h('section', { class: 'card', 'aria-label': `取回通知（${order.notices.length} 次）` },
    h('h2', {}, `取回通知（${order.notices.length} 次）`), noticesTable(order));
  if (!permissions.canNote) {
    section.append(h('p', { class: 'muted small' }, '单子已结束，不能再记录通知。'));
    return section;
  }
  const input = h('input', { type: 'date', name: 'date', id: 'notice-date', 'aria-label': '通知日期', value: today, 'aria-describedby': 'notice-help' });
  const err = h('div', { class: 'ferr', id: 'notice-error', role: 'alert' });
  const button = h('button', { class: 'btn primary', type: 'submit' }, '记录');
  const form = h('form', {
    class: 'inline-form note-form', novalidate: true,
    async onsubmit(event) {
      event.preventDefault();
      button.disabled = true;
      const res = await post(`/api/v1/orders/${enc(order.id)}/notices`, { date: input.value });
      button.disabled = false;
      if (res.ok) {
        setFlash(`已记录 ${res.data.notice.date} 的取回通知。`);
        rerender();
        return;
      }
      input.classList.add('bad');
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'notice-error notice-help');
      err.textContent = res.data?.error?.fields?.map((f) => f.message).join(' ') ?? res.data?.error?.message ?? '记录失败，请稍后再试。';
    },
  }, input, button);
  section.append(h('h3', {}, '记录一次取回通知'), form, err,
    h('p', { class: 'muted small', id: 'notice-help' },
      '打电话通知客户来取后在这里记下日期，只记日期，记录人自动记为当前登录账号。日期不能晚于今天、不能早于进园日；同一天只能记一次；记录后不能删除或修改。早于约定取回日的通知会保存，但不计入转待处置条件。'));
  return section;
}

async function render() {
  const res = await get(`/api/v1/orders/${enc(id)}`);
  if (!res.ok) {
    pageError(main, res.status === 404 ? '没有这张寄养单' : '加载失败', res.status === 404 ? `寄养单 ${id} 不存在，请检查单号。` : (res.data?.error?.message ?? '系统出错了，请稍后再试。'));
    return;
  }
  const data = res.data;
  const { order } = data;
  document.title = `${order.id} · 苗圃寄养`;
  const blocked = takeBlocked();
  clear(main);
  append(main, [
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', order.id),
    h('div', { class: 'page-head' },
      h('div', { class: 'big' }, h('h1', {}, order.id, ' ', badge(order.status)), h('span', { class: 'muted' }, progressNodes(order.status))),
      headActions(data)),
    flashBar(takeFlash()),
    h('div', { class: 'card' }, timelineList(order.timeline)),
    h('div', { class: 'grid2' }, infoCard(order), potsCard(order)),
    h('div', { class: 'spacer' }),
    order.status.code === 'pending_disposal' ? pendingCard(order) : null,
    order.settlementSummary ? settlementCard(order) : null,
    order.transfer ? transferCard(data, { blocked, onTransfer: () => location.assign(`/orders/${enc(order.id)}/transfer`) }) : null,
    noticeCard(data, render),
  ]);
}

loadTopbar().then(render);
