// 日期显示：用浏览器自带的 Intl.DateTimeFormat（组织决定），按规格文案拼成“7 月 9 日”（计划 RISK-2）。

const MONTH_DAY = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const WEEKDAY = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', weekday: 'short' });

function asDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

/** 2027-07-09 → “7 月 9 日” */
export function monthDay(date) {
  const parts = MONTH_DAY.formatToParts(asDate(date));
  const month = parts.find((p) => p.type === 'month').value;
  const day = parts.find((p) => p.type === 'day').value;
  return `${month} 月 ${day} 日`;
}

/** 2027-07-09 → “周五” */
export function weekday(date) {
  return WEEKDAY.format(asDate(date));
}

export const dash = (value) => (value === null || value === undefined || value === '' ? '—' : value);

/** 2027-07-01、2027-07-10 → “7 月 1 日至 7 月 10 日” */
export function dateRange(from, to) {
  return `${monthDay(from)}至 ${monthDay(to)}`;
}

/** 2027-07-09 → 2027 */
export const yearOf = (date) => Number(String(date).slice(0, 4));

// 005（FR-115）：完整日期与年月，同样用 Intl.DateTimeFormat('zh-CN') 生成。
const FULL_DATE = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
const YEAR_MONTH = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'numeric' });
const part = (parts, type) => parts.find((p) => p.type === type).value;

/** 2027-06-10 → “2027 年 6 月 10 日” */
export function fullDate(date) {
  const parts = FULL_DATE.formatToParts(asDate(date));
  return `${part(parts, 'year')} 年 ${part(parts, 'month')} 月 ${part(parts, 'day')} 日`;
}

/** 2027-06 → “2027 年 6 月” */
export function yearMonth(month) {
  const parts = YEAR_MONTH.formatToParts(asDate(`${month}-01`));
  return `${part(parts, 'year')} 年 ${part(parts, 'month')} 月`;
}

/** 某一时刻在指定时区的“YYYY-MM-DD HH:mm”（导出时间，A-6）。 */
export function localMinute(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(instant);
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')} ${part(parts, 'hour')}:${part(parts, 'minute')}`;
}
