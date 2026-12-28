import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attemptLogin, LOCK_MINUTES, MAX_FAILURES } from '../src/auth/login.mjs';
import { hashPassword } from '../src/auth/passwords.mjs';

const T0 = new Date('2027-07-09T02:00:00Z');
const at = (ms) => new Date(T0.getTime() + ms);
const MIN = 60_000;

async function fakeStore() {
  const accounts = new Map();
  accounts.set('qiantai01', { login: 'qiantai01', name: '王敏', role: 'front', password_hash: await hashPassword('right'), failed_count: 0, locked_until: null });
  return {
    accounts,
    getAccount: async (login) => (accounts.has(login) ? { ...accounts.get(login) } : null),
    setLoginState: async (login, failedCount, lockedUntil) => Object.assign(accounts.get(login), { failed_count: failedCount, locked_until: lockedUntil }),
  };
}

test('规则取值：连续 5 次、锁 15 分钟', () => {
  assert.equal(MAX_FAILURES, 5);
  assert.equal(LOCK_MINUTES, 15);
});

test('正确密码登录成功；账号不存在与密码错误结果相同', async () => {
  const store = await fakeStore();
  const ok = await attemptLogin(store, 'qiantai01', 'right', T0);
  assert.deepEqual(ok, { ok: true, account: { login: 'qiantai01', name: '王敏', role: 'front' } });
  assert.deepEqual(await attemptLogin(store, 'nobody', 'right', T0), { ok: false });
  assert.deepEqual(await attemptLogin(store, 'qiantai01', 'wrong', T0), { ok: false });
});

test('AC-101：第 5 次输错锁定，锁定期间正确密码也不行，15 分钟整可以登录', async () => {
  const store = await fakeStore();
  for (let i = 0; i < 4; i += 1) await attemptLogin(store, 'qiantai01', 'wrong', T0);
  assert.equal(store.accounts.get('qiantai01').failed_count, 4);
  assert.equal(store.accounts.get('qiantai01').locked_until, null);
  await attemptLogin(store, 'qiantai01', 'wrong', T0);
  assert.equal(store.accounts.get('qiantai01').locked_until.getTime(), at(15 * MIN).getTime());
  assert.deepEqual(await attemptLogin(store, 'qiantai01', 'right', at(1 * MIN)), { ok: false });
  assert.deepEqual(await attemptLogin(store, 'qiantai01', 'right', at(15 * MIN - 1000)), { ok: false });
  // 锁定期间的尝试不延长锁定
  assert.equal(store.accounts.get('qiantai01').locked_until.getTime(), at(15 * MIN).getTime());
  assert.equal((await attemptLogin(store, 'qiantai01', 'right', at(15 * MIN))).ok, true);
});

test('A-6：一次成功登录后重新计数', async () => {
  const store = await fakeStore();
  for (let i = 0; i < 4; i += 1) await attemptLogin(store, 'qiantai01', 'wrong', T0);
  await attemptLogin(store, 'qiantai01', 'right', T0);
  for (let i = 0; i < 4; i += 1) await attemptLogin(store, 'qiantai01', 'wrong', T0);
  assert.equal(store.accounts.get('qiantai01').locked_until, null);
  assert.equal((await attemptLogin(store, 'qiantai01', 'right', T0)).ok, true);
});
