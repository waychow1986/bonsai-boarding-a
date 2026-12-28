// 寄养单状态（规格 FR-010～FR-013；计划 4.1）。order 需要 checkIn、pickupDate、checkOut、transferredOn（可空）。

import { addDays, diffDays } from './dates.mjs';

export const STATUS_LABELS = {
  boarding: '在养',
  awaiting_pickup: '待取',
  custody: '代管',
  pending_disposal: '待处置',
  closed: '已结束',
};

export const STATUS_ORDER = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed'];

/** 约定取回日后第 8 天起为代管。 */
export const CUSTODY_START_OFFSET = 8;

export function orderStatus(order, today) {
  if (order.checkOut) return { code: 'closed', label: STATUS_LABELS.closed, checkOut: order.checkOut };
  if (order.transferredOn) {
    return {
      code: 'pending_disposal',
      label: STATUS_LABELS.pending_disposal,
      transferredOn: order.transferredOn,
      transferredByName: order.transferredByName ?? null,
    };
  }
  const k = diffDays(today, order.pickupDate);
  if (k >= CUSTODY_START_OFFSET) return { code: 'custody', label: STATUS_LABELS.custody, custodyDay: k - (CUSTODY_START_OFFSET - 1) };
  if (k >= 0) return { code: 'awaiting_pickup', label: STATUS_LABELS.awaiting_pickup, overdueDays: k };
  return { code: 'boarding', label: STATUS_LABELS.boarding, daysToPickup: -k };
}

/** 状态进度条五项。 */
export function timeline(order, today) {
  const current = orderStatus(order, today).code;
  const currentIndex = STATUS_ORDER.indexOf(current);
  const custodyStart = addDays(order.pickupDate, CUSTODY_START_OFFSET);
  const since = {
    boarding: order.checkIn,
    awaiting_pickup: order.pickupDate,
    custody: custodyStart,
    pending_disposal: order.transferredOn ?? null,
    closed: order.checkOut ?? null,
  };
  // “经过”的判断：已结束看出园日，未结束看今天
  const end = order.checkOut ?? null;
  const passed = {
    boarding: order.checkIn < order.pickupDate,
    awaiting_pickup: end ? end >= order.pickupDate : true,
    custody: end ? end >= custodyStart : !!order.transferredOn || today >= custodyStart,
    pending_disposal: !!order.transferredOn,
    closed: !!end,
  };
  return STATUS_ORDER.map((status, i) => {
    if (i === currentIndex) return { status, state: 'current', since: since[status] };
    if (i > currentIndex) return { status, state: 'future', since: null };
    return passed[status] ? { status, state: 'passed', since: since[status] } : { status, state: 'skipped', since: null };
  });
}
