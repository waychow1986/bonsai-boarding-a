// 一起结账的文字与按角累加（005 计划 6.4、6.5、6.6）。本模块不依赖浏览器接口，单元测试直接导入。

/** 一位小数的金额文字逐个相加：换成角的整数相加再写回一位小数，不用浮点（AC-113）。 */
export function sumYuan(totals) {
  let jiao = 0n;
  for (const t of totals) {
    const m = /^(-?)(\d+)(?:\.(\d))?$/.exec(String(t));
    if (!m) throw new Error('金额不是一位小数的文字');
    const v = BigInt(m[2]) * 10n + BigInt(m[3] ?? '0');
    jiao += m[1] ? -v : v;
  }
  const neg = jiao < 0n;
  const abs = neg ? -jiao : jiao;
  return `${neg ? '-' : ''}${abs / 10n}.${abs % 10n}`;
}

export const confirmText = (n) => (n > 1 ? `确认 ${n} 张一起出园并结算` : '确认出园并结算');
export const previewTitle = (n) => (n > 1 ? `结算预览（${n} 张一起结账）` : '结算预览');
export const groupSumText = (n, total) => `一起结账 ${n} 张，各单应收相加 ${total} 元`;
export const GROUP_BOUNDARY = '一起结账的每张单都用这个出园日，各自判断口径。';
export const REJECTED_TEXT = '这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。';
export const NO_CUSTOMER_TEXT = '这张单没有客户资料，不能和其他单子一起结账，只能单独出园。客户资料由运维补录。';
export const ONLY_SELF_TEXT = '这位客户在本苗圃没有其他尚未结算的单子，只能单独出园。';
export const FINANCE_DENIED = '财务账号不能办理寄养单业务。';

export const otherNurseryText = (nursery) => `苗圃不同（${nursery}），不能一起结`;

const EXCLUDED = { closed: '已结算', voided: '已作废' };
/** “这位客户另有 A（已结算）、B（已作废），已结算或已作废的单子不能一起结。” */
export function excludedText(list) {
  if (!list.length) return null;
  return `这位客户另有 ${list.map((x) => `${x.id}（${EXCLUDED[x.status]}）`).join('、')}，已结算或已作废的单子不能一起结。`;
}

/** 结算明细页、详情页的一起结账说明条（LF-013）：{ before, others, after }，others 为同组其他单号。 */
export function groupBannerText(group, currentId) {
  return {
    before: '这张单与 ',
    others: group.orderIds.filter((x) => x !== currentId),
    middle: ` 一起结账，标识 `,
    after: `，这一组的总额 ${group.total} 元。这张单的金额按它自己计算。`,
  };
}

/** 结果页的说明（FR-100）。 */
export const doneNote = (nursery, monthText) => `每张单的应收与单独按同一出园日结账时相同；这几张单会出现在 ${nursery} ${monthText}的对账单里，并带同一个标识。`;

/** 预览中保底补足的金额：Σ 各盆 minimumFill.unitPrice × days（十进制文字，BigInt，不取整，至少两位小数）。 */
export function fillAmount(settlement) {
  let units = 0n;
  let scale = 2;
  const parsed = settlement.pots.map((p) => {
    const m = /^(\d+)(?:\.(\d+))?$/.exec(p.minimumFill.unitPrice);
    const frac = m[2] ?? '';
    scale = Math.max(scale, frac.length);
    return { digits: m[1] + frac, frac: frac.length, days: BigInt(p.minimumFill.days) };
  });
  for (const p of parsed) units += BigInt(p.digits) * 10n ** BigInt(scale - p.frac) * p.days;
  const s = units.toString().padStart(scale + 1, '0');
  let frac = s.slice(-scale);
  while (frac.length > 2 && frac.endsWith('0')) frac = frac.slice(0, -1);
  return `${s.slice(0, -scale)}.${frac}`;
}
