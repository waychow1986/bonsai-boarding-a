// 月度对账单接口（005 计划 4.6、5.1）：只读，不写库。判断顺序：401 → 前台 403 → 没有所属苗圃的主管 403 → 400（参数形状）
// → 主管看他苗圃 403 → 400（苗圃、月份取值）→ 200。权限在读查询参数之前判断，所以拿不到任何单子、金额或可选苗圃。

import * as repo from '../../db/repo.mjs';
import {
  statementAccess, parseStatementQuery, statementMonths, monthRange, gapIds, buildStatement,
} from '../../domain/statement.mjs';
import { REASON_TEXT } from '../query.mjs';
import { sendJson, sendError } from '../http.mjs';

const ACCESS_TEXT = {
  role: '对账单只有财务和苗圃主管可以查看。',
  no_nursery: '你的账号还没有登记所属苗圃，看不到任何苗圃的对账单。所属苗圃由运维设定，请联系运维。',
};
const PARAM_LABEL = { nursery: '苗圃', month: '月份' };

/** “对账单条件不合要求：苗圃不存在；月份晚于本月”（不回显原值）。 */
function queryMessage(params) {
  return `对账单条件不合要求：${params.map((p) => `${PARAM_LABEL[p.name] ?? p.name}${REASON_TEXT[p.reason]}`).join('；')}。`;
}

export const statementRoutes = [
  {
    method: 'GET', path: '/api/v1/statements', auth: 'api', query: null,
    async handler({ url, res, pool, clock, config, account }) {
      const denied = statementAccess(account);
      if (denied) return sendError(res, 403, 'forbidden', ACCESS_TEXT[denied.reason], { reason: denied.reason });
      const today = clock.today;
      const [nurseries, first] = await Promise.all([repo.listNurseries(pool), repo.firstSettlementDate(pool)]);
      const months = statementMonths(first, today);
      const parsed = parseStatementQuery(url.searchParams, { account, nurseries, months });
      if (!parsed.ok && parsed.status === 403) {
        return sendError(res, 403, 'forbidden', `只能查看本苗圃（${parsed.ownNursery}）的对账单。`, { reason: parsed.reason, ownNursery: parsed.ownNursery });
      }
      if (!parsed.ok) return sendError(res, 400, 'invalid_query', queryMessage(parsed.params), { params: parsed.params, options: parsed.options });
      const { nursery, month, options } = parsed;
      let rows = [];
      let lookups = { orders: [], moves: [] };
      if (nursery) {
        const { first: from, last: to } = monthRange(month);
        rows = await repo.listStatementRows(pool, nursery, from, to);
        lookups = await repo.lookUpGapNumbers(pool, gapIds(rows, nursery));
      }
      return sendJson(res, 200, buildStatement({ nursery, month, today, timeZone: config.timeZone, options, rows, lookups }));
    },
  },
];
