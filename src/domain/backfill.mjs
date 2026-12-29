// 一次性补录客户资料：读入、CSV 解析、表头、逐行判断与输出文字（004 计划 4.5；规格 FR-010～FR-014、ER-2～ER-4、S2、S4～S6、A9、R6、R7）。
// 查库的部分（单号是否存在、是否停用、是否已有资料）由 repo.applyCustomerBackfill 查出后交给 judgeRows，判断都在这里。
// 输出只有行号、单号与原因，不回显客户姓名和电话（FR-012、FR-060）。

import { customerNameProblem, customerPhoneProblem, normalizeCustomerName, normalizeCustomerPhone } from './customer.mjs';

export const HEADER = ['单号', '客户姓名', '客户电话'];

export const FATAL = {
  notUtf8: '补录文件不是 UTF-8 文字，没有写入任何单子。',
  quotes: '补录文件的引号没有配对，没有写入任何单子。',
  header: '补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。',
  notTestNursery: '只能补录测试苗圃中的单子，没有写入任何单子。',
};

export const dbFailure = (err) => `补录失败：${err?.constructor?.name ?? 'Error'}，没有写入任何单子。`;

export const REASONS = {
  columns: '这一行不是三列',
  duplicated: (lines) => `同一单号在表格中出现多次（第 ${lines.join('、')} 行），都不写入`,
  retired: (formerId, currentId) => `单号 ${formerId} 已转苗圃改为 ${currentId}，请按新单号补录`,
  notFound: '单号不存在',
  phone: '客户电话须为 11 位数字',
  name: '客户姓名为空或超过 50 个字',
  hasCustomer: '这张单已有客户资料，不覆盖',
};

/** 字节 → 文字：严格按 UTF-8 解码，去掉开头的 BOM。返回 { text } 或 { fatal }。 */
export function decodeBackfillBytes(bytes) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { fatal: FATAL.notUtf8 };
  }
  return { text: stripBom(text) };
}

const stripBom = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * RFC 4180：逗号分隔；双引号括起的字段中 "" 为一个双引号，可含逗号与换行；记录以 CRLF、LF 或 CR 分隔；
 * 文件末尾的换行不算一条记录。引号没有配对时返回 { error: 'quotes' }。
 */
export function parseCsv(text) {
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;
  let recordOpen = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      recordOpen = true;
    } else if (c === ',') {
      record.push(field);
      field = '';
      fieldStart = true;
      recordOpen = true;
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      fieldStart = true;
      recordOpen = false;
    } else {
      field += c;
      fieldStart = false;
      recordOpen = true;
    }
  }
  if (inQuotes) return { error: 'quotes' };
  if (recordOpen) {
    record.push(field);
    records.push(record);
  }
  return { records };
}

/**
 * 文字 → 待判断的数据行。返回 { fatal } 或 { rows }；
 * rows 每项 { line, id, name, phone, problem }，problem 为不查库就能定下的原因（列数、重复单号），其余为 null。
 */
export function planBackfill(text) {
  const parsed = parseCsv(stripBom(text));
  if (parsed.error) return { fatal: FATAL.quotes };
  const [head, ...rest] = parsed.records;
  if (!head || head.length !== 3 || head.some((v, i) => v.trim() !== HEADER[i])) return { fatal: FATAL.header };
  const rows = [];
  rest.forEach((fields, i) => {
    const line = i + 2;
    if (fields.every((v) => v.trim() === '')) return; // 空白行：不算数据行，但占行号（S2）
    const id = (fields[0] ?? '').trim();
    if (fields.length !== 3) {
      rows.push({ line, id, name: null, phone: null, problem: REASONS.columns });
      return;
    }
    rows.push({ line, id, name: fields[1], phone: fields[2], problem: null });
  });
  const linesById = new Map();
  for (const r of rows) {
    if (r.problem || r.id === '') continue;
    if (!linesById.has(r.id)) linesById.set(r.id, []);
    linesById.get(r.id).push(r.line);
  }
  for (const r of rows) {
    const lines = linesById.get(r.id);
    if (!r.problem && lines && lines.length > 1) r.problem = REASONS.duplicated(lines);
  }
  return { rows };
}

/** 需要查库的单号（还没有定下原因的行）。 */
export function idsToLookUp(rows) {
  return [...new Set(rows.filter((r) => !r.problem && r.id !== '').map((r) => r.id))];
}

/**
 * lookup：Map 单号 → { kind: 'current', hasCustomer } | { kind: 'retired', currentId }；不在其中的单号不存在。
 * 按计划 4.5 第 5 步的顺序给每行定下原因，返回 { writes: [{ id, name, phone }], problems: [{ line, id, reason }] }。
 */
export function judgeRows(rows, lookup) {
  const writes = [];
  const problems = [];
  for (const r of rows) {
    let reason = r.problem;
    if (!reason) {
      const hit = r.id === '' ? undefined : lookup.get(r.id);
      if (hit?.kind === 'retired') reason = REASONS.retired(r.id, hit.currentId);
      else if (!hit) reason = REASONS.notFound;
      else if (customerPhoneProblem(r.phone)) reason = REASONS.phone;
      else if (customerNameProblem(r.name)) reason = REASONS.name;
      else if (hit.hasCustomer) reason = REASONS.hasCustomer;
    }
    if (reason) problems.push({ line: r.line, id: r.id, reason });
    else writes.push({ id: r.id, name: normalizeCustomerName(r.name), phone: normalizeCustomerPhone(r.phone) });
  }
  return { writes, problems };
}

/** 输出文字与退出码（计划 4.5 第 7、8 步）。各行之间用全角空格。 */
export function formatResult(dataCount, written, problems) {
  const lines = [`共 ${dataCount} 行数据：已写入 ${written} 张单，未写入 ${problems.length} 行。`];
  if (problems.length) {
    lines.push('未写入的行：');
    for (const p of [...problems].sort((a, b) => a.line - b.line)) lines.push(`第 ${p.line} 行　${p.id === '' ? '（空）' : p.id}　${p.reason}`);
  }
  return { lines, exitCode: problems.length ? 1 : 0 };
}
