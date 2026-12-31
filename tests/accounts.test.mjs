// 005 计划 4.1、007 计划 4.7：角色与所属苗圃（前台、主管可登记，财务不能）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, NURSERY_ROLES, NURSERY_CODE, accountNurseryProblem } from '../src/domain/accounts.mjs';

test('三种角色；前台与主管可以登记所属苗圃', () => {
  assert.deepEqual(ROLES, ['front', 'supervisor', 'finance']);
  assert.deepEqual(NURSERY_ROLES, ['front', 'supervisor']);
});

test('苗圃代码格式：大写字母或数字 2～16 位', () => {
  for (const ok of ['QS', 'TVQS', 'T123456789ABCDEF']) assert.ok(NURSERY_CODE.test(ok), ok);
  for (const bad of ['qs', 'Q', 'T123456789ABCDEFG', 'Q S', '']) assert.ok(!NURSERY_CODE.test(bad), bad);
});

test('U-8 accountNurseryProblem 各情况', () => {
  assert.equal(accountNurseryProblem('supervisor', undefined), null);
  assert.equal(accountNurseryProblem('supervisor', null), null);
  assert.equal(accountNurseryProblem('front', undefined), null);
  assert.equal(accountNurseryProblem('finance', null), null);
  assert.equal(accountNurseryProblem('supervisor', 'QS'), null);
  assert.equal(accountNurseryProblem('front', 'QS'), null);
  assert.equal(accountNurseryProblem('finance', 'QS'), 'role_not_allowed');
  assert.equal(accountNurseryProblem('supervisor', 'qs'), 'invalid_code');
  assert.equal(accountNurseryProblem('supervisor', 'Q'), 'invalid_code');
  assert.equal(accountNurseryProblem('supervisor', 12), 'invalid_code');
  assert.equal(accountNurseryProblem('front', 'q s'), 'invalid_code');
  assert.equal(accountNurseryProblem('front', 'T123456789ABCDEFG'), 'invalid_code');
});
