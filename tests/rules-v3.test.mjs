// 第 3 版口径（2027-09-01 起，第 1～3 个养护日待取、第 4 个起代管）：006 计划 8.2 U-1～U-14。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  rulesOn, rulesForOrder, rulesView, rulesByVersion, legacySavedRules, savedRules, RULES_V3_FROM, RULE_VERSIONS,
} from '../src/domain/rule-versions.mjs';
import { orderStatus, timeline, custodyStartChange } from '../src/domain/status.mjs';
import { transferConditions, earliestTransferOn } from '../src/domain/transfer.mjs';
import { settle, settlementRules } from '../src/domain/billing.mjs';
import { validatePause } from '../src/domain/pauses.mjs';
import {
  RULES_V3_FROM as TEXT_V3_FROM, settlementNoteParts, custodyChangeParts, statusRulesParts, shortVer, closedRulesParts,
} from '../src/web/js/rules-text.mjs';

const order = (checkIn, pickupDate, pots = [['25', '4.00']], extra = {}) => ({
  id: 'T-ORDER', checkIn, pickupDate, checkOut: null, transferredOn: null,
  pots: pots.map(([diameterCm, dailyPrice], i) => ({ seq: i + 1, diameterCm, dailyPrice })), ...extra,
});
const byKey = (r) => Object.fromEntries(r.items.map((i) => [i.key, i]));
const V3_VIEW = {
  version: 3, name: '第 3 版口径（2027 年 9 月 1 日起）', shortName: '第 3 版', effectiveFrom: '2027-03-01', largePotCm: 35, custodyFromDay: 4,
};

test('U-1 FR-001、FR-022：2027-09-01 起第 3 版；版本对象冻结', () => {
  assert.equal(RULES_V3_FROM, '2027-09-01');
  assert.equal(rulesOn('2027-02-28').version, 1);
  assert.equal(rulesOn('2027-03-01').version, 2);
  assert.equal(rulesOn('2027-08-31').version, 2);
  assert.equal(rulesOn('2027-09-01').version, 3);
  assert.equal(rulesOn('2030-01-01').version, 3);
  assert.deepEqual(rulesView(rulesOn('2027-09-01')), V3_VIEW);
  assert.equal(RULE_VERSIONS.length, 3);
  assert.equal(Object.isFrozen(RULE_VERSIONS), true);
  for (const v of RULE_VERSIONS) assert.equal(Object.isFrozen(v), true);
  assert.equal(rulesByVersion(1), RULE_VERSIONS[0]);
  assert.equal(rulesByVersion(3), RULE_VERSIONS[2]);
  for (const bad of [0, 4, null, undefined, '3']) assert.equal(rulesByVersion(bad), null);
});

const sep10 = order('2027-09-01', '2027-09-10');

