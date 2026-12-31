// 重打凭条经接口（008 计划 8.2 I-R1～I-R14）：真实 dev 库临时模式、进程内真实 HTTP。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { startServer, client, hook } from './helpers.mjs';
import { receiptFileHtml } from '../src/web/js/receipt-doc.mjs';

const OWN = 'TRPA1';
const OTHER = 'TRPB1';
const GEN_AT = '2027-06-20T14:32:10+08:00';
const GEN_ISO = '2027-06-20T06:32:10.000Z';
let srv;
const users = {};

async function account(key, login, name, role, nursery) {
  const body = { login, name, role, password: `${login}-pw`, ...(nursery !== undefined ? { nursery } : {}) };
  const r = await hook(srv, 'POST', '/api/test/accounts', body);
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.body));
  const c = client(srv);
  assert.equal((await c.login(login, `${login}-pw`)).status, 200);
  users[key] = c;
  return c;
}

/** 系统给号的单子（带 id 时为旧单号）；缺省进园 2027-06-01、约定取回 2027-07-20，两盆。 */
async function makeOrder(nursery = OWN, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20',
    pots: [{ diameterCm: '40', dailyPrice: '6.35' }, { diameterCm: '25.5', dailyPrice: '3.15' }],
    customerName: '王小明', customerPhone: '13800001234', ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

const q = (sql, params) => srv.db.pool.query(sql, params);
const rows = async (id) => (await q(
  'SELECT seq, kind, reprint_no, generated_at, handover_at, generated_by_login FROM receipt_records WHERE order_id = $1 ORDER BY seq', [id])).rows;
const count = async (id) => {
  const r = await q('SELECT reprint_count FROM receipt_counters WHERE order_id = $1', [id]);
  return r.rows.length ? r.rows[0].reprint_count : 0;
};
const snapshot = async (id) => JSON.stringify({ rows: await rows(id), count: await count(id) });

async function at(c, instant, fn) {
  const saved = c.today;
  c.today = instant;
  try { return await fn(); } finally { c.today = saved; }
}
const generate = (c, id, instant = GEN_AT) => at(c, instant, () => c.post(`/api/v1/orders/${encodeURIComponent(id)}/receipts`, {}));
const reprint = (c, id, instant = '2027-06-21T09:15:00+08:00') => at(c, instant, () => c.post(`/api/v1/orders/${encodeURIComponent(id)}/receipt-reprints`, {}));
const panel = async (c, id) => (await c.get(`/api/v1/orders/${encodeURIComponent(id)}`)).body.receipt;

before(async () => {
  srv = await startServer();
  await account('front', 'test-it-pf', '王敏', 'front', OWN);
  await account('boss', 'test-it-pb', '李建国', 'supervisor', OWN);
  await account('frontNo', 'test-it-pf0', '赵前台', 'front');
  await account('bossNo', 'test-it-pb0', '钱主管', 'supervisor');
  await account('fin', 'test-it-pfin', '孙财务', 'finance');
  await account('otherFront', 'test-it-pfo', '周前台', 'front', OTHER);
  await account('otherBoss', 'test-it-pbo', '吴主管', 'supervisor', OTHER);
  for (const c of Object.values(users)) c.today = '2027-06-20';
});
after(async () => { await srv?.close(); });

test('I-R1：本苗圃前台、主管对生成过的在养、待取、代管、待处置单重打 → 201，沿用交接时点，详情、读凭条、下载都是这张', async () => {
  const boarding = await makeOrder();
  const awaiting = await makeOrder(OWN, { checkIn: '2027-06-20', pickupDate: '2027-07-05' });
  const custody = await makeOrder(OWN, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const pending = await makeOrder(OWN, { checkIn: '2027-05-20', pickupDate: '2027-06-01' });
  const { boss } = users;
  for (const d of ['2027-06-01', '2027-06-06']) {
    boss.today = d;
    assert.equal((await boss.post(`/api/v1/orders/${pending}/notices`, { date: d })).status, 201);
  }
  boss.today = '2027-07-09';
  assert.equal((await boss.post(`/api/v1/orders/${pending}/transfer`, {})).status, 200);
  const expected = { [boarding]: 'boarding', [awaiting]: 'awaiting_pickup', [custody]: 'custody', [pending]: 'pending_disposal' };
  const css = await readFile(new URL('../src/web/receipt.css', import.meta.url), 'utf8');
  for (const id of [boarding, awaiting, custody, pending]) {
    assert.equal((await generate(users.front, id, '2027-07-09T09:05:00+08:00')).status, 201);
  }
  let n = 0;
  for (const [key, login, name] of [['front', 'test-it-pf', '王敏'], ['boss', 'test-it-pb', '李建国']]) {
    n += 1;
    const c = users[key];
    for (const id of [boarding, awaiting, custody, pending]) {
      const reprintAt = `2027-07-09T1${n}:4${n}:00+08:00`;
      c.today = reprintAt;
      assert.equal((await c.get(`/api/v1/orders/${id}`)).body.order.status.code, expected[id]);
      // 请求体里带 login、name、reprintNo 被忽略
      const r = await c.post(`/api/v1/orders/${id}/receipt-reprints`, { login: 'test-it-pfin', name: '冒名', reprintNo: 9 });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.receipt.reprintNo, n);
      assert.equal(r.body.receipt.generatedAt, '2027-07-09T01:05:00.000Z', '交接时点为生成时刻，不是重打时刻');
      assert.equal(r.body.receipt.orderId, id);
      const d = await panel(c, id);
      assert.deepEqual(d.records[0], {
        at: new Date(reprintAt).toISOString(), byName: name, byLogin: login, kind: 'reprint', reprintNo: n,
        idAt: id, copy: 'kept', copyFileName: `${id}_hx_R${n}.html`,
      });
      assert.equal(r.body.copyFileName, `${id}_hx_R${n}.html`);
      assert.equal(d.reprintCount, n);
      assert.deepEqual(d.latest, { kind: 'reprint', reprintNo: n, handoverAt: '2027-07-09T01:05:00.000Z' });
      assert.deepEqual([d.canReprint, d.reprintDeniedReason, d.canGenerate], [true, null, true]);
      const read = await c.get(`/api/v1/orders/${id}/receipt`);
      assert.deepEqual(read.body.receipt, r.body.receipt);
      const file = await (await c.get(`/api/v1/orders/${id}/receipt/file`, { raw: true })).text();
      assert.equal(file, receiptFileHtml(r.body.receipt, css));
      assert.equal((file.match(new RegExp(`第 ${n} 次打印`, 'g')) ?? []).length, 2);
      assert.ok(file.includes('rc-mark-keep') && file.includes('rc-mark-give'));
    }
  }
});

test('I-R2（009 改）：生成 1 次、重打 4 次：N 依次 1～4；库中 5 行全在；第 4 次交接时点仍为生成时刻；累计 4', async () => {
  const id = await makeOrder();
  assert.equal((await generate(users.front, id)).status, 201);
  const times = ['2027-06-21T09:00:00+08:00', '2027-06-22T10:01:00+08:00', '2027-06-23T11:02:00+08:00', '2027-06-24T12:03:00+08:00'];
  for (const [i, t] of times.entries()) {
    const r = await reprint(i % 2 ? users.boss : users.front, id, t);
    assert.equal(r.status, 201);
    assert.equal(r.body.receipt.reprintNo, i + 1);
    assert.equal(r.body.receipt.generatedAt, GEN_ISO);
  }
  const left = await rows(id);
  assert.deepEqual(left.map((r) => [r.seq, r.kind, r.reprint_no]),
    [[1, 'generate', null], [2, 'reprint', 1], [3, 'reprint', 2], [4, 'reprint', 3], [5, 'reprint', 4]]);
  assert.ok(left.slice(1).every((r) => r.handover_at.toISOString() === GEN_ISO));
  assert.equal(await count(id), 4);
  const d = await panel(users.front, id);
  assert.deepEqual(d.records.map((r) => r.reprintNo), [4, 3, 2, 1, null]);
  assert.deepEqual(d.records.map((r) => r.kind), ['reprint', 'reprint', 'reprint', 'reprint', 'generate']);
  assert.equal(d.reprintCount, 4);
  assert.deepEqual(d.latest, { kind: 'reprint', reprintNo: 4, handoverAt: GEN_ISO });
  assert.equal((await users.front.get(`/api/v1/orders/${id}/receipt`)).body.receipt.generatedAt, GEN_ISO);
});

test('I-R3：重打后连续读凭条、下载 5 次：记录、次数、reprintNo 都不变', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id);
  const before = await snapshot(id);
  for (let i = 0; i < 5; i += 1) {
    const r = await users.front.get(`/api/v1/orders/${id}/receipt`);
    assert.equal(r.body.receipt.reprintNo, 1);
    await (await users.front.get(`/api/v1/orders/${id}/receipt/file`, { raw: true })).text();
  }
  assert.equal(await snapshot(id), before);
  assert.equal((await panel(users.front, id)).reprintCount, 1);
});

