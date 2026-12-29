// 005 计划 6.4、8.2：一起结账的文字与按角累加（AC7、AC-113）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumYuan, confirmText, groupSumText, previewTitle, excludedText, groupBannerText } from '../src/web/js/group-text.mjs';

test('sumYuan：按角累加，不出现浮点误差', () => {
  assert.equal(sumYuan(['40.5', '48.0']), '88.5');
  assert.equal(sumYuan(Array.from({ length: 100 }, () => '0.1')), '10.0');
  assert.equal(sumYuan(['0.1', '0.2']), '0.3');
  assert.equal(sumYuan([]), '0.0');
  assert.equal(sumYuan(['9.5', '88.7', '60']), '158.2');
  assert.throws(() => sumYuan(['1.25']));
});

test('按钮、合计条、预览标题文字', () => {
  assert.equal(confirmText(1), '确认出园并结算');
  assert.equal(confirmText(2), '确认 2 张一起出园并结算');
  assert.equal(groupSumText(2, '88.5'), '一起结账 2 张，各单应收相加 88.5 元');
  assert.equal(previewTitle(1), '结算预览');
  assert.equal(previewTitle(3), '结算预览（3 张一起结账）');
});

test('已结算、已作废的一句说明；说明条', () => {
  assert.equal(excludedText([]), null);
  assert.equal(excludedText([{ id: 'A', status: 'closed' }, { id: 'B', status: 'voided' }]), '这位客户另有 A（已结算）、B（已作废），已结算或已作废的单子不能一起结。');
  const t = groupBannerText({ id: 'HJ270620QS01', total: '88.5', orderIds: ['A', 'B', 'C'] }, 'B');
  assert.deepEqual(t.others, ['A', 'C']);
  assert.equal(t.after, '，这一组的总额 88.5 元。这张单的金额按它自己计算。');
});

test('fillAmount：保底补足金额（含大盆倍率），不取整', async () => {
  const { fillAmount } = await import('../src/web/js/group-text.mjs');
  const pot = (unitPrice, days) => ({ minimumFill: { unitPrice, days } });
  assert.equal(fillAmount({ pots: [pot('3.15', 2)] }), '6.30');
  assert.equal(fillAmount({ pots: [pot('1.665', 3), pot('2.00', 3)] }), '10.995');
  assert.equal(fillAmount({ pots: [pot('4.00', 0)] }), '0.00');
});
