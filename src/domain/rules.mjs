// 输入校验（规格 FR-041、FR-060、FR-072；计划 4.4）。返回 [{ field, code, message }]，空数组表示通过；
// 几个条件同时不合要求时全部返回。

import { isCalendarDate } from './dates.mjs';

export function validateNotice({ date, checkIn, today, existingDates }) {
  if (!isCalendarDate(date)) return [{ field: 'date', code: 'invalid_date', message: '通知日期不是有效的日期。' }];
  const errors = [];
  if (date > today) errors.push({ field: 'date', code: 'after_today', message: `通知日期 ${date} 晚于今天 ${today}，不能记录。` });
  if (date < checkIn) errors.push({ field: 'date', code: 'before_check_in', message: `通知日期 ${date} 早于进园日 ${checkIn}，不能记录。` });
  if (existingDates.includes(date)) errors.push({ field: 'date', code: 'duplicate_date', message: `${date} 已经记录过一次通知，同一天不能重复记录。` });
  return errors;
}

/** 出园日：不早于进园日、不晚于今天。 */
export function checkOutDateErrors(checkOut, checkIn, today) {
  if (!isCalendarDate(checkOut)) return ['invalid_date'];
  const codes = [];
  if (checkOut < checkIn) codes.push('before_check_in');
  if (checkOut > today) codes.push('after_today');
  return codes;
}

export function validateCheckOut({ checkOut, checkIn, today }) {
  const messages = {
    invalid_date: () => '出园日不是有效的日期。',
    before_check_in: () => `出园日 ${checkOut} 早于进园日 ${checkIn}，请重新选择。`,
    after_today: () => `出园日 ${checkOut} 晚于今天 ${today}，请重新选择。`,
  };
  return checkOutDateErrors(checkOut, checkIn, today).map((code) => ({ field: 'checkOut', code, message: messages[code]() }));
}

export function validateRenewal({ renewOn, checkIn, today, newOrderId, newOrderIdExists, newPickupDate }) {
  const messages = {
    invalid_date: () => '续寄日不是有效的日期。',
    before_check_in: () => `续寄日 ${renewOn} 早于原单进园日 ${checkIn}，请重新选择。`,
    after_today: () => `续寄日 ${renewOn} 晚于今天 ${today}，请重新选择。`,
  };
  const errors = checkOutDateErrors(renewOn, checkIn, today).map((code) => ({ field: 'renewOn', code, message: messages[code]() }));
  if (typeof newOrderId !== 'string' || newOrderId.trim() === '') {
    errors.push({ field: 'newOrderId', code: 'required', message: '请填写新寄养单号。' });
  } else if (newOrderIdExists) {
    errors.push({ field: 'newOrderId', code: 'exists', message: `寄养单 ${newOrderId} 已存在，请换一个单号。` });
  }
  if (!isCalendarDate(newPickupDate)) {
    errors.push({ field: 'newPickupDate', code: 'invalid_date', message: '新约定取回日不是有效的日期。' });
  } else if (isCalendarDate(renewOn) && newPickupDate <= renewOn) {
    errors.push({ field: 'newPickupDate', code: 'not_after_renew_on', message: `新约定取回日必须晚于续寄日 ${renewOn}。` });
  }
  return errors;
}