test('I-R4：重打后再生成、再重打：生成的凭条没有标记、交接时点为新时刻；再重打 N 接着加 1、沿用新生成的时刻', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id, '2027-06-21T09:00:00+08:00');
  await reprint(users.front, id, '2027-06-21T09:30:00+08:00');
  const g = await generate(users.boss, id, '2027-06-22T08:00:00+08:00');
  assert.equal(g.status, 201);
  assert.deepEqual([g.body.receipt.reprintNo, g.body.receipt.generatedAt], [null, '2027-06-22T00:00:00.000Z']);
  let d = await panel(users.front, id);
  assert.deepEqual(d.latest, { kind: 'generate', reprintNo: null, handoverAt: '2027-06-22T00:00:00.000Z' });
  assert.equal(d.reprintCount, 2, '生成不改累计次数');
  assert.equal(d.records[0].kind, 'generate');
  assert.equal((await users.front.get(`/api/v1/orders/${id}/receipt`)).body.receipt.reprintNo, null);
  const r = await reprint(users.front, id, '2027-06-23T10:00:00+08:00');
  assert.deepEqual([r.body.receipt.reprintNo, r.body.receipt.generatedAt], [3, '2027-06-22T00:00:00.000Z']);
  d = await panel(users.front, id);
  assert.deepEqual(d.latest, { kind: 'reprint', reprintNo: 3, handoverAt: '2027-06-22T00:00:00.000Z' });
  assert.deepEqual(d.records.map((x) => [x.kind, x.reprintNo]),
    [['reprint', 3], ['generate', null], ['reprint', 2], ['reprint', 1], ['generate', null]], '009：5 条全列');
  // 再生成 3 次：重打记录全在（009 不再删除），累计次数仍为 3；再重打为第 4 次
  for (const t of ['2027-06-24T08:00:00+08:00', '2027-06-24T08:01:00+08:00', '2027-06-24T08:02:00+08:00']) await generate(users.front, id, t);
  assert.deepEqual((await rows(id)).filter((x) => x.kind === 'reprint').map((x) => x.reprint_no), [1, 2, 3]);
  assert.equal((await reprint(users.front, id, '2027-06-25T08:00:00+08:00')).body.receipt.reprintNo, 4);
});

