// 计费（规格 FR-064、FR-065、FR-014～FR-017、FR-019；计划 4.3、5.4）。预览与确认共用这一个函数。
// 有效暂停（order.pauses）的日子不计养护日、不计费、不加价；保底按扣除后的养护日判断。
// 只在 (checkIn, checkOut] 内有暂停日时才带暂停字段，没有暂停日时输出与上线前逐字相同（D-17）。

import { addDays, diffDays } from './dates.mjs';
import { parseDecimal, rescale, formatAmount, roundToJiao, formatDecimal, decimalAtLeast } from './decimal.mjs';
import { custodyStart as custodyStartOf } from './status.mjs';
import { isPauseDay } from './pause-days.mjs';
import { rulesOn, rulesView, savedRules } from './rule-versions.mjs';

export const MINIMUM_CARE_DAYS = 3;

function dayType(order, date, custodyStart, pauses) {
  if (isPauseDay(date, pauses)) return 'pause';
  if (order.transferredOn && date >= order.transferredOn) return 'disposal_surcharge';
  if (date >= custodyStart) return 'custody_surcharge';
  return 'normal';
}

/**
 * 按出园日 checkOut 结算 order（调用方保证 checkOut ≥ checkIn）。
 * 金额以“半个 10^−S 元”为整数单位累加，全程不取整；只有合计四舍五入到角。
 */
export function settle(order, checkOut, kind = 'preview') {
  const pauses = order.pauses ?? [];
  const spanDays = Math.max(0, diffDays(checkOut, order.checkIn));
  // 整张单按出园日（续寄时为续寄日）所在的版本计算（003 规格 BR-5、FR-001）
  const rules = rulesOn(checkOut);
  const custodyStart = custodyStartOf(order, rules, pauses);
  const types = [];
  for (let i = 1; i <= spanDays; i += 1) {
    const date = addDays(order.checkIn, i);
    types.push([date, dayType(order, date, custodyStart, pauses)]);
  }
  const pauseDays = types.filter(([, t]) => t === 'pause').length;
  const careDays = spanDays - pauseDays;
  const minimumFillDays = Math.max(0, MINIMUM_CARE_DAYS - careDays);

  const prices = order.pots.map((pot) => parseDecimal(pot.dailyPrice));
  const scale = Math.max(2, ...prices.map((p) => p.scale));
  const pots = order.pots.map((pot, i) => {
    const isLarge = decimalAtLeast(pot.diameterCm, rules.largePotCm);
    const p = rescale(prices[i], scale);
    const dayHalf = p * (isLarge ? 3n : 2n); // 当天单价（半单位）
    return { pot, isLarge, dayHalf, surHalf: dayHalf * 2n, total: 0n, counts: { normal: 0, custody_surcharge: 0, disposal_surcharge: 0, minimum_fill: 0, pause: 0 } };
  });

  const daily = [];
  const ranges = [];
  let surchargeDays = 0;
  const push = (date, fillIndex, type) => {
    const surcharge = type === 'custody_surcharge' || type === 'disposal_surcharge';
    if (surcharge) surchargeDays += 1;
    const amounts = pots.map((p) => {
      const half = type === 'pause' ? 0n : surcharge ? p.surHalf : p.dayHalf;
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

  for (const [date, type] of types) push(date, null, type);
  for (let i = 1; i <= minimumFillDays; i += 1) push(null, i, 'minimum_fill');
  if (minimumFillDays > 0) ranges.push({ from: null, to: null, days: minimumFillDays, type: 'minimum_fill' });

  const sum = pots.reduce((acc, p) => acc + p.total, 0n);
  const settlement = {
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
      ...(pauseDays > 0 ? { pause: { days: p.counts.pause } } : {}),
    })),
    potsSum: formatAmount(sum, scale),
    total: roundToJiao(sum, scale),
    ranges,
    daily,
  };
  if (pauseDays > 0) settlement.pauseDays = pauseDays;
  return settlement;
}

/**
 * 结算所用的版本（计划 5.1 SettlementRules）：另给本单在该版下的代管开始日（含暂停顺延）。
 * 没给 savedVersion（预览、刚确认的响应）时按出园日选版本；给了（含 null，即读已保存的结算）时按保存的版本，
 * 为空按上一版代码的规则（006 计划 4.2）。只出现在接口响应里，不写入 settlements.detail（003 计划 D-3）。
 */
export function settlementRules(order, checkOut, savedVersion) {
  const rules = savedVersion === undefined ? rulesOn(checkOut) : savedRules(savedVersion, checkOut);
  return { ...rulesView(rules), custodyStart: custodyStartOf(order, rules) };
}
