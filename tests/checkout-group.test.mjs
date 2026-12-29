// 005 计划 4.7、4.8：一起结账的请求体校验、逐张条件与标识（AC7、AC8、FR-090、FR-098、FR-099）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGroupBody, groupOrderProblems, formatGroupId } from '../src/domain/checkout-group.mjs';

test('parseGroupBody：每种 422', () => {
  const codes = (body) => parseGroupBody(body).fields?.map((f) => `${f.name}:${f.code}`) ?? [];
  assert.deepEqual(codes({ orderIds: 'x', checkOut: '2027-06-20' }), ['orderIds:invalid']);
  assert.deepEqual(codes({ checkOut: '2027-06-20' }), ['orderIds:invalid']);
  assert.deepEqual(codes({ orderIds: ['A', ''], checkOut: '2027-06-20' }), ['orderIds:invalid']);
  assert.deepEqual(codes({ orderIds: ['A', 3], checkOut: '2027-06-20' }), ['orderIds:invalid']);
  assert.deepEqual(codes({ orderIds: ['A'], checkOut: '2027-06-20' }), ['orderIds:too_few']);
  assert.deepEqual(codes({ orderIds: ['A', 'A'], checkOut: '2027-06-20' }), ['orderIds:duplicate']);
  assert.deepEqual(codes({ orderIds: ['A', 'B'], checkOut: '2027-02-30' }), ['checkOut:invalid_date']);
  assert.deepEqual(codes({ orderIds: ['A'], checkOut: 7 }), ['orderIds:too_few', 'checkOut:invalid_date']);
  const ok = parseGroupBody({ orderIds: ['A', 'B', 'C'], checkOut: '2027-06-20', extra: 1 });
  assert.deepEqual(ok, { value: { orderIds: ['A', 'B', 'C'], checkOut: '2027-06-20' } });
  assert.equal(parseGroupBody({ orderIds: ['A'] }).fields[0].message, '一起结账至少要有两张单；只结本单请用登记出园。');
});

const order = (id, extra = {}) => ({
  id, nursery: 'QS', checkIn: '2027-06-01', checkOut: null, voidedOn: null, pauses: [],
  customer: { name: '张三', phone: '13812341234' }, ...extra,
});
const entry = (id, o, retired = null) => ({ id, order: o, retired });
const ctx = { checkOut: '2027-06-20', today: '2027-06-20' };
const run = (entries) => groupOrderProblems(entries, ctx).map((p) => `${p.id}:${p.code}`);

test('groupOrderProblems：全部满足时没有问题', () => {
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B'))]), []);
});

test('groupOrderProblems：表中每一行', () => {
  assert.deepEqual(run([entry('A', order('A')), entry('X', null)]), ['X:not_found']);
  const retired = groupOrderProblems([entry('A', order('A')), entry('OLD', null, { currentId: 'NEW', movedOn: '2027-06-03' })], ctx);
  assert.equal(retired[0].code, 'number_retired');
  assert.deepEqual(retired[0].args, { currentId: 'NEW' });
  assert.equal(retired[0].message, '单号 OLD 已于 2027-06-03 转苗圃改为 NEW，请按新单号办理。');
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { voidedOn: '2027-06-05' }))]), ['B:order_voided']);
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { checkOut: '2027-06-10' }))]), ['B:order_closed']);
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { customer: null }))]), ['B:no_customer']);
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { customer: { name: '张三', phone: '13900000000' } }))]), ['B:phone_mismatch']);
  const nm = groupOrderProblems([entry('A', order('A')), entry('B', order('B', { nursery: 'LS' }))], ctx);
  assert.equal(nm[0].code, 'nursery_mismatch');
  assert.deepEqual(nm[0].args, { nursery: 'LS' });
  assert.equal(nm[0].message, '苗圃不同（LS），不能一起结。');
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { checkIn: '2027-06-25' }))]), ['B:before_check_in']);
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B'))].map((e) => e), ), []);
  const paused = groupOrderProblems([entry('A', order('A')), entry('B', order('B', { pauses: [{ startsOn: '2027-06-18', returnsOn: '2027-06-22' }] }))], ctx);
  assert.equal(paused[0].code, 'in_pause');
  assert.deepEqual(paused[0].args, { startsOn: '2027-06-18', returnsOn: '2027-06-22' });
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B'))]), []);
  const late = groupOrderProblems([entry('A', order('A')), entry('B', order('B'))], { checkOut: '2027-06-21', today: '2027-06-20' });
  assert.deepEqual(late.map((p) => p.code), ['after_today', 'after_today']);
  const bad = groupOrderProblems([entry('A', order('A')), entry('B', order('B'))], { checkOut: 'x', today: '2027-06-20' });
  assert.deepEqual(bad.map((p) => p.code), ['invalid_date', 'invalid_date']);
});

