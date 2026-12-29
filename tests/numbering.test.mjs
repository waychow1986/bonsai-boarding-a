import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatOrderId, orderYear, MAX_SERIAL } from '../src/domain/numbering.mjs';

test('AC-15、AC-16：JY + 两位年份 + 苗圃代码 + 四位流水；年份取下单日期', () => {
  assert.equal(formatOrderId('LS', 2027, 1), 'JY27LS0001');
  assert.equal(formatOrderId('QS', 2027, 13), 'JY27QS0013');
  assert.equal(formatOrderId('LS', 2028, 1), 'JY28LS0001');
  assert.equal(formatOrderId('HQ', 2005, 9999), 'JY05HQ9999');
  assert.equal(orderYear('2027-12-30'), 2027);
  assert.equal(formatOrderId('LS', orderYear('2027-12-30'), 1).startsWith('JY27LS'), true);
  assert.equal(MAX_SERIAL, 9999);
});
