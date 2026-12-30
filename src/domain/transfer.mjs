// 转待处置条件（规格 FR-050、FR-051、FR-054、FR-013；人的答案 R12；计划 4.2）。
// “代管满 30 个养护日”数天时不含有效暂停的日子（order.pauses），最早可转日期相应顺延；没有暂停时与上线前相同。

import { orderStatus } from './status.mjs';
import { nthCountedDayAfter } from './pause-days.mjs';
import { diffDays } from './dates.mjs';
import { rulesForOrder, CUSTODY_DAYS_BEFORE_TRANSFER } from './rule-versions.mjs';

export const MIN_VALID_NOTICES = 2;
export const MIN_NOTICE_SPAN_DAYS = 5;

/**
 * 最早可转待处置日期：第 31 个代管养护日，即从约定取回日次日起第 custodyFromDay + 30 个不是暂停日的日子
 * （没有暂停时第 1 版为约定取回日 + 38，第 2 版为 + 36，第 3 版为 + 34；003 计划 4.3）。
 */
export function earliestTransferOn(order, rules, pauses = order.pauses ?? []) {
  return nthCountedDayAfter(order.pickupDate, rules.custodyFromDay + CUSTODY_DAYS_BEFORE_TRANSFER, pauses);
}

/**
 * notices：通知日期（字符串）或带 date 的对象。对代管与待取的单子计算（003 规格 FR-008），其余返回 null。
 * 待取时“代管满 30 个养护日”为 { result: 'unmet', custodyDay: 0, earliestOn }，allMet 恒为 false。
 */
export function transferConditions(order, notices, today) {
  const status = orderStatus(order, today);
  if (status.code !== 'custody' && status.code !== 'awaiting_pickup') return null;
  const custodyDay = status.code === 'custody' ? status.custodyDay : 0;
  const dates = notices.map((n) => (typeof n === 'string' ? n : n.date)).sort();
  const valid = dates.filter((d) => d >= order.pickupDate);
  const ignoredDates = dates.filter((d) => d < order.pickupDate);

  const earliestOn = earliestTransferOn(order, rulesForOrder(order, today));
  const custody = status.code === 'custody' && today >= earliestOn
    ? { key: 'custody_days', result: 'met', custodyDay }
    : { key: 'custody_days', result: 'unmet', custodyDay, earliestOn };
  const count = { key: 'notice_count', result: valid.length >= MIN_VALID_NOTICES ? 'met' : 'unmet', validCount: valid.length, ignoredDates };
  let span;
  if (valid.length < MIN_VALID_NOTICES) {
    span = { key: 'notice_span', result: 'undetermined', validCount: valid.length };
  } else {
    const first = valid[0];
    const last = valid.at(-1);
    const spanDays = diffDays(last, first);
    span = { key: 'notice_span', result: spanDays >= MIN_NOTICE_SPAN_DAYS ? 'met' : 'unmet', first, last, spanDays };
  }
  const items = [custody, count, span];
  return {
    allMet: items.every((i) => i.result === 'met'),
    items,
    unmet: items.filter((i) => i.result === 'unmet').map((i) => i.key),
  };
}
