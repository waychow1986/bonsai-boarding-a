// 只在测试环境开放的造数入口（计划 7.2）。服务没有测试令牌、或请求的 X-Test-Token 不一致时，一律 404（由 app 判断）。
// 只能碰 test- 开头的账号与 T 开头的测试苗圃，碰不到真实数据（计划 T-10）。

import * as repo from '../../db/repo.mjs';
import { hashPassword } from '../../auth/passwords.mjs';
import { readJsonBody, sendJson, sendError } from '../http.mjs';
import { accountView } from '../views.mjs';
import { MAX_SERIAL } from '../../domain/numbering.mjs';
import { NURSERY_ROLES } from '../../domain/accounts.mjs';
import { isCalendarDate } from '../../domain/dates.mjs';
import { checkCustomer } from '../../domain/customer.mjs';
import { planBackfill, formatResult, FATAL, dbFailure } from '../../domain/backfill.mjs';

export const TEST_NURSERY = /^T[0-9A-Z]{3,15}$/;
const ROLES = ['front', 'supervisor', 'finance'];

const invalid = (res, message) => sendError(res, 422, 'validation_failed', message);

/** 带时区的 ISO 8601 时刻（009 计划 7.6）；不合要求时 null。 */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
function instant(value) {
  if (typeof value !== 'string' || !ISO_INSTANT.test(value)) return null;
  const t = new Date(value);
  return Number.isNaN(t.getTime()) ? null : t;
}

