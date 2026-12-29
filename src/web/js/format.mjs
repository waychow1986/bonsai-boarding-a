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
