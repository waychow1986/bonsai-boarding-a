// 只在测试环境开放的造数入口（计划 7.2）。服务没有测试令牌、或请求的 X-Test-Token 不一致时，一律 404（由 app 判断）。
// 只能碰 test- 开头的账号与 T 开头的测试苗圃，碰不到真实数据（计划 T-10）。

import * as repo from '../../db/repo.mjs';
import { hashPassword } from '../../auth/passwords.mjs';
import { readJsonBody, sendJson, sendError } from '../http.mjs';
import { accountView } from '../views.mjs';
import { MAX_SERIAL } from '../../domain/numbering.mjs';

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
        nursery: body.nursery, orderedOn: body.orderedOn, checkIn: body.checkIn, pickupDate: body.pickupDate,
        pots: Array.isArray(body.pots) ? body.pots.map((p) => ({ diameterCm: p?.diameterCm, dailyPrice: p?.dailyPrice })) : body.pots,
      };
      // 不带 id：与运维脚本同一个 createOrder，系统给号；带 id：建“上线前已有的单子”（计划 7.2）
      const withId = Object.hasOwn(body, 'id');
      try {
        const order = withId ? await repo.createLegacyOrder(pool, { id: body.id, ...input }) : await repo.createOrder(pool, input);
        return sendJson(res, 201, { order });
      } catch (err) {
        if (err instanceof repo.OrderInputError) return invalid(res, err.message);
        if (err instanceof repo.SerialExhaustedError) return sendError(res, 409, 'serial_exhausted', err.message, { serial: err.serial });
        throw err;
      }
    },
  },
  {
    method: 'PUT', path: '/api/test/serials/:nursery/:year', auth: 'test', query: [],
    async handler({ req, res, pool, params }) {
      const body = await readJsonBody(req);
      if (!TEST_NURSERY.test(params.nursery)) return invalid(res, '只能设置测试苗圃（T 开头）的流水。');
      const year = /^\d{1,4}$/.test(params.year) ? Number(params.year) : NaN;
      if (!(year >= 1 && year <= 9999)) return invalid(res, '年份须为 1～9999 的整数。');
      if (!Number.isInteger(body.last) || body.last < 0 || body.last > MAX_SERIAL) return invalid(res, 'last 须为 0～9999 的整数。');
      await repo.setSerial(pool, params.nursery, year, body.last);
      return sendJson(res, 200, { nursery: params.nursery, year, last: body.last });
    },
  },
  {
    method: 'DELETE', path: '/api/test/nurseries/:code', auth: 'test', query: [],
    async handler({ res, pool, params }) {
      if (!TEST_NURSERY.test(params.code)) return invalid(res, '只能清理测试苗圃（T 开头）。');
      const r = await repo.deleteNurseryOrders(pool, params.code, (n) => TEST_NURSERY.test(n));
      if (r.blockedCount) {
        return sendError(res, 409, 'cleanup_blocked', '要删的单子中有续成到非测试苗圃的单子，没有删除任何数据。', { blockedCount: r.blockedCount });
      }
      return sendJson(res, 200, { deletedOrders: r.deleted });
    },
  },
];
