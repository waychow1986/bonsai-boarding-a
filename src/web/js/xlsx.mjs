// 写 .xlsx（纯函数，004 计划 4.7、D-2）：不压缩的 ZIP（方法 0，每项带 CRC-32）加 Office Open XML 电子表格的最少部件。
// 文本一律写成行内字符串（inlineStr），没有公式；数值写成数值单元格；null 的单元格不写（打开后为空格子）。
// addRow 当场把一行编码成 UTF-8 字节块并累加 sheet1.xml 的 CRC-32 与长度，toBlobParts 只补其余小部件与 ZIP 目录，
// 写完最后一批后不会再有一个处理全部行的长任务。

const enc = new TextEncoder();

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** 增量 CRC-32：crc 为上一次的结果（初始 0）。 */
export function crc32(bytes, crc = 0) {
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// XML 1.0 不允许的控制字符、U+FFFE/U+FFFF 与孤立代理项
const ILLEGAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export function xmlText(s) {
  return String(s).replace(ILLEGAL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function rowXml(r, cells, style) {
  let x = `<row r="${r}">`;
  cells.forEach((v, i) => {
    if (v === null || v === undefined || v === '') return;
    const ref = `${colName(i)}${r}`;
    const s = style ? ` s="${style}"` : '';
    if (typeof v === 'number' && Number.isFinite(v)) x += `<c r="${ref}"${s}><v>${v}</v></c>`;
    else x += `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>`;
  });
  return `${x}</row>`;
}

/**
 * header：表头文字数组；widths：可选的列宽（字符数）。
 * 返回 { addRow(cells), rowCount, toBlobParts(sheetName) }；rowCount 为数据行数（不含表头）。
 */
export function createSheetWriter(header, { widths = [] } = {}) {
  const chunks = [];
  let crc = 0;
  let size = 0;
  let rows = 0;
  const push = (text) => {
    const bytes = enc.encode(text);
    chunks.push(bytes);
    crc = crc32(bytes, crc);
    size += bytes.length;
  };
  const cols = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  push(`${XML_HEAD}<worksheet xmlns="${NS}" xmlns:r="${RNS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>`);
  push(rowXml(1, header, 1));
  return {
    addRow(cells) {
      rows += 1;
      push(rowXml(rows + 1, cells, 0));
    },
    get rowCount() { return rows; },
    toBlobParts(sheetName) {
      const tail = enc.encode('</sheetData></worksheet>');
      const sheet = { name: 'xl/worksheets/sheet1.xml', chunks: [...chunks, tail], crc: crc32(tail, crc), size: size + tail.length };
      const small = (name, text) => {
        const bytes = enc.encode(text);
        return { name, chunks: [bytes], crc: crc32(bytes), size: bytes.length };
      };
      const entries = [
        small('[Content_Types].xml', `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
        small('_rels/.rels', `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
        small('xl/workbook.xml', `${XML_HEAD}<workbook xmlns="${NS}" xmlns:r="${RNS}"><sheets><sheet name="${xmlText(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
        small('xl/_rels/workbook.xml.rels', `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RNS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RNS}/styles" Target="styles.xml"/></Relationships>`),
        small('xl/styles.xml', `${XML_HEAD}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
        sheet,
      ];
      return zipParts(entries);
    },
  };
}

// ---------- ZIP（存储，不压缩） ----------

const DOS_TIME = 0; // 00:00:00
const DOS_DATE = (2020 - 1980) << 9 | 1 << 5 | 1; // 2020-01-01（文件内时间与内容无关，固定写法）

function le(n, bytes) {
  const a = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) a[i] = (n >>> (8 * i)) & 0xff;
  return a;
}
function concat(arrays) {
  const out = new Uint8Array(arrays.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of arrays) { out.set(a, o); o += a.length; }
  return out;
}

function zipParts(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const common = [le(20, 2), le(0x0800, 2), le(0, 2), le(DOS_TIME, 2), le(DOS_DATE, 2), le(e.crc, 4), le(e.size, 4), le(e.size, 4), le(name.length, 2), le(0, 2)];
    const local = concat([le(0x04034b50, 4), ...common, name]);
    parts.push(local, ...e.chunks);
    central.push(concat([le(0x02014b50, 4), le(20, 2), ...common, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(offset, 4), name]));
    offset += local.length + e.size;
  }
  const dir = concat(central);
  const end = concat([le(0x06054b50, 4), le(0, 2), le(0, 2), le(entries.length, 2), le(entries.length, 2), le(dir.length, 4), le(offset, 4), le(0, 2)]);
  parts.push(dir, end);
  return parts;
}