export const testHookRoutes = [
  {
    method: 'POST', path: '/api/test/accounts', auth: 'test', query: [],
    async handler({ req, res, pool }) {
      const body = await readJsonBody(req);
      const { login, name, role, password } = body;
      if (typeof login !== 'string' || !login.startsWith('test-') || login.length > 64) return invalid(res, '测试账号必须以 test- 开头。');
      if (typeof name !== 'string' || !name.trim()) return invalid(res, '请填写姓名。');
      if (!ROLES.includes(role)) return invalid(res, '角色只能是 front、supervisor 或 finance。');
      if (typeof password !== 'string' || !password) return invalid(res, '请填写密码。');
      // 所属苗圃（005 计划 5.9；007 计划 5.7）：只能与前台或主管一起给，只能是测试苗圃；null 清除，不带这个键时保留原值
      const nursery = Object.hasOwn(body, 'nursery') ? body.nursery : undefined;
      if (nursery !== undefined && nursery !== null
        && (!NURSERY_ROLES.includes(role) || typeof nursery !== 'string' || !TEST_NURSERY.test(nursery))) {
        return invalid(res, '只有前台和主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。');
      }
      const saved = await repo.upsertAccount(pool, { login, name, role, passwordHash: await hashPassword(password), nursery });
      return sendJson(res, saved.inserted ? 201 : 200, { account: accountView({ login, name, role, nursery: saved.nursery }) });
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
      const requireCustomer = body.requireCustomer ?? false;
      if (typeof requireCustomer !== 'boolean') return invalid(res, 'requireCustomer 须为 true 或 false。');
      const input = {
        nursery: body.nursery, orderedOn: body.orderedOn, checkIn: body.checkIn, pickupDate: body.pickupDate,
        pots: Array.isArray(body.pots) ? body.pots.map((p) => ({ diameterCm: p?.diameterCm, dailyPrice: p?.dailyPrice })) : body.pots,
      };
      // 客户资料（004 计划 5.6）：只在请求体中有这两个键时传入；requireCustomer 为 true 时按登记脚本的规则校验
      for (const key of ['customerName', 'customerPhone']) if (Object.hasOwn(body, key)) input[key] = body[key];
      // 不带 id：与运维脚本同一个 createOrder，系统给号；带 id：建“上线前已有的单子”（计划 7.2）
      const withId = Object.hasOwn(body, 'id');
      try {
        const order = withId ? await repo.createLegacyOrder(pool, { id: body.id, ...input }, { requireCustomer }) : await repo.createOrder(pool, input, { requireCustomer });
        return sendJson(res, 201, { order });
      } catch (err) {
        if (err instanceof repo.OrderInputError) return invalid(res, err.message);
        if (err instanceof repo.SerialExhaustedError) return sendError(res, 409, 'serial_exhausted', err.message, { serial: err.serial });
        throw err;
      }
    },
  },
  {
    // 一次造几千张单（004 计划 5.6、D-8）：legacy 单，单号 {nursery}-00001 起
    method: 'POST', path: '/api/test/order-batches', auth: 'test', query: [],
    async handler({ req, res, pool }) {
      const body = await readJsonBody(req);
      const { nursery, count, checkIn, pickupDate } = body;
      if (typeof nursery !== 'string' || !TEST_NURSERY.test(nursery)) return invalid(res, '测试数据只能建在测试苗圃（T 开头）中。');
      if (!Number.isInteger(count) || count < 1 || count > 10000) return invalid(res, 'count 须为 1～10000 的整数。');
      if (!isCalendarDate(checkIn) || !isCalendarDate(pickupDate)) return invalid(res, 'checkIn、pickupDate 须为 YYYY-MM-DD 的真实日期。');
      if (pickupDate < checkIn) return invalid(res, '约定取回日不能早于进园日');
      const c = checkCustomer(body, { required: false });
      if (c.message) return invalid(res, c.message);
      const r = await repo.createOrderBatch(pool, { nursery, count, checkIn, pickupDate, customer: c.customer });
      if (r.conflict) return invalid(res, '这个测试苗圃中已有同号的单子。');
      return sendJson(res, 201, r);
    },
  },
  {
    // 用补录脚本的同一套逻辑处理一段 CSV 文字；只能碰测试苗圃中的单子（004 计划 5.6）
    method: 'POST', path: '/api/test/customer-backfills', auth: 'test', query: [],
    async handler({ req, res, pool }) {
      const body = await readJsonBody(req);
      if (typeof body.csv !== 'string') return invalid(res, 'csv 须为字符串。');
      const plan = planBackfill(body.csv);
      if (plan.fatal) return sendJson(res, 200, { exitCode: 1, lines: [plan.fatal] });
      let r;
      try {
        r = await repo.applyCustomerBackfill(pool, plan.rows, { allowOrder: (n) => TEST_NURSERY.test(n) });
      } catch (err) {
        return sendJson(res, 200, { exitCode: 1, lines: [dbFailure(err)] });
      }
      if (r.forbidden) return invalid(res, FATAL.notTestNursery);
      return sendJson(res, 200, formatResult(plan.rows.length, r.written, r.problems));
    },
  },
  {
    // 009 计划 7.6：给测试苗圃的单子补“上线前”的生成与重打记录（没有留底），供 AC9 的核验造数。
    // 技术负责人限定（DC-HT-DLV-20261231-EC05077B7041-0001）：只在测试环境、沿用测试令牌、只碰测试苗圃、不能给已有上线后记录的单子补。
    method: 'POST', path: '/api/test/orders/:id/legacy-receipt-records', auth: 'test', query: [],
    async handler({ req, res, pool, config, params }) {
      const body = await readJsonBody(req);
      const list = body.records;
      if (!Array.isArray(list) || list.length < 1 || list.length > 20) return invalid(res, 'records 须为 1～20 项的数组。');
      const items = [];
      for (const r of list) {
        if (r?.kind !== 'generate' && r?.kind !== 'reprint') return invalid(res, "kind 只能是 generate 或 reprint。");
        const at = instant(r.at);
        if (!at) return invalid(res, 'at 须为带时区的 ISO 8601 时刻。');
        let handoverAt = null;
        if (r.kind === 'reprint' && r.handoverAt !== undefined) {
          handoverAt = instant(r.handoverAt);
          if (!handoverAt) return invalid(res, 'handoverAt 须为带时区的 ISO 8601 时刻。');
        }
        items.push({ kind: r.kind, at, handoverAt });
      }
      const r = await repo.seedLegacyReceiptRecords(pool, params.id, items, { allowNursery: (n) => TEST_NURSERY.test(n), timeZone: config.timeZone });
      if (r.error) return invalid(res, r.error);
      return sendJson(res, 201, { records: r.records, reprintCount: r.reprintCount });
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
