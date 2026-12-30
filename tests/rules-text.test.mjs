// 口径相关页面文字（003 计划 6、8.2）：两版各断言一次。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES_V2_FROM, shortVer, statusRulesParts, closedRulesParts, custodyChangeParts, potsRulesParts, settlementSummaryParts,
  transferAwaitingParts, custodyDaysDetail, transferConfirmText, settlementNoteParts, CHECKOUT_BOUNDARY, RENEW_BOUNDARY, NEW_ORDER_RULES,
} from '../src/web/js/rules-text.mjs';
import { RULES_V2_FROM as DOMAIN_FROM, rulesOn, rulesView } from '../src/domain/rule-versions.mjs';
import { progressText } from '../src/web/js/progress.mjs';

const V1 = rulesView(rulesOn('2027-02-28'));
const V2 = rulesView(rulesOn('2027-03-01'));
/** 片段拼成纯文字（版本标签取其文字，加粗取其文字）。 */
const text = (list) => list.map((p) => (typeof p === 'string' ? p : p.text ?? p.b)).join('');

test('页面的生效日与服务端相同', () => {
  assert.equal(RULES_V2_FROM, DOMAIN_FROM);
});

test('FR-012：版本简写标签', () => {
  assert.deepEqual(shortVer(V1), { ver: 1, text: '第 1 版' });
  assert.deepEqual(shortVer(V2), { ver: 2, text: '第 2 版' });
});

test('FR-015：状态判断口径一行（未结束、已结束）', () => {
  assert.equal(text(statusRulesParts(V1)), '状态按 老口径（第 1 版） 判断：约定取回日之后第 1～7 个养护日待取，第 8 个起代管。');
  assert.equal(text(statusRulesParts(V2)), '状态按 新口径（第 2 版，2027 年 3 月 1 日起） 判断：约定取回日之后第 1～5 个养护日待取，第 6 个起代管。');
  assert.deepEqual(statusRulesParts(V2)[1], { ver: 2, text: V2.name });
  assert.equal(text(closedRulesParts(V1)), '这张单已结算，按 老口径（第 1 版） 计算（按出园日判断）。');
  assert.equal(text(closedRulesParts(V2)), '这张单已结算，按 新口径（第 2 版，2027 年 3 月 1 日起） 计算（按出园日判断）。');
});

test('FR-016：代管起算对比一行', () => {
  assert.equal(text(custodyChangeParts({ current: '2027-02-16', previous: '2027-02-18' })), '按新口径，代管从 2027-02-16 起算（老口径下为 2027-02-18）。');
});

test('FR-017：盆栽区大盆说明', () => {
  assert.equal(text(potsRulesParts(V1, true)), '按 老口径（第 1 版）：盆径 40 厘米及以上为大盆。（已结束的单按结算时的口径）');
  assert.equal(text(potsRulesParts(V2, false)), '按 新口径（第 2 版，2027 年 3 月 1 日起）：盆径 35 厘米及以上为大盆。（未结束的单按今天适用的口径）');
});

test('FR-018、FR-008：结算摘要版本、待取时的转待处置说明', () => {
  assert.equal(text(settlementSummaryParts(V1)), '按 老口径（第 1 版） 计算。');
  assert.equal(text(transferAwaitingParts(V1)), '现在是待取，转为代管后才能转入待处置。下面的日期按 老口径（第 1 版） 推算。');
  assert.equal(text(transferAwaitingParts(V2)), '现在是待取，转为代管后才能转入待处置。下面的日期按 新口径（第 2 版，2027 年 3 月 1 日起） 推算。');
});

test('AC7、AC12：条件“代管满 30 个养护日”的说明', () => {
  assert.equal(custodyDaysDetail({ key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-07-07' }), '现在代管第 30 个养护日 · 最早可转日期 2027-07-07');
  assert.equal(custodyDaysDetail({ key: 'custody_days', result: 'met', custodyDay: 31 }), '现在代管第 31 个养护日');
  assert.equal(custodyDaysDetail({ key: 'custody_days', result: 'unmet', custodyDay: 0, earliestOn: '2027-03-20' }), '还没有进入代管 · 最早可转日期 2027-03-20');
});

test('FR-019：转待处置确认页当前状态', () => {
  assert.equal(transferConfirmText(30, { ...V2, custodyStart: '2027-06-07' }), '代管第 30 个养护日（按 新口径（第 2 版，2027 年 3 月 1 日起），代管从 2027-06-07 起算）');
});

test('FR-013、AC6、AC9：结算明细顶部说明（出园日 / 续寄日，两版）', () => {
  const v2 = settlementNoteParts({ checkOut: '2027-03-02', pickupDate: '2027-02-20', rules: { ...V2, custodyStart: '2027-02-26' } });
  assert.equal(text(v2.first), '这张单按 新口径（第 2 版，2027 年 3 月 1 日起） 计算：出园日 2027-03-02 在 2027-03-01 及以后，整张单（包括 3 月 1 日以前的养护日）都按新口径计算。');
  assert.equal(text(v2.second), '大盆：盆径 35 厘米及以上 ×1.5；约定取回日之后第 1～5 个养护日待取，第 6 个起代管。本单代管从 2027-02-26 起算（约定取回日 2027-02-20 之后第 6 个养护日）。');
  const v1 = settlementNoteParts({ checkOut: '2027-02-25', pickupDate: '2027-02-22', rules: { ...V1, custodyStart: '2027-03-02' } }, 'renewOn');
  assert.equal(text(v1.first), '这张单按 老口径（第 1 版） 计算：续寄日 2027-02-25 早于 2027-03-01，按老口径计算。');
  assert.equal(text(v1.second), '大盆：盆径 40 厘米及以上 ×1.5；约定取回日之后第 1～7 个养护日待取，第 8 个起代管。本单代管从 2027-03-02 起算（约定取回日 2027-02-22 之后第 8 个养护日）。');
});

test('FR-014、FR-021：分界说明与新单说明', () => {
  assert.equal(CHECKOUT_BOUNDARY, '出园日在 2027-09-01 及以后的单子按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。');
  assert.equal(RENEW_BOUNDARY, '续寄日（即原单出园日）在 2027-09-01 及以后，原单按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认续寄”无关。');
  assert.equal(NEW_ORDER_RULES, '新单是一张独立的单子，日后出园时按它自己的出园日判断口径。');
});

test('AC12 细化：待取进度用 daysToCustody，“1 天后转代管”', () => {
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 7, daysToCustody: 1 }), '过约定取回日第 7 天，1 天后转代管');
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 0, daysToCustody: 6 }), '今天是约定取回日');
});
