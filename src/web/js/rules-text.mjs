// 口径版本相关的全部页面文字（003 计划第 6 节；规格 FR-012～FR-019、FR-021）。不依赖浏览器，单元测试直接导入。
// 版本全称、简写都取接口下发的 rules.name / rules.shortName（计划 D-4），这里不再写一遍。
// 返回“片段”数组：字符串为普通文字，{ ver, text } 为版本标签（span.ver.v{n}），{ b } 为加粗文字；页面用 dom.mjs 的 parts() 渲染。

/** 第 2 版口径的生效日，与服务端 RULES_V2_FROM 相同（单元测试核对）。 */
export const RULES_V2_FROM = '2027-03-01';

/** 第 3 版口径的生效日，与服务端 RULES_V3_FROM 相同（单元测试核对）。 */
export const RULES_V3_FROM = '2027-09-01';

const ver = (rules, text = rules.name) => ({ ver: rules.version, text });

/** 版本简写标签（合计旁）：“第 1 版”“第 2 版”“第 3 版”。 */
export const shortVer = (rules) => ver(rules, rules.shortName);

const custodyRange = (rules) => `约定取回日之后第 1～${rules.custodyFromDay - 1} 个养护日待取，第 ${rules.custodyFromDay} 个起代管。`;

/** 列表状态标签上方、详情状态进度下方（未结束的单）：FR-015。 */
export function statusRulesParts(rules) {
  return ['状态按 ', ver(rules), ` 判断：${custodyRange(rules)}`];
}

/** 详情状态进度下方（已结束的单）：FR-015。 */
export function closedRulesParts(rules) {
  return ['这张单已结算，按 ', ver(rules), ' 计算（按出园日判断）。'];
}

/**
 * 改按今天的版本后代管开始日提前的说明：003 FR-016、006 FR-021。rules 为今天适用的版本；
 * 第 3 版与第 2 版对比，第 2 版（或没给 rules）沿用原句（006 计划 D-5）。
 */
export function custodyChangeParts(change, rules) {
  if (rules?.version === 3) return ['按第 3 版口径，代管从 ', { b: change.current }, ` 起算（第 2 版口径下为 ${change.previous}）。`];
  return ['按新口径，代管从 ', { b: change.current }, ` 起算（老口径下为 ${change.previous}）。`];
}

/** 详情“盆栽”区下方：FR-017。closed 为已结束的单。 */
export function potsRulesParts(rules, closed) {
  return ['按 ', ver(rules), `：盆径 ${rules.largePotCm} 厘米及以上为大盆。`, closed ? '（已结束的单按结算时的口径）' : '（未结束的单按今天适用的口径）'];
}

/** 详情“结算”区（已结束）合计下方：FR-018。 */
export function settlementSummaryParts(rules) {
  return ['按 ', ver(rules), ' 计算。'];
}

/** 详情“转待处置”区，待取时标题下：FR-008。 */
export function transferAwaitingParts(rules) {
  return ['现在是待取，转为代管后才能转入待处置。下面的日期按 ', ver(rules), ' 推算。'];
}

/** 条件“代管满 30 个养护日”的说明：待取时 custodyDay 为 0（计划 5.4）。 */
export function custodyDaysDetail(item) {
  const earliest = item.result === 'unmet' ? ` · 最早可转日期 ${item.earliestOn}` : '';
  if (item.custodyDay === 0) return `还没有进入代管${earliest}`;
  return `现在代管第 ${item.custodyDay} 个养护日${earliest}`;
}

/** 转待处置确认页“当前状态”：FR-019。 */
export function transferConfirmText(custodyDay, rules) {
  return `代管第 ${custodyDay} 个养护日（按 ${rules.name}，代管从 ${rules.custodyStart} 起算）`;
}

/**
 * 结算明细顶部的口径说明：FR-013。s 为结算（带 rules），basis 为 'checkOut'（出园日）或 'renewOn'（续寄日）。
 * 返回 { first, second } 两句的片段。
 */
export function settlementNoteParts(s, basis = 'checkOut') {
  const r = s.rules;
  const dateName = basis === 'renewOn' ? '续寄日' : '出园日';
  const why = {
    3: `${dateName} ${s.checkOut} 在 ${RULES_V3_FROM} 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。`,
    2: `${dateName} ${s.checkOut} 在 ${RULES_V2_FROM} 及以后，整张单（包括 3 月 1 日以前的养护日）都按新口径计算。`,
  }[r.version] ?? `${dateName} ${s.checkOut} 早于 ${RULES_V2_FROM}，按老口径计算。`;
  return {
    first: ['这张单按 ', { b: r.name }, ` 计算：${why}`],
    second: [`大盆：盆径 ${r.largePotCm} 厘米及以上 ×1.5；${custodyRange(r)}本单代管从 ${r.custodyStart} 起算（约定取回日 ${s.pickupDate} 之后第 ${r.custodyFromDay} 个养护日）。`],
  };
}

/** 登记出园“出园日”输入框下的分界说明：FR-014。 */
export const CHECKOUT_BOUNDARY = `出园日在 ${RULES_V3_FROM} 及以后的单子按第 3 版计算，${RULES_V2_FROM} 至 2027-08-31 按新口径（第 2 版），早于 ${RULES_V2_FROM} 按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。`;

/** 办理续寄“续寄日”输入框下的分界说明：FR-014。 */
export const RENEW_BOUNDARY = `续寄日（即原单出园日）在 ${RULES_V3_FROM} 及以后，原单按第 3 版计算，${RULES_V2_FROM} 至 2027-08-31 按新口径（第 2 版），早于 ${RULES_V2_FROM} 按老口径（第 1 版）；与哪天点“确认续寄”无关。`;

/** 办理续寄“新单”区：FR-021。 */
export const NEW_ORDER_RULES = '新单是一张独立的单子，日后出园时按它自己的出园日判断口径。';
