// 交接凭条经接口（007 计划 8.2 I-1～I-11、I-14、I-15）：真实 dev 库临时模式、进程内真实 HTTP。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { startServer, client, hook } from './helpers.mjs';
import { receiptFileHtml } from '../src/web/js/receipt-doc.mjs';

const OWN = 'TRCA1';
const OTHER = 'TRCB1';
const AT = '2027-06-20T14:32:10+08:00';
const AT_ISO = '2027-06-20T06:32:10.000Z';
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

/** 系统给号的单子；缺省进园 2027-06-01、约定取回 2027-07-20，两盆。 */
async function makeOrder(nursery = OWN, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    nursery, orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-07-20',
    pots: [{ diameterCm: '40', dailyPrice: '6.35' }, { diameterCm: '25.5', dailyPrice: '3.15' }],
    customerName: '王小明', customerPhone: '13800001234', ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}

const rowCount = async (id) => Number((await srv.db.pool.query('SELECT count(*) FROM receipt_records WHERE order_id = $1', [id])).rows[0].count);
/** 本库的上线日（009 计划 4.3）：receipt_copy_launch.launched_at 在苗圃时区的日期。 */
const launchDate = async () => (await srv.db.pool.query(
  "SELECT to_char(launched_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d FROM receipt_copy_launch")).rows[0].d;
const allRows = async (id) => (await srv.db.pool.query('SELECT seq, generated_at, generated_by_login, generated_by_name FROM receipt_records WHERE order_id = $1 ORDER BY seq', [id])).rows;

/** 用某个时刻生成一次。 */
async function generate(c, id, at = AT) {
  const saved = c.today;
  c.today = at;
  const r = await c.post(`/api/v1/orders/${encodeURIComponent(id)}/receipts`, {});
  c.today = saved;
  return r;
}

before(async () => {
  srv = await startServer();
  await account('front', 'test-it-rf', '王敏', 'front', OWN);
  await account('boss', 'test-it-rb', '李建国', 'supervisor', OWN);
  await account('frontNo', 'test-it-rf0', '赵前台', 'front');
  await account('bossNo', 'test-it-rb0', '钱主管', 'supervisor');
  await account('fin', 'test-it-rfin', '孙财务', 'finance');
  await account('otherFront', 'test-it-rfo', '周前台', 'front', OTHER);
  for (const c of Object.values(users)) c.today = '2027-06-20';
});
after(async () => { await srv?.close(); });

test('I-1：已登记苗圃的前台、主管对本苗圃在养、待取、代管、待处置单生成 → 201；记下会话账号；详情 records 相同', async () => {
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
  const at = '2027-07-09T09:05:00+08:00';
  const expected = { [boarding]: 'boarding', [awaiting]: 'awaiting_pickup', [custody]: 'custody', [pending]: 'pending_disposal' };
  for (const [key, login, name] of [['front', 'test-it-rf', '王敏'], ['boss', 'test-it-rb', '李建国']]) {
    const c = users[key];
    for (const id of [boarding, awaiting, custody, pending]) {
      c.today = at;
      assert.equal((await c.get(`/api/v1/orders/${id}`)).body.order.status.code, expected[id]);
      const before = await rowCount(id);
      // 请求体里带 login、name 被忽略（SEC-4）
      const r = await c.post(`/api/v1/orders/${id}/receipts`, { login: 'test-it-rfin', name: '冒名' });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.receipt.generatedAt, '2027-07-09T01:05:00.000Z');
      assert.equal(r.body.receipt.orderId, id);
      assert.equal(await rowCount(id), before + 1);
      const last = (await allRows(id)).at(-1);
      assert.deepEqual([last.generated_by_login, last.generated_by_name], [login, name]);
      const d = (await c.get(`/api/v1/orders/${id}`)).body.receipt;
      assert.deepEqual(d.records[0], {
        at: '2027-07-09T01:05:00.000Z', byName: name, byLogin: login, kind: 'generate', reprintNo: null, idAt: id, copy: null, copyFileName: null,
      });
      assert.equal(d.canGenerate, true);
      assert.equal(d.deniedReason, null);
      assert.equal(d.accountNursery, OWN);
      assert.equal(d.timeZone, 'Asia/Shanghai');
    }
  }
});

