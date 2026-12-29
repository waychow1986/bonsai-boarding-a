// 日历日工具。日期一律是 YYYY-MM-DD 字符串（苗圃所在地的日历日，不含时刻），按 UTC 纪元日计算，不经本地时区。

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function isCalendarDate(value) {
  if (typeof value !== 'string') return false;
  const m = DATE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

function toEpochDay(value) {
  const m = DATE.exec(value);
  if (!m) throw new Error('日期格式不对');
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS);
}

function fromEpochDay(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date, n) {
  return fromEpochDay(toEpochDay(date) + n);
}

/** a − b，单位天。 */
export function diffDays(a, b) {
  return toEpochDay(a) - toEpochDay(b);
}

/** 0 = 周日 … 6 = 周六 */
export function weekdayIndex(date) {
  return new Date(toEpochDay(date) * DAY_MS).getUTCDay();
}

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** 某一时刻在指定时区下的日历日。 */
export function todayIn(timeZone, instant) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 指定时区里某日 12:00 对应的时刻。 */
function noonIn(timeZone, date) {
  const guess = Date.UTC(...date.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))), 12);
  // 求该时区相对 UTC 的偏移：把 guess 按该时区格式化回来比较
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(guess));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asLocal = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return new Date(guess - (asLocal - guess));
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * 测试时钟请求头的取值：带时区的 ISO 8601 时刻；allowDate 为真时也可只写日期（取该日在苗圃时区的 12:00）。
 * 不合格式时返回 null。
 */
export function parseClockValue(value, timeZone, allowDate) {
  if (typeof value !== 'string') return null;
  if (allowDate && DATE.test(value)) {
    return isCalendarDate(value) ? noonIn(timeZone, value) : null;
  }
  if (!ISO_INSTANT.test(value) || !isCalendarDate(value.slice(0, 10))) return null;
  const t = new Date(value);
  return Number.isNaN(t.getTime()) ? null : t;
}
