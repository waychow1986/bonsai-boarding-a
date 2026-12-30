// 寄养单状态（规格 FR-010～FR-013、BR-2；计划 4.1、4.2）。order 需要 checkIn、pickupDate、checkOut、transferredOn（可空），
// 可选 pauses（有效暂停，缺省为空）与 voidedOn。没有暂停时结果与上线前逐字相同（IMP-1）。

import { addDays, diffDays } from './dates.mjs';
import { nthCountedDayAfter, countCountedDays } from './pause-days.mjs';
import { rulesForOrder, rulesOn, previousRules, effectiveFromOf } from './rule-versions.mjs';

export const STATUS_LABELS = {
  boarding: '在养',
  awaiting_pickup: '待取',
  custody: '代管',
  pending_disposal: '待处置',
  closed: '已结束',
  voided: '已作废',
};

export const STATUS_ORDER = ['boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed'];

/**
 * 代管开始日：从约定取回日次日起数第 rules.custodyFromDay 个不是暂停日的日子
 * （没有暂停时第 1 版为约定取回日 + 8，第 2 版为 + 6，第 3 版为 + 4；003 计划 4.2）。
 */
export function custodyStart(order, rules, pauses = order.pauses ?? []) {
  return nthCountedDayAfter(order.pickupDate, rules.custodyFromDay, pauses);
}

/** 因参展暂停顺延的天数（相对没有暂停时的代管开始日）。 */
function postponedOf(order, rules, start) {
  return diffDays(start, addDays(order.pickupDate, rules.custodyFromDay));
}

/**
 * 今天适用的版本与它的上一版之间代管开始日的对比（003 规格 FR-016、A-2；006 计划 4.3）：今天的版本不是第 1 版、
 * 约定取回日早于今天这一版的生效日、未作废、未结束、未转待处置时返回 { current, previous }，否则 null。
 */
export function custodyStartChange(order, today) {
  if (order.voidedOn || order.checkOut || order.transferredOn) return null;
  const current = rulesOn(today);
  const previous = previousRules(current);
  if (!previous || order.pickupDate >= effectiveFromOf(current)) return null;
  return { current: custodyStart(order, current), previous: custodyStart(order, previous) };
}

export function orderStatus(order, today) {
  if (order.voidedOn) {
    return { code: 'voided', label: STATUS_LABELS.voided, voidedOn: order.voidedOn, voidedByName: order.voidedByName ?? null };
  }
  if (order.checkOut) return { code: 'closed', label: STATUS_LABELS.closed, checkOut: order.checkOut };
  if (order.transferredOn) {
    return {
      code: 'pending_disposal',
      label: STATUS_LABELS.pending_disposal,
      transferredOn: order.transferredOn,
      transferredByName: order.transferredByName ?? null,
    };
  }
  const pauses = order.pauses ?? [];
  const rules = rulesForOrder(order, today);
  const start = custodyStart(order, rules, pauses);
  if (today >= start) {
    return { code: 'custody', label: STATUS_LABELS.custody, custodyDay: countCountedDays(addDays(start, -1), today, pauses) };
  }
  const k = diffDays(today, order.pickupDate);
  if (k >= 0) {
    const status = { code: 'awaiting_pickup', label: STATUS_LABELS.awaiting_pickup, overdueDays: k };
    const postponed = postponedOf(order, rules, start);
    if (postponed > 0) status.postponedDays = postponed;
    status.daysToCustody = diffDays(start, today);
    return status;
  }
  return { code: 'boarding', label: STATUS_LABELS.boarding, daysToPickup: -k };
}

/** 状态进度条五项。作废的单子五项都不高亮（LF-010）。 */
export function timeline(order, today) {
  if (order.voidedOn) return STATUS_ORDER.map((status) => ({ status, state: 'inactive', since: null }));
  const current = orderStatus(order, today).code;
  const currentIndex = STATUS_ORDER.indexOf(current);
  const rules = rulesForOrder(order, today);
  const start = custodyStart(order, rules);
  const postponedDays = postponedOf(order, rules, start);
  const since = {
    boarding: order.checkIn,
    awaiting_pickup: order.pickupDate,
    custody: start,
    pending_disposal: order.transferredOn ?? null,
    closed: order.checkOut ?? null,
  };
  // “经过”的判断：已结束看出园日，未结束看今天
  const end = order.checkOut ?? null;
  const passed = {
    boarding: order.checkIn < order.pickupDate,
    awaiting_pickup: end ? end >= order.pickupDate : true,
    custody: end ? end >= start : !!order.transferredOn || today >= start,
    pending_disposal: !!order.transferredOn,
    closed: !!end,
  };
  const withPostpone = (step) => (step.status === 'custody' && step.since && postponedDays > 0 ? { ...step, postponedDays } : step);
  return STATUS_ORDER.map((status, i) => {
    if (i === currentIndex) return withPostpone({ status, state: 'current', since: since[status] });
    if (i > currentIndex) {
      // 在养、待取时代管项带预计开始日（原型：“预计 {日期}（因参展暂停顺延 n 天）”），只读展示
      if (status !== 'custody') return { status, state: 'future', since: null };
      const step = { status, state: 'future', since: null, expectedOn: start };
      return postponedDays > 0 ? { ...step, postponedDays } : step;
    }
    return passed[status] ? withPostpone({ status, state: 'passed', since: since[status] }) : { status, state: 'skipped', since: null };
  });
}