const REPRINT_MSG = {
  no_nursery: '你的账号没有登记所属苗圃，不能重打凭条。请联系运维为账号登记所属苗圃。',
  voided: '这张单已作废，不能重打凭条。',
};

test('I-R5：拒绝矩阵——状态码、code、reason、附加字段与“重打”版消息；不写库、次数不变；错误体没有寄养信息', async () => {
  const own = await makeOrder();
  const other = await makeOrder(OTHER);
  const closed = await makeOrder();
  const voided = await makeOrder();
  const never = await makeOrder();
  for (const id of [own, closed, voided]) assert.equal((await generate(users.front, id)).status, 201);
  assert.equal((await generate(users.otherFront, other)).status, 201);
  assert.equal((await users.front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  assert.equal((await users.boss.post(`/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status, 200);
  const otherMsg = `这张单在苗圃 ${OTHER}，你的账号所属苗圃是 ${OWN}，只能为本苗圃的寄养单重打凭条。`;
  const cases = [
    ['fin', own, 403, { code: 'forbidden', message: '财务账号不能办理寄养单业务。', reason: 'finance_read_only' }],
    ['frontNo', own, 403, { code: 'receipt_not_allowed', message: REPRINT_MSG.no_nursery, reason: 'no_nursery' }],
    ['bossNo', own, 403, { code: 'receipt_not_allowed', message: REPRINT_MSG.no_nursery, reason: 'no_nursery' }],
    ['front', voided, 409, { code: 'receipt_not_allowed', message: REPRINT_MSG.voided, reason: 'voided' }],
    ['boss', closed, 409, { code: 'receipt_not_allowed', message: '这张单已结束（2027年6月20日出园结算），不能重打凭条。', reason: 'closed', checkOut: '2027-06-20' }],
    ['front', other, 403, { code: 'receipt_not_allowed', message: otherMsg, reason: 'other_nursery', orderNursery: OTHER, accountNursery: OWN }],
    ['boss', other, 403, { code: 'receipt_not_allowed', message: otherMsg, reason: 'other_nursery', orderNursery: OTHER, accountNursery: OWN }],
    ['front', never, 409, { code: 'receipt_not_generated', message: '这张单还没有生成过凭条。' }],
    // 不能生成的原因排在“没生成过”之前
    ['frontNo', never, 403, { code: 'receipt_not_allowed', message: REPRINT_MSG.no_nursery, reason: 'no_nursery' }],
  ];
  for (const [who, id, status, error] of cases) {
    const before = await snapshot(id);
    const r = await reprint(users[who], id);
    assert.deepEqual([r.status, r.body.error], [status, error], `${who} ${id}`);
    assert.equal(r.body.receipt, undefined);
    assert.equal(await snapshot(id), before, `${who} ${id} 不写库`);
    const json = JSON.stringify(r.body);
    for (const bad of ['王小明', '13800001234', '2027-07-20', 'pots', 'generatedAt']) assert.ok(!json.includes(bad), `${who} ${bad}`);
  }
  const missing = await reprint(users.front, 'JY27NOPE9999');
  assert.deepEqual([missing.status, missing.body.error.code, missing.body.error.message], [404, 'not_found', '寄养单不存在。']);
});

test('I-R6：详情 receipt 的新字段对各账号都返回；原因先后同 reprintDenied；已结束、已作废仍返回以前的记录与 latest', async () => {
  const never = await makeOrder();
  const done = await makeOrder();
  const gone = await makeOrder();
  for (const id of [done, gone]) {
    await generate(users.front, id);
    await reprint(users.front, id);
  }
  const reasons = { fin: 'finance', frontNo: 'no_nursery', bossNo: 'no_nursery', otherFront: 'other_nursery', front: 'not_generated', boss: 'not_generated' };
  for (const [who, reason] of Object.entries(reasons)) {
    const d = await panel(users[who], never);
    assert.deepEqual([d.canReprint, d.reprintDeniedReason, d.reprintCount, d.latest, d.records], [false, reason, 0, null, []], who);
  }
  assert.equal((await users.front.post(`/api/v1/orders/${done}/checkout`, { checkOut: '2027-06-21' })).status, 201);
  assert.equal((await users.boss.post(`/api/v1/orders/${gone}/void`, { reason: '登记错误' })).status, 200);
  for (const [id, reason] of [[done, 'closed'], [gone, 'voided']]) {
    const seen = [];
    for (const who of ['front', 'fin', 'otherFront', 'frontNo']) {
      const d = await panel(users[who], id);
      const expectReason = { fin: 'finance', frontNo: 'no_nursery' }[who] ?? reason;
      assert.deepEqual([d.canReprint, d.reprintDeniedReason], [false, expectReason], `${who} ${reason}`);
      seen.push(JSON.stringify({ c: d.reprintCount, l: d.latest, r: d.records }));
    }
    assert.equal(new Set(seen).size, 1, '各账号看到的记录、latest、次数相同');
    const d = JSON.parse(seen[0]);
    assert.deepEqual([d.c, d.l.kind, d.l.reprintNo, d.l.handoverAt, d.r.length], [1, 'reprint', 1, GEN_ISO, 2]);
  }
});

test('I-R7：同一张单 2 个、5 个重打请求同时发出：全部 201，N 互不相同且连续，累计次数等于请求数', async () => {
  for (const k of [2, 5]) {
    const id = await makeOrder();
    await generate(users.front, id);
    const results = await Promise.all(Array.from({ length: k }, (_, i) => reprint(i % 2 ? users.boss : users.front, id)));
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.status)));
    assert.deepEqual(results.map((r) => r.body.receipt.reprintNo).sort((a, b) => a - b), Array.from({ length: k }, (_, i) => i + 1));
    assert.equal(await count(id), k);
    assert.ok(results.every((r) => r.body.receipt.generatedAt === GEN_ISO));
  }
});

test('I-R8：保存失败整个回滚——记录插入、次数写入分别出错 → 500，记录与次数不变；去掉后重打 N 为原次数加 1', async () => {
  const { pool, schema } = srv.db;
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id, '2027-06-21T08:00:00+08:00');
  await reprint(users.front, id, '2027-06-21T08:10:00+08:00');
  await pool.query(`CREATE FUNCTION ${schema}.it_fail_rp() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'it_fail_rp'; END $$`);
  const triggers = [
    ['it_rp_ins', 'BEFORE INSERT', 'receipt_records'],
    ['it_rp_cnt', 'BEFORE INSERT OR UPDATE', 'receipt_counters'],
  ];
  for (const [name, when, table] of triggers) {
    const before = await snapshot(id);
    await pool.query(`CREATE TRIGGER ${name} ${when} ON ${schema}.${table} FOR EACH ROW EXECUTE FUNCTION ${schema}.it_fail_rp()`);
    try {
      const r = await reprint(users.front, id, '2027-06-22T08:00:00+08:00');
      assert.deepEqual([r.status, r.body.error.code], [500, 'internal_error'], name);
      assert.equal(r.body.receipt, undefined);
      assert.equal(await snapshot(id), before, `${name} 整个回滚`);
    } finally {
      await pool.query(`DROP TRIGGER ${name} ON ${schema}.${table}`);
    }
  }
  const ok = await reprint(users.front, id, '2027-06-22T09:00:00+08:00');
  assert.deepEqual([ok.status, ok.body.receipt.reprintNo], [201, 3]);
  assert.equal(await count(id), 3);
});

test('I-R9：读详情（可重打）之后单子变了：出园 409 closed、作废 409 voided、旧单号转到别的苗圃 403 other_nursery；都不写库', async () => {
  const closed = await makeOrder();
  const voided = await makeOrder();
  const legacyId = `TRPA1-${randomBytes(3).toString('hex')}`;
  const moved = await makeOrder(OWN, { id: legacyId });
  for (const id of [closed, voided, moved]) {
    await generate(users.front, id);
    assert.equal((await panel(users.front, id)).canReprint, true);
  }
  assert.equal((await users.boss.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  assert.equal((await users.boss.post(`/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status, 200);
  await makeOrder(OTHER); // 转入苗圃须已有寄养单
  const mv = await users.boss.post(`/api/v1/orders/${encodeURIComponent(moved)}/move`, { toNursery: OTHER });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  assert.equal(mv.body.order.id, moved, '旧单号转苗圃不换号');
  for (const [id, status, reason] of [[closed, 409, 'closed'], [voided, 409, 'voided'], [moved, 403, 'other_nursery']]) {
    const before = await snapshot(id);
    const r = await reprint(users.front, id);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.reason], [status, 'receipt_not_allowed', reason]);
    assert.equal(await snapshot(id), before);
  }
});

test('I-R10：带查询参数 400 invalid_query（指明参数、不回显原值、不写库）；不是 application/json 415；未登录 401', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  const before = await snapshot(id);
  for (const [qs, params] of [['?x=1', [{ name: 'x', reason: 'unknown' }]], ['?a=1&a=2', [{ name: 'a', reason: 'unknown' }]], ['?a=', [{ name: 'a', reason: 'unknown' }]]]) {
    const r = await users.front.request('POST', `/api/v1/orders/${id}/receipt-reprints${qs}`, { body: {} });
    assert.deepEqual([r.status, r.body.error.code, r.body.error.params], [400, 'invalid_query', params], qs);
    assert.ok(!r.text.includes('=1') && !r.text.includes('=2'));
  }
  const t = await users.front.request('POST', `/api/v1/orders/${id}/receipt-reprints`, { headers: { 'content-type': 'text/plain' } });
  assert.deepEqual([t.status, t.body.error.code], [415, 'unsupported_media_type']);
  const anon = await client(srv).post(`/api/v1/orders/${id}/receipt-reprints`, {});
  assert.deepEqual([anon.status, anon.body.error.code], [401, 'unauthenticated']);
  assert.equal(await snapshot(id), before);
});

test('I-R11：转苗圃改号：次数与记录随单子；新苗圃前台重打 N 接着数、印新单号；原单号 409 number_retired；原苗圃前台不能重打', async () => {
  const id = await makeOrder(OTHER);
  await generate(users.otherFront, id);
  await reprint(users.otherFront, id, '2027-06-21T08:00:00+08:00');
  await reprint(users.otherFront, id, '2027-06-21T08:30:00+08:00');
  await makeOrder(OWN);
  const mv = await users.otherFront.post(`/api/v1/orders/${id}/move`, { toNursery: OWN });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  const newId = mv.body.order.id;
  assert.notEqual(newId, id);
  assert.equal(await count(newId), 2);
  const r = await reprint(users.front, newId, '2027-06-22T08:00:00+08:00');
  assert.equal(r.status, 201);
  assert.deepEqual([r.body.receipt.reprintNo, r.body.receipt.orderId, r.body.receipt.receiptNo, r.body.receipt.generatedAt], [3, newId, `PZ-${newId}`, GEN_ISO]);
  const old = await reprint(users.front, id);
  assert.deepEqual([old.status, old.body.error.code, old.body.error.currentId], [409, 'number_retired', newId]);
  const fromOld = await reprint(users.otherFront, newId);
  assert.deepEqual([fromOld.status, fromOld.body.error.reason], [403, 'other_nursery']);
  assert.equal(await count(newId), 3);
});

test('I-R12：重打前后详情的 order、permissions 逐字相同，列表计数相同，orders 与 settlements 行不变', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  const detail = async () => {
    const b = (await users.front.get(`/api/v1/orders/${id}`)).body;
    return JSON.stringify({ order: b.order, permissions: b.permissions, today: b.today });
  };
  const counts = async () => JSON.stringify((await users.front.get(`/api/v1/orders?nursery=${OWN}`)).body.counts);
  const tables = async () => JSON.stringify([
    (await q('SELECT * FROM orders WHERE id = $1', [id])).rows,
    (await q('SELECT count(*) FROM settlements')).rows,
  ]);
  const before = [await detail(), await counts(), await tables()];
  assert.equal((await reprint(users.front, id)).status, 201);
  assert.equal((await reprint(users.boss, id)).status, 201);
  assert.deepEqual([await detail(), await counts(), await tables()], before);
});

