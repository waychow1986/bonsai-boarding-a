// 一起结账（005 计划 4.7、4.8；规格 FR-090～FR-101）：请求体校验、逐张条件、标识。纯函数，不连库。
// 每张单仍按自己的进园日、盆栽、暂停分别计算（调用现有 settle），这里不涉及计费。

import { isCalendarDate } from './dates.mjs';
import { validateCheckOut } from './rules.mjs';

const field = (name, code, message) => ({ name, code, message });

/** 请求体 { orderIds, checkOut }：返回 { value } 或 { fields }（全部列出）。不设张数上限（R14）。 */
export function parseGroupBody(body) {
  const fields = [];
  const ids = body?.orderIds;
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string' || x === '')) {
    fields.push(field('orderIds', 'invalid', '请勾选要一起结账的单子。'));
  } else if (ids.length < 2) {
    fields.push(field('orderIds', 'too_few', '一起结账至少要有两张单；只结本单请用登记出园。'));
  } else if (new Set(ids).size !== ids.length) {
    fields.push(field('orderIds', 'duplicate', '同一张单不能勾选两次。'));
  }
  if (!isCalendarDate(body?.checkOut)) fields.push(field('checkOut', 'invalid_date', '出园日不是有效的日期。'));
  if (fields.length) return { fields };
  return { value: { orderIds: [...ids], checkOut: body.checkOut } };
}

const problem = (id, code, message, args) => ({ id, code, message, ...(args ? { args } : {}) });

/**
 * entries：按请求顺序 [{ id, order, retired }]，第一个为本单；order 为 null 时 retired 为 { currentId, movedOn } 或 null。
 * ctx：{ checkOut, today }。返回有问题的单 [{ id, code, message, args? }]（每张只报第一个问题，按请求顺序）。
 */
export function groupOrderProblems(entries, { checkOut, today }) {
  const selfOrder = entries[0]?.order ?? null;
  const selfPhone = selfOrder?.customer?.phone ?? null;
  const out = [];
  entries.forEach(({ id, order, retired }, i) => {
    const isSelf = i === 0;
    if (!order) {
      if (retired) {
        out.push(problem(id, 'number_retired', `单号 ${id} 已于 ${retired.movedOn} 转苗圃改为 ${retired.currentId}，请按新单号办理。`, { currentId: retired.currentId }));
      } else {
        out.push(problem(id, 'not_found', '寄养单不存在。'));
      }
      return;
    }
    if (order.voidedOn) { out.push(problem(id, 'order_voided', '这张单子已作废，不能一起结账。')); return; }
    if (order.checkOut) { out.push(problem(id, 'order_closed', '这张单子已经结算，不能再一起结账。')); return; }
    if (selfOrder) {
      // 本单没有客户资料时没有可比的电话：本单报 no_customer，其他单不判断第 4、5 条
      const compareCustomer = isSelf || selfPhone !== null;
      if (compareCustomer && !order.customer) { out.push(problem(id, 'no_customer', '这张单没有客户资料，不能和其他单子一起结账。')); return; }
      if (!isSelf && selfPhone !== null && order.customer.phone !== selfPhone) {
        out.push(problem(id, 'phone_mismatch', '客户电话与本单不同，不能一起结。'));
        return;
      }
      if (!isSelf && order.nursery !== selfOrder.nursery) {
        out.push(problem(id, 'nursery_mismatch', `苗圃不同（${order.nursery}），不能一起结。`, { nursery: order.nursery }));
        return;
      }
    }
    const fields = validateCheckOut({ checkOut, checkIn: order.checkIn, today, pauses: order.pauses ?? [] });
    if (fields.length) out.push(problem(id, fields[0].code, fields[0].message, fields[0].args));
  });
  return out;
}

/** 标识：HJ + 出园日 YYMMDD + 苗圃代码 + 当天序号（两位；第 100 次起三位，D-8）。 */
export function formatGroupId(checkOut, nursery, seq) {
  const yymmdd = checkOut.slice(2, 4) + checkOut.slice(5, 7) + checkOut.slice(8, 10);
  return `HJ${yymmdd}${nursery}${String(seq).padStart(2, '0')}`;
}
