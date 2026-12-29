// 月度对账单接口（005 计划 8.2：AC1～AC6、AC11～AC13、AC-101、AC-105、AC-107、AC-108、AC-111、AC-112、AC-115）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, client, hook } from './helpers.mjs';
import { sumDecimals } from '../src/domain/decimal.mjs';
import { settle } from '../src/domain/billing.mjs';

let srv;
let front;
let boss;
let bossNo;
let fin;
const N = 'TSTA';
const M = 'TSTB';
const CUSTOMER = { customerName: '对账客户甲', customerPhone: '13755550001' };
const ids = {};

async function makeOrder(nursery, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-01-02', checkIn: '2027-01-03', pickupDate: '2027-01-10', pots: [{ diameterCm: 25, dailyPrice: '4.00' }], ...CUSTOMER, ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

async function as(c, today, fn) {
  c.today = today;
  const r = await fn(c);
  return r;
}

async function checkout(id, checkOut, today = checkOut) {
  const r = await as(front, today, (c) => c.post(`/api/v1/orders/${id}/checkout`, { checkOut }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
}

const allRows = (body) => body.sections.flatMap((s) => s.rows);
const orderRows = (body) => allRows(body).filter((r) => r.type === 'order');

before(async () => {
  srv = await startServer();
  const accounts = [
    ['test-it-sf', '前台甲', 'front'], ['test-it-sb', '主管甲', 'supervisor', N], ['test-it-sb0', '主管乙', 'supervisor'], ['test-it-fin', '财务甲', 'finance'],
  ];
  for (const [login, name, role, nursery] of accounts) {
    const r = await hook(srv, 'POST', '/api/test/accounts', { login, name, role, password: `${login}-pw`, ...(nursery ? { nursery } : {}) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  [front, boss, bossNo, fin] = accounts.map(() => client(srv));
  for (const [i, [login]] of accounts.entries()) assert.equal((await [front, boss, bossNo, fin][i].login(login, `${login}-pw`)).status, 200);

  // TSTB 先有一张单（转苗圃的转入苗圃）
  ids.b1 = await makeOrder(M);
  // TSTA 2027 年：0001 补登（1 月 31 日出园、2 月 2 日确认）；0002 作废；0003 尚未结算；0004 AC4 算例 1；
  // 0005 续寄（2 月 10 日）；0006 转苗圃停用；0007 号码未使用；0008 1 月出园
  ids.a1 = await makeOrder(N, { checkIn: '2027-01-24', pickupDate: '2027-01-31' });
  ids.a2 = await makeOrder(N);
  ids.a3 = await makeOrder(N, { pickupDate: '2027-01-05' });
  ids.a4 = await makeOrder(N, { checkIn: '2027-01-03', pickupDate: '2027-01-10', pots: [{ diameterCm: 40, dailyPrice: '6.35' }, { diameterCm: 25, dailyPrice: '3.15' }] });
  ids.a5 = await makeOrder(N, { checkIn: '2027-02-01', pickupDate: '2027-02-08' });
  ids.a6 = await makeOrder(N);
  await hook(srv, 'PUT', `/api/test/serials/${N}/2027`, { last: 7 });
  ids.a8 = await makeOrder(N, { pots: [{ diameterCm: 25, dailyPrice: '3.15' }], checkIn: '2027-01-12', pickupDate: '2027-01-20' });
  ids.old = await makeOrder(N, { id: 'TSTA-OLD1', checkIn: '2027-01-05', pickupDate: '2027-01-08' });
  ids.y26 = await makeOrder(N, { orderedOn: '2026-12-20', checkIn: '2026-12-21', pickupDate: '2026-12-28' });

  await checkout(ids.a1, '2027-01-31', '2027-02-02');
  const v = await as(boss, '2027-01-15', (c) => c.post(`/api/v1/orders/${ids.a2}/void`, { reason: '客户取消寄养' }));
  assert.equal(v.status, 200);
  await checkout(ids.a4, '2027-01-10');
  const rn = await as(front, '2027-02-10', (c) => c.post(`/api/v1/orders/${ids.a5}/renewal`, { renewOn: '2027-02-10', newPickupDate: '2027-02-20' }));
  assert.equal(rn.status, 201, JSON.stringify(rn.body));
  ids.a5new = rn.body.newOrder.id;
  const mv = await as(front, '2027-01-08', (c) => c.post(`/api/v1/orders/${ids.a6}/move`, { toNursery: M }));
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  ids.b2 = mv.body.order.id;
  await checkout(ids.b2, '2027-01-20');
  await checkout(ids.a8, '2027-01-13'); // 1 个养护日，保底补足 2 天（AC4 算例 3）
  await checkout(ids.old, '2027-01-09');
  await checkout(ids.y26, '2027-01-05');
});
after(async () => { await srv?.close(); });

test('AC1、AC2、AC4、AC5、AC6：1 月对账单的行、分段、断号与合计', async () => {
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-01`));
  assert.equal(r.status, 200, r.text);
  const s = r.body;
  assert.equal(s.nursery, N);
  assert.equal(s.month, '2027-01');
  assert.equal(s.isCurrentMonth, false);
  assert.deepEqual(s.sections.map((x) => (x.kind === 'system' ? x.year : 'legacy')), [2026, 2027, 'legacy']);
  const y27 = s.sections[1];
  assert.equal(y27.firstId, 'JY27TSTA0001');
  assert.equal(y27.minId, ids.a1);
  assert.equal(y27.maxId, ids.a8);
  assert.deepEqual(y27.rows.map((x) => `${x.id}:${x.type === 'gap' ? x.reason : 'order'}`), [
    'JY27TSTA0001:order', 'JY27TSTA0002:voided', 'JY27TSTA0003:unsettled', 'JY27TSTA0004:order',
    'JY27TSTA0005:other_month', 'JY27TSTA0006:moved', 'JY27TSTA0007:unused', 'JY27TSTA0008:order',
  ]);
  const gap = (id) => y27.rows.find((x) => x.id === id);
  assert.deepEqual(gap('JY27TSTA0002').voided, { on: '2027-01-15', byName: '主管甲', reason: '客户取消寄养' });
  assert.deepEqual(gap('JY27TSTA0003').status, { code: 'custody', label: '代管' });
  assert.equal(gap('JY27TSTA0005').month, '2027-02');
  assert.deepEqual(gap('JY27TSTA0006').moved, { on: '2027-01-08', currentId: ids.b2 });
  assert.deepEqual(s.sections[2].rows.map((x) => x.id), ['TSTA-OLD1']);
  assert.equal(s.sections[2].rows[0].idSource, 'legacy');

  const rows = orderRows(s);
  assert.equal(rows.length, 5);
  // AC1：合计 = 各行应收逐行相加
  assert.equal(s.summary.total, sumDecimals(rows.map((x) => x.total), 1));
  assert.equal(s.totals.total, s.summary.total);
  assert.equal(s.summary.gapCount, 5);
  assert.equal(s.summary.voidGapCount, 1);
  assert.equal(s.summary.checkoutCount, 5);
  // AC2：每行应收与结算页合计相同
  for (const row of rows) {
    const st = await fin.get(`/api/v1/orders/${encodeURIComponent(row.id)}/settlement`);
    assert.equal(row.total, st.body.settlement.total, row.id);
  }
  // AC4：拆分
  const a4 = rows.find((x) => x.id === ids.a4);
  assert.equal(a4.total, '88.7');
  assert.deepEqual(a4.breakdown, { normal: '66.50', largeExtra: '22.225', surcharge: '0.00', minimumFill: { days: 0, amount: '0.00' }, rounding: '-0.025', pauseDays: 0 });
  const a8 = rows.find((x) => x.id === ids.a8);
  assert.equal(a8.total, '9.5');
  assert.deepEqual(a8.breakdown, { normal: '3.15', largeExtra: '0.00', surcharge: '0.00', minimumFill: { days: 2, amount: '6.30' }, rounding: '0.05', pauseDays: 0 });
  for (const row of rows) {
    const b = row.breakdown;
    assert.equal(sumDecimals([b.normal, b.largeExtra, b.surcharge, b.minimumFill.amount, b.rounding], 1), row.total, row.id);
  }
  // AC3：补登
  const a1 = rows.find((x) => x.id === ids.a1);
  assert.equal(a1.late, true);
  assert.equal(a1.confirmedOn, '2027-02-02');
  assert.deepEqual(s.lateEntries, [{ id: ids.a1, kind: 'checkout', settledOn: '2027-01-31', confirmedOn: '2027-02-02' }]);
  assert.equal(rows.find((x) => x.id === ids.a4).late, false);
});

test('AC3：2 月对账单含续寄原单、不含 1 月 31 日出园的单；尚未结算、作废的不计入', async () => {
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-02`));
  assert.equal(r.status, 200);
  const rows = orderRows(r.body);
  assert.deepEqual(rows.map((x) => x.id), [ids.a5]);
  assert.equal(rows[0].kind, 'renewal');
  assert.equal(rows[0].settledOn, '2027-02-10');
  assert.equal(rows[0].renewedTo, ids.a5new);
  assert.equal(r.body.summary.renewalCount, 1);
  for (const month of ['2027-01', '2027-02', '2027-03']) {
    const x = await fin.get(`/api/v1/statements?nursery=${N}&month=${month}`);
    assert.ok(!orderRows(x.body).some((o) => o.id === ids.a2 || o.id === ids.a3), month);
  }
});

test('AC-111：转苗圃改号的单在转入苗圃对账单里，写原单号；不在原苗圃的单子行中', async () => {
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${M}&month=2027-01`));
  const row = orderRows(r.body).find((x) => x.id === ids.b2);
  assert.deepEqual(row.formerIds, [{ id: ids.a6, movedOn: '2027-01-08' }]);
});

test('AC-107：没有单子的月份；本月 isCurrentMonth', async () => {
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-03`));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.sections, []);
  assert.equal(r.body.summary.total, '0.0');
  assert.equal(r.body.isCurrentMonth, true);
  assert.equal(r.body.today, '2027-03-05');
});

test('AC-101、AC-102、AC-108：缺省、可选范围与 400（不回显原值）', async () => {
  fin.today = '2027-03-05';
  const d = await fin.get('/api/v1/statements');
  assert.equal(d.status, 200);
  assert.equal(d.body.nursery, d.body.options.nurseries[0]);
  assert.equal(d.body.month, '2027-02');
  assert.deepEqual(d.body.options.months, { from: '2027-01', to: '2027-03' });
  const cases = [
    ['month=2027-04', [{ name: 'month', reason: 'after_current' }]],
    ['month=1999-12', [{ name: 'month', reason: 'before_first' }]],
    ['month=2027-13', [{ name: 'month', reason: 'invalid_month' }]],
    ['nursery=', [{ name: 'nursery', reason: 'empty' }]],
    [`nursery=${N}&nursery=${M}`, [{ name: 'nursery', reason: 'duplicated' }]],
    ['nursery=ZZZQ9', [{ name: 'nursery', reason: 'not_found' }]],
    ['foo=1', [{ name: 'foo', reason: 'unknown' }]],
  ];
  for (const [qs, params] of cases) {
    const r = await fin.get(`/api/v1/statements?${qs}`);
    assert.equal(r.status, 400, qs);
    assert.equal(r.body.error.code, 'invalid_query');
    assert.deepEqual(r.body.error.params, params, qs);
    assert.deepEqual(r.body.error.options.months, { from: '2027-01', to: '2027-03' });
    assert.ok(!('sections' in r.body), qs);
    assert.ok(!r.text.includes('ZZZQ9') && !r.text.includes('1999-12') && !r.text.includes('2027-13'), `不回显 ${qs}`);
  }
  assert.match((await fin.get('/api/v1/statements?month=2027-04')).body.error.message, /^对账单条件不合要求：月份晚于本月/);
});

test('AC11、AC12、FR-082、FR-083：前台、没有所属苗圃的主管、主管看他苗圃；未登录 401', async () => {
  for (const qs of ['', `?nursery=${N}&month=2027-01`, '?foo=1', '?month=2099-01']) {
    const r = await as(front, '2027-03-05', (c) => c.get(`/api/v1/statements${qs}`));
    assert.equal(r.status, 403);
    assert.equal(r.body.error.reason, 'role');
    assert.ok(!('sections' in r.body) && !('options' in r.body.error));
    const r0 = await as(bossNo, '2027-03-05', (c) => c.get(`/api/v1/statements${qs}`));
    assert.equal(r0.status, 403);
    assert.equal(r0.body.error.reason, 'no_nursery');
    assert.ok(!r0.text.includes(N));
  }
  boss.today = '2027-03-05';
  const own = await boss.get('/api/v1/statements?month=2027-01');
  assert.equal(own.status, 200);
  assert.equal(own.body.nursery, N);
  assert.deepEqual(own.body.options.nurseries, [N]);
  assert.equal((await boss.get('/api/v1/statements')).body.month, '2027-02');
  const other = await boss.get(`/api/v1/statements?nursery=${M}&month=2027-01`);
  assert.equal(other.status, 403);
  assert.equal(other.body.error.reason, 'other_nursery');
  assert.equal(other.body.error.ownNursery, N);
  assert.ok(!other.text.includes(ids.b2));
  assert.equal((await client(srv).get('/api/v1/statements')).status, 401);
  // 主管在对账单以外的功能不变：列表看全部苗圃
  const list = await boss.get(`/api/v1/orders?nursery=${M}`);
  assert.equal(list.status, 200);
  assert.ok(list.body.items.length >= 1);
});

test('AC13：查看对账单前后结算明细与 settlements 表不变；AC-105：响应中没有客户姓名与电话', async () => {
  const snap = async () => (await srv.db.pool.query('SELECT order_id, kind, check_out, total::text, detail::text, settled_at, group_id FROM settlements ORDER BY order_id')).rows;
  const before = await snap();
  const st1 = await fin.get(`/api/v1/orders/${ids.a4}/settlement`);
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-01`));
  await fin.get(`/api/v1/statements?nursery=${N}&month=2027-02`);
  const st2 = await fin.get(`/api/v1/orders/${ids.a4}/settlement`);
  assert.equal(st1.text, st2.text);
  assert.deepEqual(await snap(), before);
  assert.ok(!r.text.includes(CUSTOMER.customerName));
  assert.ok(!r.text.includes(CUSTOMER.customerPhone));
  assert.ok(!r.text.includes('customer'));
});

test('AC-112：上线前写入的旧结算（只有 settle 的结果）也能出拆分', async () => {
  const id = await makeOrder(N, { id: 'TSTA-OLD2', checkIn: '2027-01-03', pickupDate: '2027-01-08', pots: [{ diameterCm: 40, dailyPrice: '10.00' }] });
  const order = { id, checkIn: '2027-01-03', pickupDate: '2027-01-08', transferredOn: null, pots: [{ seq: 1, diameterCm: '40', dailyPrice: '10.00' }] };
  const s = settle(order, '2027-01-06', 'checkout');
  await srv.db.pool.query('UPDATE orders SET check_out = $2 WHERE id = $1', [id, '2027-01-06']);
  await srv.db.pool.query(
    `INSERT INTO settlements (order_id, kind, check_out, care_days, minimum_fill_days, surcharge_days, pots_sum, total, detail, settled_at, settled_by_login, settled_by_name)
     VALUES ($1, 'checkout', '2027-01-06', $2, $3, $4, $5, $6, $7, '2027-01-06T04:00:00Z', 'old', '旧前台')`,
    [id, s.careDays, s.minimumFillDays, s.surchargeDays, s.potsSum, s.total, JSON.stringify(s)],
  );
  const r = await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-01`));
  const row = orderRows(r.body).find((x) => x.id === id);
  assert.equal(row.total, '45.0');
  assert.deepEqual(row.breakdown, { normal: '30.00', largeExtra: '15.00', surcharge: '0.00', minimumFill: { days: 0, amount: '0.00' }, rounding: '0.00', pauseDays: 0 });
  assert.equal(row.group, null);
});

test('AC-115：取对账单时日志中没有客户姓名、电话', async () => {
  const start = srv.logs.length;
  await as(fin, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}&month=2027-01`));
  await as(front, '2027-03-05', (c) => c.get(`/api/v1/statements?nursery=${N}`));
  const lines = srv.logs.slice(start).join('');
  assert.ok(lines.includes('/api/v1/statements'));
  assert.ok(!lines.includes(CUSTOMER.customerName) && !lines.includes(CUSTOMER.customerPhone));
  assert.ok(!lines.includes('2027-01') || !lines.includes('month='), '不记查询串');
});
