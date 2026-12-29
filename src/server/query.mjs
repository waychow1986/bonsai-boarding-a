// 查询参数的共同校验（计划 5.1；组织说明“查询参数不合要求时返回 400 并指明参数名，不静默忽略”）。
// 本服务所有接口一致：未列出的参数名拒绝（reason "unknown"），同一参数出现不止一次（"duplicated"），空值（"empty"）。

/**
 * @param {URLSearchParams} searchParams
 * @param {string[]} allowed 本接口认的参数名
 * @returns {{ values: Record<string,string>, params: {name:string, reason:string}[] }}
 */
export function readQuery(searchParams, allowed) {
  const values = {};
  const params = [];
  const seen = new Set();
  const reported = new Set();
  const report = (name, reason) => {
    if (reported.has(name)) return;
    reported.add(name);
    params.push({ name, reason });
  };
  for (const name of searchParams.keys()) {
    if (seen.has(name)) continue;
    seen.add(name);
    if (!allowed.includes(name)) {
      report(name, 'unknown');
      continue;
    }
    const all = searchParams.getAll(name);
    if (all.length > 1) report(name, 'duplicated');
    else if (all[0] === '') report(name, 'empty');
    else values[name] = all[0];
  }
  return { values, params };
}

export const REASON_TEXT = {
  unknown: '不认识',
  duplicated: '重复出现',
  empty: '为空',
  not_allowed: '不在允许的取值中',
  not_found: '不存在',
  not_integer: '不是正整数',
  out_of_range: '超出范围',
  invalid_date: '不是有效的日期',
  before_check_in: '早于进园日',
  after_today: '晚于今天',
  invalid_phone: '须为 11 位手机号或手机号后四位数字',
  invalid_month: '须为 YYYY-MM 格式的年月',
  before_first: '早于系统中最早有结算的月份',
  after_current: '晚于本月',
};
