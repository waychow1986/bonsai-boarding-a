// 页面路由与静态文件（计划 5.5）。页面骨架不含任何寄养单数据，数据都经 /api/v1 取得。

import { readFile } from 'node:fs/promises';
import { safeNext } from '../../web/js/redirect.mjs';

const WEB_DIR = new URL('../../web/', import.meta.url);
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'",
};

const cache = new Map();
async function webFile(name) {
  if (!cache.has(name)) cache.set(name, await readFile(new URL(name, WEB_DIR)));
  return cache.get(name);
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end();
}

const page = (file) => async ({ res }) => {
  const body = await webFile(file);
  res.writeHead(200, PAGE_HEADERS);
  res.end(body);
};

export const pageRoutes = [
  {
    method: 'GET', path: '/login', auth: 'optional', query: null,
    async handler(ctx) {
      if (ctx.account) return redirect(ctx.res, safeNext(ctx.url.searchParams.get('next')));
      return page('login.html')(ctx);
    },
  },
  { method: 'GET', path: '/', auth: 'page', query: null, handler: ({ res }) => redirect(res, '/orders') },
  { method: 'GET', path: '/orders', auth: 'page', query: null, handler: page('orders.html') },
  { method: 'GET', path: '/orders/:id', auth: 'page', query: null, handler: page('order.html') },
  { method: 'GET', path: '/orders/:id/checkout', auth: 'page', query: null, handler: page('checkout.html') },
  { method: 'GET', path: '/orders/:id/settlement', auth: 'page', query: null, handler: page('settlement.html') },
  { method: 'GET', path: '/orders/:id/renew', auth: 'page', query: null, handler: page('renew.html') },
  { method: 'GET', path: '/orders/:id/transfer', auth: 'page', query: null, handler: page('transfer.html') },
  { method: 'GET', path: '/orders/:id/pauses/new', auth: 'page', query: null, handler: page('pause-new.html') },
  { method: 'GET', path: '/orders/:id/pauses/:seq/edit', auth: 'page', query: null, handler: page('pause-edit.html') },
  { method: 'GET', path: '/orders/:id/pauses/:seq/revoke', auth: 'page', query: null, handler: page('pause-revoke.html') },
  { method: 'GET', path: '/orders/:id/void', auth: 'page', query: null, handler: page('void.html') },
  { method: 'GET', path: '/orders/:id/move', auth: 'page', query: null, handler: page('move.html') },
  { method: 'GET', path: '/orders/:id/receipt', auth: 'page', query: null, handler: page('receipt.html') },
  { method: 'GET', path: '/orders/:id/receipt-reprints/:n', auth: 'page', query: null, handler: page('receipt-copy.html') },
  { method: 'GET', path: '/exports/orders', auth: 'page', query: null, handler: page('exports.html') },
  { method: 'GET', path: '/statements', auth: 'page', query: null, handler: page('statements.html') },
  { method: 'GET', path: '/statements/export', auth: 'page', query: null, handler: page('statement-export.html') },
  { method: 'GET', path: '/checkout-groups/:groupId', auth: 'page', query: null, handler: page('checkout-group.html') },
];

const ASSET = /^\/assets\/(style\.css|receipt\.css|favicon\.svg|js\/[a-z-]+\.mjs)$/;
const TYPES = { css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8', svg: 'image/svg+xml' };

/** /assets/*：不含数据，不要求登录。返回 true 表示已处理。 */
export async function serveAsset(pathname, res) {
  const m = ASSET.exec(pathname);
  if (!m) return false;
  let body;
  try {
    body = await webFile(m[1]);
  } catch {
    return false;
  }
  res.writeHead(200, {
    'Content-Type': TYPES[m[1].split('.').pop()],
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
  return true;
}

/** 凭条样式全文（007 计划 D-5）：页面经 /assets/receipt.css 引用，下载文件内嵌同一份。 */
export async function receiptCss() {
  return (await webFile('receipt.css')).toString('utf8');
}

export function loginRedirect(res, url) {
  const next = url.pathname + url.search;
  const target = url.pathname === '/' ? '/login?reason=required' : `/login?reason=required&next=${encodeURIComponent(next)}`;
  return redirect(res, target);
}
