// 重打凭条逐次留底经接口（009 计划 8.2 I-C1～I-C16）：真实 dev 库临时模式、进程内真实 HTTP。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { startServer, client, hook } from './helpers.mjs';
import { receiptDenyText, copiesSinceText } from '../src/web/js/receipt-doc.mjs';

const OWN = 'TRCA1';
const OTHER = 'TRCB1';
const GEN_AT = '2027-06-20T14:32:10+08:00';
const GEN_ISO = '2027-06-20T06:32:10.000Z';
const TZ = 'Asia/Shanghai';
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

/** 系统给号的单子；进园 2027-06-01、约定取回 2027-07-20，两盆，带客户资料（用来核对错误体与日志不含客户内容）。 */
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
  'SELECT seq, kind, reprint_no, order_id_at, copy_html IS NOT NULL AS has_copy FROM receipt_records WHERE order_id = $1 ORDER BY seq', [id])).rows;
const count = async (id) => {
  const r = await q('SELECT reprint_count FROM receipt_counters WHERE order_id = $1', [id]);
  return r.rows.length ? r.rows[0].reprint_count : 0;
};
const snapshot = async (id) => JSON.stringify({
  rows: (await q('SELECT * FROM receipt_records WHERE order_id = $1 ORDER BY seq', [id])).rows, count: await count(id),
});
const launchDate = async () => (await q(
  `SELECT to_char(launched_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS d FROM receipt_copy_launch`)).rows[0].d;
/** 上线日前一天（苗圃时区）某时刻，供补“上线前”记录。 */
async function beforeLaunch(hhmm = '10:00') {
  const d = new Date(`${await launchDate()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00+08:00`;
}

async function at(c, instant, fn) {
  const saved = c.today;
  c.today = instant;
  try { return await fn(); } finally { c.today = saved; }
}
const enc = encodeURIComponent;
const generate = (c, id, instant = GEN_AT) => at(c, instant, () => c.post(`/api/v1/orders/${enc(id)}/receipts`, {}));
const reprint = (c, id, instant = '2027-06-20T15:00:00+08:00') => at(c, instant, () => c.post(`/api/v1/orders/${enc(id)}/receipt-reprints`, {}));
const panel = async (c, id) => (await c.get(`/api/v1/orders/${enc(id)}`)).body.receipt;
const copyPath = (id, n) => `/api/v1/orders/${enc(id)}/receipt-reprints/${n}/file`;
/** 按记录下载：返回状态、响应头、正文文字与 JSON（失败时）。 */
async function copy(c, id, n) {
  const res = await c.get(copyPath(id, n), { raw: true });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = null; }
  return { status: res.status, headers: res.headers, text, body };
}
const latestFile = async (c, id) => (await c.get(`/api/v1/orders/${enc(id)}/receipt/file`, { raw: true })).text();
const sha = (t) => createHash('sha256').update(t).digest('hex');
const markCount = (html, n) => (html.match(new RegExp(`第 ${n} 次打印`, 'g')) ?? []).length;

before(async () => {
  srv = await startServer({ timeZone: TZ });
  await account('front', 'test-it-cf', '王敏', 'front', OWN);
  await account('boss', 'test-it-cb', '李建国', 'supervisor', OWN);
  await account('frontNo', 'test-it-cf0', '赵前台', 'front');
  await account('bossNo', 'test-it-cb0', '钱主管', 'supervisor');
  await account('fin', 'test-it-cfin', '孙财务', 'finance');
  await account('otherFront', 'test-it-cfo', '周前台', 'front', OTHER);
  await account('otherBoss', 'test-it-cbo', '吴主管', 'supervisor', OTHER);
  for (const c of Object.values(users)) c.today = '2027-06-20';
  await makeOrder(OTHER); // 转苗圃要求转入苗圃已有寄养单
});
after(async () => { await srv?.close(); });

