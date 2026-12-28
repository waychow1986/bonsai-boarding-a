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
    // 与库里的单条 UPDATE 语义相同：判断与写入之间没有 await，是原子的
    recordFailure: async (login, now, max, lockUntil) => {
      const a = accounts.get(login);
      if (a.locked_until && a.locked_until.getTime() > now.getTime()) return;
      const failed = a.failed_count + 1;
      Object.assign(a, failed >= max ? { failed_count: 0, locked_until: lockUntil } : { failed_count: failed, locked_until: null });
    },
    recordSuccess: async (login, now) => {
      const a = accounts.get(login);
      if (a.locked_until && a.locked_until.getTime() > now.getTime()) return false;
      Object.assign(a, { failed_count: 0, locked_until: null });
      return true;
    },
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

test('AC-101 并发：同时 20 次错误密码不丢计数，账号锁定 15 分钟、不被延长', async () => {
  const store = await fakeStore();
  const results = await Promise.all(Array.from({ length: 20 }, () => attemptLogin(store, 'qiantai01', 'wrong', T0)));
  for (const r of results) assert.deepEqual(r, { ok: false });
  assert.equal(store.accounts.get('qiantai01').locked_until.getTime(), at(15 * MIN).getTime());
  assert.deepEqual(await attemptLogin(store, 'qiantai01', 'right', at(1 * MIN)), { ok: false });
  assert.equal((await attemptLogin(store, 'qiantai01', 'right', at(15 * MIN))).ok, true);
});

test('AC-101 并发：读到未锁定、比对期间被别的请求锁定的正确密码不放行，也不解除锁定', async () => {
  const store = await fakeStore();
  const stale = { ...store.accounts.get('qiantai01') };
  for (let i = 0; i < 5; i += 1) await attemptLogin(store, 'qiantai01', 'wrong', T0);
  const staleStore = { ...store, getAccount: async () => ({ ...stale }) };
  assert.deepEqual(await attemptLogin(staleStore, 'qiantai01', 'right', T0), { ok: false });
  assert.equal(store.accounts.get('qiantai01').locked_until.getTime(), at(15 * MIN).getTime());
});
