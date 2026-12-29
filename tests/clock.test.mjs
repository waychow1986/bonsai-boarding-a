import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestClock } from '../src/server/clock.mjs';

const TOKEN = 'unit-test-token-value';
const sys = new Date('2026-12-28T03:00:00Z');
const opts = { testToken: TOKEN, timeZone: 'Asia/Shanghai', systemNow: () => sys };

test('没有测试头时两只时钟都取系统时钟', () => {
  const c = requestClock({}, opts);
  assert.equal(c.businessNow, sys);
  assert.equal(c.authNow, sys);
  assert.equal(c.today, '2026-12-28');
});

test('X-Test-Now 只改业务时钟，不改登录时钟', () => {
  const c = requestClock({ 'x-test-token': TOKEN, 'x-test-now': '2027-07-09' }, opts);
  assert.equal(c.today, '2027-07-09');
  assert.equal(c.authNow, sys);
});

test('X-Test-Auth-Now 只改登录时钟，不改今天', () => {
  const c = requestClock({ 'x-test-token': TOKEN, 'x-test-auth-now': '2027-07-09T10:00:00+08:00' }, opts);
  assert.equal(c.today, '2026-12-28');
  assert.equal(c.authNow.toISOString(), '2027-07-09T02:00:00.000Z');
});

test('令牌不对或服务没有令牌时两个头都忽略', () => {
  const headers = { 'x-test-token': 'wrong', 'x-test-now': '2027-07-09', 'x-test-auth-now': '2027-07-09T10:00:00+08:00' };
  const c = requestClock(headers, opts);
  assert.equal(c.today, '2026-12-28');
  assert.equal(c.authNow, sys);
  const none = requestClock({ ...headers, 'x-test-token': TOKEN }, { ...opts, testToken: null });
  assert.equal(none.today, '2026-12-28');
});

test('取值不合格式时报告是哪个头，不回显取值', () => {
  const c = requestClock({ 'x-test-token': TOKEN, 'x-test-auth-now': '2027-07-09' }, opts);
  assert.deepEqual(c.error, { header: 'X-Test-Auth-Now' });
  const d = requestClock({ 'x-test-token': TOKEN, 'x-test-now': 'tomorrow' }, opts);
  assert.deepEqual(d.error, { header: 'X-Test-Now' });
});
