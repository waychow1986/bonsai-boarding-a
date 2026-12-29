// 正式寄养单号（规格 FR-031、FR-032、FR-036；计划 4.4）：JY + 两位年份 + 苗圃代码（原样）+ 四位流水。

export const MAX_SERIAL = 9999;

/** 下单日期（YYYY-MM-DD）所在年份。 */
export function orderYear(date) {
  return Number(String(date).slice(0, 4));
}

export function formatOrderId(nursery, year, serial) {
  return `JY${String(year % 100).padStart(2, '0')}${nursery}${String(serial).padStart(4, '0')}`;
}
