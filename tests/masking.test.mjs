import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskPhone } from '../src/domain/masking.mjs';

test('AC15：前 3 位 + 4 个星号 + 后 4 位', () => {
  assert.equal(maskPhone('13812341234'), '138****1234');
  assert.equal(maskPhone(null), null);
});

test('不是 11 位数字时抛错，不原样返回', () => {
  assert.throws(() => maskPhone('1381234123'));
  assert.throws(() => maskPhone('1381234123a'));
  assert.throws(() => maskPhone(13812341234));
});
