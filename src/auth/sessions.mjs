// 登录会话（规格 FR-004、FR-005；人的答案 R14；计划第 6 节）。令牌 32 字节随机数，库中只存 SHA-256。

import { randomBytes, createHash } from 'node:crypto';

export const IDLE_HOURS = 12;
export const SESSION_COOKIE = 'boarding_session';

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function newSessionToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

/** 整 12 小时无操作即失效；最近操作时刻在 now 之后（测试时钟）视为未空闲。 */
export function isIdleExpired(lastSeenAt, now) {
  return now.getTime() - new Date(lastSeenAt).getTime() >= IDLE_HOURS * 3_600_000;
}