test('I-2（009 改）：同一张单生成 4 次、5 次，库中 4、5 行全在，详情依次全部列出', async () => {
  const id = await makeOrder();
  const times = ['2027-06-20T09:00:00+08:00', '2027-06-20T10:01:00+08:00', '2027-06-20T11:02:00+08:00', '2027-06-20T12:03:00+08:00'];
  for (const t of times) assert.equal((await generate(users.front, id, t)).status, 201);
  const rows = await allRows(id);
  assert.deepEqual(rows.map((r) => r.seq), [1, 2, 3, 4]);
  const d = (await users.front.get(`/api/v1/orders/${id}`)).body.receipt;
  assert.deepEqual(d.records.map((r) => r.at),
    ['2027-06-20T04:03:00.000Z', '2027-06-20T03:02:00.000Z', '2027-06-20T02:01:00.000Z', '2027-06-20T01:00:00.000Z']);
  // 第 5 次：5 行全在
  assert.equal((await generate(users.boss, id, '2027-06-20T13:04:00+08:00')).status, 201);
  assert.deepEqual((await allRows(id)).map((r) => r.seq), [1, 2, 3, 4, 5]);
  assert.equal((await users.front.get(`/api/v1/orders/${id}`)).body.receipt.records.length, 5);
});

test('I-4：没生成过 404 receipt_not_generated；读最近一次、连续读不写库；再生成后时刻变、其余相同', async () => {
  const id = await makeOrder();
  const nf = await users.front.get(`/api/v1/orders/${id}/receipt`);
  assert.deepEqual([nf.status, nf.body.error.code, nf.body.error.message], [404, 'receipt_not_generated', '这张单还没有生成过凭条。']);
  const g = await generate(users.front, id);
  assert.equal(g.status, 201);
  const first = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await users.front.get(`/api/v1/orders/${id}/receipt`);
    assert.equal(r.status, 200);
    first.push(r.body.receipt);
  }
  assert.equal(await rowCount(id), 1);
  assert.deepEqual(first[0], g.body.receipt);
  assert.deepEqual(first[0], first[2]);
  assert.deepEqual(first[0], {
    orderId: id, receiptNo: `PZ-${id}`, last4: id.slice(-4), generatedAt: AT_ISO, timeZone: 'Asia/Shanghai', pickupDate: '2027-07-20',
    potCount: 2, pots: [{ seq: 1, diameterCm: '40' }, { seq: 2, diameterCm: '25.5' }], fileName: `${id}_hx.html`, reprintNo: null,
  });
  await generate(users.boss, id, '2027-06-21T08:00:00+08:00');
  const again = (await users.front.get(`/api/v1/orders/${id}/receipt`)).body.receipt;
  assert.equal(again.generatedAt, '2027-06-21T00:00:00.000Z');
  assert.deepEqual({ ...again, generatedAt: null }, { ...first[0], generatedAt: null });
});

