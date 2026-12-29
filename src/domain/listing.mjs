// 寄养单列表的条件、排序与分页（规格 FR-021～FR-026；人的答案 R1～R3；计划 4.5、5.3）。

import { readQuery, REASON_TEXT } from '../server/query.mjs';

export const PAGE_SIZE = 20;
export const LIST_STATUSES = ['all', 'boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed', 'voided'];
const PARAM_LABELS = { status: '状态', nursery: '苗圃', id: '寄养单号', page: '页码' };
const SORT_RANK = { pending_disposal: 0, custody: 1, awaiting_pickup: 2, boarding: 3, closed: 4, voided: 5 };

export function listQueryMessage(params) {
  const parts = params.map((p) => (PARAM_LABELS[p.name]
    ? `${PARAM_LABELS[p.name]}${REASON_TEXT[p.reason] ?? '不合要求'}`
    : `有不认识的条件 ${p.name}`));
  return `列表条件不合要求：${parts.join('；')}。`;
}

/** nurseries：现有寄养单中出现过的苗圃代码。页码是否超过总页数要等查出结果后用 checkPage 判断。 */
export function parseListQuery(searchParams, nurseries) {
  const { values, params } = readQuery(searchParams, Object.keys(PARAM_LABELS));
  const value = { status: 'all', nursery: null, id: null, page: 1 };
  if (values.status !== undefined) {
    if (LIST_STATUSES.includes(values.status)) value.status = values.status;
    else params.push({ name: 'status', reason: 'not_allowed' });
  }
  if (values.nursery !== undefined) {
    if (nurseries.includes(values.nursery)) value.nursery = values.nursery;
    else params.push({ name: 'nursery', reason: 'not_found' });
  }
  if (values.id !== undefined) value.id = values.id;
  if (values.page !== undefined) {
    if (!/^\d+$/.test(values.page)) params.push({ name: 'page', reason: 'not_integer' });
    else {
      const n = Number(values.page);
      if (n < 1 || !Number.isSafeInteger(n)) params.push({ name: 'page', reason: 'out_of_range' });
      else value.page = n;
    }
  }
  // 按参数在允许列表中的顺序报告，方便阅读
  const order = Object.keys(PARAM_LABELS);
  params.sort((a, b) => rank(order, a.name) - rank(order, b.name));
  if (params.length) return { ok: false, params, message: listQueryMessage(params) };
  return { ok: true, value };
}

function rank(order, name) {
  const i = order.indexOf(name);
  return i === -1 ? -1 : i;
}

export function checkPage(page, totalPages) {
  return page > totalPages ? { name: 'page', reason: 'out_of_range' } : null;
}

/**
 * 待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；未结束的按约定取回日升序，已结束按出园日降序，
 * 已作废按作废日期从近到远（R10）；再按单号升序。
 */
export function sortOrders(rows) {
  return [...rows].sort((a, b) => {
    const ra = SORT_RANK[a.status.code];
    const rb = SORT_RANK[b.status.code];
    if (ra !== rb) return ra - rb;
    if (a.status.code === 'voided') {
      if (a.status.voidedOn !== b.status.voidedOn) return a.status.voidedOn < b.status.voidedOn ? 1 : -1;
    } else if (a.status.code === 'closed') {
      if (a.checkOut !== b.checkOut) return a.checkOut < b.checkOut ? 1 : -1;
    } else if (a.pickupDate !== b.pickupDate) {
      return a.pickupDate < b.pickupDate ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function paginate(items, page, pageSize = PAGE_SIZE) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    page, pageSize, total, totalPages,
    from: slice.length ? start + 1 : 0,
    to: slice.length ? start + slice.length : 0,
    items: slice,
  };
}
