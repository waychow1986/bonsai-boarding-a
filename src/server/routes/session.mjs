// 登录与会话接口（计划 5.2、第 6 节）。

import { attemptLogin } from '../../auth/login.mjs';
import { newSessionToken, SESSION_COOKIE } from '../../auth/sessions.mjs';
import * as repo from '../../db/repo.mjs';
import { readJsonBody, sendJson, sendError, sessionCookie } from '../http.mjs';
import { accountView } from '../views.mjs';

export const INVALID_CREDENTIALS = '账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。';

function isSecure(req) {
  return String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
}

export const sessionRoutes = [
  {
    method: 'POST', path: '/api/v1/session', auth: 'none', query: [],
    async handler({ req, res, pool, clock, log }) {
      const body = await readJsonBody(req);
      const missing = ['login', 'password'].filter((k) => typeof body[k] !== 'string' || body[k] === '');
      if (missing.length) {
        return sendError(res, 400, 'invalid_body', '请填写账号和密码。', { fields: missing.map((name) => ({ name })) });
      }
      const result = await attemptLogin(
        {
          getAccount: (l) => repo.getAccount(pool, l),
          recordFailure: (l, now, max, lockUntil) => repo.recordLoginFailure(pool, l, now, max, lockUntil),
          recordSuccess: (l, now) => repo.recordLoginSuccess(pool, l, now),
        },
        body.login, body.password, clock.authNow,
      );
      if (!result.ok) {
        log.info('auth.login', { result: 'rejected' });
        return sendError(res, 401, 'invalid_credentials', INVALID_CREDENTIALS);
      }
      const { token, hash } = newSessionToken();
      await repo.insertSession(pool, hash, result.account.login, clock.authNow);
      log.info('auth.login', { result: 'ok' });
      return sendJson(res, 200, { account: accountView(result.account) }, {
        'Set-Cookie': sessionCookie(SESSION_COOKIE, token, { secure: isSecure(req) }),
      });
    },
  },
  {
    method: 'DELETE', path: '/api/v1/session', auth: 'optional', query: [],
    async handler({ req, res, pool, sessionHash }) {
      if (sessionHash) await repo.deleteSession(pool, sessionHash);
      return sendJson(res, 204, undefined, { 'Set-Cookie': sessionCookie(SESSION_COOKIE, '', { secure: isSecure(req), clear: true }) });
    },
  },
  {
    method: 'GET', path: '/api/v1/me', auth: 'api', query: [],
    handler({ res, account, clock }) {
      return sendJson(res, 200, { account: accountView(account), today: clock.today });
    },
  },
];

export { isSecure };
