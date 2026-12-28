import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext } from '../src/web/js/redirect.mjs';

test('站内地址原样接受', () => {
  assert.equal(safeNext('/orders'), '/orders');
  assert.equal(safeNext('/orders/JY27LS0007?status=custody'), '/orders/JY27LS0007?status=custody');
  assert.equal(safeNext('/'), '/');
});

test('其余一律回到 /orders', () => {
  for (const v of [undefined, null, '', '//evil.example', '/\\evil.example', '/\\/evil.example', 'https://evil.example', 'javascript:alert(1)', 'orders', '/orders\n/x', '/orders\tx', '/a\u007f']) {
    assert.equal(safeNext(v), '/orders', String(v));
  }
});
