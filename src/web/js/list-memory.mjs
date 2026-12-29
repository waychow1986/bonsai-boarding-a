// 记住最近一次列表地址的查询串（sessionStorage，只在本标签页内有效），供详情页“寄养单”链接带回原条件（004 FR-037、D-4）。
// 退出与打开登录页时清除（A3：不跨登录记住）。

const KEY = 'boarding.listSearch';

export function rememberListSearch(search) {
  try { sessionStorage.setItem(KEY, search); } catch { /* 忽略 */ }
}

export function forgetListSearch() {
  try { sessionStorage.removeItem(KEY); } catch { /* 忽略 */ }
}

/** 返回 /orders 加记住的条件；查询串只经 URLSearchParams 重新组装，链接一定指向站内的 /orders。 */
export function listHref() {
  let search = '';
  try { search = sessionStorage.getItem(KEY) ?? ''; } catch { /* 忽略 */ }
  const s = new URLSearchParams(search).toString();
  return s ? `/orders?${s}` : '/orders';
}