test('I-5：下载文件的响应头与正文；下载不写库；拒绝与没生成过的响应也带 X-Receipt-Ver', async () => {
  const id = await makeOrder();
  const nf = await users.front.get(`/api/v1/orders/${id}/receipt/file`);
  assert.deepEqual([nf.status, nf.body.error.code, nf.headers.get('x-receipt-ver')], [404, 'receipt_not_generated', '1']);
  const g = await generate(users.front, id);
  const r = await users.front.get(`/api/v1/orders/${id}/receipt/file`, { raw: true });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(r.headers.get('content-disposition'), `attachment; filename="${id}_hx.html"; filename*=UTF-8''${id}_hx.html`);
  assert.equal(r.headers.get('x-receipt-ver'), '1');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'");
  const text = await r.text();
  const css = await readFile(new URL('../src/web/receipt.css', import.meta.url), 'utf8');
  assert.equal(text, receiptFileHtml(g.body.receipt, css));
  for (const bad of ['王小明', '13800001234', '元', '6.35']) assert.ok(!text.includes(bad), bad);
  assert.equal(await rowCount(id), 1, '下载不另记');
  // 拒绝（别的苗圃）、未登录、带查询参数也带版本头
  const denied = await users.otherFront.get(`/api/v1/orders/${id}/receipt/file`);
  assert.deepEqual([denied.status, denied.headers.get('x-receipt-ver')], [403, '1']);
  const anon = await client(srv).get(`/api/v1/orders/${id}/receipt/file`);
  assert.deepEqual([anon.status, anon.headers.get('x-receipt-ver')], [401, '1']);
  const q = await users.front.get(`/api/v1/orders/${id}/receipt/file?x=1`);
  assert.deepEqual([q.status, q.headers.get('x-receipt-ver')], [400, '1']);
  // 读凭条接口不带版本头（只给返回凭条文件的接口）
  assert.equal((await users.front.get(`/api/v1/orders/${id}/receipt`)).headers.get('x-receipt-ver'), null);
});

const MSG = {
  finance: '财务账号只能查看，不能生成凭条。',
  no_nursery: '你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。',
  voided: '这张单已作废，不能生成凭条。',
};

/** 三个接口对同一账号、同一单子的拒绝；返回 [生成, 读, 下载] 的 { status, error }。 */
async function threeCalls(c, id) {
  const p = await c.post(`/api/v1/orders/${id}/receipts`, {});
  const g = await c.get(`/api/v1/orders/${id}/receipt`);
  const f = await c.get(`/api/v1/orders/${id}/receipt/file`);
  return [p, g, f].map((r) => ({ status: r.status, error: r.body?.error ?? null }));
}

