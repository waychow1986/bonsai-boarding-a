// 004：客户资料的登记、续寄沿用、转苗圃、一次性补录（脚本与造数入口）、库约束（计划 8.2 customers.test.mjs）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { startServer, client, hook } from './helpers.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
let srv;
let front;

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-cfront', name: '前台', role: 'front', password: 'cfront-pw' });
  front = client(srv);
  assert.equal((await front.login('test-it-cfront', 'cfront-pw')).status, 200);
});
after(async () => { await srv?.close(); });

function runScript(args, input) {
  return spawnSync(process.execPath, [`${ROOT}scripts/orders.mjs`, ...args], {
    input,
    env: { ...process.env, PGOPTIONS: `-c search_path=${srv.db.schema}` },
  });
}
const out = (r) => ({ status: r.status, stdout: r.stdout.toString('utf8'), stderr: r.stderr.toString('utf8') });
const create = (input) => out(runScript(['create'], JSON.stringify(input)));
const backfillScript = (text) => out(runScript(['backfill-customers'], typeof text === 'string' ? Buffer.from(text, 'utf8') : text));

const base = (nursery) => ({ nursery, orderedOn: '2027-05-01', checkIn: '2027-05-02', pickupDate: '2027-06-01', pots: [{ diameterCm: 30, dailyPrice: 3 }] });

async function legacy(id, nursery, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', { id, ...base(nursery), ...over });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return id;
}
async function system(nursery, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', { ...base(nursery), ...over });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order.id;
}
const countOrders = async (nursery) => Number((await srv.db.pool.query('SELECT count(*) FROM orders WHERE nursery = $1', [nursery])).rows[0].count);
const customerOf = async (id) => (await front.get(`/api/v1/orders/${encodeURIComponent(id)}`)).body.order.customer;

test('AC1：登记脚本带客户资料登记成功，列表与详情返回姓名、电话；输出不含姓名与电话', async () => {
  const r = create({ ...base('TCR1'), customerName: '  王小明 ', customerPhone: ' 13812345678 ' });
  assert.equal(r.status, 0, r.stderr);
  const id = r.stdout.trim().replace('已登记 ', '');
  assert.match(r.stdout, /^已登记 JY27TCR10001\n$/);
  assert.doesNotMatch(r.stdout + r.stderr, /王小明|13812345678/);
  const row = (await front.get('/api/v1/orders?nursery=TCR1')).body.items[0];
  assert.deepEqual([row.customerName, row.customerPhone], ['王小明', '13812345678']);
  assert.deepEqual(await customerOf(id), { name: '王小明', phone: '13812345678' });
});

test('AC1、FR-002、FR-003：缺项、错项逐字输出原因，退出码 1，不登记；原有字段的消息不变', async () => {
  const ok = { ...base('TCR2'), customerName: '李四', customerPhone: '13912345678' };
  const cases = [
    [{ ...ok, customerName: undefined }, '没有登记：缺少客户姓名（customerName）'],
    [{ ...ok, customerName: null }, '没有登记：缺少客户姓名（customerName）'],
    [{ ...ok, customerName: '   ' }, '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）'],
    [{ ...ok, customerName: '张'.repeat(51) }, '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）'],
    [{ ...ok, customerPhone: undefined }, '没有登记：缺少客户电话（customerPhone）'],
    [{ ...ok, customerPhone: '1391234567' }, '没有登记：客户电话须为 11 位数字（customerPhone）'],
    [{ ...ok, customerPhone: '139-1234-5678' }, '没有登记：客户电话须为 11 位数字（customerPhone）'],
    [{ ...ok, customerPhone: 13912345678 }, '没有登记：客户电话须为 11 位数字（customerPhone）'],
    [{ ...ok, pots: [] }, '至少要有一盆'],
    [{ ...ok, pickupDate: '2027-05-01' }, '约定取回日不能早于进园日'],
    [{ nursery: 'TCR2', customerName: '李四' }, '缺少 orderedOn'],
  ];
  for (const [input, message] of cases) {
    const r = create(input);
    assert.equal(r.status, 1, message);
    assert.equal(r.stderr.trim(), message);
    assert.equal(r.stdout, '');
    assert.doesNotMatch(r.stderr, /李四|13912345678/);
  }
  assert.equal(await countOrders('TCR2'), 0);
});

