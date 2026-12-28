// 把库里的寄养单换成接口返回的形状（计划 5.3）。

import { orderStatus, timeline } from '../domain/status.mjs';
import { transferConditions } from '../domain/transfer.mjs';
import { formatDecimal, decimalAtLeast } from '../domain/decimal.mjs';
import { LARGE_POT_CM } from '../domain/billing.mjs';

export const ROLE_LABELS = { front: '前台', supervisor: '主管' };

export function accountView(account) {
  return { login: account.login, name: account.name, role: account.role, roleLabel: ROLE_LABELS[account.role] };
}

/** 状态加上“可转待处置”（只在代管时出现）。 */
export function statusView(order, notices, today) {
  const status = orderStatus(order, today);
  if (status.code === 'custody') {
    status.transferable = transferConditions(order, notices, today).allMet;
  }
  return status;
}

export function orderRowView(row, today) {
  return {
    id: row.id,
    nursery: row.nursery,
    checkIn: row.checkIn,
    pickupDate: row.pickupDate,
    checkOut: row.checkOut,
    potCount: row.potCount,
    renewedFrom: row.renewedFrom,
    status: statusView(row, row.noticeDates, today),
    lastNoticeDate: row.lastNoticeDate,
    noticeCount: row.noticeCount,
  };
}

export function potView(pot) {
  return {
    seq: pot.seq,
    diameterCm: formatDecimal(pot.diameterCm),
    dailyPrice: formatDecimal(pot.dailyPrice, 2),
    isLarge: decimalAtLeast(pot.diameterCm, LARGE_POT_CM),
  };
}

export function orderDetailView(order, today, account, settlementSummary) {
  const status = statusView(order, order.notices, today);
  const transfer = transferConditions(order, order.notices, today);
  const open = status.code !== 'closed';
  const isSupervisor = account.role === 'supervisor';
  let transferDeniedReason = null;
  if (status.code !== 'custody') transferDeniedReason = 'status';
  else if (!isSupervisor) transferDeniedReason = 'role';
  return {
    today,
    order: {
      id: order.id,
      nursery: order.nursery,
      orderedOn: order.orderedOn,
      checkIn: order.checkIn,
      pickupDate: order.pickupDate,
      checkOut: order.checkOut,
      pots: order.pots.map(potView),
      renewedFrom: order.renewedFrom,
      renewedTo: order.renewedTo,
      status,
      timeline: timeline(order, today),
      notices: order.notices.map((n) => ({ date: n.date, counted: n.date >= order.pickupDate, recordedByName: n.recordedByName })),
      transfer: transfer ? { allMet: transfer.allMet, items: transfer.items } : null,
      transferInfo: order.transferredOn ? { on: order.transferredOn, byName: order.transferredByName } : null,
      settlementSummary,
    },
    permissions: {
      canCheckout: open,
      canRenew: open,
      canNote: open,
      canTransfer: status.code === 'custody' && isSupervisor,
      transferDeniedReason,
    },
  };
}