test('groupOrderProblems：每张只报第一个问题（作废先于电话、苗圃）', () => {
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { voidedOn: '2027-06-05', nursery: 'LS', customer: null }))]), ['B:order_voided']);
  assert.deepEqual(run([entry('A', order('A')), entry('B', order('B', { nursery: 'LS', customer: { name: 'x', phone: '13900000000' } }))]), ['B:phone_mismatch']);
});

test('groupOrderProblems：本单没有客户资料时本单报 no_customer，其他单不比电话', () => {
  const self = order('A', { customer: null });
  assert.deepEqual(run([entry('A', self), entry('B', order('B', { customer: { name: 'x', phone: '13900000000' } }))]), ['A:no_customer']);
  assert.deepEqual(run([entry('A', self), entry('B', order('B', { customer: null }))]), ['A:no_customer']);
  assert.deepEqual(run([entry('A', self), entry('B', order('B', { nursery: 'LS' }))]), ['A:no_customer', 'B:nursery_mismatch']);
});

test('groupOrderProblems：本单不存在或停用时其他单只判断 1～3 条与出园日', () => {
  const others = [
    entry('B', order('B', { customer: { name: 'x', phone: '13900000000' }, nursery: 'LS' })),
    entry('C', order('C', { customer: null })),
    entry('D', order('D', { checkIn: '2027-06-25' })),
    entry('E', order('E', { voidedOn: '2027-06-01' })),
  ];
  assert.deepEqual(run([entry('A', null), ...others]), ['A:not_found', 'D:before_check_in', 'E:order_voided']);
  assert.deepEqual(run([entry('A', null, { currentId: 'Z', movedOn: '2027-06-01' }), ...others]), ['A:number_retired', 'D:before_check_in', 'E:order_voided']);
});

test('groupOrderProblems：本单已作废但能读到时，其他单仍按它的电话与苗圃比较', () => {
  const self = order('A', { voidedOn: '2027-06-02' });
  assert.deepEqual(run([entry('A', self), entry('B', order('B', { customer: { name: 'x', phone: '13900000000' } }))]), ['A:order_voided', 'B:phone_mismatch']);
  assert.deepEqual(run([entry('A', order('A', { checkOut: '2027-06-10' })), entry('B', order('B', { nursery: 'LS' }))]), ['A:order_closed', 'B:nursery_mismatch']);
});

test('groupOrderProblems：消息里没有客户姓名与电话', () => {
  const all = groupOrderProblems([entry('A', order('A')), entry('B', order('B', { customer: { name: '李四', phone: '13900000000' } }))], ctx);
  for (const p of all) assert.ok(!/张三|李四|1381234|1390000/.test(p.message));
});

test('formatGroupId：两位序号，第 100 次起三位', () => {
  assert.equal(formatGroupId('2027-06-20', 'QS', 1), 'HJ270620QS01');
  assert.equal(formatGroupId('2027-06-20', 'TVQS', 12), 'HJ270620TVQS12');
  assert.equal(formatGroupId('2027-06-20', 'QS', 99), 'HJ270620QS99');
  assert.equal(formatGroupId('2027-06-20', 'QS', 100), 'HJ270620QS100');
  assert.equal(formatGroupId('2030-01-05', 'LS', 3), 'HJ300105LS03');
});
