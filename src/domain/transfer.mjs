// 转待处置条件（规格 FR-050、FR-051、FR-054；人的答案 R12；计划 4.3）。

import { addDays, diffDays } from './dates.mjs';
import { orderStatus, CUSTODY_START_OFFSET } from './status.mjs';

/** 第 31 个代管养护日起可转：今天 − 约定取回日 ≥ 38。 */
export const TRANSFER_MIN_OFFSET = CUSTODY_START_OFFSET + 30;
export const MIN_VALID_NOTICES = 2;
export const MIN_NOTICE_SPAN_DAYS = 5;

/** notices：通知日期（字符串）或带 date 的对象。只对代管的单子计算，其余返回 null。 */
export function transferConditions(order, notices, today) {
  const status = orderStatus(order, today);
  if (status.code !== 'custody') return null;
  const dates = notices.map((n) => (typeof n === 'string' ? n : n.date)).sort();
  const valid = dates.filter((d) => d >= order.pickupDate);
  const ignoredDates = dates.filter((d) => d < order.pickupDate);

  const k = diffDays(today, order.pickupDate);
  const custody = k >= TRANSFER_MIN_OFFSET
    ? { key: 'custody_days', result: 'met', custodyDay: status.custodyDay }
    : { key: 'custody_days', result: 'unmet', custodyDay: status.custodyDay, earliestOn: addDays(order.pickupDate, TRANSFER_MIN_OFFSET) };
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
