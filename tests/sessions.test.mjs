import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isIdleExpired, newSessionToken, hashToken, IDLE_HOURS } from '../src/auth/sessions.mjs';

const T0 = new Date('2027-07-09T02:00:00Z');
const H = 3_600_000;

test('AC-102：12 小时整无操作即失效，差一点不失效', () => {
  assert.equal(IDLE_HOURS, 12);
  assert.equal(isIdleExpired(T0, new Date(T0.getTime() + 12 * H - 1)), false);
  assert.equal(isIdleExpired(T0, new Date(T0.getTime() + 12 * H)), true);
  assert.equal(isIdleExpired(T0, new Date(T0.getTime() - 5 * H)), false);
});

test('会话令牌随机，库里只存 SHA-256', () => {
  const a = newSessionToken();
  const b = newSessionToken();
  assert.notEqual(a.token, b.token);
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(a.hash, hashToken(a.token));
  assert.match(a.hash, /^[0-9a-f]{64}$/);
});
