// 交接凭条（007 计划第 5 节；008 计划第 5 节；009 计划第 5 节）：生成、重打（两个写操作）、读最近一次给出的凭条、下载凭条文件、
// 按记录下载重打留底。五个接口都不接受查询参数。
// 能否生成只按当前账号与单子当前状态现算（receiptDenied），先判断、后读记录（007 计划 5.4）；能否重打另看生成过没有（reprintDenied）。

import * as repo from '../../db/repo.mjs';
import { sendJson, sendError, isJsonRequest } from '../http.mjs';
import { denyFinance } from './actions.mjs';
import { sendNotFound } from './orders.mjs';
import { receiptCss } from './pages.mjs';
import { receiptDenied, receiptView, parseReprintNo, reprintCopyFileName } from '../../domain/receipt.mjs';
import { receiptDenyText, receiptFileHtml, reprintNotFoundText, copyNotKeptText } from '../../web/js/receipt-doc.mjs';

/** 返回凭条文件的接口一律带版本头（组织经验“凭条文件接口的版本头”），成功与失败都带。 */
export const RECEIPT_FILE_HEADERS = Object.freeze({ 'X-Receipt-Ver': '1' });

const DENIED_STATUS = { finance: 403, no_nursery: 403, other_nursery: 403, voided: 409, closed: 409 };

/** verb：生成接口与两个读接口为 'generate'（现有消息逐字不变），重打接口为 'reprint'，按记录下载为 'download'（009 FR-018）。 */
function sendDenied(res, denied, verb = 'generate') {
  const { reason, ...more } = denied;
  return sendError(res, DENIED_STATUS[reason], 'receipt_not_allowed', receiptDenyText(denied, { verb }), { reason, ...more });
}

function sendRetired(res, result) {
  return sendError(res, 409, 'number_retired',
    `单号 ${result.formerId} 已于 ${result.movedOn} 转苗圃改为 ${result.currentId}，请按新单号办理。`, { currentId: result.currentId });
}

const ctxOf = (clock, account) => ({ today: clock.today, now: clock.businessNow, actor: { login: account.login, name: account.name } });

/** 两个读接口共用：单子存在、能生成、生成过时返回 { order, record }；否则已回错误、返回 null。 */
async function loadLatest(pool, res, clock, account, id) {
  const order = await repo.getOrder(pool, id);
  if (!order) {
    await sendNotFound(pool, res, id);
    return null;
  }
  const denied = receiptDenied(account, order, clock.today);
  if (denied) {
    sendDenied(res, denied);
    return null;
  }
  const record = await repo.latestReceiptRecord(pool, order.id);
  if (!record) {
    sendError(res, 404, 'receipt_not_generated', '这张单还没有生成过凭条。');
    return null;
  }
  return { order, record };
}

/** Content-Disposition：ASCII 文件名（其他字符换成 _）+ RFC 5987 的 UTF-8 文件名。 */
function attachment(fileName) {
  const ascii = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** 凭条文件的成功响应（下载留底与按记录下载共用）。 */
function sendReceiptFile(res, fileName, body) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Disposition': attachment(fileName),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  return res.end(body);
}

