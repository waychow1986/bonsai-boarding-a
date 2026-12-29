// 参展暂停的数天工具（计划 4.1 前四项）。状态、转待处置条件、计费与暂停校验共用，单独成文件以免模块循环引用。
// pauses 为一张单的有效暂停 [{ startsOn, returnsOn }]（已撤销的不在内），首尾都算。

import { addDays, diffDays } from './dates.mjs';

/** date 是否落在某次有效暂停中（开始日、回园日都算）。 */
export function isPauseDay(date, pauses = []) {
  return pauses.some((p) => p.startsOn <= date && date <= p.returnsOn);
}

/** 从 base 的次日起逐日数，跳过暂停日，返回第 n 个不是暂停日的日期。 */
export function nthCountedDayAfter(base, n, pauses = []) {
  let date = base;
  let counted = 0;
  while (counted < n) {
    date = addDays(date, 1);
    if (!isPauseDay(date, pauses)) counted += 1;
  }
  return date;
}

/** 区间 (fromExclusive, toInclusive] 中不是暂停日的天数；区间为空时为 0。 */
export function countCountedDays(fromExclusive, toInclusive, pauses = []) {
  const total = diffDays(toInclusive, fromExclusive);
  if (total <= 0) return 0;
  let paused = 0;
  for (const p of pauses) {
    const from = p.startsOn > fromExclusive ? p.startsOn : addDays(fromExclusive, 1);
    const to = p.returnsOn < toInclusive ? p.returnsOn : toInclusive;
    if (to >= from) paused += diffDays(to, from) + 1;
  }
  return total - paused;
}

/** 一次暂停首尾都算共几天。 */
export function pauseDays(pause) {
  return diffDays(pause.returnsOn, pause.startsOn) + 1;
}
