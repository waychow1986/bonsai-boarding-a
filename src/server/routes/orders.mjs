// 寄养单的只读接口：列表、详情、结算明细、出园预览、续寄预览（计划 5.3）。

import * as repo from '../../db/repo.mjs';
import {
  parseListQuery, parseExportQuery, checkPage, sortOrders, paginate, listQueryMessage, LIST_STATUSES,
} from '../../domain/listing.mjs';
import { settle, settlementRules } from '../../domain/billing.mjs';
import { rulesOn } from '../../domain/rule-versions.mjs';
import { checkOutDateErrors, inPauseMessage } from '../../domain/rules.mjs';
import { blockingPause } from '../../domain/pauses.mjs';
import { orderYear } from '../../domain/numbering.mjs';
import { readQuery } from '../query.mjs';
import { sendJson, sendError } from '../http.mjs';
import { orderRowView, orderDetailView, potView, listRulesView, exportRowView, companionView, receiptPanelView } from '../views.mjs';

/** 单号不存在时 404；是已停用的单号时错误体另带 currentId（计划 5.2、D-8）。 */
export async function sendNotFound(pool, res, id) {
  const retired = await repo.resolveRetiredId(pool, id);
  if (retired) {
    return sendError(res, 404, 'not_found', `单号 ${id} 已于 ${retired.movedOn} 转苗圃改为 ${retired.currentId}。`, {
      currentId: retired.currentId, movedOn: retired.movedOn,
    });
  }
  return sendError(res, 404, 'not_found', '寄养单不存在。');
}

export async function loadOpenOrder(pool, res, id) {
  const order = await repo.getOrder(pool, id);
  if (!order) {
    await sendNotFound(pool, res, id);
    return null;
  }
  if (order.voidedOn) {
    sendError(res, 409, 'order_voided', '这张单子已作废，不能再办理任何业务。');
    return null;
  }
  if (order.checkOut) {
    sendError(res, 409, 'order_closed', '这张单子已经结束，不能再登记出园或续寄。');
    return null;
  }
  return order;
}

/**
 * 按苗圃、单号、电话条件取行（一条 SQL），在 JS 中算状态；计数用按状态筛选之前的行（FR-022、A1），items 为按状态筛选后的行（未排序）。
 */
async function queryRows(pool, { status, nursery, id, phone }, today, read = repo.listOrderRows) {
  const rows = (await read(pool, { nursery, id, phone })).map((r) => orderRowView(r, today));
  const counts = Object.fromEntries(LIST_STATUSES.map((s) => [s, 0]));
  for (const r of rows) counts[r.status.code] += 1;
  counts.all = rows.length;
  return { counts, items: status === 'all' ? rows : rows.filter((r) => r.status.code === status) };
}