test('AC2、AC-109：续寄沿用原单客户资料；原单没有时新单也没有', async () => {
  const withC = await system('TCR3', { customerName: '赵六', customerPhone: '13700001111' });
  const without = await system('TCR3');
  front.today = '2027-05-20';
  const a = await front.post(`/api/v1/orders/${withC}/renewal`, { renewOn: '2027-05-20', newPickupDate: '2027-06-20' });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.deepEqual(await customerOf(a.body.newOrder.id), { name: '赵六', phone: '13700001111' });
  const b = await front.post(`/api/v1/orders/${without}/renewal`, { renewOn: '2027-05-20', newPickupDate: '2027-06-20' });
  assert.equal(b.status, 201);
  assert.equal(await customerOf(b.body.newOrder.id), null);
  const rows = (await front.get('/api/v1/orders?nursery=TCR3')).body.items;
  assert.deepEqual(rows.find((r) => r.id === b.body.newOrder.id).customerName, null);
  assert.equal((await front.get('/api/v1/orders?nursery=TCR3&phone=1111')).body.items.length, 2, '原单与新单');
  front.today = null;
});

test('AC-110：转苗圃换号后客户资料不变，按新单号详情、按电话查都对', async () => {
  await system('TCR5');
  const id = await system('TCR4', { customerName: '钱七', customerPhone: '13655556666' });
  front.today = '2027-05-10';
  const mv = await front.post(`/api/v1/orders/${id}/move`, { toNursery: 'TCR5' });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  const newId = mv.body.order.id;
  assert.notEqual(newId, id);
  assert.deepEqual(await customerOf(newId), { name: '钱七', phone: '13655556666' });
  const found = (await front.get('/api/v1/orders?phone=13655556666')).body.items;
  assert.deepEqual(found.map((r) => r.id), [newId]);
  front.today = null;
});

test('AC4：补录脚本 10 行（8 行正确、1 行单号不存在、1 行电话 10 位），之后按电话能查到', async () => {
  const ids = [];
  for (let i = 1; i <= 9; i += 1) ids.push(await legacy(`TCB1-${i}`, 'TCB1'));
  const rows = ids.map((id, i) => [id, `客户${i}`, i === 7 ? '1391234567' : `1381000${String(1000 + i)}`]);
  rows.splice(4, 0, ['TCB1-NOPE', '没这单', '13810009999']);
  const csv = `单号,客户姓名,客户电话\r\n${rows.map((r) => r.join(',')).join('\r\n')}\r\n`;
  const r = backfillScript(csv);
  assert.equal(r.status, 1);
  assert.deepEqual(r.stdout.trim().split('\n'), [
    '共 10 行数据：已写入 8 张单，未写入 2 行。',
    '未写入的行：',
    '第 6 行　TCB1-NOPE　单号不存在',
    '第 10 行　TCB1-8　客户电话须为 11 位数字',
  ]);
  assert.doesNotMatch(r.stdout, /客户\d|没这单|1381000|1391234567/);
  for (let i = 0; i < 9; i += 1) {
    const c = await customerOf(ids[i]);
    if (i === 7) assert.equal(c, null);
    else assert.deepEqual(c, { name: `客户${i}`, phone: `1381000${1000 + i}` });
  }
  const found = (await front.get('/api/v1/orders?phone=13810001003')).body.items.map((x) => x.id);
  assert.deepEqual(found, ['TCB1-4']);
});

test('补录：全部正确时退出码 0；BOM；已结束、已作废的单子照常写入（FR-014、AC-108）', async () => {
  const closedId = await legacy('TCB2-1', 'TCB2');
  const voidId = await legacy('TCB2-2', 'TCB2');
  await srv.db.pool.query("UPDATE orders SET check_out = '2027-05-10' WHERE id = $1", [closedId]);
  await srv.db.pool.query("UPDATE orders SET voided_on = '2027-05-03', voided_by_login = 'x', voided_by_name = 'x', void_reason = '录错' WHERE id = $1", [voidId]);
  const csv = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('单号,客户姓名,客户电话\nTCB2-1,周一,13800000001\nTCB2-2,"周,二",13800000002\n')]);
  const r = backfillScript(csv);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.stdout.trim(), '共 2 行数据：已写入 2 张单，未写入 0 行。');
  assert.deepEqual(await customerOf(voidId), { name: '周,二', phone: '13800000002' });
});

