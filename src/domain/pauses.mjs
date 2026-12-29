// 参展暂停（规格 FR-001～FR-010、FR-018、BR-1；计划 4.1、4.2）。
// 暂停记录 pause = { startsOn, returnsOn, revokedOn? }；pauses / others 为有效暂停（已撤销的不在内）。
// 校验函数返回 [{ field, code, message, args? }]，几项同时不合要求时全部列出；message 中的日期为 YYYY-MM-DD，
// 页面按 args 用 Intl.DateTimeFormat 组织文字（计划 D-12）。

import { isCalendarDate } from './dates.mjs';
import { pauseDays } from './pause-days.mjs';
import { custodyStart } from './status.mjs';
import { earliestTransferOn } from './transfer.mjs';
import { rulesOn } from './rule-versions.mjs';

export { isPauseDay, nthCountedDayAfter, countCountedDays, pauseDays } from './pause-days.mjs';

export const MAX_PAUSE_DAYS = 14;
export const MAX_PAUSES_PER_YEAR = 2;

const yearOf = (date) => Number(date.slice(0, 4));

/** revoked 已撤销 / upcoming 未开始 / active 参展中 / returned 已回园。 */
export function pauseState(pause, today) {
  if (pause.revokedOn) return 'revoked';
  if (today < pause.startsOn) return 'upcoming';
  if (today <= pause.returnsOn) return 'active';
  return 'returned';
}

/** 今天落在其中的有效暂停（有效暂停互不重叠，至多一个）；没有时 null。 */
export function activePause(pauses, today) {
  return pauses.find((p) => !p.revokedOn && p.startsOn <= today && today <= p.returnsOn) ?? null;
}

/** date 晚于某次有效暂停的开始日且早于其回园日时返回那次暂停（盆栽不在园），否则 null（FR-018、A-10）。 */
export function blockingPause(date, pauses) {
  return pauses.find((p) => !p.revokedOn && p.startsOn < date && date < p.returnsOn) ?? null;
}

/** { 年份: 有效暂停次数 }，按开始日所在年份计。 */
export function pauseCountsByYear(pauses) {
  const counts = {};
  for (const p of pauses) {
    if (p.revokedOn) continue;
    const y = String(yearOf(p.startsOn));
    counts[y] = (counts[y] ?? 0) + 1;
  }
  return counts;
}

/** 可否登记：null 可以；voided 已作废；status 待处置、已结束不能申请。 */
export function pauseAddDenied(statusCode) {
  if (statusCode === 'voided') return 'voided';
  if (statusCode === 'pending_disposal' || statusCode === 'closed') return 'status';
  return null;
}

/** 可否修改或撤销：按顺序返回第一个原因，都不满足时 null（FR-007、FR-009、A-3）。 */
export function pauseEditDenied(pause, statusCode, today) {
  if (statusCode === 'voided') return 'voided';
  if (statusCode === 'closed') return 'closed';
  if (pause.revokedOn) return 'revoked';
  if (today >= pause.returnsOn) return 'returned';
  return null;
}

const REGRESS_MESSAGES = {
  custody: (a) => `按这次暂停，代管开始日将顺延到 ${a.custodyStart}，晚于今天，单子会从“代管”退回“待取”。状态不能退回，不受理。`,
  pending_disposal: (a) => `按这次暂停，代管满 30 个养护日的最早日期将顺延到 ${a.earliestOn}，晚于转待处置的日期 ${a.transferredOn}，单子会从“待处置”退回“代管”。状态不能退回，不受理。`,
};

/**
 * 状态不能退回（产品负责人的决定 DC-HT-DLV-20261229-E4F04189F92F-0001）：before 为现在的有效暂停，after 为办成之后的。
 * 会退回时返回 { code: 'status_regress', args }，否则 null。
 */
export function statusRegression({ order, before, after, today }) {
  if (order.voidedOn || order.checkOut) return null;
  // 按该单今天适用的版本判断，待处置的单子也一样（003 规格 FR-010；产品负责人决定 DC-HT-DLV-20261229-39A812193A87-0001）
  const rules = rulesOn(today);
  if (order.transferredOn) {
    const earliestBefore = earliestTransferOn(order, rules, before);
    const earliestOn = earliestTransferOn(order, rules, after);
    if (earliestBefore <= order.transferredOn && earliestOn > order.transferredOn) {
      return { code: 'status_regress', args: { from: 'pending_disposal', to: 'custody', earliestOn, transferredOn: order.transferredOn } };
    }
    return null;
  }
  if (today < custodyStart(order, rules, before)) return null;
  const start = custodyStart(order, rules, after);
  if (start > today) return { code: 'status_regress', args: { from: 'custody', to: 'awaiting_pickup', custodyStart: start } };
  return null;
}

function regressError(field, regress) {
  return { field, code: regress.code, message: REGRESS_MESSAGES[regress.args.from](regress.args), args: regress.args };
}

