// 每个请求的两只时钟（计划 D-8、7.2）：业务时钟 businessNow 定“今天”与业务记录时刻；登录时钟 authNow 管锁定与会话空闲。
// 只有服务拿到测试令牌、且请求带了一致的 X-Test-Token 时，测试时钟头才生效。

import { timingSafeEqual, createHash } from 'node:crypto';
import { parseClockValue, todayIn } from '../domain/dates.mjs';

function digest(value) {
  return createHash('sha256').update(String(value)).digest();
}

export function hasTestToken(headers, testToken) {
  if (!testToken) return false;
  const given = headers['x-test-token'];
  if (typeof given !== 'string' || !given) return false;
  return timingSafeEqual(digest(given), digest(testToken));
}

export function requestClock(headers, { testToken, timeZone, systemNow = () => new Date() }) {
  const now = systemNow();
  let businessNow = now;
  let authNow = now;
  let error = null;
  if (hasTestToken(headers, testToken)) {
    const biz = headers['x-test-now'];
    if (typeof biz === 'string') {
      const t = parseClockValue(biz, timeZone, true);
      if (t) businessNow = t;
      else error = { header: 'X-Test-Now' };
    }
    const auth = headers['x-test-auth-now'];
    if (typeof auth === 'string') {
      const t = parseClockValue(auth, timeZone, false);
      if (t) authNow = t;
      else error = error ?? { header: 'X-Test-Auth-Now' };
    }
  }
  return { businessNow, authNow, today: todayIn(timeZone, businessNow), error };
}
