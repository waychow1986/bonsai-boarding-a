// 凭条页 /orders/{id}/receipt（007 计划 6.2；008 计划 6.2：FR-013～FR-018、FR-024、LF-007～LF-010）。
// 打开本页只读最近一次给出的凭条（生成的或重打的），不算再次生成或重打；“打印”只调 window.print()，不自动弹出；下载文件由服务端返回。

import { h, clear, enc, orderIdFromPath, takeFlash, setFlash } from './dom.mjs';
import { get, post, loginUrl } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { listHref } from './list-memory.mjs';
import { retiredText } from './pause-text.mjs';
import {
  receiptTree, receiptPageRule, receiptDenyText, generateFlash, reprintFlash, reprintMarkText, receiptInfoText,
  RECEIPT_TOOL_NOTE, RECEIPT_COPY_NOTE, DENIED_NOTE, NOT_GENERATED_TEXT, REPRINT_FAILED_TEXT,
} from './receipt-doc.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const detailHref = `/orders/${enc(id)}`;
const selfHref = `${detailHref}/receipt`;
const TITLE = `〔寄养〕盆栽交接凭条 · ${id}`;

/** 详情页生成（boarding.receiptFailed）或重打（boarding.reprintFailed）失败时留下的标记：只认本单号，读后即删（刷新不会再显示失败）。 */
function takeFailed(key) {
  try {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value === id;
  } catch {
    return false;
  }
}

const crumb = () => h('nav', { class: 'crumb', 'aria-label': '面包屑' },
  h('a', { href: listHref() }, '寄养单'), ' › ', h('a', { href: detailHref }, id), ' › 交接凭条');
const backLink = (cls = 'btn') => h('a', { class: cls, href: detailHref }, '返回寄养单详情');

function show(...children) {
  document.body.classList.remove('has-receipt');
  clear(main);
  main.append(crumb(), ...children);
}

/** 这张凭条的纸长：用 CSSOM 插入 @page 规则（页面 CSP 不允许内联样式）。 */
function setPageSize(receipt) {
  const link = document.getElementById('receipt-css');
  const apply = () => {
    const sheet = link.sheet;
    for (let i = sheet.cssRules.length - 1; i >= 0; i -= 1) {
      if (sheet.cssRules[i].type === CSSRule.PAGE_RULE && sheet.cssRules[i].style.size) sheet.deleteRule(i);
    }
    sheet.insertRule(receiptPageRule(receipt), sheet.cssRules.length);
  };
  if (link.sheet) apply();
  else link.addEventListener('load', apply, { once: true });
}