test('I-C1：重打后留底与当时的“下载留底”逐字节相同；响应头；文件名；标题、两处“第 1 次打印”、交接时点为生成时刻', async () => {
  const id = await makeOrder();
  assert.equal((await generate(users.front, id)).status, 201);
  const r = await reprint(users.front, id);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.copyFileName, `${id}_hx_R1.html`);
  const db = await rows(id);
  assert.deepEqual(db.map((x) => [x.kind, x.order_id_at, x.has_copy]), [['generate', id, false], ['reprint', id, true]]);
  const x = await latestFile(users.front, id);
  const c = await copy(users.front, id, 1);
  assert.equal(c.status, 200);
  assert.equal(c.text, x, '与重打后立即下载的 _hx.html 逐字节相同');
  assert.equal(c.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(c.headers.get('content-disposition'), `attachment; filename="${id}_hx_R1.html"; filename*=UTF-8''${id}_hx_R1.html`);
  assert.equal(c.headers.get('cache-control'), 'no-store');
  assert.equal(c.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(c.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'");
  assert.equal(c.headers.get('x-receipt-ver'), '1');
  assert.ok(c.text.includes(`<title>〔寄养〕盆栽交接凭条 · ${id}</title>`));
  assert.equal(markCount(c.text, 1), 2);
  assert.ok(c.text.includes('2027年6月20日 14:32'), '交接时点为生成时刻');
  assert.ok(!/<script|<link|https?:/i.test(c.text), '没有脚本与外部资源');
  const d = await panel(users.front, id);
  assert.deepEqual(d.records[0], {
    at: '2027-06-20T07:00:00.000Z', byName: '王敏', byLogin: 'test-it-cf', kind: 'reprint', reprintNo: 1,
    idAt: id, copy: 'kept', copyFileName: `${id}_hx_R1.html`,
  });
  assert.equal(d.copiesSince, await launchDate());
});

test('I-C2：再重打两次、再生成一次：R1～R3 各印各自的 N；R1 不变；改库中盆径与约定取回日后 R1 仍不变，凭条读接口按新数据', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id, '2027-06-20T15:01:00+08:00');
  const r1 = await copy(users.front, id, 1);
  const first = sha(r1.text);
  await reprint(users.boss, id, '2027-06-20T15:02:00+08:00');
  await reprint(users.front, id, '2027-06-20T15:03:00+08:00');
  await generate(users.front, id, '2027-06-20T16:00:00+08:00');
  for (const n of [1, 2, 3]) {
    const c = await copy(users.front, id, n);
    assert.equal(c.status, 200);
    assert.equal(markCount(c.text, n), 2, `R${n}`);
    for (const other of [1, 2, 3].filter((k) => k !== n)) assert.equal(markCount(c.text, other), 0);
  }
  assert.equal(sha((await copy(users.front, id, 1)).text), first);
  await q('UPDATE order_pots SET diameter_cm = 77 WHERE order_id = $1', [id]);
  await q("UPDATE orders SET pickup_date = '2027-08-09' WHERE id = $1", [id]);
  assert.equal(sha((await copy(users.front, id, 1)).text), first, '改数据后留底不变');
  const now = (await users.front.get(`/api/v1/orders/${id}/receipt`)).body.receipt;
  assert.deepEqual([now.pickupDate, now.pots[0].diameterCm, now.reprintNo], ['2027-08-09', '77', null]);
});

test('I-C3：转苗圃换号后，转入苗圃前台按新单号下载 R1：文件名与正文为旧单号；旧单号 404 带 currentId；原苗圃前台 403 other_nursery', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id);
  const mv = await users.front.post(`/api/v1/orders/${id}/move`, { toNursery: OTHER });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  const newId = mv.body.order.id;
  assert.notEqual(newId, id);
  const c = await copy(users.otherFront, newId, 1);
  assert.equal(c.status, 200, c.text);
  assert.ok(c.headers.get('content-disposition').includes(`filename="${id}_hx_R1.html"`));
  assert.ok(c.text.includes(`<dd class="rc-id">${id}</dd>`) && c.text.includes(`PZ-${id}`));
  assert.ok(!c.text.includes(newId));
  const d = await panel(users.otherFront, newId);
  assert.deepEqual([d.records[0].idAt, d.records[0].copyFileName, d.records[1].idAt], [id, `${id}_hx_R1.html`, id]);
  const old = await copy(users.otherFront, id, 1);
  assert.deepEqual([old.status, old.body.error.code, old.body.error.currentId, typeof old.body.error.movedOn], [404, 'not_found', newId, 'string']);
  assert.equal(old.headers.get('x-receipt-ver'), '1');
  const deny = await copy(users.front, newId, 1);
  assert.equal(deny.status, 403);
  assert.deepEqual(deny.body.error, {
    code: 'receipt_not_allowed', reason: 'other_nursery', orderNursery: OTHER, accountNursery: OWN,
    message: `这张单在苗圃 ${OTHER}，你的账号所属苗圃是 ${OWN}，只能为本苗圃的寄养单下载凭条。`,
  });
});

