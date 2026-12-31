// 交接凭条（007 计划 4.1、4.3）：能否生成、凭条内容、下载文件名。纯函数。

import { orderStatus } from './status.mjs';
import { formatDecimal } from './decimal.mjs';

/** 每张寄养单只保留最近几次生成记录（项目决策“凭条生成记录”）。 */
export const RECEIPT_KEEP = 3;

/**
 * 能否生成凭条：按 财务 → 没有登记所属苗圃 → 已作废 → 已结束 → 别的苗圃 的先后返回第一个成立的原因，都不成立返回 null。
 * account = { role, nursery }；order 为 repo 读出的单子（当前单号、当前苗圃）；today 为业务“今天”。
 */
export function receiptDenied(account, order, today) {
  if (account.role === 'finance') return { reason: 'finance' };
  if (!account.nursery) return { reason: 'no_nursery' };
  const code = orderStatus(order, today).code;
  if (code === 'voided') return { reason: 'voided' };
  if (code === 'closed') return { reason: 'closed', checkOut: order.checkOut };
  if (order.nursery !== account.nursery) {
    return { reason: 'other_nursery', orderNursery: order.nursery, accountNursery: account.nursery };
  }
  return null;
}

export const receiptFileName = (id) => `${id}_hx.html`;

/** 接口返回的 Receipt：最近一条生成记录的时刻 + 单子当前的单号、盆数、盆径、约定取回日。不带客户、苗圃、操作人、价格。 */
export function receiptView(order, record, timeZone) {
  const pots = [...order.pots].sort((a, b) => a.seq - b.seq);
  return {
    orderId: order.id,
    receiptNo: `PZ-${order.id}`,
    last4: order.id.slice(-4),
    generatedAt: new Date(record.at).toISOString(),
    timeZone,
    pickupDate: order.pickupDate,
    potCount: pots.length,
    pots: pots.map((p) => ({ seq: p.seq, diameterCm: formatDecimal(p.diameterCm) })),
    fileName: receiptFileName(order.id),
  };
}
