// 请求处理：路由、登录判断、两只时钟、统一错误与请求日志（计划 5.1、5.5、第 6 节、7.2、9.3）。

import * as repo from '../db/repo.mjs';
import { hashToken, isIdleExpired, SESSION_COOKIE } from '../auth/sessions.mjs';
import { requestClock, hasTestToken } from './clock.mjs';
import { readQuery } from './query.mjs';
import { HttpError, sendError, sendJson, parseCookies, sessionCookie } from './http.mjs';
import { sessionRoutes, isSecure } from './routes/session.mjs';
import { orderRoutes } from './routes/orders.mjs';
import { actionRoutes } from './routes/actions.mjs';
import { receiptRoutes } from './routes/receipts.mjs';
import { testHookRoutes } from './routes/test-hooks.mjs';
import { pageRoutes, serveAsset, loginRedirect } from './routes/pages.mjs';
import { statementRoutes } from './routes/statements.mjs';
import { checkoutGroupRoutes } from './routes/checkout-groups.mjs';

function compile(route) {
  const names = [];
  const source = route.path.replace(/:([a-zA-Z]+)/g, (_, name) => {
    names.push(name);
    return '([^/]+)';
  });
  return { ...route, regex: new RegExp(`^${source}$`), names };
}

const ROUTES = [
  ...sessionRoutes, ...orderRoutes, ...actionRoutes, ...receiptRoutes, ...statementRoutes, ...checkoutGroupRoutes, ...testHookRoutes, ...pageRoutes,
].map(compile);

function match(method, pathname) {
  let pathMatched = false;
  for (const route of ROUTES) {
    const m = route.regex.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (route.method !== method) continue;
    const params = {};
    try {
      route.names.forEach((name, i) => { params[name] = decodeURIComponent(m[i + 1]); });
    } catch {
      // 路径段的百分号编码不合法（009 计划 4.4）：带回已匹配的路由，以便先写入它声明的固定响应头
      return { route: null, pathMatched: true, badPath: true, badRoute: route };
    }
    return { route, params };
  }
  return { route: null, pathMatched };
}

const QUERY_TEXT = { unknown: '不认识', duplicated: '重复出现', empty: '为空' };

/**
 * @param {{ pool, config: { timeZone: string, testToken: string|null }, log, systemNow?: () => Date }} deps
 */
export function createApp({ pool, config, log, systemNow = () => new Date() }) {
  async function authenticate(req, clock) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) return { account: null, sessionHash: null, expired: false };
    const hash = hashToken(token);
    const session = await repo.getSession(pool, hash);
    if (!session) return { account: null, sessionHash: null, expired: true };
    if (isIdleExpired(session.last_seen_at, clock.authNow)) {
      await repo.deleteSession(pool, hash);
      return { account: null, sessionHash: null, expired: true };
    }
    await repo.touchSession(pool, hash, clock.authNow);
    return {
      account: { login: session.login, name: session.name, role: session.role, nursery: session.nursery ?? null }, sessionHash: hash, expired: false,
    };
  }

  async function handle(req, res, url, meta) {
    const method = req.method;
    if (method === 'GET' && url.pathname === '/healthz') {
      meta.route = '/healthz';
      try {
        await pool.query('SELECT 1');
        return sendJson(res, 200, { status: 'ok' });
      } catch {
        const now = Date.now();
        if (now - (handle.lastDbError ?? 0) > 60_000) {
          handle.lastDbError = now;
          log.error('db.unavailable', {});
        }
        return sendJson(res, 503, { status: 'unavailable' });
      }
    }
    if (method === 'GET' && url.pathname.startsWith('/assets/')) {
      meta.route = '/assets/*';
      if (await serveAsset(url.pathname, res)) return undefined;
      return sendError(res, 404, 'not_found', '找不到该资源。');
    }

    const { route, params, pathMatched, badPath, badRoute } = match(method, url.pathname);
    if (!route) {
      if (badPath) {
        for (const [name, value] of Object.entries(badRoute.headers ?? {})) res.setHeader(name, value);
        return sendError(res, 404, 'not_found', '找不到该资源。');
      }
      return pathMatched
        ? sendError(res, 405, 'method_not_allowed', '不支持该请求方法。')
        : sendError(res, 404, 'not_found', '找不到该资源。');
    }
    meta.route = route.path;
    // 路由声明的固定响应头（007：凭条文件接口的 X-Receipt-Ver），未登录、查询参数不合要求等早返回的响应同样带上
    for (const [name, value] of Object.entries(route.headers ?? {})) res.setHeader(name, value);

    // 造数入口：令牌不对时一律 404，不暴露入口存在
    if (route.auth === 'test' && !hasTestToken(req.headers, config.testToken)) {
      meta.route = '/api/test/*';
      return sendError(res, 404, 'not_found', '找不到该资源。');
    }

    const clock = requestClock(req.headers, { testToken: config.testToken, timeZone: config.timeZone, systemNow });
    if (clock.error) return sendError(res, 400, 'invalid_test_clock', `测试时钟请求头 ${clock.error.header} 的取值不合格式。`);

    let auth = { account: null, sessionHash: null, expired: false };
    if (route.auth !== 'none' && route.auth !== 'test') auth = await authenticate(req, clock);
    const clearCookie = auth.expired ? { 'Set-Cookie': sessionCookie(SESSION_COOKIE, '', { secure: isSecure(req), clear: true }) } : null;
    if (route.auth === 'api' && !auth.account) {
      return sendError(res, 401, 'unauthenticated', '请先登录。登录后才能查看寄养单。', {}, clearCookie ?? {});
    }
    if (route.auth === 'page' && !auth.account) {
      if (clearCookie) res.setHeader('Set-Cookie', clearCookie['Set-Cookie']);
      return loginRedirect(res, url);
    }

    if (route.query) {
      const { params: bad } = readQuery(url.searchParams, route.query);
      if (bad.length) {
        const text = bad.map((p) => `${p.name}${QUERY_TEXT[p.reason]}`).join('；');
        return sendError(res, 400, 'invalid_query', `查询条件不合要求：${text}。`, { params: bad });
      }
    }

    return route.handler({ req, res, url, pool, clock, log, config, params, account: auth.account, sessionHash: auth.sessionHash });
  }

  return async function onRequest(req, res) {
    const started = process.hrtime.bigint();
    const meta = { route: null };
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      sendError(res, 400, 'bad_request', '请求地址不合要求。');
      return;
    }
    try {
      await handle(req, res, url, meta);
    } catch (err) {
      if (err instanceof HttpError) {
        if (!res.headersSent) sendError(res, err.status, err.code, err.message, err.extra);
      } else {
        log.error('http.unhandled_error', { route: meta.route, errorClass: err?.constructor?.name ?? 'Error', stack: err?.stack });
        if (!res.headersSent) sendError(res, 500, 'internal_error', '系统出错了，请稍后再试。');
        else res.destroy();
      }
    } finally {
      log.info('http.request', {
        method: req.method,
        route: meta.route ?? 'unmatched',
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
      });
    }
  };
}
