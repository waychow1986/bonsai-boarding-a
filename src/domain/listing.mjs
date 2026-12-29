// 寄养单列表的条件、排序与分页（规格 FR-021～FR-026；人的答案 R1～R3；计划 4.5、5.3）。
// 004：电话、每页条数、排序三个条件，进园日两种排序，导出用的同一套条件（004 计划 4.3、4.4）。

import { readQuery, REASON_TEXT } from '../server/query.mjs';
import { parsePhoneQuery } from './customer.mjs';

export const PAGE_SIZE = 20;
export const PAGE_SIZES = ['20', '50', '100'];
export const SORTS = ['checkin_desc', 'checkin_asc', 'status'];
export const DEFAULT_SORT = 'checkin_desc';
export const LIST_STATUSES = ['all', 'boarding', 'awaiting_pickup', 'custody', 'pending_disposal', 'closed', 'voided'];
const PARAM_LABELS = {
  status: '状态', nursery: '苗圃', id: '寄养单号', phone: '客户电话', pageSize: '每页条数', sort: '排序', page: '页码',
};
const EXPORT_PARAMS = ['status', 'nursery', 'id', 'phone', 'sort'];
const SORT_RANK = { pending_disposal: 0, custody: 1, awaiting_pickup: 2, boarding: 3, closed: 4, voided: 5 };

export function listQueryMessage(params) {
  const parts = params.map((p) => (PARAM_LABELS[p.name]
    ? `${PARAM_LABELS[p.name]}${REASON_TEXT[p.reason] ?? '不合要求'}`
    : `有不认识的条件 ${p.name}`));
  return `列表条件不合要求：${parts.join('；')}。`;
}

/** nurseries：现有寄养单中出现过的苗圃代码。页码是否超过总页数要等查出结果后用 checkPage 判断。 */
export function parseListQuery(searchParams, nurseries) {
  return parseQuery(searchParams, nurseries, Object.keys(PARAM_LABELS));
}

/** 导出用的条件：与列表相同，但不含 page、pageSize（出现时为 unknown，004 计划 5.3）。 */
export function parseExportQuery(searchParams, nurseries) {
  return parseQuery(searchParams, nurseries, EXPORT_PARAMS);
}

function parseQuery(searchParams, nurseries, allowed) {
  const { values, params } = readQuery(searchParams, allowed);
  const value = allowed.includes('page')
    ? { status: 'all', nursery: null, id: null, phone: null, pageSize: PAGE_SIZE, sort: DEFAULT_SORT, page: 1 }
    : { status: 'all', nursery: null, id: null, phone: null, sort: DEFAULT_SORT };
  if (values.status !== undefined) {
    if (LIST_STATUSES.includes(values.status)) value.status = values.status;
    else params.push({ name: 'status', reason: 'not_allowed' });
  }
  if (values.nursery !== undefined) {
    if (nurseries.includes(values.nursery)) value.nursery = values.nursery;
    else params.push({ name: 'nursery', reason: 'not_found' });
  }
  if (values.id !== undefined) value.id = values.id;
  if (values.phone !== undefined) {
    const phone = parsePhoneQuery(values.phone);
    if (phone) value.phone = phone;
    else params.push({ name: 'phone', reason: 'invalid_phone' });
  }
  if (values.pageSize !== undefined) {
    if (PAGE_SIZES.includes(values.pageSize)) value.pageSize = Number(values.pageSize);
    else params.push({ name: 'pageSize', reason: 'not_allowed' });
  }
  if (values.sort !== undefined) {
    if (SORTS.includes(values.sort)) value.sort = values.sort;
    else params.push({ name: 'sort', reason: 'not_allowed' });
  }
  if (values.page !== undefined) {
    if (!/^\d+$/.test(values.page)) params.push({ name: 'page', reason: 'not_integer' });
    else {
      const n = Number(values.page);
      if (n < 1 || !Number.isSafeInteger(n)) params.push({ name: 'page', reason: 'out_of_range' });
      else value.page = n;
    }
  }
  // 按参数在允许列表中的顺序报告，方便阅读
  const order = allowed;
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

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * sort：checkin_desc（进园日从晚到早）、checkin_asc（从早到晚），进园日相同按单号升序（A4）；
 * status（缺省，保留改动前的排序，D-5）：
 * 待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；未结束的按约定取回日升序，已结束按出园日降序，
 * 已作废按作废日期从近到远（R10）；再按单号升序。
 */
export function sortOrders(rows, sort = 'status') {
  if (sort === 'checkin_desc' || sort === 'checkin_asc') {
    const dir = sort === 'checkin_desc' ? -1 : 1;
    return [...rows].sort((a, b) => (a.checkIn !== b.checkIn ? (a.checkIn < b.checkIn ? -dir : dir) : byId(a, b)));
  }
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
    return byId(a, b);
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