export const receiptRoutes = [
  {
    method: 'POST', path: '/api/v1/orders/:id/receipts', auth: 'api', query: [],
    async handler({ req, res, pool, clock, config, account, params }) {
      if (denyFinance(account, res)) return undefined;
      if (!isJsonRequest(req)) return sendError(res, 415, 'unsupported_media_type', '请求体须为 application/json。');
      req.resume(); // 请求体内容忽略（防跨站表单提交）
      const result = await repo.generateReceipt(pool, params.id, account, ctxOf(clock, account));
      if (result.ok) return sendJson(res, 201, { receipt: receiptView(result.order, result.record, config.timeZone) });
      if (result.error === 'not_found') return sendError(res, 404, 'not_found', '寄养单不存在。');
      if (result.error === 'number_retired') return sendRetired(res, result);
      const { error, ...denied } = result;
      return sendDenied(res, denied);
    },
  },
  {
    // 008 计划 5.3：重打这张单最近一次给出的凭条，交接时点不变，另记一条重打记录、累计次数加 1
    method: 'POST', path: '/api/v1/orders/:id/receipt-reprints', auth: 'api', query: [],
    async handler({ req, res, pool, clock, config, account, params }) {
      if (denyFinance(account, res)) return undefined;
      if (!isJsonRequest(req)) return sendError(res, 415, 'unsupported_media_type', '请求体须为 application/json。');
      req.resume(); // 请求体内容忽略（防跨站表单提交）
      // 009 计划 4.1：留底就是这一次的下载文件全文，样式在进入事务前读好；与重打后“下载留底”得到的文件逐字节相同
      const css = await receiptCss();
      const renderCopy = (order, record) => receiptFileHtml(receiptView(order, record, config.timeZone), css);
      const result = await repo.reprintReceipt(pool, params.id, account, { ...ctxOf(clock, account), renderCopy });
      if (result.ok) {
        return sendJson(res, 201, {
          receipt: receiptView(result.order, result.record, config.timeZone),
          copyFileName: reprintCopyFileName(result.record.idAt, result.record.reprintNo),
        });
      }
      if (result.error === 'not_found') return sendError(res, 404, 'not_found', '寄养单不存在。');
      if (result.error === 'number_retired') return sendRetired(res, result);
      if (result.error === 'receipt_not_generated') return sendError(res, 409, 'receipt_not_generated', '这张单还没有生成过凭条。');
      const { error, ...denied } = result;
      return sendDenied(res, denied, 'reprint');
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/receipt', auth: 'api', query: [],
    async handler({ res, pool, clock, config, account, params }) {
      const found = await loadLatest(pool, res, clock, account, params.id);
      if (!found) return undefined;
      return sendJson(res, 200, { receipt: receiptView(found.order, found.record, config.timeZone) });
    },
  },
  {
    method: 'GET', path: '/api/v1/orders/:id/receipt/file', auth: 'api', query: [], headers: RECEIPT_FILE_HEADERS,
    async handler({ res, pool, clock, config, account, params }) {
      const found = await loadLatest(pool, res, clock, account, params.id);
      if (!found) return undefined;
      const receipt = receiptView(found.order, found.record, config.timeZone);
      return sendReceiptFile(res, receipt.fileName, receiptFileHtml(receipt, await receiptCss()));
    },
  },
  {
    // 009 计划 4.2、5.4：按记录下载第 n 次重打的留底，原样返回存下的字节。只读，不写库、不改次数。
    method: 'GET', path: '/api/v1/orders/:id/receipt-reprints/:n/file', auth: 'api', query: [], headers: RECEIPT_FILE_HEADERS,
    async handler({ res, pool, clock, config, account, params }) {
      const order = await repo.getOrder(pool, params.id);
      if (!order) return sendNotFound(pool, res, params.id);
      // 先判断有没有这条记录（规格 A-6）：只按这张单的当前单号查，取不到别的单的记录
      const n = parseReprintNo(params.n);
      const record = n === null ? null : await repo.findReprintRecord(pool, order.id, n);
      if (!record) return sendError(res, 404, 'receipt_reprint_not_found', reprintNotFoundText(order.id, n));
      const denied = receiptDenied(account, order, clock.today);
      if (denied) return sendDenied(res, denied, 'download');
      if (!record.hasCopy) {
        const copiesSince = await repo.receiptCopiesSince(pool, config.timeZone);
        return sendError(res, 404, 'receipt_copy_not_kept', copyNotKeptText(n, copiesSince), { copiesSince });
      }
      const html = await repo.readReprintCopy(pool, order.id, record.seq);
      return sendReceiptFile(res, reprintCopyFileName(record.idAt, record.reprintNo), html);
    },
  },
];