test('I-R13：从 008 之前的结构迁移：旧行为“生成”、次数 0、可以重打；再执行不重建约束；约束拒绝形状不对的行；旧代码插入的行为生成', async () => {
  const full = await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8');
  const cut = full.indexOf('-- ---------- 008：');
  assert.ok(cut > 0);
  const oldSchema = full.slice(0, cut);
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  const constraint = async () => (await pool.query(`SELECT oid, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_kind_shape'`)).rows;
  // 007 的 generateReceipt 插入语句（回退后的旧代码）
  const oldInsert = (orderId, seq) => pool.query(
    `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name) VALUES ($1, $2, $3, 'test-old', '旧代码')`,
    [orderId, seq, '2027-06-20T06:32:10Z']);
  try {
    await pool.query(oldSchema);
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date) VALUES ('TMIG-1', 'TMIG', '2027-06-01', '2027-06-01', '2027-07-20')`);
    await oldInsert('TMIG-1', 1);
    await oldInsert('TMIG-1', 2);
    await migrate(pool);
    const first = await constraint();
    assert.equal(first.length, 1);
    assert.deepEqual((await pool.query(`SELECT kind, reprint_no, handover_at FROM receipt_records ORDER BY seq`)).rows,
      [{ kind: 'generate', reprint_no: null, handover_at: null }, { kind: 'generate', reprint_no: null, handover_at: null }]);
    assert.equal((await pool.query('SELECT count(*) FROM receipt_counters')).rows[0].count, '0');
    await migrate(pool);
    assert.deepEqual(await constraint(), first, '第二次执行不重建');
    await assert.rejects(pool.query(`UPDATE receipt_records SET kind = 'reprint' WHERE seq = 1`), /receipt_records_kind_shape/);
    await assert.rejects(pool.query(`UPDATE receipt_records SET reprint_no = 1 WHERE seq = 1`), /receipt_records_kind_shape/);
    await assert.rejects(pool.query(`UPDATE receipt_records SET kind = 'other' WHERE seq = 1`), /receipt_records_kind_shape/);
    await assert.rejects(pool.query(`INSERT INTO receipt_counters VALUES ('TMIG-1', 0)`));
    // 回退：旧迁移再执行不报错；旧代码插入的行为“生成”
    await pool.query(oldSchema);
    await oldInsert('TMIG-1', 3);
    assert.equal((await pool.query('SELECT kind FROM receipt_records WHERE seq = 3')).rows[0].kind, 'generate');
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test('I-R13：迁移后已有的生成记录在详情中显示为“生成”、累计 0 次，可以重打为第 1 次', async () => {
  const id = await makeOrder();
  // 模拟上线前的行：只填旧列（新列取缺省值）
  await q(`INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name) VALUES ($1, 1, $2, 'test-old', '旧代码')`, [id, GEN_ISO]);
  const d = await panel(users.front, id);
  assert.deepEqual([d.records[0].kind, d.records[0].reprintNo, d.reprintCount, d.canReprint], ['generate', null, 0, true]);
  const r = await reprint(users.front, id);
  assert.deepEqual([r.body.receipt.reprintNo, r.body.receipt.generatedAt], [1, GEN_ISO]);
});

test('I-R14：重打的日志只有 http.request（路由模板），没有客户内容与凭据', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  const from = srv.logs.length;
  await reprint(users.front, id);
  await reprint(users.fin, id);
  const lines = srv.logs.slice(from);
  assert.ok(lines.length >= 2);
  for (const line of lines) {
    const e = JSON.parse(line);
    assert.equal(e.event, 'http.request');
    assert.ok(line.includes('/api/v1/orders/:id/receipt-reprints'), line);
    assert.ok(!line.includes(id), '不含单号');
    for (const bad of ['王小明', '13800001234', 'pw', 'cookie', 'boarding_session', '王敏']) assert.ok(!line.includes(bad), bad);
  }
});