test('I-C4：生成 1 次、重打 4 次：库中 5 行，详情 5 条最近的在前，R1 仍可下载；另一张单生成 5 次 5 行全在', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  for (let i = 1; i <= 4; i += 1) assert.equal((await reprint(users.front, id, `2027-06-20T15:0${i}:00+08:00`)).status, 201);
  assert.equal((await rows(id)).length, 5);
  const d = await panel(users.front, id);
  assert.deepEqual(d.records.map((r) => r.reprintNo), [4, 3, 2, 1, null]);
  assert.deepEqual(d.records.map((r) => r.copy), ['kept', 'kept', 'kept', 'kept', null]);
  const c = await copy(users.front, id, 1);
  assert.equal(c.status, 200);
  assert.equal(markCount(c.text, 1), 2);
  const g = await makeOrder();
  for (let i = 0; i < 5; i += 1) await generate(users.front, g, `2027-06-20T09:0${i}:00+08:00`);
  assert.deepEqual((await rows(g)).map((r) => r.seq), [1, 2, 3, 4, 5]);
});

const DL = (d) => receiptDenyText(d, { verb: 'download' });

test('I-C5：拒绝矩阵——状态码、reason、“下载”版消息；错误体不含寄养信息；带版本头；不写库；不存在的 N 先报没有记录', async () => {
  const own = await makeOrder();
  const voided = await makeOrder();
  const closed = await makeOrder();
  for (const id of [own, voided, closed]) {
    await generate(users.front, id);
    await reprint(users.front, id);
  }
  assert.equal((await users.boss.post(`/api/v1/orders/${voided}/void`, { reason: '登记错误' })).status, 200);
  assert.equal((await users.front.post(`/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-20' })).status, 201);
  const cases = [
    ['fin', own, 403, { reason: 'finance' }],
    ['frontNo', own, 403, { reason: 'no_nursery' }],
    ['bossNo', own, 403, { reason: 'no_nursery' }],
    ['otherFront', own, 403, { reason: 'other_nursery', orderNursery: OWN, accountNursery: OTHER }],
    ['otherBoss', own, 403, { reason: 'other_nursery', orderNursery: OWN, accountNursery: OTHER }],
    ['front', voided, 409, { reason: 'voided' }],
    ['boss', voided, 409, { reason: 'voided' }],
    ['front', closed, 409, { reason: 'closed', checkOut: '2027-06-20' }],
  ];
  for (const [who, id, status, denied] of cases) {
    const before = await snapshot(id);
    const c = await copy(users[who], id, 1);
    assert.equal(c.status, status, `${who} ${id}`);
    assert.deepEqual(c.body.error, { code: 'receipt_not_allowed', message: DL(denied), ...denied }, who);
    assert.equal(c.headers.get('x-receipt-ver'), '1');
    for (const bad of ['王小明', '13800001234', '2027-07-20', '25.5', 'rc-']) assert.ok(!c.text.includes(bad), `${who} ${bad}`);
    // 现有“下载留底”给出同一个 reason
    const latest = await users[who].get(`/api/v1/orders/${id}/receipt/file`);
    assert.equal(latest.body.error.reason, denied.reason);
    // 不存在的 N：先报没有这条记录
    const none = await copy(users[who], id, 9);
    assert.deepEqual([none.status, none.body.error.code, none.body.error.message], [404, 'receipt_reprint_not_found', `寄养单 ${id} 没有第 9 次重打的记录。`]);
    assert.equal(await snapshot(id), before, `${who} 不写库`);
  }
  for (const id of [voided, closed]) assert.equal((await users.front.get(`/api/v1/orders/${id}/receipt/file`)).status, 409);
});

test('I-C6：第几次不是正整数时用不回显原文的那句；没有的 N 写出数字；只按这张单查，取不到别的单的记录；不存在的单号 404', async () => {
  const a = await makeOrder();
  const b = await makeOrder();
  for (const id of [a, b]) await generate(users.front, id);
  await reprint(users.front, a);
  for (let i = 0; i < 3; i += 1) await reprint(users.front, b, `2027-06-20T15:0${i}:00+08:00`);
  const generic = `寄养单 ${a} 没有这一次重打的记录（第几次须为正整数）。`;
  for (const n of ['0', '-1', '01', 'abc', '1234567890', '%E8%AF%B7%E8%87%B4%E7%94%B5']) {
    const c = await copy(users.front, a, n);
    assert.deepEqual([c.status, c.body.error.code, c.body.error.message], [404, 'receipt_reprint_not_found', generic], n);
    assert.ok(!c.text.includes('请致电') && !c.text.includes('abc') && !c.text.includes('1234567890'), n);
    assert.equal(c.headers.get('x-receipt-ver'), '1');
  }
  const n99 = await copy(users.front, a, 99);
  assert.equal(n99.body.error.message, `寄养单 ${a} 没有第 99 次重打的记录。`);
  const cross = await copy(users.front, a, 3);
  assert.deepEqual([cross.status, cross.body.error.code], [404, 'receipt_reprint_not_found']);
  assert.ok(!cross.text.includes(b));
  assert.equal((await copy(users.front, b, 3)).status, 200);
  const nf = await copy(users.front, 'TRCA1-NOPE', 1);
  assert.deepEqual([nf.status, nf.body.error.code], [404, 'not_found']);
});

test('I-C7：补“上线前”的生成与重打：copy none、idAt null，下载 404 receipt_copy_not_kept（含上线日、带 copiesSince）；再重打接着数、可下载；别的苗圃先得 receipt_not_allowed', async () => {
  const id = await makeOrder();
  const t1 = await beforeLaunch('09:00');
  const t2 = await beforeLaunch('09:30');
  const t3 = await beforeLaunch('10:00');
  const seed = await hook(srv, 'POST', `/api/test/orders/${id}/legacy-receipt-records`, {
    records: [{ kind: 'generate', at: t1 }, { kind: 'reprint', at: t2 }, { kind: 'reprint', at: t3 }],
  });
  assert.equal(seed.status, 201, JSON.stringify(seed.body));
  assert.deepEqual(seed.body, { records: [{ seq: 1, kind: 'generate', reprintNo: null }, { seq: 2, kind: 'reprint', reprintNo: 1 }, { seq: 3, kind: 'reprint', reprintNo: 2 }], reprintCount: 2 });
  const since = await launchDate();
  let d = await panel(users.front, id);
  assert.equal(d.copiesSince, since);
  assert.deepEqual(d.records.map((r) => [r.reprintNo, r.copy, r.idAt, r.copyFileName]), [[2, 'none', null, null], [1, 'none', null, null], [null, null, null, null]]);
  const c = await copy(users.front, id, 1);
  assert.equal(c.status, 404);
  assert.deepEqual(c.body.error, {
    code: 'receipt_copy_not_kept', copiesSince: since,
    message: `第 1 次重打在 ${copiesSinceText(since)}以前（本功能上线前），当时没有留底，不能下载。`,
  });
  assert.equal(c.headers.get('x-receipt-ver'), '1');
  const other = await copy(users.otherFront, id, 1);
  assert.deepEqual([other.status, other.body.error.code, other.body.error.reason], [403, 'receipt_not_allowed', 'other_nursery']);
  const r = await reprint(users.front, id, '2027-06-21T09:00:00+08:00');
  assert.deepEqual([r.status, r.body.receipt.reprintNo, r.body.copyFileName], [201, 3, `${id}_hx_R3.html`]);
  assert.equal(r.body.receipt.generatedAt, new Date(t1).toISOString(), '沿用补的生成时刻');
  d = await panel(users.front, id);
  assert.deepEqual(d.records.map((x) => x.copy), ['kept', 'none', 'none', null]);
  assert.equal((await copy(users.front, id, 3)).status, 200);
});

test('I-C8：查询参数 400；编码不合法 404 带版本头；不匹配的地址不变；未登录 401 带版本头；页面未登录 302', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id);
  for (const [qs, name] of [['?x=1', 'x'], ['?a=1&a=2', 'a'], ['?a=', 'a'], ['?n=SECRETVALUE', 'n']]) {
    const res = await users.front.get(`${copyPath(id, 1)}${qs}`);
    assert.equal(res.status, 400, qs);
    assert.equal(res.body.error.code, 'invalid_query');
    assert.ok(res.body.error.params.some((p) => p.name === name), qs);
    assert.ok(!res.text.includes('SECRETVALUE'));
    assert.equal(res.headers.get('x-receipt-ver'), '1');
  }
  for (const path of [`/api/v1/orders/${id}/receipt-reprints/%E0/file`, '/api/v1/orders/%E0/receipt-reprints/1/file', '/api/v1/orders/%E0/receipt/file']) {
    const res = await users.front.get(path);
    assert.deepEqual([res.status, res.body.error.code, res.body.error.message], [404, 'not_found', '找不到该资源。'], path);
    assert.equal(res.headers.get('x-receipt-ver'), '1', path);
  }
  const unmatched = await users.front.get(`/api/v1/orders/${id}/receipt/%E0`);
  assert.equal(unmatched.status, 404);
  assert.equal(unmatched.headers.get('x-receipt-ver'), null);
  const anon = client(srv);
  const u = await anon.get(copyPath(id, 1));
  assert.deepEqual([u.status, u.body.error.code], [401, 'unauthenticated']);
  assert.equal(u.headers.get('x-receipt-ver'), '1');
  const page = await anon.get(`/orders/${id}/receipt-reprints/1`, { raw: true });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), `/login?reason=required&next=${enc(`/orders/${id}/receipt-reprints/1`)}`);
  const ok = await users.front.get(`/orders/${id}/receipt-reprints/1`, { raw: true });
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.ok(html.includes('<title>〔寄养〕下载凭条留底</title>') && html.includes('/assets/js/receipt-copy.mjs'));
  assert.ok(!html.includes(id), '页面骨架不含数据');
});

test('I-C9：连续下载 5 次、被拒 5 次：记录与次数不变；凭条读接口仍是最近一次给出的凭条', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id, '2027-06-20T15:01:00+08:00');
  await reprint(users.front, id, '2027-06-20T15:02:00+08:00');
  const before = await snapshot(id);
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await copy(users.front, id, 1)).status, 200);
    assert.equal((await copy(users.fin, id, 1)).status, 403);
  }
  assert.equal(await snapshot(id), before);
  const r = (await users.front.get(`/api/v1/orders/${id}/receipt`)).body.receipt;
  assert.equal(r.reprintNo, 2);
  assert.equal(markCount(await latestFile(users.front, id), 2), 2);
  assert.equal((await panel(users.front, id)).reprintCount, 2);
});

test('I-C10：留底或次数存不上时整个回滚：500，记录与次数不变；去掉触发器后重打 N 为原次数加 1，可下载', async () => {
  const { pool, schema } = srv.db;
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id);
  await pool.query(`CREATE FUNCTION ${schema}.it_fail_copy() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF TG_TABLE_NAME = 'receipt_counters' OR NEW.copy_html IS NOT NULL THEN RAISE EXCEPTION 'it_fail_copy'; END IF; RETURN NEW; END $$`);
  for (const [name, when, table] of [['it_copy_ins', 'BEFORE INSERT', 'receipt_records'], ['it_copy_cnt', 'BEFORE INSERT OR UPDATE', 'receipt_counters']]) {
    const before = await snapshot(id);
    await pool.query(`CREATE TRIGGER ${name} ${when} ON ${schema}.${table} FOR EACH ROW EXECUTE FUNCTION ${schema}.it_fail_copy()`);
    try {
      const r = await reprint(users.front, id, '2027-06-20T16:00:00+08:00');
      assert.deepEqual([r.status, r.body.error.code], [500, 'internal_error'], name);
      assert.equal(r.body.receipt, undefined);
      assert.equal(r.body.copyFileName, undefined);
      assert.equal(await snapshot(id), before, `${name} 整个回滚`);
    } finally {
      await pool.query(`DROP TRIGGER ${name} ON ${schema}.${table}`);
    }
  }
  const ok = await reprint(users.front, id, '2027-06-20T16:30:00+08:00');
  assert.deepEqual([ok.status, ok.body.receipt.reprintNo], [201, 2]);
  assert.equal((await copy(users.front, id, 2)).status, 200);
});

test('I-C11：读取留底出错：500 internal_error，带版本头，没有文件；记录与次数不变；日志有 http.unhandled_error；恢复后正常', async () => {
  const { pool, schema } = srv.db;
  const id = await makeOrder();
  await generate(users.front, id);
  await reprint(users.front, id);
  const before = await snapshot(id);
  const from = srv.logs.length;
  await pool.query(`ALTER TABLE ${schema}.receipt_records RENAME COLUMN copy_html TO copy_html_x`);
  try {
    const c = await copy(users.front, id, 1);
    assert.deepEqual([c.status, c.body.error.code, c.body.error.message], [500, 'internal_error', '系统出错了，请稍后再试。']);
    assert.equal(c.headers.get('x-receipt-ver'), '1');
    assert.equal(c.headers.get('content-disposition'), null);
    const lines = srv.logs.slice(from).map((l) => JSON.parse(l));
    assert.ok(lines.some((l) => l.event === 'http.unhandled_error' && l.route === '/api/v1/orders/:id/receipt-reprints/:n/file'));
  } finally {
    await pool.query(`ALTER TABLE ${schema}.receipt_records RENAME COLUMN copy_html_x TO copy_html`);
  }
  assert.equal(await snapshot(id), before);
  assert.equal((await copy(users.front, id, 1)).status, 200);
});

test('I-C12：从 009 之前的结构迁移：两列为空、上线时刻一行；再执行不改；约束拒绝形状不对的留底；回退后旧代码插入的重打为上线前的重打', async () => {
  const full = await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8');
  const cut = full.indexOf('-- ---------- 009：');
  assert.ok(cut > 0);
  const oldSchema = full.slice(0, cut);
  const schema = `it_${randomBytes(6).toString('hex')}`;
  const admin = createPool({ max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = createPool({ schema });
  const constraint = async () => (await pool.query(`SELECT oid, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_copy_shape'`)).rows;
  // 008 的生成、重打插入语句（回退后的旧代码）
  const oldGenerate = (seq) => pool.query(
    `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name) VALUES ('TMIG-1', $1, '2027-06-20T06:32:10Z', 'test-old', '旧代码')`, [seq]);
  const oldReprint = (seq, n) => pool.query(
    `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name, kind, reprint_no, handover_at)
     VALUES ('TMIG-1', $1, '2027-06-21T01:00:00Z', 'test-old', '旧代码', 'reprint', $2, '2027-06-20T06:32:10Z')`, [seq, n]);
  try {
    await pool.query(oldSchema);
    await pool.query(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date) VALUES ('TMIG-1', 'TMIG', '2027-06-01', '2027-06-01', '2027-07-20')`);
    await oldGenerate(1);
    await oldReprint(2, 1);
    await migrate(pool);
    assert.deepEqual((await pool.query('SELECT order_id_at, copy_html FROM receipt_records ORDER BY seq')).rows,
      [{ order_id_at: null, copy_html: null }, { order_id_at: null, copy_html: null }]);
    const launch = (await pool.query('SELECT launched_at FROM receipt_copy_launch')).rows;
    assert.equal(launch.length, 1);
    const first = await constraint();
    assert.equal(first.length, 1);
    await migrate(pool);
    assert.deepEqual((await pool.query('SELECT launched_at FROM receipt_copy_launch')).rows, launch, '再执行不改上线时刻');
    assert.deepEqual(await constraint(), first, '约束不重建');
    await assert.rejects(pool.query(`UPDATE receipt_records SET copy_html = 'x', order_id_at = 'TMIG-1' WHERE seq = 1`), /receipt_records_copy_shape/, '生成记录不能有留底');
    await assert.rejects(pool.query(`UPDATE receipt_records SET copy_html = '', order_id_at = 'TMIG-1' WHERE seq = 2`), /receipt_records_copy_shape/, '留底不能为空串');
    await assert.rejects(pool.query(`UPDATE receipt_records SET copy_html = 'x' WHERE seq = 2`), /receipt_records_copy_shape/, '有留底须有当时单号');
    await assert.rejects(pool.query('INSERT INTO receipt_copy_launch (id) VALUES (false)'));
    // 回退：旧迁移再执行不报错；旧代码插入的重打两列为空（上线前的重打）
    await pool.query(oldSchema);
    await oldReprint(3, 2);
    assert.deepEqual((await pool.query('SELECT order_id_at, copy_html FROM receipt_records WHERE seq = 3')).rows, [{ order_id_at: null, copy_html: null }]);
    const { listReceiptRecords } = await import('../src/db/repo.mjs');
    const { receiptPanelView } = await import('../src/server/views.mjs');
    const recs = await listReceiptRecords(pool, 'TMIG-1');
    const v = receiptPanelView({ role: 'front', nursery: 'TMIG' }, { id: 'TMIG-1', nursery: 'TMIG', checkIn: '2027-06-01', pickupDate: '2027-07-20' },
      '2027-06-21', recs, TZ, 2, '2027-06-22');
    assert.deepEqual(v.records.map((r) => r.copy), ['none', 'none', null]);
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
});

test('I-C13：重打、下载、被拒、读取出错时的日志只有 http.request（路由模板）与出错时的 http.unhandled_error，没有凭条内容与客户内容', async () => {
  const { pool, schema } = srv.db;
  const id = await makeOrder();
  await generate(users.front, id);
  const from = srv.logs.length;
  await reprint(users.front, id);
  await copy(users.front, id, 1);
  await copy(users.fin, id, 1);
  await copy(users.front, id, 7);
  await pool.query(`ALTER TABLE ${schema}.receipt_records RENAME COLUMN copy_html TO copy_html_y`);
  try {
    await copy(users.front, id, 1);
  } finally {
    await pool.query(`ALTER TABLE ${schema}.receipt_records RENAME COLUMN copy_html_y TO copy_html`);
  }
  const lines = srv.logs.slice(from);
  const events = new Set(lines.map((l) => JSON.parse(l).event));
  assert.deepEqual([...events].sort(), ['http.request', 'http.unhandled_error']);
  const routes = lines.map((l) => JSON.parse(l)).filter((l) => l.event === 'http.request').map((l) => l.route);
  assert.ok(routes.includes('/api/v1/orders/:id/receipt-reprints/:n/file'));
  const all = lines.join('\n');
  for (const bad of ['王小明', '13800001234', '2027-07-20', '25.5', '盆栽交接凭条', 'rc-', '<!doctype', '-pw']) assert.ok(!all.includes(bad), bad);
});

test('I-C14：测试入口：令牌不对 404；各种不合要求 422 且不写；成功时 seq 连续、次数加重打项数、两列为空', async () => {
  const id = await makeOrder();
  const t = await beforeLaunch('08:00');
  const t2 = await beforeLaunch('08:30');
  const path = `/api/test/orders/${id}/legacy-receipt-records`;
  const bad = await fetch(srv.base + path, { method: 'POST', headers: { 'x-test-token': 'wrong', 'content-type': 'application/json' }, body: '{"records":[]}' });
  assert.equal(bad.status, 404);
  const since = await launchDate();
  const legacyOrder = await makeOrder();
  await generate(users.front, legacyOrder); // 已有上线后的记录
  const realId = `QS-${randomBytes(3).toString('hex')}`;
  await q(`INSERT INTO orders (id, nursery, ordered_on, check_in, pickup_date) VALUES ($1, 'QS', '2027-06-01', '2027-06-01', '2027-07-20')`, [realId]);
  const sinceTime = `${since}T00:00:00+08:00`;
  const cases = [
    [realId, { records: [{ kind: 'generate', at: t }] }, '只能为测试苗圃中的寄养单补记录。'],
    ['TRCA1-NOPE', { records: [{ kind: 'generate', at: t }] }, '只能为测试苗圃中的寄养单补记录。'],
    [legacyOrder, { records: [{ kind: 'generate', at: t }] }, '这张单已有上线后的凭条记录，不能再补上线前的记录。'],
    [id, { records: [{ kind: 'reprint', at: t }] }, '没有可沿用的交接时点，请给出 handoverAt。'],
    [id, { records: Array.from({ length: 21 }, () => ({ kind: 'generate', at: t })) }, 'records 须为 1～20 项的数组。'],
    [id, { records: [] }, 'records 须为 1～20 项的数组。'],
    [id, { records: [{ kind: 'other', at: t }] }, 'kind 只能是 generate 或 reprint。'],
    [id, { records: [{ kind: 'generate', at: '2027-06-01 10:00' }] }, 'at 须为带时区的 ISO 8601 时刻。'],
    [id, { records: [{ kind: 'generate', at: '2027-06-01T10:00:00' }] }, 'at 须为带时区的 ISO 8601 时刻。'],
    [id, { records: [{ kind: 'generate', at: sinceTime }] }, `补的上线前记录，时刻须早于上线日 ${copiesSinceText(since)}。`],
    [id, { records: [{ kind: 'reprint', at: t, handoverAt: sinceTime }] }, `补的上线前记录，时刻须早于上线日 ${copiesSinceText(since)}。`],
    [id, { records: [{ kind: 'generate', at: t2 }, { kind: 'generate', at: t }] }, '补的记录时刻须按先后排列，且不早于已有的记录。'],
  ];
  for (const [oid, body, message] of cases) {
    const before = await snapshot(oid);
    const r = await hook(srv, 'POST', `/api/test/orders/${enc(oid)}/legacy-receipt-records`, body);
    assert.deepEqual([r.status, r.body.error.code, r.body.error.message], [422, 'validation_failed', message], JSON.stringify(body).slice(0, 80));
    assert.equal(await snapshot(oid), before);
  }
  const ok = await hook(srv, 'POST', path, { records: [{ kind: 'reprint', at: t, handoverAt: t }, { kind: 'generate', at: t2 }, { kind: 'reprint', at: t2 }] });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.deepEqual(ok.body, { records: [{ seq: 1, kind: 'reprint', reprintNo: 1 }, { seq: 2, kind: 'generate', reprintNo: null }, { seq: 3, kind: 'reprint', reprintNo: 2 }], reprintCount: 2 });
  assert.deepEqual((await rows(id)).map((r) => [r.seq, r.order_id_at, r.has_copy]), [[1, null, false], [2, null, false], [3, null, false]]);
  // 早于已有的最新一条
  const early = await hook(srv, 'POST', path, { records: [{ kind: 'generate', at: t }] });
  assert.deepEqual([early.status, early.body.error.message], [422, '补的记录时刻须按先后排列，且不早于已有的记录。']);
});

test('I-C15：copiesSince 为 launched_at 在苗圃时区的日期（跨日按苗圃时区）', async () => {
  const id = await makeOrder();
  const saved = (await q('SELECT launched_at FROM receipt_copy_launch')).rows[0].launched_at;
  try {
    await q("UPDATE receipt_copy_launch SET launched_at = '2027-06-30T16:30:00Z'");
    assert.equal((await panel(users.front, id)).copiesSince, '2027-07-01', 'UTC 6/30 16:30 是上海 7/1 00:30');
    await q("UPDATE receipt_copy_launch SET launched_at = '2027-06-30T15:59:00Z'");
    assert.equal((await panel(users.front, id)).copiesSince, '2027-06-30');
  } finally {
    await q('UPDATE receipt_copy_launch SET launched_at = $1', [saved]);
  }
});

test('I-C16：同一张单 5 个重打同时发出：5 份留底各印各自的 N', async () => {
  const id = await makeOrder();
  await generate(users.front, id);
  const results = await Promise.all([0, 1, 2, 3, 4].map(async () => {
    const c = client(srv);
    assert.equal((await c.login('test-it-cf', 'test-it-cf-pw')).status, 200);
    c.today = '2027-06-20T15:00:00+08:00';
    return c.post(`/api/v1/orders/${id}/receipt-reprints`, {});
  }));
  assert.deepEqual(results.map((r) => r.status), [201, 201, 201, 201, 201]);
  assert.deepEqual(results.map((r) => r.body.receipt.reprintNo).sort(), [1, 2, 3, 4, 5]);
  const hashes = new Set();
  for (let n = 1; n <= 5; n += 1) {
    const c = await copy(users.front, id, n);
    assert.equal(markCount(c.text, n), 2, `R${n}`);
    hashes.add(sha(c.text));
  }
  assert.equal(hashes.size, 5);
});
