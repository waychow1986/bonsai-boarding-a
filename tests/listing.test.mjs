import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseListQuery, parseExportQuery, sortOrders, paginate, checkPage } from '../src/domain/listing.mjs';

const q = (s) => new URLSearchParams(s);

test('缺省条件', () => {
  assert.deepEqual(parseListQuery(q(''), ['LS', 'QS']), { ok: true, value: { status: 'all', nursery: null, id: null, page: 1, phone: null, pageSize: 20, sort: 'checkin_desc' } });
  assert.deepEqual(parseListQuery(q('status=custody&nursery=LS&id=JY27LS0001&page=2'), ['LS']).value, { status: 'custody', nursery: 'LS', id: 'JY27LS0001', page: 2, phone: null, pageSize: 20, sort: 'checkin_desc' });
});

test('AC-112：每个参数的每种不合要求', () => {
  const reasons = (s) => parseListQuery(q(s), ['LS', 'QS']).params;
  assert.deepEqual(reasons('status=foo'), [{ name: 'status', reason: 'not_allowed' }]);
  assert.deepEqual(reasons('status='), [{ name: 'status', reason: 'empty' }]);
  assert.deepEqual(reasons('status=all&status=custody'), [{ name: 'status', reason: 'duplicated' }]);
  assert.deepEqual(reasons('nursery=XX'), [{ name: 'nursery', reason: 'not_found' }]);
  assert.deepEqual(reasons('nursery=ls'), [{ name: 'nursery', reason: 'not_found' }]);
  assert.deepEqual(reasons('id='), [{ name: 'id', reason: 'empty' }]);
  assert.deepEqual(reasons('page=abc'), [{ name: 'page', reason: 'not_integer' }]);
  assert.deepEqual(reasons('page=1.5'), [{ name: 'page', reason: 'not_integer' }]);
  assert.deepEqual(reasons('page=0'), [{ name: 'page', reason: 'out_of_range' }]);
  assert.deepEqual(reasons('page=-1'), [{ name: 'page', reason: 'not_integer' }]);
  assert.deepEqual(reasons('utm_source=x'), [{ name: 'utm_source', reason: 'unknown' }]);
  assert.deepEqual(reasons('status=foo&page=0'), [{ name: 'status', reason: 'not_allowed' }, { name: 'page', reason: 'out_of_range' }]);
});

test('错误说明不回显参数原值', () => {
  const r = parseListQuery(q('status=SECRETVALUE&nursery=ZZZQ&page=99999999999'), ['LS']);
  assert.equal(r.ok, false);
  assert.match(r.message, /^列表条件不合要求：/);
  assert.match(r.message, /状态/);
  assert.match(r.message, /苗圃/);
  assert.doesNotMatch(r.message, /SECRETVALUE|ZZZQ|99999999999/);
});

test('页码超过总页数', () => {
  assert.deepEqual(checkPage(3, 2), { name: 'page', reason: 'out_of_range' });
  assert.equal(checkPage(2, 2), null);
  assert.equal(checkPage(1, 1), null);
});

test('AC-109：排序 E、D、C、B、A、G、F', () => {
  const row = (id, code, pickupDate, checkOut = null) => ({ id, pickupDate, checkOut, status: { code } });
  const rows = [
    row('A', 'boarding', '2027-07-20'),
    row('F', 'closed', '2027-05-01', '2027-06-01'),
    row('B', 'awaiting_pickup', '2027-07-05'),
    row('G', 'closed', '2027-07-01', '2027-07-08'),
    row('D', 'custody', '2027-06-01'),
    row('C', 'awaiting_pickup', '2027-07-02'),
    row('E', 'pending_disposal', '2027-04-01'),
  ];
  assert.deepEqual(sortOrders(rows).map((r) => r.id), ['E', 'D', 'C', 'B', 'A', 'G', 'F']);
});

test('同一状态、同一约定取回日按单号升序', () => {
  const rows = [{ id: 'B', pickupDate: '2027-07-01', status: { code: 'boarding' } }, { id: 'A', pickupDate: '2027-07-01', status: { code: 'boarding' } }];
  assert.deepEqual(sortOrders(rows).map((r) => r.id), ['A', 'B']);
});

test('AC-110：27 条分两页', () => {
  const items = Array.from({ length: 27 }, (_, i) => i);
  const p1 = paginate(items, 1);
  assert.deepEqual({ ...p1, items: p1.items.length }, { page: 1, pageSize: 20, total: 27, totalPages: 2, from: 1, to: 20, items: 20 });
  const p2 = paginate(items, 2);
  assert.deepEqual([p2.from, p2.to, p2.items.length], [21, 27, 7]);
  const empty = paginate([], 1);
  assert.deepEqual([empty.totalPages, empty.from, empty.to, empty.total], [1, 0, 0, 0]);
});

test('AC-110：作废的排在已结束之后，作废之间按作废日期从近到远', () => {
  const rows = [
    { id: 'V1', pickupDate: '2027-02-19', status: { code: 'voided', voidedOn: '2027-01-20' } },
    { id: 'C1', pickupDate: '2027-03-10', checkOut: '2027-03-10', status: { code: 'closed' } },
    { id: 'V2', pickupDate: '2027-07-31', status: { code: 'voided', voidedOn: '2027-07-02' } },
    { id: 'B1', pickupDate: '2027-07-20', status: { code: 'boarding' } },
  ];
  assert.deepEqual(sortOrders(rows).map((r) => r.id), ['B1', 'C1', 'V2', 'V1']);
});