test('U-2 AC1、FR-002：约定取回日 09-10，09-10～09-13 待取，09-14 起代管', () => {
  assert.deepEqual(orderStatus(sep10, '2027-09-10'), { code: 'awaiting_pickup', label: '待取', overdueDays: 0, daysToCustody: 4 });
  assert.deepEqual(orderStatus(sep10, '2027-09-13'), { code: 'awaiting_pickup', label: '待取', overdueDays: 3, daysToCustody: 1 });
  assert.deepEqual(timeline(sep10, '2027-09-13')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-09-14' });
  assert.deepEqual(orderStatus(sep10, '2027-09-14'), { code: 'custody', label: '代管', custodyDay: 1 });
  assert.deepEqual(timeline(sep10, '2027-09-14')[2], { status: 'custody', state: 'current', since: '2027-09-14' });
  assert.equal(orderStatus(sep10, '2027-11-30').code, 'custody');
});

test('U-3 AC2：09-11～09-13 参展暂停，09-16 仍待取（顺延 3 天），09-17 代管', () => {
  const o = { ...sep10, pauses: [{ startsOn: '2027-09-11', returnsOn: '2027-09-13' }] };
  assert.deepEqual(orderStatus(o, '2027-09-16'), { code: 'awaiting_pickup', label: '待取', overdueDays: 6, postponedDays: 3, daysToCustody: 1 });
  assert.deepEqual(timeline(o, '2027-09-16')[2], { status: 'custody', state: 'future', since: null, expectedOn: '2027-09-17', postponedDays: 3 });
  assert.deepEqual(orderStatus(o, '2027-09-17'), { code: 'custody', label: '代管', custodyDay: 1 });
});

test('U-4 AC3、AC8：09-01 进、09-10 取、09-20 出，19 天、代管加价 7 天、104.0，第 3 版', () => {
  const s = settle(sep10, '2027-09-20', 'checkout');
  assert.equal(s.careDays, 19);
  assert.equal(s.surchargeDays, 7);
  assert.deepEqual(s.pots[0].normal, { days: 12, unitPrice: '4.00' });
  assert.deepEqual(s.pots[0].custodySurcharge, { days: 7, unitPrice: '8.00' });
  assert.deepEqual(s.ranges, [
    { from: '2027-09-02', to: '2027-09-13', days: 12, type: 'normal' },
    { from: '2027-09-14', to: '2027-09-20', days: 7, type: 'custody_surcharge' },
  ]);
  assert.equal(s.total, '104.0');
  assert.deepEqual(settlementRules(sep10, '2027-09-20'), { ...V3_VIEW, custodyStart: '2027-09-14' });
});

const aug = order('2027-08-01', '2027-08-25');

test('U-5 AC4、FR-005、FR-006：出园日 09-01 整单第 3 版 140.0；08-31 第 2 版 124.0', () => {
  const s3 = settle(aug, '2027-09-01');
  assert.equal(s3.careDays, 31);
  assert.deepEqual(s3.ranges.at(-1), { from: '2027-08-29', to: '2027-09-01', days: 4, type: 'custody_surcharge' });
  assert.equal(s3.total, '140.0');
  assert.equal(settlementRules(aug, '2027-09-01').version, 3);
  assert.equal(settlementRules(aug, '2027-09-01').custodyStart, '2027-08-29');
  const s2 = settle(aug, '2027-08-31');
  assert.equal(s2.careDays, 30);
  assert.deepEqual(s2.ranges.at(-1), { from: '2027-08-31', to: '2027-08-31', days: 1, type: 'custody_surcharge' });
  assert.equal(s2.total, '124.0');
  assert.equal(settlementRules(aug, '2027-08-31').version, 2);
});

const gold = JSON.parse(readFileSync(new URL('./fixtures/rules-v3-gold.json', import.meta.url), 'utf8')).cases;

test('U-6 AC6、IF-1：出园日早于 2027-09-01 的结算与改动前代码逐字相同（金标准）', () => {
  const before = gold.filter((c) => c.checkOut < '2027-09-01');
  assert.ok(before.length >= 8);
  for (const c of before) {
    assert.deepEqual(settle(c.order, c.checkOut, 'checkout'), c.settlement, c.name);
    assert.deepEqual(settlementRules(c.order, c.checkOut), c.rules, c.name);
  }
});

test('U-7 AC9、FR-015：约定取回日 08-27，08-31 待取、09-01 代管；逐日扫描出现代管后不再待取；待处置不受影响', () => {
  const o = order('2027-08-01', '2027-08-27');
  assert.deepEqual(orderStatus(o, '2027-08-31'), { code: 'awaiting_pickup', label: '待取', overdueDays: 4, daysToCustody: 2 });
  assert.deepEqual(orderStatus(o, '2027-09-01'), { code: 'custody', label: '代管', custodyDay: 2 });
  const rank = { boarding: 0, awaiting_pickup: 1, custody: 2 };
  const pickups = ['2027-08-15', '2027-08-20', '2027-08-24', '2027-08-25', '2027-08-26', '2027-08-27', '2027-08-28', '2027-08-29', '2027-08-30', '2027-08-31', '2027-09-01'];
  const pauseSets = [[], [{ startsOn: '2027-08-28', returnsOn: '2027-08-30' }], [{ startsOn: '2027-08-31', returnsOn: '2027-09-02' }]];
  for (const pickup of pickups) {
    for (const pauses of pauseSets) {
      const x = order('2027-08-01', pickup, undefined, { pauses });
      let prev = -1;
      for (let d = new Date('2027-08-20T00:00:00Z'); d <= new Date('2027-10-31T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
        const today = d.toISOString().slice(0, 10);
        const r = rank[orderStatus(x, today).code];
        assert.ok(r >= prev, `约定取回日 ${pickup} 暂停 ${JSON.stringify(pauses)} 在 ${today} 退回`);
        prev = r;
      }
    }
  }
  const disposal = { ...order('2027-07-01', '2027-07-20'), transferredOn: '2027-08-25', transferredByName: '主管' };
  for (const today of ['2027-08-31', '2027-09-01', '2027-09-30']) {
    assert.deepEqual(orderStatus(disposal, today), { code: 'pending_disposal', label: '待处置', transferredOn: '2027-08-25', transferredByName: '主管' });
  }
});

test('U-8 AC10、FR-004、FR-013：最早可转 10-14（暂停 3 天顺延到 10-17）；10-13 不满足，10-14 满足', () => {
  assert.equal(earliestTransferOn(sep10, rulesOn('2027-10-13')), '2027-10-14');
  const paused = { ...sep10, pauses: [{ startsOn: '2027-09-11', returnsOn: '2027-09-13' }] };
  assert.equal(earliestTransferOn(paused, rulesOn('2027-10-13')), '2027-10-17');
  const notices = ['2027-09-10', '2027-09-20'];
  const r = transferConditions(sep10, notices, '2027-10-13');
  assert.equal(r.allMet, false);
  assert.deepEqual(r.unmet, ['custody_days']);
  assert.deepEqual(byKey(r).custody_days, { key: 'custody_days', result: 'unmet', custodyDay: 30, earliestOn: '2027-10-14' });
  assert.equal(transferConditions(sep10, notices, '2027-10-14').allMet, true);
});

test('U-9 AC-102、AC-103、FR-003：大盆 35 厘米、保底、整单取整与第 2 版相同', () => {
  assert.equal(settle(order('2027-09-01', '2027-09-10', [['35', '4.00']]), '2027-09-20').total, '156.0');
  assert.equal(settle(order('2027-09-01', '2027-09-10', [['34', '4.00']]), '2027-09-20').total, '104.0');
  const min = settle(order('2027-09-01', '2027-09-05'), '2027-09-02');
  assert.equal(min.careDays, 1);
  assert.equal(min.minimumFillDays, 2);
  assert.equal(min.total, '12.0');
  const two = settle(order('2027-09-03', '2027-09-10', [['40', '6.35'], ['25', '3.15']]), '2027-09-10');
  assert.equal(two.potsSum, '88.725');
  assert.equal(two.total, '88.7');
});

test('U-10 AC-104、FR-017：约定取回日 08-29，08-31 预计 09-04，09-01 预计 09-02，09-02 代管', () => {
  const o = order('2027-08-01', '2027-08-29');
  assert.equal(orderStatus(o, '2027-08-31').code, 'awaiting_pickup');
  assert.equal(timeline(o, '2027-08-31')[2].expectedOn, '2027-09-04');
  assert.equal(rulesForOrder(o, '2027-08-31').version, 2);
  assert.equal(orderStatus(o, '2027-09-01').code, 'awaiting_pickup');
  assert.equal(timeline(o, '2027-09-01')[2].expectedOn, '2027-09-02');
  assert.deepEqual(orderStatus(o, '2027-09-02'), { code: 'custody', label: '代管', custodyDay: 1 });
});

test('U-11 AC-105、FR-016：今天 09-15 补登 09-12～09-14 暂停会退回，不受理', () => {
  const r = validatePause({ startsOn: '2027-09-12', returnsOn: '2027-09-14', checkIn: sep10.checkIn, others: [], order: sep10, today: '2027-09-15' });
  const regress = r.find((f) => f.code === 'status_regress');
  assert.ok(regress);
  assert.deepEqual(regress.args, { from: 'custody', to: 'awaiting_pickup', custodyStart: '2027-09-17' });
});

test('U-12 FR-021：custodyStartChange 比较今天的版本与上一版', () => {
  const feb = order('2027-02-01', '2027-02-10');
  // 2027-03-01～08-31 与改动前相同
  assert.deepEqual(custodyStartChange(feb, '2027-03-01'), { current: '2027-02-16', previous: '2027-02-18' });
  assert.deepEqual(custodyStartChange(feb, '2027-08-31'), { current: '2027-02-16', previous: '2027-02-18' });
  assert.equal(custodyStartChange(order('2027-05-01', '2027-05-10'), '2027-08-31'), null);
  assert.equal(custodyStartChange(feb, '2027-02-28'), null);
  // 2027-09-01 起比第 3、2 版
  assert.deepEqual(custodyStartChange(order('2027-08-01', '2027-08-27'), '2027-09-01'), { current: '2027-08-31', previous: '2027-09-02' });
  assert.equal(custodyStartChange(order('2027-08-20', '2027-09-01'), '2027-09-05'), null);
  assert.deepEqual(custodyStartChange(feb, '2027-09-05'), { current: '2027-02-14', previous: '2027-02-16' });
  const o = order('2027-08-01', '2027-08-27');
  assert.equal(custodyStartChange({ ...o, transferredOn: '2027-08-30' }, '2027-09-05'), null);
  assert.equal(custodyStartChange({ ...o, checkOut: '2027-08-30' }, '2027-09-05'), null);
  assert.equal(custodyStartChange({ ...o, voidedOn: '2027-08-10' }, '2027-09-05'), null);
  const paused = { ...o, pauses: [{ startsOn: '2027-08-28', returnsOn: '2027-08-29' }] };
  assert.deepEqual(custodyStartChange(paused, '2027-09-05'), { current: '2027-09-02', previous: '2027-09-04' });
});

test('U-13 FR-009、AC7、AC-107：已结束的单按保存的版本；空值按上一版代码的规则', () => {
  const pre = gold.find((c) => c.checkOut === '2027-09-05');
  const closed = { ...pre.order, checkOut: '2027-09-05' };
  assert.equal(legacySavedRules('2027-09-05').version, 2);
  assert.equal(legacySavedRules('2027-03-01').version, 2);
  assert.equal(legacySavedRules('2027-02-28').version, 1);
  assert.equal(savedRules(null, '2027-09-05').version, 2);
  assert.equal(savedRules(3, '2027-09-05').version, 3);
  assert.equal(savedRules(2, '2027-09-20').version, 2);
  assert.equal(rulesForOrder({ ...closed, settledRulesVersion: null }, '2027-09-10').version, 2);
  assert.equal(rulesForOrder({ ...closed, settledRulesVersion: 3 }, '2027-09-10').version, 3);
  assert.equal(rulesForOrder({ ...closed, checkOut: '2027-02-25', settledRulesVersion: null }, '2027-09-10').version, 1);
  assert.equal(rulesForOrder(closed, '2027-09-10').version, 3); // 没有该键：按出园日（纯函数调用）
  assert.equal(rulesForOrder({ ...pre.order, settledRulesVersion: null }, '2027-09-10').version, 3); // 未结束：按今天
  assert.deepEqual(settlementRules(closed, '2027-09-05', null), pre.rules);
  assert.equal(settlementRules(closed, '2027-09-05', 3).version, 3);
  assert.equal(settlementRules(closed, '2027-09-05', 3).custodyStart, '2027-09-03');
  assert.equal(settlementRules(closed, '2027-09-05').version, 3);
  assert.equal(orderStatus({ ...closed, settledRulesVersion: null }, '2027-09-10').code, 'closed');
  assert.equal(timeline({ ...closed, settledRulesVersion: null }, '2027-09-10')[2].since, '2027-09-05');
});

test('U-14 AC8、FR-019～FR-021：第 3 版页面文字', () => {
  assert.equal(TEXT_V3_FROM, RULES_V3_FROM);
  const v3 = rulesView(rulesOn('2027-09-20'));
  const s = { ...settle(sep10, '2027-09-20'), rules: settlementRules(sep10, '2027-09-20') };
  const note = settlementNoteParts(s);
  assert.deepEqual(note.first, ['这张单按 ', { b: '第 3 版口径（2027 年 9 月 1 日起）' }, ' 计算：出园日 2027-09-20 在 2027-09-01 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。']);
  assert.deepEqual(note.second, ['大盆：盆径 35 厘米及以上 ×1.5；约定取回日之后第 1～3 个养护日待取，第 4 个起代管。本单代管从 2027-09-14 起算（约定取回日 2027-09-10 之后第 4 个养护日）。']);
  assert.equal(settlementNoteParts(s, 'renewOn').first[2], ' 计算：续寄日 2027-09-20 在 2027-09-01 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。');
  const change = { current: '2027-08-31', previous: '2027-09-02' };
  assert.deepEqual(custodyChangeParts(change, v3), ['按第 3 版口径，代管从 ', { b: '2027-08-31' }, ' 起算（第 2 版口径下为 2027-09-02）。']);
  const old = ['按新口径，代管从 ', { b: '2027-08-31' }, ' 起算（老口径下为 2027-09-02）。'];
  assert.deepEqual(custodyChangeParts(change, rulesView(rulesOn('2027-05-01'))), old);
  assert.deepEqual(custodyChangeParts(change), old);
  assert.deepEqual(statusRulesParts(v3), ['状态按 ', { ver: 3, text: '第 3 版口径（2027 年 9 月 1 日起）' }, ' 判断：约定取回日之后第 1～3 个养护日待取，第 4 个起代管。']);
  assert.deepEqual(closedRulesParts(v3), ['这张单已结算，按 ', { ver: 3, text: '第 3 版口径（2027 年 9 月 1 日起）' }, ' 计算（按出园日判断）。']);
  assert.deepEqual(shortVer(v3), { ver: 3, text: '第 3 版' });
});
