// 登记出园（FR-060～FR-063；LF-010）：先预览，确认后生效。

import { h, clear, enc, orderIdFromPath, setFlash } from './dom.mjs';
import { get, post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { liveBadge } from './progress.mjs';
import { settlementCards } from './settlement-view.mjs';
import { previewErrorMessages } from './messages.mjs';
import { CHECKOUT_BOUNDARY } from './rules-text.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const base = `/orders/${enc(id)}`;

async function render() {
  const res = await get(`/api/v1/orders/${enc(id)}`);
  if (!res.ok) {
    pageError(main, '没有这张寄养单', `寄养单 ${id} 不存在，请检查单号。`);
    return;
  }
  const { order, today, permissions } = res.data;
  document.title = `登记出园 ${order.id} · 苗圃寄养`;
  const status = liveBadge(order.status, order.id);
  clear(main);
  main.append(
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', h('a', { href: base }, order.id), ' › 登记出园'),
    h('div', { class: 'page-head' }, h('div', { class: 'big' },
      h('h1', {}, `登记出园 · ${order.id} `, status.node),
      h('span', { class: 'muted' }, `进园 ${order.checkIn} · 约定取回 ${order.pickupDate} · ${order.pots.length} 盆，整单一次出园`))),
  );
  if (!permissions.canCheckout) {
    main.append(order.status.code === 'voided'
      ? h('div', { class: 'alert warn', role: 'alert' }, '这张单子已作废，不能登记出园。 ', h('a', { href: base }, '返回单子详情'))
      : h('div', { class: 'alert warn', role: 'alert' }, '这张单子已经结束，不能再登记出园。 ', h('a', { href: `${base}/settlement` }, '查看结算明细')));
    return;
  }

  const input = h('input', { type: 'date', id: 'checkout-date', name: 'checkOut', value: today, 'aria-describedby': 'checkout-help' });
  const err = h('div', { class: 'ferr', id: 'checkout-error', role: 'alert' });
  const pageAlert = h('div', {});
  const preview = h('div', {});
  const confirm = h('button', { type: 'button', class: 'btn primary', disabled: true }, '确认出园并结算');
  let previewed = null;

  async function recalc() {
    const value = input.value;
    previewed = null;
    confirm.disabled = true;
    err.textContent = '';
    input.classList.remove('bad');
    input.removeAttribute('aria-invalid');
    if (pageAlert.dataset.kind === 'in_pause') { pageAlert.replaceChildren(); delete pageAlert.dataset.kind; }
    const q = value ? `?checkOut=${enc(value)}` : '?checkOut=';
    const r = await get(`/api/v1/orders/${enc(id)}/checkout-preview${q}`);
    clear(preview);
    if (r.ok) {
      previewed = value;
      preview.append(...settlementCards(r.data.settlement, { preview: true }).filter(Boolean));
      confirm.disabled = false;
      return;
    }
    if (r.status === 409) {
      const text = r.data?.error?.code === 'order_voided' ? '这张单子已作废，不能登记出园。 ' : '这张单子已经结束，不能再登记出园。 ';
      pageAlert.replaceChildren(h('div', { class: 'alert warn', role: 'alert' }, text, h('a', { href: base }, '返回单子详情')));
      await status.refresh();
      return;
    }
    if (r.data?.error?.params?.some((p) => p.reason === 'in_pause')) {
      // 出园日落在参展暂停中：盆栽不在园（LF-016、ER-2）
      pageAlert.dataset.kind = 'in_pause';
      pageAlert.replaceChildren(h('div', { class: 'alert err', role: 'alert' }, h('b', {}, '不能按这个出园日登记出园。'), '盆栽不在园，不能出园。'));
    }
    input.classList.add('bad');
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', 'checkout-error checkout-help');
    err.textContent = previewErrorMessages('checkOut', r.data?.error, value).join(' ');
  }

  confirm.addEventListener('click', async () => {
    if (previewed !== input.value) {
      await recalc();
      return;
    }
    confirm.disabled = true;
    const r = await post(`/api/v1/orders/${enc(id)}/checkout`, { checkOut: previewed });
    if (r.ok) {
      setFlash(`已登记出园并结算（出园日 ${previewed}），单子已结束。`);
      location.assign(`${base}/settlement`);
      return;
    }
    if (r.status === 409) {
      pageAlert.replaceChildren(h('div', { class: 'alert warn', role: 'alert' }, '这张单子已经结束，没有再结算一次。 ', h('a', { href: `${base}/settlement` }, '查看结算明细')));
      clear(preview);
      await status.refresh();
      return;
    }
    confirm.disabled = false;
    if (r.data?.error?.fields) {
      input.classList.add('bad');
      err.textContent = r.data.error.fields.map((f) => f.message).join(' ');
    } else {
      pageAlert.replaceChildren(h('div', { class: 'alert err', role: 'alert' }, r.data?.error?.message ?? '系统出错了，请稍后再试。'));
    }
  });

  input.addEventListener('change', recalc);
  main.append(
    pageAlert,
    h('div', { class: 'card' },
      h('form', { class: 'inline-form', novalidate: true, onsubmit: (e) => { e.preventDefault(); recalc(); } },
        h('label', { for: 'checkout-date' }, '出园日 '), input, h('button', { class: 'btn', type: 'submit' }, '重新计算')),
      err,
      h('p', { class: 'small boundary', id: 'checkout-boundary' }, CHECKOUT_BOUNDARY),
      h('p', { class: 'muted small', id: 'checkout-help' },
        '出园日默认今天，不能早于进园日，不能晚于今天，也不能落在参展暂停的开始日之后、回园日之前。下面是按这个出园日算出的结算预览，点“确认出园并结算”后才生效，生效后单子变为“已结束”，不能撤销。')),
    preview,
    h('div', { class: 'actions end' }, h('a', { class: 'btn', href: base }, '取消'), confirm),
  );
  await recalc();
}

loadTopbar().then(render);