function overlapErrors(field, range, others, startsOn) {
  return others
    .filter((o) => !o.revokedOn && o.startsOn <= range.returnsOn && range.startsOn <= o.returnsOn)
    .map((o) => ({
      field,
      code: 'overlap',
      message: field === 'startsOn'
        ? `开始日期 ${startsOn} 与已登记的 ${o.startsOn} 至 ${o.returnsOn} 暂停重叠，两次暂停的日期不能重叠。`
        : `与已登记的 ${o.startsOn} 至 ${o.returnsOn} 暂停重叠，两次暂停的日期不能重叠。`,
      args: { startsOn: o.startsOn, returnsOn: o.returnsOn },
    }));
}

function tooLong(field, days) {
  return { field, code: 'too_long', message: `单次暂停不能超过 ${MAX_PAUSE_DAYS} 天（首尾都算），现在是 ${days} 天。`, args: { days } };
}

/**
 * 登记一次暂停（FR-003 第 2～5 项，计划 4.1 的表）。others 为本单其他有效暂停；
 * order（pickupDate、transferredOn、checkOut、voidedOn）与 today 供“状态不能退回”判断。
 */
export function validatePause({ startsOn, returnsOn, checkIn, others = [], order = null, today = null }) {
  const errors = [];
  const startOk = isCalendarDate(startsOn);
  const returnOk = isCalendarDate(returnsOn);
  if (!startOk) errors.push({ field: 'startsOn', code: 'invalid_date', message: '开始日期不是有效的日期。' });
  if (!returnOk) errors.push({ field: 'returnsOn', code: 'invalid_date', message: '回园日期不是有效的日期。' });
  if (startOk && startsOn < checkIn) {
    errors.push({ field: 'startsOn', code: 'before_check_in', message: `开始日期 ${startsOn} 早于进园日 ${checkIn}，不能登记。`, args: { checkIn } });
  }
  if (startOk && returnOk) {
    if (returnsOn < startsOn) {
      errors.push({ field: 'returnsOn', code: 'before_start', message: '回园日期不能早于开始日期。' });
    } else {
      const days = pauseDays({ startsOn, returnsOn });
      if (days > MAX_PAUSE_DAYS) errors.push(tooLong('returnsOn', days));
    }
    const range = returnsOn < startsOn ? { startsOn, returnsOn: startsOn } : { startsOn, returnsOn };
    errors.push(...overlapErrors('startsOn', range, others, startsOn));
  }
  const firstSix = errors.length === 0;
  if (startOk) {
    const year = yearOf(startsOn);
    const used = others.filter((o) => !o.revokedOn && yearOf(o.startsOn) === year).length;
    if (used >= MAX_PAUSES_PER_YEAR) {
      errors.push({
        field: 'startsOn', code: 'year_limit',
        message: `这张单开始日在 ${year} 年的参展暂停已登记 ${MAX_PAUSES_PER_YEAR} 次，同一年最多 ${MAX_PAUSES_PER_YEAR} 次，不能再登记。`,
        args: { year },
      });
    }
  }
  if (firstSix && order && today) {
    const before = others.filter((o) => !o.revokedOn);
    const regress = statusRegression({ order, before, after: [...before, { startsOn, returnsOn }], today });
    if (regress) errors.push(regressError('startsOn', regress));
  }
  return errors;
}

/** 修改回园日（FR-005）：开始日不改，所以不查进园日与年份次数。 */
export function validateReturnChange({ pause, newReturnsOn, others = [], order = null, today = null }) {
  if (!isCalendarDate(newReturnsOn)) return [{ field: 'returnsOn', code: 'invalid_date', message: '回园日期不是有效的日期。' }];
  const errors = [];
  if (newReturnsOn < pause.startsOn) {
    errors.push({
      field: 'returnsOn', code: 'before_start',
      message: `回园日期 ${newReturnsOn} 早于开始日期 ${pause.startsOn}，回园日期不能早于开始日期。`, args: { startsOn: pause.startsOn },
    });
  } else {
    const days = pauseDays({ startsOn: pause.startsOn, returnsOn: newReturnsOn });
    if (days > MAX_PAUSE_DAYS) errors.push(tooLong('returnsOn', days));
  }
  const range = { startsOn: pause.startsOn, returnsOn: newReturnsOn < pause.startsOn ? pause.startsOn : newReturnsOn };
  errors.push(...overlapErrors('returnsOn', range, others));
  if (errors.length === 0 && order && today) {
    const rest = others.filter((o) => !o.revokedOn);
    const regress = statusRegression({
      order,
      before: [...rest, { startsOn: pause.startsOn, returnsOn: pause.returnsOn }],
      after: [...rest, { startsOn: pause.startsOn, returnsOn: newReturnsOn }],
      today,
    });
    if (regress) errors.push(regressError('returnsOn', regress));
  }
  return errors;
}
