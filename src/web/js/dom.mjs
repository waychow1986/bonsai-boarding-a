// 极简的建元素工具：一律用 textContent，不拼 HTML。

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

/** 页面跳转后显示的一次性提示（存在 sessionStorage）。 */
export function setFlash(text) {
  try { sessionStorage.setItem('boarding.flash', text); } catch { /* 忽略 */ }
}

export function takeFlash() {
  try {
    const text = sessionStorage.getItem('boarding.flash');
    sessionStorage.removeItem('boarding.flash');
    return text;
  } catch {
    return null;
  }
}

export function flashBar(text) {
  return text ? h('div', { class: 'alert ok', role: 'status' }, text) : null;
}

/** 从 /orders/{id}/… 取单号。 */
export function orderIdFromPath() {
  const m = /^\/orders\/([^/]+)/.exec(location.pathname);
  return m ? decodeURIComponent(m[1]) : null;
}

export const enc = encodeURIComponent;

/** 渲染 rules-text.mjs 返回的片段：字符串、{ ver, text } 版本标签、{ b } 加粗（003 计划第 6 节）。 */
export function parts(list) {
  return list.map((p) => {
    if (typeof p === 'string') return p;
    if (p.ver) return h('span', { class: `ver v${p.ver}` }, p.text);
    return h('b', {}, p.b);
  });
}
