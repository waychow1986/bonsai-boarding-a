// 交接凭条（007 计划 4.1、4.3；008 计划 4.1、4.3）：能否生成、能否重打、凭条内容、下载文件名。纯函数。

import { orderStatus } from './status.mjs';
import { formatDecimal } from './decimal.mjs';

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

/**
 * 能否重打（008 计划 4.1）：先按生成的五个原因（同样的先后），都不成立时再看生成过没有。
 * latest 为这张单最新一条记录（生成或重打），没有时为 null。
 */
export function reprintDenied(account, order, today, latest) {
  return receiptDenied(account, order, today) ?? (latest ? null : { reason: 'not_generated' });
}

export const receiptFileName = (id) => `${id}_hx.html`;

/** 重打留底的下载文件名（009 计划 FR-016）：当时单号 + _hx_R{N}.html。 */
export const reprintCopyFileName = (idAt, n) => `${idAt}_hx_R${n}.html`;

/** 地址中的第几次重打（009 计划 4.4）：定义在浏览器与服务端共用的 receipt-doc.mjs（下载页也要用），这里转出。 */
export { parseReprintNo } from '../web/js/receipt-doc.mjs';

/**
 * 接口返回的 Receipt：交接时点 + 单子当前的单号、盆数、盆径、约定取回日。不带客户、苗圃、操作人、价格。
 * record 为这张单最新一条记录（008 计划 4.3）：生成记录的交接时点为它的时刻；重打记录为它沿用的 handoverAt，另带 reprintNo。
 */
export function receiptView(order, record, timeZone) {
  const reprinted = record.kind === 'reprint';
  const pots = [...order.pots].sort((a, b) => a.seq - b.seq);
  return {
    orderId: order.id,
    receiptNo: `PZ-${order.id}`,
    last4: order.id.slice(-4),
    generatedAt: new Date(reprinted ? record.handoverAt : record.at).toISOString(),
    timeZone,
    pickupDate: order.pickupDate,
    potCount: pots.length,
    pots: pots.map((p) => ({ seq: p.seq, diameterCm: formatDecimal(p.diameterCm) })),
    fileName: receiptFileName(order.id),
    reprintNo: reprinted ? record.reprintNo : null,
  };
}
