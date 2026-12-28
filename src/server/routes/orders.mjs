// 寄养单的只读接口：列表、详情、结算明细、出园预览、续寄预览（计划 5.3）。

import * as repo from '../../db/repo.mjs';
import { parseListQuery, checkPage, sortOrders, paginate, listQueryMessage, LIST_STATUSES } from '../../domain/listing.mjs';
import { settle } from '../../domain/billing.mjs';
import { checkOutDateErrors } from '../../domain/rules.mjs';
import { readQuery } from '../query.mjs';
import { sendJson, sendError } from '../http.mjs';
import { orderRowView, orderDetailView, potView } from '../views.mjs';

export async function loadOpenOrder(pool, res, id) {
  const order = await repo.getOrder(pool, id);
  if (!order) {
    sendError(res, 404, 'not_found', '寄养单不存在。');
    return null;
  }
  if (order.checkOut) {
    sendError(res, 409, 'order_closed', '这张单子已经结束，不能再登记出园或续寄。');
    return null;
  }
  return order;
}

const PREVIEW_TEXT = {
  checkOut: {
    title: '出园预览',
    invalid_date: () => '出园日不是有效的日期。',
    before_check_in: (c) => `出园日早于进园日 ${c.checkIn}，请重新选择。`,
    after_today: (c) => `出园日晚于今天 ${c.today}，请重新选择。`,
  },
  renewOn: {
    title: '续寄预览',
    invalid_date: () => '续寄日不是有效的日期。',
    before_check_in: (c) => `续寄日早于原单进园日 ${c.checkIn}，请重新选择。`,
    after_today: (c) => `续寄日晚于今天 ${c.today}，请重新选择。`,
  },
};
const SHAPE_TEXT = { empty: '为空', duplicated: '重复', unknown: '不认识' };

/** 预览的日期参数：缺省为今天；400 错误体只给参数名、原因与 context（进园日、今天），不回显原值（计划 5.3、T-12）。 */
function previewDate(url, res, name, order, today) {
  const { values, params } = readQuery(url.searchParams, [name]);
  const context = { checkIn: order.checkIn, today };
  const text = PREVIEW_TEXT[name];
  if (params.length) {
    const p = params[0];
    sendError(res, 400, 'invalid_query', `${text.title}条件不合要求：${p.name}${SHAPE_TEXT[p.reason]}。`, { params, context });
    return null;
  }
  const date = values[name] ?? today;
  const reasons = checkOutDateErrors(date, order.checkIn, today);
  if (reasons.length) {
    sendError(res, 400, 'invalid_query', text[reasons[0]](context), { params: reasons.map((reason) => ({ name, reason })), context });
    return null;
  }
  return date;
}

export const orderRoutes = [
  {
    method: 'GET', path: '/api/v1/orders', auth: 'api', query: null,
    async handler({ url, res, pool, clock }) {
      const nurseries = await repo.listNurseries(pool);
      const parsed = parseListQuery(url.searchParams, nurseries);
      if (!parsed.ok) return sendError(res, 400, 'invalid_query', parsed.message, { params: parsed.params });
      const { status, nursery, id, page } = parsed.value;
      const today = clock.today;
      const rows = (await repo.listOrderRows(pool, { nursery, id })).map((r) => orderRowView(r, today));
      const counts = Object.fromEntries(LIST_STATUSES.map((s) => [s, 0]));
      for (const r of rows) counts[r.status.code] += 1;
      counts.all = rows.length;
      const filtered = status === 'all' ? rows : rows.filter((r) => r.status.code === status);
      const paged = paginate(sortOrders(filtered), page);
      const pageError = checkPage(page, paged.totalPages);
      if (pageError) return sendError(res, 400, 'invalid_query', listQueryMessage([pageError]), { params: [pageError] });
      return sendJson(res, 200, { today, counts, nurseries, ...paged });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id', auth: 'api', query: [],
    async handler({ res, pool, clock, account, params }) {
      const order = await repo.getOrder(pool, params.id);
      if (!order) return sendError(res, 404, 'not_found', '寄养单不存在。');
      const summary = order.checkOut ? await repo.getSettlementSummary(pool, order.id) : null;
      return sendJson(res, 200, orderDetailView(order, clock.today, account, summary));
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/settlement', auth: 'api', query: [],
    async handler({ res, pool, params }) {
      const settlement = await repo.getSettlement(pool, params.id);
      if (!settlement) return sendError(res, 404, 'not_found', '这张单子还没有结算。');
      return sendJson(res, 200, { settlement });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/checkout-preview', auth: 'api', query: null,
    async handler({ url, res, pool, clock, params }) {
      const order = await loadOpenOrder(pool, res, params.id);
      if (!order) return undefined;
      const date = previewDate(url, res, 'checkOut', order, clock.today);
      if (!date) return undefined;
      return sendJson(res, 200, { settlement: settle(order, date, 'preview') });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/renewal-preview', auth: 'api', query: null,
    async handler({ url, res, pool, clock, params }) {
      const order = await loadOpenOrder(pool, res, params.id);
      if (!order) return undefined;
      const date = previewDate(url, res, 'renewOn', order, clock.today);
      if (!date) return undefined;
      return sendJson(res, 200, {
        settlement: settle(order, date, 'preview'),
        newOrderDefaults: { nursery: order.nursery, orderedOn: date, checkIn: date, pots: order.pots.map(potView) },
      });
    },
  },
];
