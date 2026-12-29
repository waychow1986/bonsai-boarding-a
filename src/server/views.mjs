// 把库里的寄养单换成接口返回的形状（计划 5.3）。

import { orderStatus, timeline } from '../domain/status.mjs';
import { transferConditions } from '../domain/transfer.mjs';
import { formatDecimal, decimalAtLeast } from '../domain/decimal.mjs';
import { LARGE_POT_CM } from '../domain/billing.mjs';
import { activePause, pauseState, pauseDays, pauseAddDenied, pauseEditDenied, pauseCountsByYear } from '../domain/pauses.mjs';
import { voidDenied } from '../domain/rules.mjs';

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

/** 参展中：只在没有结束、没有作废的单子上（A-4）。 */
function activePauseView(order, status, today) {
  if (status.code === 'closed' || status.code === 'voided') return null;
  const p = activePause(order.pauses ?? [], today);
  return p ? { startsOn: p.startsOn, returnsOn: p.returnsOn } : null;
}

export function orderRowView(row, today) {
  const status = statusView(row, row.noticeDates, today);
  return {
    id: row.id,
    nursery: row.nursery,
    checkIn: row.checkIn,
    pickupDate: row.pickupDate,
    checkOut: row.checkOut,
    potCount: row.potCount,
    renewedFrom: row.renewedFrom,
    status,
    lastNoticeDate: row.lastNoticeDate,
    noticeCount: row.noticeCount,
    idSource: row.idSource,
    activePause: activePauseView(row, status, today),
    foundBy: row.foundBy ?? null,
  };
}

export function pauseView(pause, statusCode, today) {
  return {
    seq: pause.seq,
    startsOn: pause.startsOn,
    returnsOn: pause.returnsOn,
    days: pauseDays(pause),
    state: pauseState(pause, today),
    registeredOn: pause.registeredOn,
    registeredByName: pause.registeredByName,
    modifiedOn: pause.modifiedOn ?? null,
    modifiedByName: pause.modifiedByName ?? null,
    revokedOn: pause.revokedOn ?? null,
    revokedByName: pause.revokedByName ?? null,
    editDeniedReason: pauseEditDenied(pause, statusCode, today),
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

/** nurseries：系统中已有的苗圃代码（A-8）。 */
export function orderDetailView(order, today, account, settlementSummary, nurseries = []) {
  const status = statusView(order, order.notices, today);
  const transfer = transferConditions(order, order.notices, today);
  const voided = status.code === 'voided';
  const open = status.code !== 'closed' && !voided;
  const isSupervisor = account.role === 'supervisor';
  let transferDeniedReason = null;
  if (status.code !== 'custody') transferDeniedReason = 'status';
  else if (!isSupervisor) transferDeniedReason = 'role';
  const pauseDeniedReason = pauseAddDenied(status.code);
  const voidDeny = voidDenied(order, account.role);
  const moveTargets = nurseries.filter((n) => n !== order.nursery);
  let moveDeniedReason = null;
  if (voided) moveDeniedReason = 'voided';
  else if (status.code === 'pending_disposal' || status.code === 'closed') moveDeniedReason = 'status';
  else if (!moveTargets.length) moveDeniedReason = 'no_target';
  let actionsDeniedReason = null;
  if (voided) actionsDeniedReason = 'voided';
  else if (status.code === 'closed') actionsDeniedReason = 'closed';
  const moves = order.moves ?? [];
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
      idSource: order.idSource,
      formerIds: moves.filter((m) => m.formerId).map((m) => ({ id: m.formerId, movedOn: m.on })),
      moves,
      pauses: (order.pauseRecords ?? []).map((p) => pauseView(p, status.code, today)),
      pauseCounts: pauseCountsByYear(order.pauseRecords ?? []),
      activePause: activePauseView(order, status, today),
      voidInfo: order.voidedOn ? { on: order.voidedOn, byName: order.voidedByName, reason: order.voidReason } : null,
      moveTargets,
    },
    permissions: {
      canCheckout: open,
      canRenew: open,
      canNote: open,
      canTransfer: status.code === 'custody' && isSupervisor,
      transferDeniedReason,
      canPause: pauseDeniedReason === null,
      pauseDeniedReason,
      canVoid: voidDeny === null,
      voidDeniedReason: voidDeny?.reason ?? null,
      ...(voidDeny?.reason === 'renewed' ? { voidRenewedTo: voidDeny.renewedTo } : {}),
      canMove: moveDeniedReason === null,
      moveDeniedReason,
      actionsDeniedReason,
    },
  };
}
