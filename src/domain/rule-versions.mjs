// 两版计费与代管口径（规格 BR-1、BR-2、BR-5、FR-012、FR-020；计划 4.1、D-1）。
// 版本只由日期决定：不存库、不读配置或环境变量、没有请求参数入口（不能切换口径）。

/** 第 2 版口径的生效日（含当天）。 */
export const RULES_V2_FROM = '2027-03-01';

/** “代管满 30 个养护日”，两版相同（BR-3）。 */
export const CUSTODY_DAYS_BEFORE_TRANSFER = 30;

const V1 = Object.freeze({ version: 1, name: '老口径（第 1 版）', shortName: '第 1 版', largePotCm: 40, custodyFromDay: 8 });
const V2 = Object.freeze({ version: 2, name: '新口径（第 2 版，2027 年 3 月 1 日起）', shortName: '第 2 版', largePotCm: 35, custodyFromDay: 6 });

export const RULE_VERSIONS = Object.freeze([V1, V2]);

/** date（YYYY-MM-DD）适用的版本：不早于 2027-03-01 为第 2 版，否则第 1 版。 */
export function rulesOn(date) {
  return date >= RULES_V2_FROM ? V2 : V1;
}

/** 已结束的单子按出园日，其余（含已作废）按今天。 */
export function rulesForOrder(order, today) {
  return rulesOn(order.checkOut ?? today);
}

/** 接口下发的版本形状（计划 5.1 RulesView）。 */
export function rulesView(rules) {
  return {
    version: rules.version,
    name: rules.name,
    shortName: rules.shortName,
    effectiveFrom: RULES_V2_FROM,
    largePotCm: rules.largePotCm,
    custodyFromDay: rules.custodyFromDay,
  };
}
