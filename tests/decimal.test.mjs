import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDecimal, formatAmount, roundToJiao, formatDecimal, rescale } from '../src/domain/decimal.mjs';

test('解析数字与十进制字符串', () => {
  assert.deepEqual(parseDecimal('6.35'), { units: 635n, scale: 2 });
  assert.deepEqual(parseDecimal(6.35), { units: 635n, scale: 2 });
  assert.deepEqual(parseDecimal('40'), { units: 40n, scale: 0 });
  assert.deepEqual(parseDecimal(1e-7), { units: 1n, scale: 7 });
  assert.deepEqual(parseDecimal('4.00'), { units: 400n, scale: 2 });
  assert.equal(parseDecimal('abc'), null);
  assert.equal(parseDecimal(''), null);
  assert.equal(parseDecimal(NaN), null);
  assert.equal(parseDecimal('-1'), null);
});

test('换算到更多小数位', () => {
  assert.equal(rescale({ units: 635n, scale: 2 }, 3), 6350n);
});

test('金额按精确值显示，至少两位小数', () => {
  // halfUnits 以 10^-scale 元的一半为单位：66.675 元 = 13335 个 0.005 元
  assert.equal(formatAmount(13335n, 2), '66.675');
  assert.equal(formatAmount(4410n, 2), '22.05');
  assert.equal(formatAmount(1200n, 2), '6.00');
  assert.equal(formatAmount(0n, 2), '0.00');
});

test('合计四舍五入到角，只取整一次', () => {
  assert.equal(roundToJiao(17745n, 2), '88.7'); // 88.725
  assert.equal(roundToJiao(17750n, 2), '88.8'); // 88.75
  assert.equal(roundToJiao(17749n, 2), '88.7'); // 88.745
  assert.equal(roundToJiao(4800n, 2), '24.0');
  assert.equal(roundToJiao(0n, 2), '0.0');
});

test('显示十进制值去掉多余的 0', () => {
  assert.equal(formatDecimal('42.0'), '42');
  assert.equal(formatDecimal('6.00', 2), '6.00');
  assert.equal(formatDecimal('6', 2), '6.00');
  assert.equal(formatDecimal('6.355', 2), '6.355');
});
