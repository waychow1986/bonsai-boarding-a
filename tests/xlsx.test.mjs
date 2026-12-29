import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createSheetWriter, crc32 } from '../src/web/js/xlsx.mjs';

const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];

/** 读不压缩的 ZIP：按中央目录取各项，核对 CRC-32。 */
export function readZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    assert.equal(method, 0);
    assert.equal(buf.readUInt32LE(off), 0x04034b50);
    const lnl = buf.readUInt16LE(off + 26);
    const data = buf.subarray(off + 30 + lnl, off + 30 + lnl + size);
    assert.equal(zlib.crc32(data), crc, `CRC ${name}`);
    files[name] = data.toString('utf8');
    p += 46 + nameLen;
  }
  return files;
}

const bytesOf = (parts) => Buffer.concat(parts.map((u) => Buffer.from(u)));

test('crc32 与 zlib 一致，可增量计算', () => {
  const a = Buffer.from('寄养单 abc');
  const b = Buffer.from('xyz');
  assert.equal(crc32(Buffer.concat([a, b])), zlib.crc32(Buffer.concat([a, b])));
  assert.equal(crc32(b, crc32(a)), zlib.crc32(Buffer.concat([a, b])));
});

test('AC12、AC15、AC-102、LF-012：部件齐全、工作表名、七列表头、空格子、数值与文字', () => {
  const w = createSheetWriter(HEADER, { widths: [14, 10, 14, 8, 12, 12, 6] });
  w.addRow(['JY27LS0001', '王小明', '138****5678', 'LS', '2027-06-01', '2027-06-20', 2]);
  w.addRow(['JY27LS0002', null, null, 'LS', '2027-06-02', '2027-06-21', 1]);
  w.addRow(['JY27LS0003', 'A&B <C> "D"\u0001\uD800', '139****0000', 'QS', '2027-06-03', '2027-06-22', 3]);
  assert.equal(w.rowCount, 3);
  const files = readZip(bytesOf(w.toBlobParts('寄养单')));
  assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort());
  assert.match(files['xl/workbook.xml'], /<sheet name="寄养单" sheetId="1" r:id="rId1"\/>/);
  const sheet = files['xl/worksheets/sheet1.xml'];
  const row1 = sheet.match(/<row r="1">(.*?)<\/row>/)[1];
  assert.deepEqual([...row1.matchAll(/<t xml:space="preserve">(.*?)<\/t>/g)].map((m) => m[1]), HEADER);
  assert.doesNotMatch(sheet, /r="H\d+"/, '没有第 8 列');
  const row3 = sheet.match(/<row r="3">(.*?)<\/row>/)[1];
  assert.doesNotMatch(row3, /r="B3"|r="C3"/, '没有资料的两格不写');
  assert.match(row3, /<c r="G3"><v>1<\/v><\/c>/, '盆数为数值单元格');
  assert.match(row3, /<c r="E3" t="inlineStr"><is><t xml:space="preserve">2027-06-02<\/t>/, '日期为文字');
  assert.match(sheet, /A&amp;B &lt;C&gt; &quot;D&quot;<\/t>/, '转义并去掉控制字符与孤立代理项');
  assert.doesNotMatch(sheet, /<f>/);
  assert.match(sheet, /138\*\*\*\*5678/);
});

test('AC16：5000 行用时，每批 500 行与最后的 toBlobParts 各自都短', () => {
  const t0 = performance.now();
  const w = createSheetWriter(HEADER);
  let maxBatch = 0;
  for (let b = 0; b < 10; b += 1) {
    const s = performance.now();
    for (let i = 0; i < 500; i += 1) {
      const n = b * 500 + i;
      w.addRow([`TX-${String(n).padStart(5, '0')}`, '批量客户', '138****5000', 'TX', '2027-05-01', '2027-07-01', 1]);
    }
    maxBatch = Math.max(maxBatch, performance.now() - s);
  }
  const s = performance.now();
  const parts = w.toBlobParts('寄养单');
  const tail = performance.now() - s;
  const total = performance.now() - t0;
  const files = readZip(bytesOf(parts));
  assert.equal((files['xl/worksheets/sheet1.xml'].match(/<row /g) ?? []).length, 5001);
  assert.ok(total < 1000, `共 ${total} ms`);
  assert.ok(maxBatch < 50, `每批最长 ${maxBatch} ms`);
  assert.ok(tail < 50, `toBlobParts ${tail} ms`);
});
