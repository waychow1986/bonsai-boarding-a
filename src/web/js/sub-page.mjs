// 单子子页面（登记/修改/撤销参展暂停、作废、转苗圃）共用：读详情、面包屑与页头、停用单号与不存在的说明。

import { h, clear, enc, orderIdFromPath } from './dom.mjs';
import { get } from './api.mjs';
import { pageError } from './topbar.mjs';
import { badge } from './progress.mjs';
import { retiredText } from './pause-text.mjs';

export const orderId = orderIdFromPath();
export const orderBase = `/orders/${enc(orderId)}`;

/** 读单子详情；不存在或单号已停用时画出说明并返回 null。 */
export async function loadDetail(main) {
  const res = await get(`/api/v1/orders/${enc(orderId)}`);
  if (res.ok) return res.data;
  const err = res.data?.error;
  if (res.status === 404 && err?.currentId) {
    pageError(main, '单号已停用', retiredText(orderId, err.movedOn, err.currentId));
    main.querySelector('.empty').append(' ', h('a', { class: 'btn primary', href: `/orders/${enc(err.currentId)}` }, `查看 ${err.currentId}`));
  } else {
    pageError(main, res.status === 404 ? '没有这张寄养单' : '加载失败', res.status === 404 ? `寄养单 ${orderId} 不存在，请检查单号。` : (err?.message ?? '系统出错了，请稍后再试。'));
  }
  return null;
}

/** 面包屑 + 页头（“{标题} · {单号} {状态}”，下方苗圃、进园、约定取回）。 */
export function subHead(main, order, title) {
  document.title = `${title} ${order.id} · 苗圃寄养`;
  clear(main);
  main.append(
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', h('a', { href: orderBase }, order.id), ` › ${title}`),
    h('div', { class: 'page-head' }, h('div', { class: 'big' },
      h('h1', {}, `${title} · `, h('span', { class: 'ono' }, order.id), ' ', badge(order.status)),
      h('span', { class: 'muted' }, `苗圃 ${order.nursery} · 进园 ${order.checkIn} · 约定取回 ${order.pickupDate}`))),
  );
}

/** 不能办理时只显示原因与返回。 */
export function deniedCard(text) {
  return h('div', { class: 'card narrow' },
    h('div', { class: 'alert warn', role: 'alert' }, text),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: orderBase }, '返回单子详情')));
}

/** 错误框：标题 + 逐条原因。 */
export function errorBox(target, title, lines) {
  target.replaceChildren(h('div', { class: 'alert err', role: 'alert' }, h('b', {}, title), h('ul', {}, lines.map((t) => h('li', {}, t)))));
  target.focus?.();
}

/** 首尾都算共几天；日期不全或倒置时 null。 */
export function spanDays(from, to) {
  if (!from || !to || to < from) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}
