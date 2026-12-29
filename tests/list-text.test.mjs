import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paramProblemText, phoneMatchRange, conditionSummary, splitExportAddress, sortLabel } from '../src/web/js/list-text.mjs';

test('FR-035：原因文字逐条', () => {
  const t = (name, reason, extra = {}) => paramProblemText({ name, reason, ...extra });
  assert.equal(t('status', 'not_allowed'), '状态不是可选的取值（条件：状态）');
  assert.equal(t('nursery', 'not_found'), '没有这个苗圃（条件：苗圃）');
  assert.equal(t('phone', 'invalid_phone'), '客户电话须为 11 位手机号或手机号后四位数字（条件：客户电话）');
  assert.equal(t('pageSize', 'not_allowed'), '每页条数只能是 20、50、100（条件：每页条数）');
  assert.equal(t('sort', 'not_allowed'), '排序只能是“进园日从新到旧”“进园日从旧到新”“按状态”（条件：排序）');
  assert.equal(t('page', 'not_integer'), '页码须为正整数（条件：页码）');
  assert.equal(t('page', 'out_of_range'), '页码须为正整数（条件：页码）');
  assert.equal(t('page', 'out_of_range', { totalPages: 3 }), '页码超出总页数（共 3 页）（条件：页码）');
  assert.equal(t('id', 'empty'), '寄养单号为空（条件：寄养单号）');
  assert.equal(t('sort', 'duplicated'), '排序重复出现（条件：排序）');
  assert.equal(t('foo', 'unknown'), '有不认识的条件 foo');
});

test('AC-114：电话命中范围', () => {
  assert.deepEqual(phoneMatchRange('13812345678', '13812345678'), [0, 11]);
  assert.deepEqual(phoneMatchRange(' 5678 ', '13812345678'), [7, 11]);
  assert.equal(phoneMatchRange(null, '13812345678'), null);
  assert.equal(phoneMatchRange('5678', null), null);
  assert.equal(phoneMatchRange('1234', '13812345678'), null);
});

test('条件摘要：不含姓名；电话按用户输入写', () => {
  assert.equal(conditionSummary(new URLSearchParams('')), '全部状态；全部苗圃；排序：进园日从新到旧');
  assert.equal(conditionSummary(new URLSearchParams('status=custody&nursery=LS&phone=5678&sort=status')), '状态：代管；苗圃 LS；客户电话后四位 5678；排序：按状态');
  assert.equal(sortLabel('checkin_asc'), '进园日：从旧到新');
});

test('D-15：直接请求导出时 page、pageSize 的检查与其余参数原样转发', () => {
  const ok = splitExportAddress('?nursery=TX01&pageSize=50&page=2');
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.forward.toString(), 'nursery=TX01');
  const keep = splitExportAddress('status=a&status=b&foo=1&id=&phone=%201234');
  assert.deepEqual(keep.problems, []);
  assert.deepEqual([...keep.forward], [['status', 'a'], ['status', 'b'], ['foo', '1'], ['id', ''], ['phone', ' 1234']]);
  const p = (s) => splitExportAddress(s).problems;
  for (const v of ['abc', '30', '020']) assert.deepEqual(p(`pageSize=${v}`), [{ name: 'pageSize', reason: 'not_allowed' }]);
  assert.deepEqual(p('pageSize='), [{ name: 'pageSize', reason: 'empty' }]);
  assert.deepEqual(p('pageSize=20&pageSize=20'), [{ name: 'pageSize', reason: 'duplicated' }]);
  assert.deepEqual(p('page=0'), [{ name: 'page', reason: 'out_of_range' }]);
  assert.deepEqual(p('page=x'), [{ name: 'page', reason: 'not_integer' }]);
  assert.deepEqual(p('page=0&page=0'), [{ name: 'page', reason: 'duplicated' }]);
  assert.deepEqual(p('page=-1&pageSize=7'), [{ name: 'page', reason: 'not_integer' }, { name: 'pageSize', reason: 'not_allowed' }]);
  assert.equal(paramProblemText(p('page=0')[0]), '页码须为正整数（条件：页码）');
});
