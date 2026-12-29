// 寄养单的写操作：记录取回通知、确认出园、确认续寄、转待处置、参展暂停（登记、修改回园日、撤销）、作废、转苗圃（计划 5.3）。
// 判断顺序见计划 5.3 的表；同一请求有多个拒绝理由时返回第一个。

import * as repo from '../../db/repo.mjs';
import { readJsonBody, sendJson, sendError, isJsonRequest } from '../http.mjs';
import { pauseView } from '../views.mjs';
import { orderStatus } from '../../domain/status.mjs';

const ACTION_TEXT = { renewal: '续寄', move: '转苗圃' };

const ERRORS = {
  not_found: () => [404, '寄养单不存在。'],
  number_retired: (r) => [409, `单号 ${r.formerId} 已于 ${r.movedOn} 转苗圃改为 ${r.currentId}，请按新单号办理。`, { currentId: r.currentId }],
  order_voided: () => [409, '这张单子已作废，不能再办理任何业务。'],
  order_closed: () => [409, '这张单子已经结束，不能再登记出园、续寄或记录通知。'],
  validation_failed: () => [422, '填写的内容不合要求。'],
  not_in_custody: () => [409, '只有代管的单子可以转待处置。'],
  transfer_conditions_unmet: () => [409, '没有转为待处置，单子保持“代管”。还差条件未满足。'],
  pause_not_allowed: (r) => [409, `单子当前为“${r.statusLabel}”，不能申请参展暂停（只有在养、待取、代管的单子可以申请）。`, { status: r.status }],
  pause_not_found: () => [404, '这张单子没有这一次参展暂停。'],
  pause_revoked: () => [409, '这次参展暂停已撤销，不能再修改或撤销。'],
  pause_locked: () => [409, '回园日当天及以后不能再修改或撤销。'],
  void_not_allowed: (r) => (r.reason === 'renewed'
    ? [409, `这张单已续成新单 ${r.renewedTo}，不能作废。`, { reason: 'renewed', renewedTo: r.renewedTo }]
    : [409, '已出园结算的单子不能作废。', { reason: 'closed' }]),
  forbidden: () => [403, '只有主管可以作废单子。'],
  move_not_allowed: (r) => [409, `单子当前为“${r.statusLabel}”，不能转苗圃（只有在养、待取、代管的单子可以转）。`, { status: r.status }],
  serial_exhausted: (r) => [409,
    `苗圃 ${r.serial.nursery} ${r.serial.year} 年的流水已编到 ${r.serial.lastId}，不能再给新单号，${ACTION_TEXT[r.action]}没有办理。请联系运维处理。`,
    { serial: r.serial }],
};

function sendResult(res, result, okStatus, okBody) {
  if (result.ok) return sendJson(res, okStatus, okBody(result));
  const [status, message, more = {}] = ERRORS[result.error](result);
  const extra = { ...more };
  if (result.fields) {
    extra.fields = result.fields.map((f) => ({ name: f.field, code: f.code, message: f.message, ...(f.args ? { args: f.args } : {}) }));
  }
  if (result.transfer) extra.transfer = result.transfer;
  return sendError(res, status, result.error, message, extra);
}

/** 财务只读（005 计划 4.9）：在路由的查询参数检查之后、读请求体与查库之前拒绝。返回 true 表示已回 403。 */
export function denyFinance(account, res) {
  if (account?.role !== 'finance') return false;
  sendError(res, 403, 'forbidden', '财务账号不能办理寄养单业务。', { reason: 'finance_read_only' });
  return true;
}

function actor(account) {
  return { login: account.login, name: account.name };
}

const ctxOf = (clock, account) => ({ today: clock.today, now: clock.businessNow, actor: actor(account) });
const seqOf = (value) => (/^[1-9]\d{0,8}$/.test(value) ? Number(value) : NaN);

/** 请求体内容忽略的写操作：仍只接受 application/json（防跨站表单）。返回 false 表示已回 415。 */
function acceptIgnoredBody(req, res) {
  if (!isJsonRequest(req)) {
    sendError(res, 415, 'unsupported_media_type', '请求体须为 application/json。');
    return false;
  }
  req.resume();
  return true;
}

const pauseBody = (today) => (r) => ({ pause: pauseView(r.pause, orderStatus(r.order, today).code, today) });

const methodNotAllowed = (res) => sendError(res, 405, 'method_not_allowed', '已记录的通知不能删除或修改。', {}, { Allow: 'POST' });

export const actionRoutes = [
  {
    method: 'POST', path: '/api/v1/orders/:id/notices', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.addNotice(pool, params.id, body.date, ctxOf(clock, account));
      return sendResult(res, result, 201, (r) => ({ notice: r.notice }));
    },
  },
  ...['PUT', 'PATCH', 'DELETE'].flatMap((method) => [
    { method, path: '/api/v1/orders/:id/notices', auth: 'api', query: null, handler: ({ res }) => methodNotAllowed(res) },
    { method, path: '/api/v1/orders/:id/notices/:date', auth: 'api', query: null, handler: ({ res }) => methodNotAllowed(res) },
  ]),
  {
    method: 'POST', path: '/api/v1/orders/:id/checkout', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.checkoutOrder(pool, params.id, body.checkOut, ctxOf(clock, account));
      return sendResult(res, result, 201, (r) => ({ settlement: r.settlement }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/renewal', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const input = { renewOn: body.renewOn, newPickupDate: body.newPickupDate, newOrderIdGiven: Object.hasOwn(body, 'newOrderId') };
      const result = await repo.renewOrder(pool, params.id, input, ctxOf(clock, account));
      return sendResult(res, result, 201, (r) => ({ settlement: r.settlement, newOrder: r.newOrder }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/transfer', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      if (!acceptIgnoredBody(req, res)) return undefined;
      if (!(await repo.orderExists(pool, params.id)) && !(await repo.resolveRetiredId(pool, params.id))) {
        return sendError(res, 404, 'not_found', '寄养单不存在。');
      }
      if (account.role !== 'supervisor') return sendError(res, 403, 'forbidden', '只有主管可以转待处置。');
      const result = await repo.transferOrder(pool, params.id, ctxOf(clock, account));
      return sendResult(res, result, 200, (r) => ({ order: r.order }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/pauses', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.addPause(pool, params.id, { startsOn: body.startsOn, returnsOn: body.returnsOn }, ctxOf(clock, account));
      return sendResult(res, result, 201, pauseBody(clock.today));
    },
  },
  {
    method: 'PATCH', path: '/api/v1/orders/:id/pauses/:seq', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.changePauseReturn(pool, params.id, seqOf(params.seq), body.returnsOn, ctxOf(clock, account));
      return sendResult(res, result, 200, pauseBody(clock.today));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/pauses/:seq/revoke', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      if (!acceptIgnoredBody(req, res)) return undefined;
      const result = await repo.revokePause(pool, params.id, seqOf(params.seq), ctxOf(clock, account));
      return sendResult(res, result, 200, pauseBody(clock.today));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/void', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.voidOrder(pool, params.id, body.reason, account, ctxOf(clock, account));
      return sendResult(res, result, 200, (r) => ({ order: r.order }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/move', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const result = await repo.moveOrder(pool, params.id, body.toNursery, ctxOf(clock, account));
      return sendResult(res, result, 200, (r) => ({ order: r.order }));
    },
  },
];