test('AC-106、ER-4：表头不对、非 UTF-8（GBK）、引号不配对时整个文件不写入', async () => {
  await legacy('TCB3-1', 'TCB3');
  const header = backfillScript('单号,姓名,电话\nTCB3-1,吴,13800000003\n');
  assert.deepEqual([header.status, header.stdout.trim()], [1, '补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。']);
  // “单号,客户姓名,客户电话\nTCB3-1,吴,13800000003” 的 GBK 编码
  const gbk = Buffer.from('b5a5bac52cbfcdbba7d0d5c3fb2cbfcdbba7b5e7bbb00a544342332d312ccee22c31333830303030303030330a', 'hex');
  const g = backfillScript(gbk);
  assert.deepEqual([g.status, g.stdout.trim()], [1, '补录文件不是 UTF-8 文字，没有写入任何单子。']);
  const q = backfillScript('单号,客户姓名,客户电话\nTCB3-1,"吴,13800000003\n');
  assert.deepEqual([q.status, q.stdout.trim()], [1, '补录文件的引号没有配对，没有写入任何单子。']);
  assert.equal(await customerOf('TCB3-1'), null);
});

test('AC-105、AC-107：已有资料不覆盖；重复单号两行都不写；姓名为空；停用原单号给出当前单号', async () => {
  await legacy('TCB4-1', 'TCB4', { customerName: '原有', customerPhone: '13900000000' });
  await legacy('TCB4-2', 'TCB4');
  await legacy('TCB4-3', 'TCB4');
  await system('TCB5');
  const sys = await system('TCB4');
  front.today = '2027-05-10';
  const moved = (await front.post(`/api/v1/orders/${sys}/move`, { toNursery: 'TCB5' })).body.order.id;
  front.today = null;
  const csv = ['单号,客户姓名,客户电话', 'TCB4-1,新名,13911111111', 'TCB4-2,甲,13911111112', 'TCB4-2,乙,13911111113',
    'TCB4-3,,13911111114', `${sys},丙,13911111115`].join('\n');
  const r = backfillScript(csv);
  assert.equal(r.status, 1);
  assert.deepEqual(r.stdout.trim().split('\n'), [
    '共 5 行数据：已写入 0 张单，未写入 5 行。',
    '未写入的行：',
    '第 2 行　TCB4-1　这张单已有客户资料，不覆盖',
    '第 3 行　TCB4-2　同一单号在表格中出现多次（第 3、4 行），都不写入',
    '第 4 行　TCB4-2　同一单号在表格中出现多次（第 3、4 行），都不写入',
    '第 5 行　TCB4-3　客户姓名为空或超过 50 个字',
    `第 6 行　${sys}　单号 ${sys} 已转苗圃改为 ${moved}，请按新单号补录`,
  ]);
  assert.deepEqual(await customerOf('TCB4-1'), { name: '原有', phone: '13900000000' });
  assert.equal(await customerOf('TCB4-2'), null);
  assert.equal(await customerOf(moved), null);
});

test('补录脚本：用法不对退出码 2', () => {
  assert.equal(out(runScript(['backfill'], '')).status, 2);
  assert.equal(out(runScript(['backfill-customers', 'x'], '')).status, 2);
});

test('库约束：只有姓名没有电话、电话 10 位、姓名 51 字时被拒', async () => {
  await legacy('TCK-1', 'TCK1');
  const bad = [
    ["UPDATE orders SET customer_name = '甲' WHERE id = 'TCK-1'"],
    ["UPDATE orders SET customer_name = '甲', customer_phone = '1381234567' WHERE id = 'TCK-1'"],
    [`UPDATE orders SET customer_name = '${'张'.repeat(51)}', customer_phone = '13812345678' WHERE id = 'TCK-1'`],
    ["UPDATE orders SET customer_name = '', customer_phone = '13812345678' WHERE id = 'TCK-1'"],
  ];
  for (const [sql] of bad) await assert.rejects(srv.db.pool.query(sql), { code: '23514' });
  await srv.db.pool.query(`UPDATE orders SET customer_name = '${'张'.repeat(50)}', customer_phone = '13812345678' WHERE id = 'TCK-1'`);
});