test('I-3：拒绝矩阵——三个接口的状态码、code、reason、附加字段与消息；不写库；错误体没有寄养信息', async () => {
  const own = await makeOrder();
  const other = await makeOrder(OTHER);
  const voidedOther = await makeOrder(OTHER);
  const closed = await makeOrder();
  const voided = await makeOrder();
  users.boss.today = '2027-06-20';
  assert.equal((await users.front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-18' })).status, 201);
  assert.equal((await users.boss.post(`/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status, 200);
  const otherBoss = await account('otherBoss', 'test-it-rbo', '吴主管', 'supervisor', OTHER);
  otherBoss.today = '2027-06-20';
  assert.equal((await otherBoss.post(`/api/v1/orders/${voidedOther}/void`, { reason: '登记错误' })).status, 200);

  const closedMsg = '这张单已结束（2027年6月18日出园结算），不能生成凭条。';
  const otherMsg = `这张单在苗圃 ${OTHER}，你的账号所属苗圃是 ${OWN}，只能为本苗圃的寄养单生成凭条。`;
  const cases = [
    // [账号, 单子, 读接口期望 { status, reason, message, extra }, 生成接口期望（缺省同读接口）]
    ['fin', own, { status: 403, reason: 'finance', message: MSG.finance }, { status: 403, code: 'forbidden', reason: 'finance_read_only', message: '财务账号不能办理寄养单业务。' }],
    ['fin', voidedOther, { status: 403, reason: 'finance', message: MSG.finance }, { status: 403, code: 'forbidden', reason: 'finance_read_only', message: '财务账号不能办理寄养单业务。' }],
    ['frontNo', own, { status: 403, reason: 'no_nursery', message: MSG.no_nursery }],
    ['bossNo', own, { status: 403, reason: 'no_nursery', message: MSG.no_nursery }],
    ['frontNo', voidedOther, { status: 403, reason: 'no_nursery', message: MSG.no_nursery }],
    ['front', voided, { status: 409, reason: 'voided', message: MSG.voided }],
    ['front', voidedOther, { status: 409, reason: 'voided', message: MSG.voided }],
    ['boss', closed, { status: 409, reason: 'closed', message: closedMsg, extra: { checkOut: '2027-06-18' } }],
    ['front', other, { status: 403, reason: 'other_nursery', message: otherMsg, extra: { orderNursery: OTHER, accountNursery: OWN } }],
    ['boss', other, { status: 403, reason: 'other_nursery', message: otherMsg, extra: { orderNursery: OTHER, accountNursery: OWN } }],
  ];
  for (const [who, id, read, gen] of cases) {
    const before = await rowCount(id);
    const [p, g, f] = await threeCalls(users[who], id);
    const expectRead = { code: 'receipt_not_allowed', message: read.message, reason: read.reason, ...(read.extra ?? {}) };
    assert.deepEqual([g.status, g.error], [read.status, expectRead], `${who} ${id} 读`);
    assert.deepEqual([f.status, f.error], [read.status, expectRead], `${who} ${id} 下载`);
    const expectGen = gen ? { code: gen.code, message: gen.message, reason: gen.reason } : expectRead;
    assert.deepEqual([p.status, p.error], [gen?.status ?? read.status, expectGen], `${who} ${id} 生成`);
    assert.equal(await rowCount(id), before, `${who} ${id} 不写库`);
    for (const r of [p, g, f]) {
      const json = JSON.stringify(r.error);
      for (const bad of ['王小明', '13800001234', '2027-07-20', 'pots', 'receipt"']) assert.ok(!json.includes(bad), `${who} ${bad}`);
    }
  }
  // 详情页的 deniedReason 与 accountNursery
  const panel = async (who, id) => (await users[who].get(`/api/v1/orders/${id}`)).body.receipt;
  assert.deepEqual(await panel('fin', own), {
    canGenerate: false, deniedReason: 'finance', accountNursery: null, timeZone: 'Asia/Shanghai', records: [],
    canReprint: false, reprintDeniedReason: 'finance', reprintCount: 0, latest: null, copiesSince: await launchDate(),
  });
  assert.equal((await panel('frontNo', own)).deniedReason, 'no_nursery');
  assert.equal((await panel('frontNo', own)).accountNursery, null);
  assert.equal((await panel('front', voidedOther)).deniedReason, 'voided');
  assert.equal((await panel('boss', closed)).deniedReason, 'closed');
  assert.deepEqual([(await panel('front', other)).deniedReason, (await panel('front', other)).accountNursery], ['other_nursery', OWN]);
});

test('I-3：先生成过、再出园或作废 → 读凭条与下载被拒绝；记录仍在、对各账号都显示', async () => {
  const a = await makeOrder();
  const b = await makeOrder();
  assert.equal((await generate(users.front, a)).status, 201);
  assert.equal((await generate(users.front, b)).status, 201);
  assert.equal((await users.front.get(`/api/v1/orders/${a}/receipt`)).status, 200);
  assert.equal((await users.front.post(`/api/v1/orders/${a}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  assert.equal((await users.boss.post(`/api/v1/orders/${b}/void`, { reason: '登记错误' })).status, 200);
  for (const [id, reason] of [[a, 'closed'], [b, 'voided']]) {
    const [p, g, f] = await threeCalls(users.front, id);
    assert.deepEqual([p.status, g.status, f.status], [409, 409, 409]);
    assert.deepEqual([p.error.reason, g.error.reason, f.error.reason], [reason, reason, reason]);
    assert.equal(await rowCount(id), 1);
    for (const who of ['front', 'fin', 'otherFront', 'frontNo']) {
      const recs = (await users[who].get(`/api/v1/orders/${id}`)).body.receipt.records;
      assert.deepEqual(recs, [{
        at: AT_ISO, byName: '王敏', byLogin: 'test-it-rf', kind: 'generate', reprintNo: null, idAt: id, copy: null, copyFileName: null,
      }], `${who} ${reason}`);
    }
  }
  // 能生成但没生成过：拒绝在“没生成过”之前返回
  const never = await makeOrder(OTHER);
  assert.equal((await users.front.get(`/api/v1/orders/${never}/receipt`)).body.error.code, 'receipt_not_allowed');
});

test('I-6：三个接口带查询参数 → 400 invalid_query，指明参数、不回显原值、不写库', async () => {
  const id = await makeOrder();
  for (const [q, params] of [['?x=1', [{ name: 'x', reason: 'unknown' }]], ['?a=1&a=2', [{ name: 'a', reason: 'unknown' }]], ['?a=', [{ name: 'a', reason: 'unknown' }]]]) {
    for (const [method, path] of [['POST', `/api/v1/orders/${id}/receipts`], ['GET', `/api/v1/orders/${id}/receipt`], ['GET', `/api/v1/orders/${id}/receipt/file`]]) {
      const r = await users.front.request(method, `${path}${q}`, { body: method === 'POST' ? {} : undefined });
      assert.equal(r.status, 400, `${method} ${path}${q}`);
      assert.equal(r.body.error.code, 'invalid_query');
      assert.deepEqual(r.body.error.params, params);
      assert.ok(!r.body.error.message.includes('=1') && !r.body.error.message.includes('=2'));
    }
  }
  assert.equal(await rowCount(id), 0);
});

test('I-7：未登录 401、凭条页 302 到登录页；生成接口不是 application/json → 415', async () => {
  const id = await makeOrder();
  const anon = client(srv);
  for (const [method, path] of [['POST', `/api/v1/orders/${id}/receipts`], ['GET', `/api/v1/orders/${id}/receipt`], ['GET', `/api/v1/orders/${id}/receipt/file`]]) {
    const r = await anon.request(method, path, { body: method === 'POST' ? {} : undefined });
    assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [401, 'unauthenticated', '请先登录。登录后才能查看寄养单。']);
  }
  const page = await anon.get(`/orders/${id}/receipt`, { raw: true });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), `/login?reason=required&next=${encodeURIComponent(`/orders/${id}/receipt`)}`);
  const ok = await users.front.get(`/orders/${id}/receipt`, { raw: true });
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /<title>〔寄养〕盆栽交接凭条<\/title>/);
  const css = await anon.get('/assets/receipt.css', { raw: true });
  assert.deepEqual([css.status, css.headers.get('content-type')], [200, 'text/css; charset=utf-8']);
  const r = await users.front.request('POST', `/api/v1/orders/${id}/receipts`, { headers: { 'content-type': 'text/plain' } });
  assert.deepEqual([r.status, r.body.error.code], [415, 'unsupported_media_type']);
  assert.equal(await rowCount(id), 0);
});

test('I-8：保存失败整个回滚——插入出错 500、不留记录、不返回凭条；（009 改）建删除触发器后生成仍成功，不再删除旧记录；去掉触发器后重试成功', async () => {
  const { pool, schema } = srv.db;
  const id = await makeOrder();
  await pool.query(`CREATE FUNCTION ${schema}.it_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'it_fail'; END $$`);
  await pool.query(`CREATE TRIGGER it_fail_ins BEFORE INSERT ON ${schema}.receipt_records FOR EACH ROW EXECUTE FUNCTION ${schema}.it_fail()`);
  try {
    const r = await generate(users.front, id);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [500, 'internal_error', '系统出错了，请稍后再试。']);
    assert.equal(r.body.receipt, undefined);
    assert.equal(await rowCount(id), 0);
    assert.ok(srv.logs.some((l) => JSON.parse(l).event === 'http.unhandled_error'));
  } finally {
    await pool.query(`DROP TRIGGER it_fail_ins ON ${schema}.receipt_records`);
  }
  const full = await makeOrder();
  for (const t of ['2027-06-20T09:00:00+08:00', '2027-06-20T09:01:00+08:00', '2027-06-20T09:02:00+08:00']) await generate(users.front, full, t);
  const kept = await allRows(full);
  await pool.query(`CREATE TRIGGER it_fail_del BEFORE DELETE ON ${schema}.receipt_records FOR EACH ROW EXECUTE FUNCTION ${schema}.it_fail()`);
  try {
    const r = await generate(users.front, full, '2027-06-20T09:03:00+08:00');
    assert.equal(r.status, 201, '不再删除旧记录，删除触发器不被触发');
    assert.deepEqual((await allRows(full)).slice(0, 3), kept);
    assert.equal(await rowCount(full), 4);
  } finally {
    await pool.query(`DROP TRIGGER it_fail_del ON ${schema}.receipt_records`);
  }
  const retry = await generate(users.front, id);
  assert.equal(retry.status, 201);
  assert.equal(await rowCount(id), 1);
});

