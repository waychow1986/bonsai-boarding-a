// 状态徽标、进度说明（FR-012）与状态进度条（FR-013）。

import { h } from './dom.mjs';
import { monthDay } from './format.mjs';
import { get } from './api.mjs';

const BADGE = { boarding: 'st-zy', awaiting_pickup: 'st-dq', custody: 'st-dg', pending_disposal: 'st-dc', closed: 'st-js' };
export const STATUS_NAMES = { boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束' };

export function badge(status) {
  return h('span', { class: `st ${BADGE[status.code]}` }, status.label ?? STATUS_NAMES[status.code]);
}

/**
 * 页头里可刷新的状态徽标：操作被拒（如 409，单子已在别处结束）后重新读取单子，
 * 让同一页面上显示的状态与实际状态一致。
 */
export function liveBadge(status, orderId) {
  let node = badge(status);
  return {
    get node() { return node; },
    async refresh() {
      const r = await get(`/api/v1/orders/${encodeURIComponent(orderId)}`);
      if (!r.ok) return null;
      const next = badge(r.data.order.status);
      node.replaceWith(next);
      node = next;
      return r.data.order;
    },
  };
}

/** 进度说明的文字（不含“可转待处置”的加粗部分）。 */
export function progressText(status) {
  switch (status.code) {
    case 'boarding':
      return `还有 ${status.daysToPickup} 天到约定取回日`;
    case 'awaiting_pickup': {
      const k = status.overdueDays;
      if (k === 0) return '今天是约定取回日';
      if (k === 7) return '过约定取回日第 7 天，明天转代管';
      return `过约定取回日第 ${k} 天，${8 - k} 天后转代管`;
    }
    case 'custody':
      return `代管第 ${status.custodyDay} 个养护日`;
    case 'pending_disposal':
      return `${monthDay(status.transferredOn)} 转入待处置`;
    case 'closed':
      return `${monthDay(status.checkOut)} 出园结算`;
    default:
      return '';
  }
}

export function progressNodes(status) {
  const text = progressText(status);
  if (status.code === 'custody' && status.transferable) return [`${text}，`, h('b', {}, '可转待处置')];
  return [text];
}

const STATE_CLASS = { passed: 'done', current: 'cur', future: '', skipped: 'skip' };

export function timelineList(timeline) {
  return h('ol', { class: 'flow', 'aria-label': '状态进度' },
    timeline.map((step) => h('li', { class: `stp ${STATE_CLASS[step.state]}`, 'aria-current': step.state === 'current' ? 'step' : null },
      STATUS_NAMES[step.status],
      step.since ? [h('br'), h('span', { class: 'small' }, step.since)] : null,
      step.state === 'skipped' ? [h('br'), h('span', { class: 'small' }, '未经过')] : null)));
}