test('造数入口 customer-backfills：lines 与脚本输出相同；含非测试苗圃单子时 422 且什么都没写', async () => {
  await legacy('TCB6-1', 'TCB6');
  await legacy('TCB6-2', 'TCB6');
  const csv = '单号,客户姓名,客户电话\nTCB6-1,孙,13800000061\nTCB6-X,孙,13800000062\n';
  const r = await hook(srv, 'POST', '/api/test/customer-backfills', { csv });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { exitCode: 1, lines: ['共 2 行数据：已写入 1 张单，未写入 1 行。', '未写入的行：', '第 3 行　TCB6-X　单号不存在'] });
  const header = await hook(srv, 'POST', '/api/test/customer-backfills', { csv: 'a,b,c\n' });
  assert.deepEqual(header.body, { exitCode: 1, lines: ['补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。'] });
  await legacy('ZQ-REAL', 'TCB6');
  await srv.db.pool.query("UPDATE orders SET nursery = 'LS' WHERE id = 'ZQ-REAL'");
  const blocked = await hook(srv, 'POST', '/api/test/customer-backfills', { csv: '单号,客户姓名,客户电话\nTCB6-2,孙,13800000063\nZQ-REAL,孙,13800000064\n' });
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.error.message, '只能补录测试苗圃中的单子，没有写入任何单子。');
  assert.equal(await customerOf('TCB6-2'), null);
  assert.equal(await customerOf('ZQ-REAL'), null);
  await srv.db.pool.query("DELETE FROM orders WHERE id = 'ZQ-REAL'");
});

test('造数入口 order-batches：建单、重号 422、非测试苗圃 422', async () => {
  const r = await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TBAT1', count: 120, checkIn: '2027-05-01', pickupDate: '2027-06-01', customerName: '批', customerPhone: '13800001200' });
  assert.deepEqual([r.status, r.body], [201, { count: 120, firstId: 'TBAT1-00001', lastId: 'TBAT1-00120' }]);
  const list = (await front.get('/api/v1/orders?nursery=TBAT1&pageSize=100')).body;
  assert.deepEqual([list.total, list.totalPages, list.items.length, list.items[0].potCount, list.items[0].customerPhone], [120, 2, 100, 1, '13800001200']);
  const again = await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TBAT1', count: 1, checkIn: '2027-05-01', pickupDate: '2027-06-01' });
  assert.deepEqual([again.status, again.body.error.message], [422, '这个测试苗圃中已有同号的单子。']);
  assert.equal((await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'LS', count: 1, checkIn: '2027-05-01', pickupDate: '2027-06-01' })).status, 422);
  assert.equal((await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TBAT2', count: 0, checkIn: '2027-05-01', pickupDate: '2027-06-01' })).status, 422);
  assert.equal((await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TBAT2', count: 1, checkIn: '2027-05-01', pickupDate: '2027-06-01', customerPhone: '138' })).status, 422);
  const del = await hook(srv, 'DELETE', '/api/test/nurseries/TBAT1');
  assert.deepEqual(del.body, { deletedOrders: 120 });
});

test('造数入口 orders：requireCustomer', async () => {
  const miss = await hook(srv, 'POST', '/api/test/orders', { ...base('TCR6'), requireCustomer: true, customerName: '甲' });
  assert.deepEqual([miss.status, miss.body.error.message], [422, '没有登记：缺少客户电话（customerPhone）']);
  const bad = await hook(srv, 'POST', '/api/test/orders', { ...base('TCR6'), requireCustomer: 'yes' });
  assert.deepEqual([bad.status, bad.body.error.message], [422, 'requireCustomer 须为 true 或 false。']);
  const ok = await hook(srv, 'POST', '/api/test/orders', { ...base('TCR6'), requireCustomer: true, customerName: '甲', customerPhone: '13800000006' });
  assert.equal(ok.status, 201);
  const none = await hook(srv, 'POST', '/api/test/orders', { ...base('TCR6') });
  assert.equal(none.status, 201);
  assert.equal(await customerOf(none.body.order.id), null);
});
