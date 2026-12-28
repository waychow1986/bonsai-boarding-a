import { test } from 'node:test';
import assert from 'node:assert/strict';
import { previewErrorMessages } from '../src/web/js/messages.mjs';

const context = { checkIn: '2027-06-10', today: '2027-07-09' };

test('AC-103：页面用输入值与 context 拼出规格原文', () => {
  const err = { params: [{ name: 'checkOut', reason: 'before_check_in' }], context };
  assert.deepEqual(previewErrorMessages('checkOut', err, '2027-06-09'), ['出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。']);
  const late = { params: [{ name: 'checkOut', reason: 'after_today' }], context };
  assert.deepEqual(previewErrorMessages('checkOut', late, '2027-07-10'), ['出园日 2027-07-10 晚于今天 2027-07-09，请重新选择。']);
});

test('续寄日的提示与计划 4.4 一致', () => {
  const err = { params: [{ name: 'renewOn', reason: 'before_check_in' }], context };
  assert.deepEqual(previewErrorMessages('renewOn', err, '2027-06-01'), ['续寄日 2027-06-01 早于原单进园日 2027-06-10，请重新选择。']);
  const late = { params: [{ name: 'renewOn', reason: 'after_today' }], context };
  assert.deepEqual(previewErrorMessages('renewOn', late, '2027-07-10'), ['续寄日 2027-07-10 晚于今天 2027-07-09，请重新选择。']);
  assert.deepEqual(previewErrorMessages('renewOn', { params: [{ name: 'renewOn', reason: 'invalid_date' }], context }, 'x'), ['续寄日不是有效的日期。']);
});

test('认不出的错误退回接口的说明', () => {
  assert.deepEqual(previewErrorMessages('checkOut', { message: '系统出错了，请稍后再试。' }, ''), ['系统出错了，请稍后再试。']);
});
