// 只在测试环境开放的造数入口（计划 7.2）。服务没有测试令牌、或请求的 X-Test-Token 不一致时，一律 404（由 app 判断）。
// 只能碰 test- 开头的账号与 T 开头的测试苗圃，碰不到真实数据（计划 T-10）。

import * as repo from '../../db/repo.mjs';
import { hashPassword } from '../../auth/passwords.mjs';
import { readJsonBody, sendJson, sendError } from '../http.mjs';
import { accountView } from '../views.mjs';

export const TEST_NURSERY = /^T[0-9A-Z]{3,15}$/;
const ROLES = ['front', 'supervisor'];

const invalid = (res, message) => sendError(res, 422, 'validation_failed', message);

export const testHookRoutes = [
  {
    method: 'POST', path: '/api/test/accounts', auth: 'test', query: [],
    async handler({ req, res, pool }) {
      const body = await readJsonBody(req);
      const { login, name, role, password } = body;
      if (typeof login !== 'string' || !login.startsWith('test-') || login.length > 64) return invalid(res, '测试账号必须以 test- 开头。');
      if (typeof name !== 'string' || !name.trim()) return invalid(res, '请填写姓名。');
      if (!ROLES.includes(role)) return invalid(res, '角色只能是 front 或 supervisor。');
      if (typeof password !== 'string' || !password) return invalid(res, '请填写密码。');
      const inserted = await repo.upsertAccount(pool, { login, name, role, passwordHash: await hashPassword(password) });
      return sendJson(res, inserted ? 201 : 200, { account: accountView({ login, name, role }) });
    },
  },
  {
    method: 'DELETE', path: '/api/test/accounts/:login', auth: 'test', query: [],
    async handler({ res, pool, params }) {
      if (!params.login.startsWith('test-e2e-')) return invalid(res, '只能删除 test-e2e- 开头的账号。');
      await repo.deleteAccount(pool, params.login);
      return sendJson(res, 204);
    },
  },
  {
    method: 'POST', path: '/api/test/orders', auth: 'test', query: [],
    async handler({ req, res, pool }) {
      const body = await readJsonBody(req);
      if (typeof body.nursery !== 'string' || !TEST_NURSERY.test(body.nursery)) return invalid(res, '测试数据只能建在测试苗圃（T 开头）中。');
      const input = {
        id: body.id, nursery: body.nursery, orderedOn: body.orderedOn, checkIn: body.checkIn, pickupDate: body.pickupDate,
        pots: Array.isArray(body.pots) ? body.pots.map((p) => ({ diameterCm: p?.diameterCm, dailyPrice: p?.dailyPrice })) : body.pots,
      };
      try {
        const order = await repo.createOrder(pool, input);
        return sendJson(res, 201, { order });
      } catch (err) {
        if (err instanceof repo.OrderInputError) return invalid(res, err.message);
        throw err;
      }
    },
  },
  {
    method: 'DELETE', path: '/api/test/nurseries/:code', auth: 'test', query: [],
    async handler({ res, pool, params }) {
      if (!TEST_NURSERY.test(params.code)) return invalid(res, '只能清理测试苗圃（T 开头）。');
      const deletedOrders = await repo.deleteNurseryOrders(pool, params.code);
      return sendJson(res, 200, { deletedOrders });
    },
  },
];
