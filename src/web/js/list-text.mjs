// 寄养单列表的文字与地址处理（纯函数，004 计划 6.1、6.3）：条件名、不合要求的原因、排序选项、条件摘要、电话命中范围、
// 直接请求导出时地址条件的拆分。不回显任何条件的原值（规格 FR-035）。

export const PARAM_NAMES = {
  status: '状态', nursery: '苗圃', id: '寄养单号', phone: '客户电话', pageSize: '每页条数', sort: '排序', page: '页码',
};

export const SORT_OPTIONS = [
  ['checkin_desc', '进园日：从新到旧'],
  ['checkin_asc', '进园日：从旧到新'],
  ['status', '按状态'],
];
export const DEFAULT_SORT = 'checkin_desc';
export const PAGE_SIZES = ['20', '50', '100'];
export const DEFAULT_PAGE_SIZE = '20';
export const PHONE_PROBLEM = '客户电话须为 11 位手机号或手机号后四位数字';

const STATUS_LABELS = {
  all: '全部', boarding: '在养', awaiting_pickup: '待取', custody: '代管', pending_disposal: '待处置', closed: '已结束', voided: '已作废',
};

const REASONS = {
  status: { not_allowed: '状态不是可选的取值' },
  nursery: { not_found: '没有这个苗圃' },
  phone: { invalid_phone: PHONE_PROBLEM },
  pageSize: { not_allowed: '每页条数只能是 20、50、100' },
  sort: { not_allowed: '排序只能是“进园日从新到旧”“进园日从旧到新”“按状态”' },
  page: { not_integer: '页码须为正整数' },
};

/** 一条不合要求的条件 → “{原因}（条件：{条件名}）”；不认识的条件只写“有不认识的条件 {参数名}”。 */
export function paramProblemText(param) {
  const label = PARAM_NAMES[param.name];
  if (!label) return `有不认识的条件 ${param.name}`;
  let reason;
  if (param.reason === 'empty') reason = `${label}为空`;
  else if (param.reason === 'duplicated') reason = `${label}重复出现`;
  else if (param.name === 'page' && param.reason === 'out_of_range') {
    reason = Number.isInteger(param.totalPages) ? `页码超出总页数（共 ${param.totalPages} 页）` : '页码须为正整数';
  } else reason = REASONS[param.name]?.[param.reason] ?? `${label}不合要求`;
  return `${reason}（条件：${label}）`;
}

/** 排序取值 → 显示文字。 */
export function sortLabel(sort) {
  return (SORT_OPTIONS.find(([k]) => k === sort) ?? SORT_OPTIONS[0])[1];
}

/** 条件摘要：“全部状态；全部苗圃；客户电话 5678；排序：进园日从新到旧”（FR-070，写法自定）。只含用户自己输入的条件。 */
export function conditionSummary(params) {
  const p = params instanceof URLSearchParams ? params : new URLSearchParams(params);
  const parts = [];
  const status = p.get('status');
  parts.push(status && status !== 'all' ? `状态：${STATUS_LABELS[status] ?? status}` : '全部状态');
  parts.push(p.get('nursery') ? `苗圃 ${p.get('nursery')}` : '全部苗圃');
  if (p.get('id')) parts.push(`寄养单号 ${p.get('id')}`);
  const phone = (p.get('phone') ?? '').trim();
  if (phone) parts.push(phone.length === 4 ? `客户电话后四位 ${phone}` : `客户电话 ${phone}`);
  parts.push(`排序：${sortLabel(p.get('sort') ?? DEFAULT_SORT).replace('：', '')}`);
  return parts.join('；');
}

/** 结果行中电话要标出的范围 [start, end)；不按电话查或没有电话时 null（FR-024）。 */
export function phoneMatchRange(query, phone) {
  if (!phone || !query) return null;
  const q = String(query).trim();
  if (/^[0-9]{11}$/.test(q)) return q === phone ? [0, phone.length] : null;
  if (/^[0-9]{4}$/.test(q)) return phone.endsWith(q) ? [phone.length - 4, phone.length] : null;
  return null;
}

/**
 * 直接请求导出的地址（004 计划 6.3、D-15）：page、pageSize 先在这里检查，合要求的去掉，不合要求的列入 problems；
 * 其余参数原样（同名出现几次就保留几次，取值不改）留在 forward 中，交给导出接口校验。
 */
export function splitExportAddress(search) {
  const all = new URLSearchParams(search);
  const forward = new URLSearchParams();
  const problems = [];
  for (const [k, v] of all) if (k !== 'page' && k !== 'pageSize') forward.append(k, v);
  const check = (name, ok, badReason) => {
    const values = all.getAll(name);
    if (!values.length) return;
    if (values.length > 1) problems.push({ name, reason: 'duplicated' });
    else if (values[0] === '') problems.push({ name, reason: 'empty' });
    else {
      const reason = ok(values[0]) ? null : badReason(values[0]);
      if (reason) problems.push({ name, reason });
    }
  };
  check('page', (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number.isSafeInteger(Number(v)), (v) => (/^\d+$/.test(v) ? 'out_of_range' : 'not_integer'));
  check('pageSize', (v) => PAGE_SIZES.includes(v), () => 'not_allowed');
  return { forward, problems };
}