test('I-9：转苗圃改号后记录随单子；新单号的凭条印新单号；原单号读 404 带 currentId、生成 409 number_retired', async () => {
  const id = await makeOrder(OTHER);
  assert.equal((await generate(users.otherFront, id)).status, 201);
  users.otherFront.today = '2027-06-20';
  await makeOrder(OWN); // 转入苗圃须已有寄养单
  const mv = await users.otherFront.post(`/api/v1/orders/${id}/move`, { toNursery: OWN });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  const newId = mv.body.order.id;
  assert.notEqual(newId, id);
  const d = (await users.front.get(`/api/v1/orders/${newId}`)).body.receipt;
  assert.deepEqual(d.records, [{
    at: AT_ISO, byName: '周前台', byLogin: 'test-it-rfo', kind: 'generate', reprintNo: null, idAt: id, copy: null, copyFileName: null,
  }]);
  const r = (await users.front.get(`/api/v1/orders/${newId}/receipt`)).body.receipt;
  assert.deepEqual([r.orderId, r.receiptNo, r.last4, r.fileName], [newId, `PZ-${newId}`, newId.slice(-4), `${newId}_hx.html`]);
  const old = await users.front.get(`/api/v1/orders/${id}/receipt`);
  assert.deepEqual([old.status, old.body.error.code, old.body.error.currentId], [404, 'not_found', newId]);
  const oldFile = await users.front.get(`/api/v1/orders/${id}/receipt/file`);
  assert.deepEqual([oldFile.status, oldFile.body.error.currentId], [404, newId]);
  const oldGen = await generate(users.front, id);
  assert.deepEqual([oldGen.status, oldGen.body.error.code, oldGen.body.error.currentId], [409, 'number_retired', newId]);
  // 原苗圃的前台现在是别的苗圃
  assert.equal((await users.otherFront.get(`/api/v1/orders/${newId}/receipt`)).body.error.reason, 'other_nursery');
  const missing = await generate(users.front, 'JY27NOPE9999');
  assert.deepEqual([missing.status, missing.body.error.code, missing.body.error.message], [404, 'not_found', '寄养单不存在。']);
});

