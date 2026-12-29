// 计费（规格 FR-064、FR-065；计划 4.2、5.4）。预览与确认共用这一个函数。

import { addDays, diffDays } from './dates.mjs';
import { parseDecimal, rescale, formatAmount, roundToJiao, formatDecimal, decimalAtLeast } from './decimal.mjs';
import { CUSTODY_START_OFFSET } from './status.mjs';

export const MINIMUM_CARE_DAYS = 3;
export const LARGE_POT_CM = 40;

function dayType(order, date, custodyStart) {
  if (order.transferredOn && date >= order.transferredOn) return 'disposal_surcharge';
  if (date >= custodyStart) return 'custody_surcharge';
  return 'normal';
}

/**
 * 按出园日 checkOut 结算 order（调用方保证 checkOut ≥ checkIn）。
 * 金额以“半个 10^−S 元”为整数单位累加，全程不取整；只有合计四舍五入到角。
 */
export function settle(order, checkOut, kind = 'preview') {
  const careDays = Math.max(0, diffDays(checkOut, order.checkIn));
  const custodyStart = addDays(order.pickupDate, CUSTODY_START_OFFSET);
  const minimumFillDays = Math.max(0, MINIMUM_CARE_DAYS - careDays);

  const prices = order.pots.map((pot) => parseDecimal(pot.dailyPrice));
  const scale = Math.max(2, ...prices.map((p) => p.scale));
  const pots = order.pots.map((pot, i) => {
    const isLarge = decimalAtLeast(pot.diameterCm, LARGE_POT_CM);
    const p = rescale(prices[i], scale);
    const dayHalf = p * (isLarge ? 3n : 2n); // 当天单价（半单位）
    return { pot, isLarge, dayHalf, surHalf: dayHalf * 2n, total: 0n, counts: { normal: 0, custody_surcharge: 0, disposal_surcharge: 0, minimum_fill: 0 } };
  });

  const daily = [];
  const ranges = [];
  let surchargeDays = 0;
  const push = (date, fillIndex, type) => {
    const surcharge = type === 'custody_surcharge' || type === 'disposal_surcharge';
    if (surcharge) surchargeDays += 1;
    const amounts = pots.map((p) => {
      const half = surcharge ? p.surHalf : p.dayHalf;
      p.total += half;
      p.counts[type] += 1;
      return formatAmount(half, scale);
    });
    daily.push({ date, fillIndex, type, amounts });
    const last = ranges.at(-1);
    if (date && last && last.type === type && last.to && addDays(last.to, 1) === date) {
      last.to = date;
      last.days += 1;
    } else if (date) {
      ranges.push({ from: date, to: date, days: 1, type });
    }
  };

  for (let i = 1; i <= careDays; i += 1) {
    const date = addDays(order.checkIn, i);
    push(date, null, dayType(order, date, custodyStart));
  }
  for (let i = 1; i <= minimumFillDays; i += 1) push(null, i, 'minimum_fill');
  if (minimumFillDays > 0) ranges.push({ from: null, to: null, days: minimumFillDays, type: 'minimum_fill' });

  const sum = pots.reduce((acc, p) => acc + p.total, 0n);
  return {
    orderId: order.id,
    kind,
    checkIn: order.checkIn,
    pickupDate: order.pickupDate,
    checkOut,
    careDays,
    minimumFillDays,
    surchargeDays,
    pots: pots.map((p) => ({
      seq: p.pot.seq,
      diameterCm: formatDecimal(p.pot.diameterCm),
      dailyPrice: formatDecimal(p.pot.dailyPrice, 2),
      multiplier: p.isLarge ? '1.5' : '1',
      isLarge: p.isLarge,
      normal: { days: p.counts.normal, unitPrice: formatAmount(p.dayHalf, scale) },
      custodySurcharge: { days: p.counts.custody_surcharge, unitPrice: formatAmount(p.surHalf, scale) },
      disposalSurcharge: { days: p.counts.disposal_surcharge, unitPrice: formatAmount(p.surHalf, scale) },
      minimumFill: { days: p.counts.minimum_fill, unitPrice: formatAmount(p.dayHalf, scale) },
      amount: formatAmount(p.total, scale),
    })),
    potsSum: formatAmount(sum, scale),
    total: roundToJiao(sum, scale),
    ranges,
    daily,
  };
}
