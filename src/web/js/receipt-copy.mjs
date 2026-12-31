// 按记录下载重打留底 /orders/{id}/receipt-reprints/{n}（009 计划 5.5、6.2：FR-020、FR-021、LF-008、LF-009）。
// 详情页没有下载到时在这里显示原因（结果经 sessionStorage 的 boarding.copyFailed 交来）；直接打开时请求接口，成功就地下载。
// 只显示结果卡片，不显示凭条与寄养信息；不把地址中的任意文字写进提示或标题（计划 4.4）。

import { h, clear, enc } from './dom.mjs';
import { loginUrl } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { listHref } from './list-memory.mjs';
import { retiredText } from './pause-text.mjs';
import {
  receiptDenyText, parseReprintNo, COPY_PAGE_TITLE, copyDownloadedText, COPY_DENIED_NOTE, COPY_READ_FAILED_TEXT, COPY_NO_ORDER_TEXT,
} from './receipt-doc.mjs';

const main = document.getElementById('main');
const m = /^\/orders\/([^/]+)\/receipt-reprints\/([^/]+)\/?$/.exec(location.pathname);
let id = null;
let nText = null;
try {
  id = m ? decodeURIComponent(m[1]) : null;
  nText = m ? decodeURIComponent(m[2]) : null;
} catch {
  id = null;
}
const n = parseReprintNo(nText);
const detailHref = id === null ? '/orders' : `/orders/${enc(id)}`;
const fileUrl = id === null ? null : `/api/v1/orders/${enc(id)}/receipt-reprints/${enc(nText)}/file`;

document.title = id === null ? COPY_PAGE_TITLE : `${COPY_PAGE_TITLE} · ${id}${n === null ? '' : ` · 第 ${n} 次重打`}`;

/** 详情页留下的“没有下载到”的结果：只认本单号、本次，读后即删（刷新会重新请求）。 */
function takeFailed() {
  try {
    const raw = sessionStorage.getItem('boarding.copyFailed');
    sessionStorage.removeItem('boarding.copyFailed');
    const value = raw ? JSON.parse(raw) : null;
    return value && value.id === id && value.n === nText ? value : null;
  } catch {
    return null;
  }
}

const crumb = () => h('nav', { class: 'crumb', 'aria-label': '面包屑' },
  h('a', { href: listHref() }, '寄养单'), ' › ', id === null ? null : [h('a', { href: detailHref }, id), ' › '], '凭条留底');

function card(title, reason, ...more) {
  clear(main);
  main.append(crumb(), h('div', { class: 'card receipt-state', id: 'copy-result' },
    h('h1', {}, title),
    h('p', { id: 'copy-reason' }, reason),
    ...more,
    h('p', { class: 'actions' }, h('a', { class: 'btn', href: detailHref }, '返回寄养单详情'))));
}

/** Content-Disposition 中的 filename*（UTF-8），没有时取 filename。 */
function fileNameOf(res) {
  const cd = res.headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) {
    try { return decodeURIComponent(star[1]); } catch { /* 用下面的 */ }
  }
  return /filename="([^"]+)"/.exec(cd)?.[1] ?? 'receipt.html';
}

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function showDownloaded(blob, name) {
  card('已下载凭条留底', copyDownloadedText(name),
    h('p', {}, h('button', { type: 'button', class: 'btn primary', id: 'copy-again', onclick: () => save(blob, name) }, '再下载一次')));
}

/** 没有下载到：按接口结果显示原因（计划 6.2 表）。 */
function showFailure(status, error) {
  const code = error?.code;
  if (status === 404 && code === 'receipt_reprint_not_found') return card('没有这条重打记录', error.message);
  if (code === 'receipt_not_allowed') {
    return card('不能下载凭条', receiptDenyText(error, { verb: 'download' }), h('p', { class: 'muted' }, COPY_DENIED_NOTE));
  }
  if (status === 404 && code === 'receipt_copy_not_kept') return card('这次重打没有留底', error.message);
  if (status === 404 && code === 'not_found' && error.currentId) {
    card('单号已停用', retiredText(id, error.movedOn, error.currentId));
    main.querySelector('#copy-result .actions').prepend(h('a', { class: 'btn primary', href: `/orders/${enc(error.currentId)}` }, `查看 ${error.currentId}`), ' ');
    return undefined;
  }
  if (status === 404 && code === 'not_found') return card('没有这张寄养单', COPY_NO_ORDER_TEXT);
  return card('没有下载到凭条', COPY_READ_FAILED_TEXT);
}

async function load() {
  if (fileUrl === null) return showFailure(404, { code: 'not_found' });
  const failed = takeFailed();
  if (failed) return showFailure(failed.status, failed.error);
  let res = null;
  try {
    res = await fetch(fileUrl, { credentials: 'same-origin' });
  } catch {
    res = null;
  }
  if (res?.status === 401) {
    location.assign(loginUrl());
    return undefined;
  }
  if (res?.ok) {
    let blob;
    try { blob = await res.blob(); } catch { return showFailure(0, null); }
    const name = fileNameOf(res);
    save(blob, name);
    return showDownloaded(blob, name);
  }
  let error = null;
  if (res) {
    try { error = (await res.json()).error ?? null; } catch { error = null; }
  }
  return showFailure(res ? res.status : 0, error);
}

loadTopbar().then(load);
