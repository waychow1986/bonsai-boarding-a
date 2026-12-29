import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  customerNameProblem, customerPhoneProblem, normalizeCustomerName, normalizeCustomerPhone, parsePhoneQuery, checkCustomer,
} from '../src/domain/customer.mjs';

test('AC1/A8：客户姓名', () => {
  assert.equal(customerNameProblem(undefined), 'missing');
  assert.equal(customerNameProblem(null), 'missing');
  assert.equal(customerNameProblem(''), 'invalid');
  assert.equal(customerNameProblem('   '), 'invalid');
  assert.equal(customerNameProblem(12), 'invalid');
  assert.equal(customerNameProblem('张'.repeat(50)), null);
  assert.equal(customerNameProblem('张'.repeat(51)), 'invalid');
  assert.equal(customerNameProblem(`  ${'张'.repeat(50)}  `), null);
  assert.equal(customerNameProblem('🌱'.repeat(50)), null, '表情字符按一个字计');
  assert.equal(customerNameProblem('🌱'.repeat(51)), 'invalid');
  assert.equal(normalizeCustomerName('  王小明 '), '王小明');
});

test('AC1/A2/BR-1：客户电话只认 11 位 ASCII 数字', () => {
  assert.equal(customerPhoneProblem(undefined), 'missing');
  assert.equal(customerPhoneProblem(null), 'missing');
  assert.equal(customerPhoneProblem('13812345678'), null);
  assert.equal(customerPhoneProblem(' 13812345678 '), null);
  assert.equal(normalizeCustomerPhone(' 13812345678 '), '13812345678');
  for (const bad of ['1381234567', '138123456789', '138-1234-5678', '+8613812345678', '１３８１２３４５６７８', '', 13812345678]) {
    assert.equal(customerPhoneProblem(bad), 'invalid', String(bad));
  }
});

test('checkCustomer：先姓名后电话；非必填时两项都没有为 null', () => {
  assert.deepEqual(checkCustomer({}, { required: false }), { customer: null });
  assert.equal(checkCustomer({}, { required: true }).message, '没有登记：缺少客户姓名（customerName）');
  assert.equal(checkCustomer({ customerName: ' ', customerPhone: 'x' }, { required: true }).message,
    '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）');
  assert.equal(checkCustomer({ customerName: '王' }, { required: true }).message, '没有登记：缺少客户电话（customerPhone）');
  assert.equal(checkCustomer({ customerPhone: '13812345678' }, { required: false }).message, '没有登记：缺少客户姓名（customerName）');
  assert.equal(checkCustomer({ customerName: '王', customerPhone: '138' }, { required: true }).message,
    '没有登记：客户电话须为 11 位数字（customerPhone）');
  assert.deepEqual(checkCustomer({ customerName: ' 王 ', customerPhone: ' 13812345678' }, { required: true }),
    { customer: { name: '王', phone: '13812345678' } });
});

test('AC5～AC7：电话查询条件', () => {
  assert.deepEqual(parsePhoneQuery('13812345678'), { kind: 'full', value: '13812345678' });
  assert.deepEqual(parsePhoneQuery('5678'), { kind: 'last4', value: '5678' });
  assert.deepEqual(parsePhoneQuery(' 1234 '), { kind: 'last4', value: '1234' });
  for (const bad of ['123', '13800', 'abcd', '   ', '１２３４', '138123456789']) assert.equal(parsePhoneQuery(bad), null, bad);
});
