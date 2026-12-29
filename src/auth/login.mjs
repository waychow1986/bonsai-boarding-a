// 登录与锁定（规格 FR-002、FR-003、A-6；人的答案 R13；计划第 6 节）。now 为登录时钟 authNow。
// store：{ getAccount(login), recordFailure(login, now, maxFailures, lockUntil), recordSuccess(login, now) → boolean }
// 计数与锁定由 store 原子地完成（同一账号的并发错误请求不丢失计数）；这里只读一次账号做锁定判断与密码比对。

import { verifyPassword, DUMMY_HASH } from './passwords.mjs';

export const MAX_FAILURES = 5;
export const LOCK_MINUTES = 15;

export async function attemptLogin(store, login, password, now) {
  const account = await store.getAccount(login);
  if (!account) {
    await verifyPassword(password, DUMMY_HASH);
    return { ok: false };
  }
  const lockedUntil = account.locked_until ? new Date(account.locked_until) : null;
  if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
    // 锁定期间不校验密码、不计数、不延长锁定；仍做一次同样代价的计算，耗时与其他失败一致
    await verifyPassword(password, DUMMY_HASH);
    return { ok: false };
  }
  if (await verifyPassword(password, account.password_hash)) {
    // 比对期间账号被并发的错误尝试锁定时，本次也不放行
    if (!(await store.recordSuccess(account.login, now))) return { ok: false };
    return { ok: true, account: { login: account.login, name: account.name, role: account.role, ...(account.nursery ? { nursery: account.nursery } : {}) } };
  }
  await store.recordFailure(account.login, now, MAX_FAILURES, new Date(now.getTime() + LOCK_MINUTES * 60_000));
  return { ok: false };
}
