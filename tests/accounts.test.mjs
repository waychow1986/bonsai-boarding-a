// 005 计划 4.1：角色与主管所属苗圃（FR-001～FR-003）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, NURSERY_CODE, accountNurseryProblem } from '../src/domain/accounts.mjs';

test('三种角色', () => {
  assert.deepEqual(ROLES, ['front', 'supervisor', 'finance']);
});

test('苗圃代码格式：大写字母或数字 2～16 位', () => {
  for (const ok of ['QS', 'TVQS', 'T123456789ABCDEF']) assert.ok(NURSERY_CODE.test(ok), ok);
  for (const bad of ['qs', 'Q', 'T123456789ABCDEFG', 'Q S', '']) assert.ok(!NURSERY_CODE.test(bad), bad);
});

test('accountNurseryProblem 各情况', () => {
  assert.equal(accountNurseryProblem('supervisor', undefined), null);
  assert.equal(accountNurseryProblem('supervisor', null), null);
  assert.equal(accountNurseryProblem('front', undefined), null);
  assert.equal(accountNurseryProblem('finance', null), null);
  assert.equal(accountNurseryProblem('supervisor', 'QS'), null);
  assert.equal(accountNurseryProblem('front', 'QS'), 'not_supervisor');
  assert.equal(accountNurseryProblem('finance', 'QS'), 'not_supervisor');
  assert.equal(accountNurseryProblem('supervisor', 'qs'), 'invalid_code');
  assert.equal(accountNurseryProblem('supervisor', 'Q'), 'invalid_code');
  assert.equal(accountNurseryProblem('supervisor', 12), 'invalid_code');
});
