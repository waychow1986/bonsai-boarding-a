// 005 计划 4.10、8.2：.xlsx 的标题行、单元格样式与十进制文字数值（AC9、LF-010）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSheetWriter, crc32, STYLE_IDS } from '../src/web/js/xlsx.mjs';

function unzip(parts) {
  const buf = Buffer.concat(parts.map((p) => Buffer.from(p)));
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = buf.readUInt16LE(eocd + 10); n > 0; n -= 1) {
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString();
    const lnl = buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const body = buf.subarray(off + 30 + lnl, off + 30 + lnl + size);
    files[name] = { text: body.toString('utf8'), body, crc };
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return files;
}

test('不带新选项时 sheet1.xml 与改动前逐字相同（固定输入的哈希）', () => {
  const w = createSheetWriter(['单号', '客户姓名', '盆数'], { widths: [18, 12, 6] });
  w.addRow(['JY27QS0001', '张三 & <李>', 2]);
  w.addRow(['QS-1', null, 3.5]);
  w.addRow(['', '王', 0]);
  const sheet = unzip(w.toBlobParts('寄养单'))['xl/worksheets/sheet1.xml'];
  // 改动前（提交 c9d7425 的 xlsx.mjs）对同一输入写出的 sheet1.xml 的 SHA-256
  assert.equal(createHash('sha256').update(sheet.body).digest('hex'), 'a4be9f3889d392f889fe9d6df165d8ee286eb290a407258205ca3fea2aba5042');
});

test('带 preamble：表头在第 4 行、冻结 ySplit=4、topLeftCell=A5；十进制文字原样写入 <v>；样式编号', () => {
  const w = createSheetWriter(['A', 'B', 'C'], { preamble: [['对账单 · QS · 2027-06'], ['导出时间 2027-07-05 10:32 · 导出人 甲'], []] });
  w.addRow(['段'], { style: 'bold' });
  w.addRow(['JY27QS0001', { v: '22.225', num: true, style: 'amount' }, { v: '-0.025', num: true, style: 'amount' }]);
  w.addRow([{ v: '作废', style: 'boldRed' }, { v: '88.7', num: true, style: 'jiao' }, { v: '2', num: true, style: 'int' }]);
  w.addRow(['合计', { v: '1.5', num: true, style: 'amountBold' }], { style: 'bold' });
  w.addRow(['x', { v: 'abc', num: true }]);
  const files = unzip(w.toBlobParts('对账单'));
  const sheet = files['xl/worksheets/sheet1.xml'].text;
  assert.match(sheet, /<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"\/>/);
  assert.match(sheet, /<row r="1"><c r="A1" t="inlineStr"><is><t xml:space="preserve">对账单 · QS · 2027-06<\/t><\/is><\/c><\/row>/);
  assert.match(sheet, /<row r="3"><\/row>/);
  assert.match(sheet, /<row r="4"><c r="A4" s="1" t="inlineStr">/);
  assert.match(sheet, /<row r="5"><c r="A5" s="1" t="inlineStr"><is><t xml:space="preserve">段<\/t>/);
  assert.ok(sheet.includes('<c r="B6" s="3"><v>22.225</v></c>'));
  assert.ok(sheet.includes('<c r="C6" s="3"><v>-0.025</v></c>'));
  assert.ok(sheet.includes('<c r="A7" s="2" t="inlineStr">'));
  assert.ok(sheet.includes('<c r="B7" s="5"><v>88.7</v></c>'));
  assert.ok(sheet.includes('<c r="C7"><v>2</v></c>'));
  assert.ok(sheet.includes('<c r="A8" s="1" t="inlineStr">'));
  assert.ok(sheet.includes('<c r="B8" s="4"><v>1.5</v></c>'));
  assert.ok(sheet.includes('<c r="B9" t="inlineStr"><is><t xml:space="preserve">abc</t>'), '不是十进制文字时写文字');
  assert.equal(w.rowCount, 5);
  for (const f of Object.values(files)) assert.equal(f.crc, crc32(f.body), 'CRC 正确');
  assert.equal(STYLE_IDS.intBold, 7);
});

test('styles.xml：各部分先后、count 与实际条数一致、引用都存在、自定义 numFmtId 从 164 起、红色加粗', () => {
  const styles = unzip(createSheetWriter(['A']).toBlobParts('x'))['xl/styles.xml'].text;
  const order = [...styles.matchAll(/<(numFmts|fonts|fills|borders|cellStyleXfs|cellXfs|cellStyles) count="(\d+)">/g)];
  assert.deepEqual(order.map((m) => m[1]), ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles']);
  const inner = (name) => new RegExp(`<${name} count="\\d+">(.*?)</${name}>`).exec(styles)[1];
  const childCount = { numFmts: 'numFmt', fonts: 'font', fills: 'fill', borders: 'border', cellStyleXfs: 'xf', cellXfs: 'xf', cellStyles: 'cellStyle' };
  for (const m of order) {
    const n = (inner(m[1]).match(new RegExp(`<${childCount[m[1]]}[ >/]`, 'g')) ?? []).length;
    assert.equal(Number(m[2]), n, m[1]);
  }
  const fmtIds = [...inner('numFmts').matchAll(/numFmtId="(\d+)" formatCode="([^"]+)"/g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(fmtIds, [[164, '0.0'], [165, '0.00########']]);
  const fonts = (inner('fonts').match(/<font>/g) ?? []).length;
  const xfs = [...inner('cellXfs').matchAll(/<xf numFmtId="(\d+)" fontId="(\d+)" fillId="(\d+)" borderId="(\d+)"/g)];
  assert.equal(xfs.length, 8);
  for (const [, nf, font, fill, border] of xfs) {
    const id = Number(nf);
    assert.ok(id < 164 ? [0, 1].includes(id) : fmtIds.some(([x]) => x === id));
    assert.ok(Number(font) < fonts && Number(fill) < 2 && Number(border) < 1);
  }
  assert.deepEqual(xfs.map((m) => [Number(m[1]), Number(m[2])]), [[0, 0], [0, 1], [0, 2], [165, 0], [165, 1], [164, 0], [164, 1], [1, 1]]);
  assert.match(inner('fonts').split('</font>')[2], /<b\/>.*<color rgb="FFC00000"\/>/);
});
