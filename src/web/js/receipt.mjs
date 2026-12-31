// 凭条页 /orders/{id}/receipt（007 计划 6.2；FR-010～FR-014、FR-040、FR-042、FR-060、LF-003～LF-008）。
// 打开本页只读最近一次生成的凭条，不算再次生成；“打印”只调 window.print()，不自动弹出；下载文件由服务端返回。

import { h, clear, enc, orderIdFromPath, takeFlash, setFlash } from './dom.mjs';
import { get, post, loginUrl } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { listHref } from './list-memory.mjs';
import { retiredText } from './pause-text.mjs';
import { receiptTree, receiptPageRule, receiptDenyText, handoverText, RECEIPT_FINANCE_TEXT } from './receipt-doc.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const detailHref = `/orders/${enc(id)}`;
const selfHref = `${detailHref}/receipt`;
const TITLE = `〔寄养〕盆栽交接凭条 · ${id}`;

/** 详情页生成失败时留下的标记：只认本单号，读后即删（刷新不会再显示失败）。 */
function takeFailed() {
  try {
    const value = sessionStorage.getItem('boarding.receiptFailed');
    sessionStorage.removeItem('boarding.receiptFailed');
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

function showReceipt(receipt, flash) {
  const at = handoverText(receipt.generatedAt, receipt.timeZone);
  const status = h('p', { class: 'muted small', id: 'receipt-download-status', role: 'status' });
  const dl = h('button', { type: 'button', class: 'btn', id: 'receipt-download', onclick: () => download(receipt, dl, status) }, `下载留底（${receipt.fileName}）`);
  clear(main);
  main.append(
    crumb(),
    h('div', { class: 'receipt-tools' },
      h('div', { class: 'page-head' }, h('h1', {}, `盆栽交接凭条 · ${receipt.orderId}`)),
      flash
        ? h('div', { class: 'alert ok', role: 'status' }, flash)
        : h('div', { class: 'alert info', role: 'status' },
          `这是这张单最近一次生成的凭条（交接时点 ${at}）。刷新或重新打开本页不算再次生成；要补打新的凭条，请回详情页再点“生成凭条”。`),
      h('div', { class: 'card' },
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn primary', id: 'receipt-print', onclick: () => window.print() }, '打印'),
          dl,
          backLink()),
        h('p', { class: 'muted small', id: 'receipt-note' },
          '打印与下载都不算再次生成，不另记生成记录。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。'),
        status)),
    h('div', { class: 'paper' }, receiptTree(receipt, h)));
  setPageSize(receipt);
  document.body.classList.add('has-receipt');
}

function showDenied(error) {
  const text = error.code === 'forbidden' ? RECEIPT_FINANCE_TEXT : receiptDenyText(error);
  show(h('div', { class: 'card receipt-state' },
    h('h1', {}, '不能生成凭条'),
    h('p', { id: 'receipt-reason' }, text),
    h('p', { class: 'muted' }, '没有生成凭条，也没有生成下载文件，没有留下生成记录。'),
    h('p', {}, backLink())));
}

function showNotGenerated() {
  show(h('div', { class: 'card receipt-state' },
    h('h1', {}, '这张单还没有生成过凭条'),
    h('p', {}, '请在寄养单详情页点“生成凭条”。'),
    h('p', {}, backLink())));
}

function showRetired(error) {
  document.title = TITLE;
  pageError(main, '单号已停用', retiredText(id, error.movedOn, error.currentId));
  main.querySelector('.empty').append(' ', h('a', { class: 'btn primary', href: `/orders/${enc(error.currentId)}` }, `查看 ${error.currentId}`));
}

function showFailed() {
  const retry = h('button', {
    type: 'button', class: 'btn primary', id: 'receipt-retry',
    async onclick() {
      retry.disabled = true;
      retry.textContent = '正在生成…';
      const res = await post(`/api/v1/orders/${enc(id)}/receipts`, {});
      const err = res.data?.error;
      if (res.status === 201) {
        const r = res.data.receipt;
        setFlash(`已生成凭条，交接时点 ${handoverText(r.generatedAt, r.timeZone)}，已记入这张单的凭条生成记录。`);
        location.replace(selfHref);
        return;
      }
      if (err?.code === 'receipt_not_allowed' || (err?.code === 'forbidden' && err.reason === 'finance_read_only')) {
        showDenied(err);
        return;
      }
      if (err?.code === 'not_found' || err?.code === 'number_retired') {
        load();
        return;
      }
      retry.disabled = false;
      retry.textContent = '重试';
    },
  }, '重试');
  show(
    h('div', { class: 'alert err', id: 'receipt-error', role: 'alert' },
      h('b', {}, '凭条没有生成。'), '保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。'),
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
const failed = takeFailed();
loadTopbar().then(() => (failed ? showFailed() : load()));
