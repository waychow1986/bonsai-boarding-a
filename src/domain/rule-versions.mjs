// 三版计费与代管口径（003 规格 BR-1、BR-2、BR-5；006 规格 FR-001～FR-004、FR-009、FR-022；006 计划 4.1）。
// 选用版本只由日期决定；已结算单子所用版本存于 settlements.rules_version（计划 006 D-1，技术负责人已接受此约定变更）。
// 不读配置或环境变量，没有请求参数入口（不能切换口径）。

/** 第 2 版口径的生效日（含当天）。 */
export const RULES_V2_FROM = '2027-03-01';

/** 第 3 版口径的生效日（含当天）。 */
export const RULES_V3_FROM = '2027-09-01';

/** “代管满 30 个养护日”，三版相同（BR-3）。 */
export const CUSTODY_DAYS_BEFORE_TRANSFER = 30;

const V1 = Object.freeze({ version: 1, name: '老口径（第 1 版）', shortName: '第 1 版', largePotCm: 40, custodyFromDay: 8 });
const V2 = Object.freeze({ version: 2, name: '新口径（第 2 版，2027 年 3 月 1 日起）', shortName: '第 2 版', largePotCm: 35, custodyFromDay: 6 });
const V3 = Object.freeze({ version: 3, name: '第 3 版口径（2027 年 9 月 1 日起）', shortName: '第 3 版', largePotCm: 35, custodyFromDay: 4 });

export const RULE_VERSIONS = Object.freeze([V1, V2, V3]);

/** date（YYYY-MM-DD）适用的版本：不早于 2027-09-01 为第 3 版，不早于 2027-03-01 为第 2 版，否则第 1 版。 */
export function rulesOn(date) {
  if (date >= RULES_V3_FROM) return V3;
  return date >= RULES_V2_FROM ? V2 : V1;
}

/** 版本号 1/2/3 对应的版本，其他取值为 null。 */
export function rulesByVersion(version) {
  return RULE_VERSIONS.find((v) => v.version === version) ?? null;
}

/** 本次上线前保存的结算（rules_version 为空）所用的版本：与上一版代码保存时的计算相同（计划 006 D-2）。 */
export function legacySavedRules(checkOut) {
  return checkOut >= RULES_V2_FROM ? V2 : V1;
}

/** 已保存结算所用的版本：有记录按记录，为空按上一版代码的规则。 */
export function savedRules(version, checkOut) {
  return rulesByVersion(version) ?? legacySavedRules(checkOut);
}

/**
 * 未结束的单子（含已作废）按今天；已结束的单子按保存的版本（从库读出的单子带 settledRulesVersion 键，可为 null），
 * 没有该键时（纯函数调用）按出园日。
 */
export function rulesForOrder(order, today) {
  if (!order.checkOut) return rulesOn(today);
  if ('settledRulesVersion' in order) return savedRules(order.settledRulesVersion, order.checkOut);
  return rulesOn(order.checkOut);
}

/** 上一版（第 1 版没有上一版，返回 null）。 */
export function previousRules(rules) {
  return rulesByVersion(rules.version - 1);
}

/** 生效日：第 1 版为 null。 */
export function effectiveFromOf(rules) {
  return { 1: null, 2: RULES_V2_FROM, 3: RULES_V3_FROM }[rules.version];
}

/** 接口下发的版本形状（计划 5.1 RulesView；effectiveFrom 三版都给第 2 版生效日，计划 006 D-3）。 */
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
