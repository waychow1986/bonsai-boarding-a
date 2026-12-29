import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsv, planBackfill, judgeRows, formatResult, decodeBackfillBytes, idsToLookUp, FATAL,
} from '../src/domain/backfill.mjs';

test('CSV：引号、引号内逗号与换行、"" 转义', () => {
  assert.deepEqual(parseCsv('a,"b,c","d\ne","f""g"\n').records, [['a', 'b,c', 'd\ne', 'f"g']]);
});

test('CSV：CRLF / LF / CR 分隔，末尾换行不算一条记录', () => {
  assert.deepEqual(parseCsv('a,b\r\nc,d\ne,f\rg,h').records, [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h']]);
  assert.deepEqual(parseCsv('a\n').records, [['a']]);
  assert.deepEqual(parseCsv('a\n\n').records, [['a'], ['']]);
  assert.deepEqual(parseCsv('').records, []);
});

test('CSV：引号没有配对', () => {
  assert.deepEqual(parseCsv('a,"b\n'), { error: 'quotes' });
  assert.equal(planBackfill('单号,客户姓名,客户电话\nX,"王,13812345678\n').fatal, FATAL.quotes);
});

test('UTF-8：严格解码，去 BOM；GBK 字节整个文件不处理', () => {
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('单号,客户姓名,客户电话\n')]);
  assert.equal(decodeBackfillBytes(bom).text, '单号,客户姓名,客户电话\n');
  const gbk = Buffer.from([0xb5, 0xa5, 0xba, 0xc5]); // “单号”的 GBK 编码
  assert.deepEqual(decodeBackfillBytes(gbk), { fatal: FATAL.notUtf8 });
});

test('AC-106：表头不对时整个文件不处理', () => {
  assert.equal(planBackfill('单号,姓名,电话\nA,王,13812345678\n').fatal, FATAL.header);
  assert.equal(planBackfill('').fatal, FATAL.header);
  assert.equal(planBackfill('单号,客户姓名\n').fatal, FATAL.header);
  assert.ok(planBackfill(' 单号 , 客户姓名 ,客户电话\r\n').rows, '表头字段去首尾空白后比较');
  assert.ok(planBackfill('﻿单号,客户姓名,客户电话\n').rows, '带 BOM 的文字');
});

test('S2：空白行占行号、不算数据行；列数不对单列', () => {
  const { rows } = planBackfill('单号,客户姓名,客户电话\nA,王,13812345678\n\n , , \nB,李\nC,赵,13812345679,x\n');
  assert.deepEqual(rows.map((r) => [r.line, r.id, r.problem]), [
    [2, 'A', null], [5, 'B', '这一行不是三列'], [6, 'C', '这一行不是三列'],
  ]);
});

test('A9：同一单号出现多次，这些行都列出', () => {
  const { rows } = planBackfill('单号,客户姓名,客户电话\nA,王,13812345678\nB,李,13812345679\n A ,赵,13812345670\n');
  assert.equal(rows[0].problem, '同一单号在表格中出现多次（第 2、4 行），都不写入');
  assert.equal(rows[1].problem, null);
  assert.equal(rows[2].problem, '同一单号在表格中出现多次（第 2、4 行），都不写入');
  assert.deepEqual(idsToLookUp(rows), ['B']);
});

test('逐行判断顺序：停用 → 不存在 → 电话 → 姓名 → 已有资料', () => {
  const { rows } = planBackfill([
    '单号,客户姓名,客户电话',
    'OLD1,王,13812345678',
    'NONE,王,1381234567',
    'C1,王,1381234567',
    'C2,,13812345678',
    'C3,王,13812345678',
    'C4, 李四 , 13912345678 ',
    ',王,13812345678',
  ].join('\n'));
  const lookup = new Map([
    ['OLD1', { kind: 'retired', currentId: 'NEW1' }],
    ['C1', { kind: 'current', hasCustomer: false }],
    ['C2', { kind: 'current', hasCustomer: false }],
    ['C3', { kind: 'current', hasCustomer: true }],
    ['C4', { kind: 'current', hasCustomer: false }],
  ]);
  const { writes, problems } = judgeRows(rows, lookup);
  assert.deepEqual(writes, [{ id: 'C4', name: '李四', phone: '13912345678' }]);
  assert.deepEqual(problems.map((p) => [p.line, p.reason]), [
    [2, '单号 OLD1 已转苗圃改为 NEW1，请按新单号补录'],
    [3, '单号不存在'],
    [4, '客户电话须为 11 位数字'],
    [5, '客户姓名为空或超过 50 个字'],
    [6, '这张单已有客户资料，不覆盖'],
    [8, '单号不存在'],
  ]);
  const out = formatResult(rows.length, writes.length, problems);
  assert.equal(out.lines.at(-1), '第 8 行　（空）　单号不存在');
});

test('AC4 原型算例：10 行，第 6 行单号不存在，第 9 行电话 10 位', () => {
  const ids = ['JY27LS0001', 'JY27LS0002', 'JY27QS0003', 'JY27QS0004', 'JY27LS9999', 'JY27LS0005', 'JY27LS0006', 'JY26HQ0012', 'JY27LS0007', 'JY27LS0008'];
  const lines = ['单号,客户姓名,客户电话', ...ids.map((id, i) => `${id},客户${i},${id === 'JY26HQ0012' ? '1391234567' : `1381234${String(5670 + i)}`}`)];
  const { rows } = planBackfill(`${lines.join('\r\n')}\r\n`);
  const lookup = new Map(ids.filter((id) => id !== 'JY27LS9999').map((id) => [id, { kind: 'current', hasCustomer: false }]));
  const { writes, problems } = judgeRows(rows, lookup);
  const out = formatResult(rows.length, writes.length, problems);
  assert.deepEqual(out.lines, [
    '共 10 行数据：已写入 8 张单，未写入 2 行。',
    '未写入的行：',
    '第 6 行　JY27LS9999　单号不存在',
    '第 9 行　JY26HQ0012　客户电话须为 11 位数字',
  ]);
  assert.equal(out.exitCode, 1);
  assert.doesNotMatch(out.lines.join('\n'), /客户\d|138|139/, '不回显姓名与电话');
});

test('全部写入时只有一行、退出码 0', () => {
  assert.deepEqual(formatResult(2, 2, []), { lines: ['共 2 行数据：已写入 2 张单，未写入 0 行。'], exitCode: 0 });
});