test('I-10：生成前后详情的 order 与 permissions 逐字相同，列表计数相同', async () => {
  const id = await makeOrder();
  const detail = async () => {
    const b = (await users.front.get(`/api/v1/orders/${id}`)).body;
    return JSON.stringify({ order: b.order, permissions: b.permissions, today: b.today });
  };
  const counts = async () => JSON.stringify((await users.front.get(`/api/v1/orders?nursery=${OWN}`)).body.counts);
  const [d0, c0] = [await detail(), await counts()];
  assert.equal((await generate(users.front, id)).status, 201);
  assert.equal(await detail(), d0);
  assert.equal(await counts(), c0);
});

test('I-11：从 007 之前的结构迁移；重复执行不重建约束；前台可写所属苗圃、财务不能；回退后旧迁移再执行不报错', async () => {
  const full = await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8');
  const cut = full.indexOf('-- ---------- 007：');
  assert.ok(cut > 0);
  const oldSchema = full.slice(0, cut);
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  const def = async () => (await pool.query(`SELECT oid, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_supervisor'`)).rows;
  try {
    await pool.query(oldSchema);
    await pool.query(`INSERT INTO accounts (login, name, role, password_hash, nursery) VALUES ('test-m-f', '前台', 'front', 'h', NULL), ('test-m-s', '主管', 'supervisor', 'h', 'QS')`);
    await assert.rejects(pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-m-f'`));
    await migrate(pool);
    const first = await def();
    assert.equal(first.length, 1);
    assert.match(first[0].def, /front/);
    await migrate(pool);
    assert.deepEqual(await def(), first, '第二次执行不重建');
    await pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-m-f'`);
    await pool.query(`INSERT INTO accounts (login, name, role, password_hash) VALUES ('test-m-fin', '财务', 'finance', 'h')`);
    await assert.rejects(pool.query(`UPDATE accounts SET nursery = 'QS' WHERE login = 'test-m-fin'`));
    // 回退到旧代码：旧迁移（007 之前那段）再执行一次不报错，前台的所属苗圃仍在
    await pool.query(oldSchema);
    assert.deepEqual(await def(), first);
    assert.equal((await pool.query(`SELECT nursery FROM accounts WHERE login = 'test-m-f'`)).rows[0].nursery, 'QS');
    assert.equal((await pool.query(`SELECT count(*) FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'receipt_records'`, [schema])).rows[0].count, '1');
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test('I-14：前台登记所属苗圃后对账单仍 403、其他操作与 /me 不变', async () => {
  const st = await users.front.get('/api/v1/statements');
  assert.deepEqual([st.status, st.body.error.reason], [403, 'role']);
  assert.deepEqual((await users.front.get('/api/v1/me')).body.account, { login: 'test-it-rf', name: '王敏', role: 'front', roleLabel: '前台' });
  const other = await makeOrder(OTHER);
  const other2 = await makeOrder(OTHER);
  users.front.today = '2027-06-20';
  users.frontNo.today = '2027-06-20';
  assert.equal((await users.front.post(`/api/v1/orders/${other}/notices`, { date: '2027-06-20' })).status, 201);
  assert.equal((await users.frontNo.post(`/api/v1/orders/${other2}/notices`, { date: '2027-06-20' })).status, 201);
  assert.equal((await users.front.post(`/api/v1/orders/${other}/pauses`, { startsOn: '2027-06-22', returnsOn: '2027-06-23' })).status, 201);
  assert.equal((await users.front.post(`/api/v1/orders/${other}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  const d = (await users.front.get(`/api/v1/orders/${other2}`)).body.permissions;
  const d0 = (await users.frontNo.get(`/api/v1/orders/${other2}`)).body.permissions;
  assert.deepEqual(d, d0, '登记了所属苗圃的前台与没有登记的前台权限相同');
});

test('I-15：生成、读取、下载的日志只有 http.request（路由模板），没有客户内容与凭据', async () => {
  const id = await makeOrder();
  const from = srv.logs.length;
  await generate(users.front, id);
  await users.front.get(`/api/v1/orders/${id}/receipt`);
  await (await users.front.get(`/api/v1/orders/${id}/receipt/file`, { raw: true })).text();
  const lines = srv.logs.slice(from);
  assert.ok(lines.length >= 3);
  for (const line of lines) {
    const e = JSON.parse(line);
    assert.equal(e.event, 'http.request');
    assert.ok(!line.includes(id), '不含单号');
    for (const bad of ['王小明', '13800001234', 'pw', 'cookie', 'boarding_session', '王敏']) assert.ok(!line.includes(bad), bad);
  }
  assert.deepEqual([...new Set(lines.map((l) => JSON.parse(l).route))].sort(),
    ['/api/v1/orders/:id/receipt', '/api/v1/orders/:id/receipt/file', '/api/v1/orders/:id/receipts']);
});
