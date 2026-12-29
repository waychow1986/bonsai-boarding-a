// 一起结账（005 计划 4.7、5.3、5.4）：确认一次，同一客户、同一苗圃的几张单各自按单张出园的规则结算，记同一个标识。

import * as repo from '../../db/repo.mjs';
import { parseGroupBody } from '../../domain/checkout-group.mjs';
import { readJsonBody, sendJson, sendError } from '../http.mjs';
import { denyFinance } from './actions.mjs';

const REJECTED = '这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。';

export const checkoutGroupRoutes = [
  {
    method: 'POST', path: '/api/v1/checkout-groups', auth: 'api', query: [],
    async handler({ req, res, pool, clock, account }) {
      if (denyFinance(account, res)) return undefined;
      const body = await readJsonBody(req);
      const parsed = parseGroupBody(body);
      if (parsed.fields) return sendError(res, 422, 'validation_failed', '填写的内容不合要求。', { fields: parsed.fields });
      const ctx = { today: clock.today, now: clock.businessNow, actor: { login: account.login, name: account.name } };
      const result = await repo.checkoutTogether(pool, parsed.value, ctx);
      if (!result.ok) return sendError(res, 409, 'group_checkout_rejected', REJECTED, { orders: result.orders });
      return sendJson(res, 201, { group: result.group });
    },
  },
  {
    method: 'GET', path: '/api/v1/checkout-groups/:groupId', auth: 'api', query: [],
    async handler({ res, pool, params }) {
      const group = await repo.getCheckoutGroup(pool, params.groupId);
      if (!group) return sendError(res, 404, 'not_found', '没有这次一起结账。');
      return sendJson(res, 200, { group });
    },
  },
];