test('AC-114：status=voided 合法；其他取值 400 not_allowed', () => {
  assert.equal(parseListQuery(q('status=voided'), []).value.status, 'voided');
  assert.deepEqual(parseListQuery(q('status=void'), []).params, [{ name: 'status', reason: 'not_allowed' }]);
});

// ---------- 004：电话、每页条数、排序 ----------

test('004 AC5～AC8、AC10：新条件的取值', () => {
  const v = (s) => parseListQuery(q(s), ['LS']).value;
  assert.deepEqual(v('phone=13812345678').phone, { kind: 'full', value: '13812345678' });
  assert.deepEqual(v('phone=%205678%20').phone, { kind: 'last4', value: '5678' });
  assert.equal(v('pageSize=50').pageSize, 50);
  assert.equal(v('pageSize=100').pageSize, 100);
  assert.equal(v('sort=checkin_asc').sort, 'checkin_asc');
  assert.equal(v('sort=status').sort, 'status');
});

test('004 AC7、AC17：新条件的每种不合要求，几项同时不合要求时按顺序全部列出', () => {
  const reasons = (s) => parseListQuery(q(s), ['LS']).params;
  for (const bad of ['123', '13800', 'abcd', '%20%20']) assert.deepEqual(reasons(`phone=${bad}`), [{ name: 'phone', reason: 'invalid_phone' }]);
  for (const bad of ['30', '020', '20.0', 'abc']) assert.deepEqual(reasons(`pageSize=${bad}`), [{ name: 'pageSize', reason: 'not_allowed' }]);
  assert.deepEqual(reasons('pageSize='), [{ name: 'pageSize', reason: 'empty' }]);
  assert.deepEqual(reasons('sort=pickup'), [{ name: 'sort', reason: 'not_allowed' }]);
  assert.deepEqual(reasons('sort=status&sort=status'), [{ name: 'sort', reason: 'duplicated' }]);
  assert.deepEqual(reasons('page=0&sort=pickup&pageSize=30&phone=123&foo=1'), [
    { name: 'foo', reason: 'unknown' },
    { name: 'phone', reason: 'invalid_phone' }, { name: 'pageSize', reason: 'not_allowed' },
    { name: 'sort', reason: 'not_allowed' }, { name: 'page', reason: 'out_of_range' },
  ]);
  const r = parseListQuery(q('phone=123&pageSize=30&sort=pickup&page=0'), []);
  assert.equal(r.message, '列表条件不合要求：客户电话须为 11 位手机号或手机号后四位数字；每页条数不在允许的取值中；排序不在允许的取值中；页码超出范围。');
  assert.doesNotMatch(parseListQuery(q('phone=SECRET99'), []).message, /SECRET99/);
});

test('导出条件：不含 page、pageSize（为 unknown）', () => {
  assert.deepEqual(parseExportQuery(q('status=closed&phone=5678&sort=status'), []).value,
    { status: 'closed', nursery: null, id: null, phone: { kind: 'last4', value: '5678' }, sort: 'status' });
  assert.deepEqual(parseExportQuery(q('page=1&pageSize=20'), []).params, [{ name: 'page', reason: 'unknown' }, { name: 'pageSize', reason: 'unknown' }]);
});

test('AC10、AC-112：进园日排序，同日按单号升序', () => {
  const rows = [
    { id: 'JY27LS0003', checkIn: '2027-06-01' }, { id: 'X', checkIn: '2027-05-01' },
    { id: 'JY27LS0001', checkIn: '2027-06-01' }, { id: 'Y', checkIn: '2027-07-01' },
  ];
  assert.deepEqual(sortOrders(rows, 'checkin_desc').map((r) => r.id), ['Y', 'JY27LS0001', 'JY27LS0003', 'X']);
  assert.deepEqual(sortOrders(rows, 'checkin_asc').map((r) => r.id), ['X', 'JY27LS0001', 'JY27LS0003', 'Y']);
});

test('AC11：sort=status 与改动前的缺省排序相同', () => {
  const row = (id, code, pickupDate, checkOut = null) => ({ id, pickupDate, checkOut, checkIn: '2027-01-01', status: { code } });
  const rows = [row('A', 'boarding', '2027-07-20'), row('E', 'pending_disposal', '2027-04-01'), row('G', 'closed', '2027-07-01', '2027-07-08')];
  assert.deepEqual(sortOrders(rows, 'status').map((r) => r.id), sortOrders(rows).map((r) => r.id));
});

test('AC8：120 张每页 20 / 50 / 100', () => {
  const items = Array.from({ length: 120 }, (_, i) => i);
  for (const [size, pages, last] of [[20, 6, [101, 120]], [50, 3, [101, 120]], [100, 2, [101, 120]]]) {
    const p1 = paginate(items, 1, size);
    assert.deepEqual([p1.items.length, p1.totalPages, p1.from, p1.to], [size, pages, 1, size]);
    const pl = paginate(items, pages, size);
    assert.deepEqual([pl.from, pl.to], last);
  }
});
