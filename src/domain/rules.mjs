// 输入校验（规格 FR-041、FR-060、FR-072、FR-018、FR-035、FR-044、FR-052；计划 4.5）。返回 [{ field, code, message }]，空数组表示通过；
// 几个条件同时不合要求时全部返回。

import { isCalendarDate, addDays } from './dates.mjs';
import { blockingPause } from './pauses.mjs';

export function validateNotice({ date, checkIn, today, existingDates }) {
  if (!isCalendarDate(date)) return [{ field: 'date', code: 'invalid_date', message: '通知日期不是有效的日期。' }];
  const errors = [];
  if (date > today) errors.push({ field: 'date', code: 'after_today', message: `通知日期 ${date} 晚于今天 ${today}，不能记录。` });
  if (date < checkIn) errors.push({ field: 'date', code: 'before_check_in', message: `通知日期 ${date} 早于进园日 ${checkIn}，不能记录。` });
  if (existingDates.includes(date)) errors.push({ field: 'date', code: 'duplicate_date', message: `${date} 已经记录过一次通知，同一天不能重复记录。` });
  return errors;
}

/** 出园日：不早于进园日、不晚于今天、不落在某次有效暂停的开始日之后回园日之前（in_pause）。 */
export function checkOutDateErrors(checkOut, checkIn, today, pauses = []) {
  if (!isCalendarDate(checkOut)) return ['invalid_date'];
  const codes = [];
  if (checkOut < checkIn) codes.push('before_check_in');
  if (checkOut > today) codes.push('after_today');
  if (blockingPause(checkOut, pauses)) codes.push('in_pause');
  return codes;
}

/** 落在暂停中的说明；what 为“出园日”或“续寄日”，act 为“登记出园”或“办理续寄”。 */
export function inPauseMessage(pause, what, act) {
  return `盆栽还在参展暂停中（${pause.startsOn} 外出，${pause.returnsOn} 回园），${addDays(pause.startsOn, 1)} 至 ${addDays(pause.returnsOn, -1)} 不能作为${what}。请在 ${pause.returnsOn} 回园当天或以后${act}。`;
}

function dateErrors(field, date, checkIn, today, pauses, messages) {
  return checkOutDateErrors(date, checkIn, today, pauses).map((code) => {
    if (code !== 'in_pause') return { field, code, message: messages[code]() };
    const p = blockingPause(date, pauses);
    return { field, code, message: messages.in_pause(p), args: { startsOn: p.startsOn, returnsOn: p.returnsOn } };
  });
}

export function validateCheckOut({ checkOut, checkIn, today, pauses = [] }) {
  return dateErrors('checkOut', checkOut, checkIn, today, pauses, {
    invalid_date: () => '出园日不是有效的日期。',
    before_check_in: () => `出园日 ${checkOut} 早于进园日 ${checkIn}，请重新选择。`,
    after_today: () => `出园日 ${checkOut} 晚于今天 ${today}，请重新选择。`,
    in_pause: (p) => inPauseMessage(p, '出园日', '登记出园'),
  });
}

/** 续寄：新单号由系统给出，请求带了 newOrderId（键存在，不论取值）即 not_allowed（FR-035、D-7）。 */
export function validateRenewal({ renewOn, checkIn, today, pauses = [], newOrderIdGiven = false, newPickupDate }) {
  const errors = dateErrors('renewOn', renewOn, checkIn, today, pauses, {
    invalid_date: () => '续寄日不是有效的日期。',
    before_check_in: () => `续寄日 ${renewOn} 早于原单进园日 ${checkIn}，请重新选择。`,
    after_today: () => `续寄日 ${renewOn} 晚于今天 ${today}，请重新选择。`,
    in_pause: (p) => inPauseMessage(p, '续寄日', '办理续寄'),
  });
  if (newOrderIdGiven) errors.push({ field: 'newOrderId', code: 'not_allowed', message: '新寄养单号由系统给出，不能填写。' });
  if (!isCalendarDate(newPickupDate)) {
    errors.push({ field: 'newPickupDate', code: 'invalid_date', message: '新约定取回日不是有效的日期。' });
  } else if (isCalendarDate(renewOn) && newPickupDate <= renewOn) {
    errors.push({ field: 'newPickupDate', code: 'not_after_renew_on', message: `新约定取回日必须晚于续寄日 ${renewOn}。` });
  }
  return errors;
}

export const VOID_REASON_MAX = 200;

/** 作废原因：必填，去掉首尾空白后最多 200 字（按 Unicode 字符计，D-10）。返回 { errors, value }。 */
export function validateVoidReason(reason) {
  const value = typeof reason === 'string' ? reason.trim() : '';
  if (!value) return { errors: [{ field: 'reason', code: 'required', message: '请填写作废原因。' }], value: null };
  const n = [...value].length;
  if (n > VOID_REASON_MAX) {
    return { errors: [{ field: 'reason', code: 'too_long', message: `作废原因最多 ${VOID_REASON_MAX} 字，现在 ${n} 字。`, args: { length: n } }], value: null };
  }
  return { errors: [], value };
}

/** 转入苗圃：必选、不是当前苗圃、须是系统中已有的苗圃（FR-052、A-8）。 */
export function validateMoveTarget(toNursery, current, nurseries) {
  if (typeof toNursery !== 'string' || toNursery === '') return [{ field: 'toNursery', code: 'required', message: '请选择转入苗圃。' }];
  if (toNursery === current) return [{ field: 'toNursery', code: 'same_nursery', message: '转入苗圃不能是当前苗圃。' }];
  if (!nurseries.includes(toNursery)) return [{ field: 'toNursery', code: 'not_allowed', message: '只能选择系统中已有的苗圃。' }];
  return [];
}

/**
 * 不能作废的原因（计划 D-16）：voided → renewed（带 renewedTo）→ closed → role → null。
 * 续寄的原单一定也已出园，所以先判断续成新单。
 */
export function voidDenied(order, role) {
  if (order.voidedOn) return { reason: 'voided' };
  if (order.renewedTo) return { reason: 'renewed', renewedTo: order.renewedTo };
  if (order.checkOut) return { reason: 'closed' };
  if (role !== 'supervisor') return { reason: 'role' };
  return null;
}
