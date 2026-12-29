// 004：列表的电话、每页条数、排序条件与导出接口；日志中没有客户内容（计划 8.2 export.test.mjs）。

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { startServer, client, hook } from './helpers.mjs';

let srv;
let front;
let boss;
let anon;
const N = 'TEXP1';
const M = 'TEXP2';

async function legacy(id, nursery, over = {}) {
  const r = await hook(srv, 'POST', '/api/test/orders', {
    id, nursery, orderedOn: '2027-05-01', checkIn: '2027-05-01', pickupDate: '2027-07-01', pots: [{ diameterCm: 25, dailyPrice: 4 }], ...over,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return id;
}
const ids = (body) => body.items.map((i) => i.id);

before(async () => {
  srv = await startServer();
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-efront', name: '前台', role: 'front', password: 'efront-pw' });
  await hook(srv, 'POST', '/api/test/accounts', { login: 'test-it-eboss', name: '主管', role: 'supervisor', password: 'eboss-pw' });
  front = client(srv);
  boss = client(srv);
  anon = client(srv);
  assert.equal((await front.login('test-it-efront', 'efront-pw')).status, 200);
  assert.equal((await boss.login('test-it-eboss', 'eboss-pw')).status, 200);
  // 一位客户 3 张单；后四位相同的另一位客户 1 张；后四位不同 1 张；没有资料 1 张
  await legacy('TE-A1', N, { checkIn: '2027-05-03', customerName: '王小明', customerPhone: '13812345678' });
  await legacy('TE-A2', N, { checkIn: '2027-05-05', customerName: '王小明', customerPhone: '13812345678' });
  await legacy('TE-A3', M, { checkIn: '2027-05-04', customerName: '王小明', customerPhone: '13812345678' });
  await legacy('TE-B1', N, { checkIn: '2027-05-05', customerName: '李丽', customerPhone: '13998765678' });
  await legacy('TE-C1', N, { checkIn: '2027-05-02', customerName: '赵强', customerPhone: '13700001234' });
  await legacy('TE-D1', N, { checkIn: '2027-05-06' });
});
after(async () => { await srv?.close(); });

test('AC5、AC6、AC19、AC-113：电话 11 位、4 位，与苗圃、状态、单号叠加；计数随电话变化、不随状态变化', async () => {
  front.today = '2027-06-01';
  const full = (await front.get('/api/v1/orders?phone=13812345678')).body;
  assert.deepEqual(ids(full).sort(), ['TE-A1', 'TE-A2', 'TE-A3']);
  assert.ok(full.items.every((i) => i.customerPhone === '13812345678' && i.customerName === '王小明'));
  const last4 = (await front.get('/api/v1/orders?phone=5678')).body;
  assert.deepEqual(ids(last4).sort(), ['TE-A1', 'TE-A2', 'TE-A3', 'TE-B1']);
  const spaced = (await front.get('/api/v1/orders?phone=%205678%20')).body;
  assert.equal(spaced.total, 4);
  const both = (await front.get(`/api/v1/orders?nursery=${N}&phone=5678`)).body;
  assert.deepEqual(ids(both).sort(), ['TE-A1', 'TE-A2', 'TE-B1']);
  assert.equal(both.counts.all, 3);
  assert.deepEqual(ids((await front.get('/api/v1/orders?id=TE-A3&phone=5678')).body), ['TE-A3']);
  assert.deepEqual(ids((await front.get('/api/v1/orders?id=TE-C1&phone=5678')).body), []);
  const boarding = (await front.get(`/api/v1/orders?nursery=${N}&phone=5678&status=boarding`)).body;
  assert.deepEqual(boarding.counts, both.counts);
  assert.equal((await front.get('/api/v1/orders?phone=0000')).body.total, 0);
  const noPhone = (await front.get(`/api/v1/orders?nursery=${N}`)).body;
  assert.equal(noPhone.counts.all, 5);
  assert.deepEqual(noPhone.items.find((i) => i.id === 'TE-D1').customerName, null);
  front.today = null;
});

test('AC10、AC11、AC-112：缺省按进园日从新到旧，同日按单号升序；checkin_asc 相反；status 为原排序', async () => {
  const desc = (await front.get(`/api/v1/orders?nursery=${N}`)).body;
  assert.deepEqual(ids(desc), ['TE-D1', 'TE-A2', 'TE-B1', 'TE-A1', 'TE-C1']);
  const asc = (await front.get(`/api/v1/orders?nursery=${N}&sort=checkin_asc`)).body;
  assert.deepEqual(ids(asc), ['TE-C1', 'TE-A1', 'TE-A2', 'TE-B1', 'TE-D1']);
  const st = (await front.get(`/api/v1/orders?nursery=${N}&sort=status`)).body;
  assert.equal(st.items.length, 5);
});

test('AC8：120 张每页 20 / 50 / 100', async () => {
  await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TEXP3', count: 120, checkIn: '2027-05-01', pickupDate: '2027-07-01' });
  for (const [size, pages] of [['', 6], ['&pageSize=50', 3], ['&pageSize=100', 2]]) {
    const b = (await front.get(`/api/v1/orders?nursery=TEXP3${size}`)).body;
    assert.deepEqual([b.totalPages, b.items.length], [pages, b.pageSize]);
  }
  const p3 = (await front.get('/api/v1/orders?nursery=TEXP3&pageSize=50&page=3')).body;
  assert.deepEqual([p3.from, p3.to, p3.items.length], [101, 120, 20]);
});

test('AC7、AC17：400 的 params 全部列出、页码超出带 totalPages，不回显原值', async () => {
  const r = await front.get('/api/v1/orders?phone=12QQ3&pageSize=30&sort=pickup&page=0');
  assert.equal(r.status, 400);
  assert.deepEqual(r.body.error.params, [
    { name: 'phone', reason: 'invalid_phone' }, { name: 'pageSize', reason: 'not_allowed' },
    { name: 'sort', reason: 'not_allowed' }, { name: 'page', reason: 'out_of_range' },
  ]);
  assert.doesNotMatch(r.text, /12QQ3|pickup/);
  for (const p of ['123', '13800', 'abcd']) {
    assert.deepEqual((await front.get(`/api/v1/orders?phone=${p}`)).body.error.params, [{ name: 'phone', reason: 'invalid_phone' }]);
  }
  const over = await front.get(`/api/v1/orders?nursery=${N}&page=9`);
  assert.deepEqual(over.body.error.params, [{ name: 'page', reason: 'out_of_range', totalPages: 1 }]);
});

test('AC13、AC18：导出未登录 401，前台 403（没有 items），参数不对 400，page、pageSize 为 unknown', async () => {
  const a = await anon.get('/api/v1/exports/orders');
  assert.deepEqual([a.status, a.body.error.message], [401, '请先登录。登录后才能查看寄养单。']);
  const f = await front.get(`/api/v1/exports/orders?nursery=${N}`);
  assert.deepEqual([f.status, f.body.error.code, f.body.error.message], [403, 'forbidden', '只有主管可以导出寄养单。']);
  assert.equal(f.body.items, undefined);
  assert.doesNotMatch(f.text, /TE-/);
  const fBad = await front.get('/api/v1/exports/orders?phone=1');
  assert.equal(fBad.status, 403, '先判断角色');
  const bad = await boss.get('/api/v1/exports/orders?phone=123&page=1&pageSize=20');
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body.error.params, [
    { name: 'page', reason: 'unknown' }, { name: 'pageSize', reason: 'unknown' }, { name: 'phone', reason: 'invalid_phone' },
  ]);
});

test('AC12、AC14、AC15、AC-102：导出与列表同条件同排序的全部单子，电话脱敏、没有资料为 null，文件名用业务日期', async () => {
  boss.today = '2027-06-15';
  for (const sort of ['', '&sort=checkin_asc', '&sort=status']) {
    const ex = (await boss.get(`/api/v1/exports/orders?nursery=${N}${sort}`)).body;
    const list = (await boss.get(`/api/v1/orders?nursery=${N}&pageSize=100${sort}`)).body;
    assert.deepEqual(ids(ex), ids(list));
  }
  const ex = await boss.get(`/api/v1/exports/orders?nursery=${N}`);
  assert.equal(ex.status, 200);
  assert.deepEqual(
    { ...ex.body, items: undefined },
    { exportedOn: '2027-06-15', fileName: '寄养单_2027-06-15.xlsx', sheetName: '寄养单', total: 5, items: undefined },
  );
  assert.deepEqual(ex.body.items.find((i) => i.id === 'TE-A1'), {
    id: 'TE-A1', customerName: '王小明', customerPhoneMasked: '138****5678', nursery: N, checkIn: '2027-05-03', pickupDate: '2027-07-01', potCount: 1,
  });
  assert.deepEqual(Object.keys(ex.body.items[0]), ['id', 'customerName', 'customerPhoneMasked', 'nursery', 'checkIn', 'pickupDate', 'potCount']);
  const d1 = ex.body.items.find((i) => i.id === 'TE-D1');
  assert.deepEqual([d1.customerName, d1.customerPhoneMasked], [null, null]);
  for (const phone of ['13812345678', '13998765678', '13700001234']) assert.ok(!ex.text.includes(phone), '响应中没有完整号码');
  const zero = (await boss.get('/api/v1/exports/orders?phone=0000')).body;
  assert.deepEqual([zero.total, zero.items], [0, []]);
  const byPhone = (await boss.get('/api/v1/exports/orders?phone=5678&status=boarding')).body;
  assert.deepEqual(ids(byPhone).sort(), ['TE-A1', 'TE-A2', 'TE-A3', 'TE-B1']);
  boss.today = null;
});

test('AC14：45 张、每页 20 条时导出 45 行，与列表各页连起来的单号序列相同', async () => {
  await hook(srv, 'POST', '/api/test/order-batches', { nursery: 'TEXP4', count: 45, checkIn: '2027-05-01', pickupDate: '2027-07-01' });
  const ex = (await boss.get('/api/v1/exports/orders?nursery=TEXP4')).body;
  const pages = [];
  for (let p = 1; p <= 3; p += 1) pages.push(...ids((await boss.get(`/api/v1/orders?nursery=TEXP4&page=${p}`)).body));
  assert.equal(ex.total, 45);
  assert.deepEqual(ids(ex), pages);
});

test('AC16、AC-104：5000 张（再加 1 张）导出在 5 秒内，全部返回', async () => {
  await hook(srv, 'POST', '/api/test/order-batches', {
    nursery: 'TEXP5', count: 5000, checkIn: '2027-05-01', pickupDate: '2027-07-01', customerName: '批量', customerPhone: '13800005000',
  });
  await legacy('TEXP5-X', 'TEXP5');
  const t0 = Date.now();
  const ex = await boss.get('/api/v1/exports/orders?nursery=TEXP5');
  const ms = Date.now() - t0;
  assert.equal(ex.body.total, 5001);
  assert.ok(ms < 5000, `用时 ${ms} ms`);
  assert.ok(!ex.text.includes('13800005000'));
});

test('AC-117：登记、补录、按电话查、详情、导出之后，日志中没有姓名与完整电话', async () => {
  const ROOT = new URL('..', import.meta.url).pathname;
  const run = spawnSync(process.execPath, [`${ROOT}scripts/orders.mjs`, 'create'], {
    input: JSON.stringify({ nursery: 'TEXP6', orderedOn: '2027-05-01', checkIn: '2027-05-01', pickupDate: '2027-06-01', pots: [{ diameterCm: 25, dailyPrice: 4 }], customerName: '日志甲', customerPhone: '13866660001' }),
    env: { ...process.env, PGOPTIONS: `-c search_path=${srv.db.schema}` }, encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  await legacy('TE-L1', 'TEXP6');
  await hook(srv, 'POST', '/api/test/customer-backfills', { csv: '单号,客户姓名,客户电话\nTE-L1,日志乙,13866660002\n' });
  await front.get('/api/v1/orders?phone=13866660001');
  await front.get('/api/v1/orders?phone=13866660002&nursery=TEXP6');
  await front.get('/api/v1/orders/TE-L1');
  await boss.get('/api/v1/exports/orders?phone=13866660002');
  await boss.get('/api/v1/orders?phone=1386666000X');
  const all = srv.logs.join('');
  assert.ok(srv.logs.some((l) => JSON.parse(l).route === '/api/v1/exports/orders'));
  for (const secret of ['日志甲', '日志乙', '13866660001', '13866660002', '1386666000X']) assert.ok(!all.includes(secret), secret);
});
