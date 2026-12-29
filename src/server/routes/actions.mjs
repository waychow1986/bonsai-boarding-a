// 寄养单的写操作：记录取回通知、确认出园、确认续寄、转待处置（计划 5.3）。

import * as repo from '../../db/repo.mjs';
import { readJsonBody, sendJson, sendError, isJsonRequest } from '../http.mjs';

const ERRORS = {
  not_found: [404, '寄养单不存在。'],
  order_closed: [409, '这张单子已经结束，不能再登记出园、续寄或记录通知。'],
  validation_failed: [422, '填写的内容不合要求。'],
  not_in_custody: [409, '只有代管的单子可以转待处置。'],
  transfer_conditions_unmet: [409, '没有转为待处置，单子保持“代管”。还差条件未满足。'],
};

function sendResult(res, result, okStatus, okBody) {
  if (result.ok) return sendJson(res, okStatus, okBody(result));
  const [status, message] = ERRORS[result.error];
  const extra = {};
  if (result.fields) extra.fields = result.fields.map((f) => ({ name: f.field, code: f.code, message: f.message }));
  if (result.transfer) extra.transfer = result.transfer;
  return sendError(res, status, result.error, message, extra);
}

function actor(account) {
  return { login: account.login, name: account.name };
}

const methodNotAllowed = (res) => sendError(res, 405, 'method_not_allowed', '已记录的通知不能删除或修改。', {}, { Allow: 'POST' });

export const actionRoutes = [
  {
    method: 'POST', path: '/api/v1/orders/:id/notices', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      const body = await readJsonBody(req);
      const result = await repo.addNotice(pool, params.id, body.date, { today: clock.today, now: clock.businessNow, actor: actor(account) });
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
      const body = await readJsonBody(req);
      const result = await repo.checkoutOrder(pool, params.id, body.checkOut, { today: clock.today, now: clock.businessNow, actor: actor(account) });
      return sendResult(res, result, 201, (r) => ({ settlement: r.settlement }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/renewal', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      const body = await readJsonBody(req);
      const input = { renewOn: body.renewOn, newOrderId: body.newOrderId, newPickupDate: body.newPickupDate };
      const result = await repo.renewOrder(pool, params.id, input, { today: clock.today, now: clock.businessNow, actor: actor(account) });
      return sendResult(res, result, 201, (r) => ({ settlement: r.settlement, newOrder: r.newOrder }));
    },
  },
  {
    method: 'POST', path: '/api/v1/orders/:id/transfer', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account, params }) {
      // 请求体内容忽略（计划 5.3），但仍只接受 application/json（防跨站表单）
      if (!isJsonRequest(req)) return sendError(res, 415, 'unsupported_media_type', '请求体须为 application/json。');
      req.resume();
      if (!(await repo.orderExists(pool, params.id))) return sendError(res, 404, 'not_found', '寄养单不存在。');
      if (account.role !== 'supervisor') return sendError(res, 403, 'forbidden', '只有主管可以转待处置。');
      const result = await repo.transferOrder(pool, params.id, { today: clock.today, now: clock.businessNow, actor: actor(account) });
      return sendResult(res, result, 200, (r) => ({ order: r.order }));
    },
  },
];