const PREVIEW_TEXT = {
  checkOut: {
    title: '出园预览',
    invalid_date: () => '出园日不是有效的日期。',
    before_check_in: (c) => `出园日早于进园日 ${c.checkIn}，请重新选择。`,
    after_today: (c) => `出园日晚于今天 ${c.today}，请重新选择。`,
    in_pause: (c) => inPauseMessage(c.pause, '出园日', '登记出园'),
  },
  renewOn: {
    title: '续寄预览',
    invalid_date: () => '续寄日不是有效的日期。',
    before_check_in: (c) => `续寄日早于原单进园日 ${c.checkIn}，请重新选择。`,
    after_today: (c) => `续寄日晚于今天 ${c.today}，请重新选择。`,
    in_pause: (c) => inPauseMessage(c.pause, '续寄日', '办理续寄'),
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
  const reasons = checkOutDateErrors(date, order.checkIn, today, order.pauses);
  if (reasons.includes('in_pause')) {
    const p = blockingPause(date, order.pauses);
    context.pause = { startsOn: p.startsOn, returnsOn: p.returnsOn };
  }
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
      const { page, pageSize, sort } = parsed.value;
      const today = clock.today;
      const { counts, items } = await queryRows(pool, parsed.value, today);
      const paged = paginate(sortOrders(items, sort), page, pageSize);
      const pageError = checkPage(page, paged.totalPages);
      if (pageError) {
        const param = { ...pageError, totalPages: paged.totalPages };
        return sendError(res, 400, 'invalid_query', listQueryMessage([pageError]), { params: [param] });
      }
      return sendJson(res, 200, { today, rules: listRulesView(today), counts, nurseries, ...paged });
    },
  },
  {
    // 导出（004 计划 5.3）：401 → 403（不查库）→ 400 → 200；按点导出那一刻的条件一次查出全部行，与列表同序，电话已脱敏。
    method: 'GET', path: '/api/v1/exports/orders', auth: 'api', query: null,
    async handler({ url, res, pool, clock, account }) {
      if (account.role !== 'supervisor') return sendError(res, 403, 'forbidden', '只有主管可以导出寄养单。');
      const nurseries = await repo.listNurseries(pool);
      const parsed = parseExportQuery(url.searchParams, nurseries);
      if (!parsed.ok) return sendError(res, 400, 'invalid_query', parsed.message, { params: parsed.params });
      const today = clock.today;
      const { items } = await queryRows(pool, parsed.value, today, repo.listExportRows);
      const rows = sortOrders(items, parsed.value.sort).map(exportRowView);
      return sendJson(res, 200, {
        exportedOn: today, fileName: `寄养单_${today}.xlsx`, sheetName: '寄养单', total: rows.length, items: rows,
      });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id', auth: 'api', query: [],
    async handler({ res, pool, clock, config, account, params }) {
      const order = await repo.getOrder(pool, params.id);
      if (!order) return sendNotFound(pool, res, params.id);
      const summary = order.checkOut ? await repo.getSettlementSummary(pool, order.id) : null;
      const group = order.checkOut ? await repo.groupOfOrder(pool, order.id) : null;
      const detail = orderDetailView(order, clock.today, account, summary, await repo.listNurseries(pool), group);
      // 007 计划 5.1：凭条的能否生成与生成记录放在新的顶层 receipt，order、permissions 不变；008 计划 5.1：另带能否重打、累计重打次数
      // 009 计划 5.1：另带上线日 copiesSince，记录全部列出并带当时单号与留底
      const receipt = receiptPanelView(account, order, clock.today, await repo.listReceiptRecords(pool, order.id), config.timeZone,
        await repo.receiptReprintCount(pool, order.id), await repo.receiptCopiesSince(pool, config.timeZone));
      return sendJson(res, 200, { ...detail, receipt });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/settlement', auth: 'api', query: [],
    async handler({ res, pool, params }) {
      const saved = await repo.getSavedSettlement(pool, params.id);
      if (!saved) return sendError(res, 404, 'not_found', '这张单子还没有结算。');
      // 已保存的结算原样返回；口径版本按保存的版本（为空按上一版代码的规则，006 计划 4.2），代管开始日按该版与该单有效暂停现算
      const { detail, rulesVersion } = saved;
      const order = await repo.getOrder(pool, params.id);
      const group = await repo.groupOfOrder(pool, params.id); // 005 计划 5.5：与 settlement 并列，settlement 本身不变
      return sendJson(res, 200, { settlement: { ...detail, rules: settlementRules(order ?? detail, detail.checkOut, rulesVersion) }, group });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/checkout-preview', auth: 'api', query: null,
    async handler({ url, res, pool, clock, params }) {
      const order = await loadOpenOrder(pool, res, params.id);
      if (!order) return undefined;
      const date = previewDate(url, res, 'checkOut', order, clock.today);
      if (!date) return undefined;
      return sendJson(res, 200, { settlement: { ...settle(order, date, 'preview'), rules: settlementRules(order, date) } });
    },
  },
  {
    // 一起结账候选（005 计划 5.2）：同一客户电话、尚未结算、没有作废的单，本单在第一行；已结算、已作废的另列在 excluded。只读。
    method: 'GET', path: '/api/v1/orders/:id/checkout-companions', auth: 'api', query: [],
    async handler({ res, pool, clock, params }) {
      const order = await loadOpenOrder(pool, res, params.id);
      if (!order) return undefined;
      const today = clock.today;
      const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      if (!order.customer) {
        const self = (await repo.listOrderRows(pool, { id: order.id })).find((r) => r.id === order.id);
        return sendJson(res, 200, { customer: null, orders: [companionView(self, order, today)], excluded: [] });
      }
      const rows = await repo.listOrderRows(pool, { phone: { kind: 'full', value: order.customer.phone } });
      const open = rows.filter((r) => !r.voidedOn && !r.checkOut);
      const self = open.find((r) => r.id === order.id);
      const others = open.filter((r) => r.id !== order.id).sort(byId);
      const excluded = rows.filter((r) => r.voidedOn || r.checkOut).sort(byId)
        .map((r) => ({ id: r.id, status: r.voidedOn ? 'voided' : 'closed' }));
      return sendJson(res, 200, {
        customer: { name: order.customer.name, phone: order.customer.phone },
        orders: [self, ...others].map((r) => companionView(r, order, today)),
        excluded,
      });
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
        settlement: { ...settle(order, date, 'preview'), rules: settlementRules(order, date) },
        newOrderDefaults: {
          nursery: order.nursery, orderedOn: date, checkIn: date, pots: order.pots.map((pot) => potView(pot, rulesOn(clock.today))),
          numberRule: { nursery: order.nursery, year: orderYear(date) },
        },
      });
    },
  },
];
