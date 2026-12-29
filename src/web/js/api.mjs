// 调接口：未登录（401）时转到登录页（带 next），其余把状态码和 JSON 交给页面。

export function loginUrl() {
  const next = location.pathname + location.search;
  return `/login?reason=required&next=${encodeURIComponent(next)}`;
}

/** signal（004）：可选，用来取消请求；取消时返回 { status: 0, ok: false, aborted: true }。 */
export async function api(method, path, body, { signal } = {}) {
  const init = { method, credentials: 'same-origin', headers: {}, signal };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch (err) {
    if (err?.name === 'AbortError') return { status: 0, ok: false, aborted: true, data: null };
    return { status: 0, ok: false, data: { error: { code: 'network', message: '网络连接出错，请稍后再试。' } } };
  }
  if (res.status === 401 && path !== '/api/v1/session') {
    location.assign(loginUrl());
    return new Promise(() => {});
  }
  let text;
  try {
    text = await res.text();
  } catch (err) {
    if (err?.name === 'AbortError') return { status: 0, ok: false, aborted: true, data: null };
    return { status: 0, ok: false, data: { error: { code: 'network', message: '网络连接出错，请稍后再试。' } } };
  }
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: { code: 'bad_response', message: '系统出错了，请稍后再试。' } };
  }
  return { status: res.status, ok: res.ok, data };
}

export const get = (path, opts) => api('GET', path, undefined, opts);
export const post = (path, body = {}) => api('POST', path, body);
