// 登录与锁定（规格 FR-002、FR-003、A-6；人的答案 R13；计划第 6 节）。now 为登录时钟 authNow。
// store：{ getAccount(login), setLoginState(login, failedCount, lockedUntil) }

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
    await store.setLoginState(account.login, 0, null);
    return { ok: true, account: { login: account.login, name: account.name, role: account.role } };
  }
  const failed = account.failed_count + 1;
  if (failed >= MAX_FAILURES) {
    await store.setLoginState(account.login, 0, new Date(now.getTime() + LOCK_MINUTES * 60_000));
  } else {
    await store.setLoginState(account.login, failed, null);
  }
  return { ok: false };
}
