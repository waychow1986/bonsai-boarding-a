// 把库里的寄养单换成接口返回的形状（计划 5.3）。

import { orderStatus, timeline, custodyStart, custodyStartChange } from '../domain/status.mjs';
import { transferConditions } from '../domain/transfer.mjs';
import { formatDecimal, decimalAtLeast } from '../domain/decimal.mjs';
import { rulesOn, rulesForOrder, rulesView } from '../domain/rule-versions.mjs';
import { activePause, pauseState, pauseDays, pauseAddDenied, pauseEditDenied, pauseCountsByYear } from '../domain/pauses.mjs';
import { voidDenied } from '../domain/rules.mjs';
import { maskPhone } from '../domain/masking.mjs';
import { receiptDenied, reprintDenied, reprintCopyFileName } from '../domain/receipt.mjs';

export const ROLE_LABELS = { front: '前台', supervisor: '主管', finance: '财务' };

/** 前台、财务为 { login, name, role, roleLabel }；主管多一项 nursery（所属苗圃，没有登记时 null；005 计划 4.1）。 */
export function accountView(account) {
  const view = { login: account.login, name: account.name, role: account.role, roleLabel: ROLE_LABELS[account.role] };
  if (account.role === 'supervisor') view.nursery = account.nursery ?? null;
  return view;
}

/** 财务账号的详情权限：全部不可用，原因都为 finance（005 计划 4.9）。 */
const FINANCE_PERMISSIONS = Object.freeze({
  canCheckout: false,
  canRenew: false,
  canNote: false,
  canTransfer: false,
  transferDeniedReason: 'finance',
  canPause: false,
  pauseDeniedReason: 'finance',
  canVoid: false,
  voidDeniedReason: 'finance',
  canMove: false,
  moveDeniedReason: 'finance',
  actionsDeniedReason: 'finance',
});

/** 一起结账候选的一行（005 计划 5.2）：在 orderRowView 的基础上标出本单、能否勾选与原因；不带客户资料。 */
export function companionView(row, self, today) {
  const v = orderRowView(row, today);
  const sameNursery = row.nursery === self.nursery;
  return {
    id: v.id, self: row.id === self.id, nursery: v.nursery, checkIn: v.checkIn, pickupDate: v.pickupDate, potCount: v.potCount,
    status: v.status, activePause: v.activePause, selectable: sameNursery, deniedReason: sameNursery ? null : 'other_nursery',
  };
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
    customerName: row.customer?.name ?? null,
    customerPhone: row.customer?.phone ?? null, // 页面显示完整 11 位（004 FR-006）
  };
}

/** 导出的一行（004 计划 5.3）：七列，电话在写入响应前脱敏（FR-046、D-14）。row 为 orderRowView 的结果。 */
export function exportRowView(row) {
  return {
    id: row.id,
    customerName: row.customerName,
    customerPhoneMasked: maskPhone(row.customerPhone),
    nursery: row.nursery,
    checkIn: row.checkIn,
    pickupDate: row.pickupDate,
    potCount: row.potCount,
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

/** rules：该单适用的口径版本（大盆界线随版本，003 规格 FR-017）。 */
export function potView(pot, rules) {
  return {
    seq: pot.seq,
    diameterCm: formatDecimal(pot.diameterCm),
    dailyPrice: formatDecimal(pot.dailyPrice, 2),
    isLarge: decimalAtLeast(pot.diameterCm, rules.largePotCm),
  };
}

/** 列表顶层 rules：按今天选定的版本（003 规格 FR-015）。 */
export function listRulesView(today) {
  return rulesView(rulesOn(today));
}

/** 详情 order.rules：已结束的按出园日（basis checkOut），其余按今天（basis today）；另给本单在该版下的代管开始日。 */
export function orderRulesView(order, today) {
  const rules = rulesForOrder(order, today);
  return { ...rulesView(rules), basis: order.checkOut ? 'checkOut' : 'today', custodyStart: custodyStart(order, rules) };
}

/** nurseries：系统中已有的苗圃代码（A-8）；checkoutGroup：这张单所在的一起结账或 null（005 计划 5.6）。 */
export function orderDetailView(order, today, account, settlementSummary, nurseries = [], checkoutGroup = null) {
  const status = statusView(order, order.notices, today);
  const transfer = transferConditions(order, order.notices, today);
  const rules = rulesForOrder(order, today);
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
      pots: order.pots.map((pot) => potView(pot, rules)),
      rules: orderRulesView(order, today),
      custodyStartChange: custodyStartChange(order, today),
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
      customer: order.customer ?? null,
      checkoutGroup,
    },
    permissions: account.role === 'finance' ? { ...FINANCE_PERMISSIONS } : {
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

/**
 * 详情的 receipt（007 计划 5.1；008 计划 5.1）：能否生成、能否重打与原因、当前账号的所属苗圃、苗圃时区、
 * 累计重打次数、最近一次给出的凭条、最近 3 条记录（生成与重打合计，最近的在前）。
 */
export function receiptPanelView(account, order, today, records, timeZone, reprintCount = 0, copiesSince = null) {
  const denied = receiptDenied(account, order, today);
  const latest = records[0] ?? null;
  const reprintDeniedResult = reprintDenied(account, order, today, latest);
  const iso = (at) => new Date(at).toISOString();
  return {
    canGenerate: denied === null,
    deniedReason: denied?.reason ?? null,
    accountNursery: account.role === 'finance' ? null : (account.nursery ?? null),
    timeZone,
    canReprint: reprintDeniedResult === null,
    reprintDeniedReason: reprintDeniedResult?.reason ?? null,
    reprintCount,
    latest: latest ? {
      kind: latest.kind,
      reprintNo: latest.kind === 'reprint' ? latest.reprintNo : null,
      handoverAt: iso(latest.kind === 'reprint' ? latest.handoverAt : latest.at),
    } : null,
    copiesSince,
    // 009 计划 4.5：全部记录；idAt 为当时单号，copy 为 kept（有留底）／none（上线前的重打）／null（生成记录）
    records: records.map((r) => {
      const reprinted = r.kind === 'reprint';
      const copy = reprinted ? (r.hasCopy ? 'kept' : 'none') : null;
      return {
        at: iso(r.at), byName: r.byName, byLogin: r.byLogin, kind: r.kind, reprintNo: reprinted ? r.reprintNo : null,
        idAt: r.idAt ?? null, copy, copyFileName: copy === 'kept' ? reprintCopyFileName(r.idAt, r.reprintNo) : null,
      };
    }),
  };
}