async function download(receipt, button, status) {
  button.disabled = true;
  status.setAttribute('role', 'status');
  status.className = 'muted small';
  status.textContent = '正在下载…';
  let res;
  try {
    res = await fetch(`/api/v1/orders/${enc(id)}/receipt/file`, { credentials: 'same-origin' });
  } catch {
    res = null;
  }
  button.disabled = false;
  if (res?.status === 401) {
    location.assign(loginUrl());
    return;
  }
  if (res?.ok) {
    const url = URL.createObjectURL(await res.blob());
    const a = h('a', { href: url, download: receipt.fileName, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    status.textContent = `已下载 ${receipt.fileName}。`;
    return;
  }
  let message = '网络连接出错，请稍后再试。';
  if (res) {
    try { message = (await res.json()).error.message; } catch { message = '系统出错了，请稍后再试。'; }
  }
  status.setAttribute('role', 'alert');
  status.className = 'small ferr-text';
  status.textContent = `没有下载：${message}`;
}

/** 刚重打的成功提示：首句“已重打凭条（第 N 次打印）。”加粗（照原型）；其他提示原样。 */
function flashParts(flash) {
  const head = /^已重打凭条（[^）]*）。/.exec(flash)?.[0];
  return head ? [h('b', {}, head), flash.slice(head.length)] : flash;
}

function showReceipt(receipt, flash) {
  const status = h('p', { class: 'muted small', id: 'receipt-download-status', role: 'status' });
  const dl = h('button', { type: 'button', class: 'btn', id: 'receipt-download', onclick: () => download(receipt, dl, status) }, `下载留底（${receipt.fileName}）`);
  clear(main);
  main.append(
    crumb(),
    h('div', { class: 'receipt-tools' },
      h('div', { class: 'page-head' }, h('h1', {}, `盆栽交接凭条 · ${receipt.orderId}`,
        receipt.reprintNo ? [' ', h('span', { class: 'tag rp' }, reprintMarkText(receipt.reprintNo))] : null)),
      h('div', { class: flash ? 'alert ok' : 'alert info', role: 'status' }, flash ? flashParts(flash) : receiptInfoText(receipt)),
      h('div', { class: 'card' },
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary', id: 'receipt-print', onclick: () => window.print() }, '打印'),
          dl,
          backLink()),
        h('p', { class: 'muted small', id: 'receipt-note' }, RECEIPT_TOOL_NOTE),
        h('p', { class: 'muted small', id: 'receipt-copy-note' }, RECEIPT_COPY_NOTE),
        status)),
    h('div', { class: 'paper' }, receiptTree(receipt, h)));
  setPageSize(receipt);
  document.body.classList.add('has-receipt');
}

function showDenied(error) {
  const denied = error.code === 'forbidden' ? { reason: 'finance' } : error;
  show(h('div', { class: 'card receipt-state' },
    h('h1', {}, '不能生成或重打凭条'),
    h('p', { id: 'receipt-reason' }, receiptDenyText(denied, { verb: 'both' })),
    h('p', { class: 'muted' }, DENIED_NOTE),
    h('p', {}, backLink())));
}

function showNotGenerated() {
  show(h('div', { class: 'card receipt-state' },
    h('h1', {}, '这张单还没有生成过凭条'),
    h('p', {}, NOT_GENERATED_TEXT),
    h('p', {}, backLink())));
}

function showRetired(error) {
  document.title = TITLE;
  pageError(main, '单号已停用', retiredText(id, error.movedOn, error.currentId));
  main.querySelector('.empty').append(' ', h('a', { class: 'btn primary', href: `/orders/${enc(error.currentId)}` }, `查看 ${error.currentId}`));
}

/** 生成或重打保存出错（007 FR-060；008 FR-024、LF-010）：没有凭条可打印或下载，只有“重试”。 */
const FAILED = {
  generate: { path: 'receipts', busy: '正在生成…', head: '凭条没有生成。', text: '保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。', flash: generateFlash },
  reprint: { path: 'receipt-reprints', busy: '正在重打…', head: '凭条没有重打。', text: REPRINT_FAILED_TEXT, flash: reprintFlash },
};

function showFailed(kind) {
  const f = FAILED[kind];
  const retry = h('button', {
    type: 'button', class: 'btn primary', id: 'receipt-retry',
    async onclick() {
      retry.disabled = true;
      retry.textContent = f.busy;
      const res = await post(`/api/v1/orders/${enc(id)}/${f.path}`, {});
      const err = res.data?.error;
      if (res.status === 201) {
        setFlash(f.flash(res.data.receipt, res.data.copyFileName));
        location.replace(selfHref);
        return;
      }
      if (err?.code === 'receipt_not_allowed' || (err?.code === 'forbidden' && err.reason === 'finance_read_only')) {
        showDenied(err);
        return;
      }
      if (['not_found', 'number_retired', 'receipt_not_generated'].includes(err?.code)) {
        load();
        return;
      }
      retry.disabled = false;
      retry.textContent = '重试';
    },
  }, '重试');
  show(
    h('div', { class: 'alert err', id: 'receipt-error', role: 'alert' }, h('b', {}, f.head), f.text),
    h('div', { class: 'actions' }, retry, backLink()));
}

async function load() {
  const res = await get(`/api/v1/orders/${enc(id)}/receipt`);
  const err = res.data?.error;
  if (res.ok) return showReceipt(res.data.receipt, takeFlash());
  if (err?.code === 'receipt_not_allowed') return showDenied(err);
  if (err?.code === 'receipt_not_generated') return showNotGenerated();
  if (res.status === 404 && err?.currentId) return showRetired(err);
  document.body.classList.remove('has-receipt');
  pageError(main, res.status === 404 ? '没有这张寄养单' : '加载失败',
    res.status === 404 ? `寄养单 ${id} 不存在，请检查单号。` : (err?.message ?? '系统出错了，请稍后再试。'));
  return undefined;
}

document.title = TITLE;
const reprintFailed = takeFailed('boarding.reprintFailed');
const generateFailed = takeFailed('boarding.receiptFailed');
loadTopbar().then(() => {
  if (reprintFailed) return showFailed('reprint');
  if (generateFailed) return showFailed('generate');
  return load();
});
