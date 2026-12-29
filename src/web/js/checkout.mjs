// 登记出园（FR-060～FR-063；LF-010）：先预览，确认后生效。
// 005（计划 6.4；FR-090～FR-101、LF-011）：可勾选同一客户、同一苗圃、尚未结算的其他单子一起结账。
// 只勾本单时，预览、按钮、确认后去结算明细都与原来相同（EX-1）；勾了两张及以上时逐张调用现有出园预览，确认时一次提交一起结账。

import { h, clear, enc, orderIdFromPath, setFlash, parts } from './dom.mjs';
import { get, post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { liveBadge, badge } from './progress.mjs';
import { settlementCards } from './settlement-view.mjs';
import { previewErrorMessages } from './messages.mjs';
import { CHECKOUT_BOUNDARY, shortVer } from './rules-text.mjs';
import { monthDay } from './format.mjs';
import {
  sumYuan, confirmText, previewTitle, GROUP_BOUNDARY, REJECTED_TEXT, NO_CUSTOMER_TEXT, ONLY_SELF_TEXT, FINANCE_DENIED,
  otherNurseryText, excludedText, fillAmount,
} from './group-text.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const base = `/orders/${enc(id)}`;

const CLOSED_TEXT = { order_voided: '这张单子已作废，不能一起结账。', order_closed: '这张单子已经结算，不能再一起结账。' };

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
    if (permissions.actionsDeniedReason === 'finance') {
      main.append(h('div', { class: 'alert warn', role: 'alert' }, FINANCE_DENIED, ' ', h('a', { href: base }, '返回单子详情')));
      return;
    }
    main.append(order.status.code === 'voided'
      ? h('div', { class: 'alert warn', role: 'alert' }, '这张单子已作废，不能登记出园。 ', h('a', { href: base }, '返回单子详情'))
      : h('div', { class: 'alert warn', role: 'alert' }, '这张单子已经结束，不能再登记出园。 ', h('a', { href: `${base}/settlement` }, '查看结算明细')));
    return;
  }

  const input = h('input', { type: 'date', id: 'checkout-date', name: 'checkOut', value: today, 'aria-describedby': 'checkout-help' });
  const err = h('div', { class: 'ferr', id: 'checkout-error', role: 'alert' });
  const pageAlert = h('div', {});
  const groupAlert = h('div', { id: 'group-alert', role: 'alert' });
  const groupCard = h('section', { class: 'card', id: 'group-card', role: 'region', 'aria-label': '和同一客户的其他单子一起结账' });
  const preview = h('div', {});
  const confirm = h('button', { type: 'button', class: 'btn primary', disabled: true }, '确认出园并结算');
  const checks = new Map(); // 可勾选的其他单：单号 → 勾选框（按表格顺序）
  let previewed = null;
  let previewedIds = null;
  let seq = 0;

  const selected = () => [order.id, ...[...checks].filter(([, box]) => box.checked).map(([x]) => x)];

  function resetInput() {
    err.textContent = '';
    input.classList.remove('bad');
    input.removeAttribute('aria-invalid');
  }

  async function loadCompanions(keep = new Set()) {
    const r = await get(`/api/v1/orders/${enc(id)}/checkout-companions`);
    clear(groupCard);
    checks.clear();
    groupCard.append(h('h2', {}, '和同一客户的其他单子一起结账'));
    if (!r.ok) {
      groupCard.append(h('p', { class: 'muted' }, r.data?.error?.message ?? '暂时取不到同一客户的单子。'));
      return;
    }
    const { customer, orders, excluded } = r.data;
    if (!customer) {
      groupCard.append(h('div', { class: 'alert info' }, NO_CUSTOMER_TEXT));
      return;
    }
    groupCard.append(h('p', {}, '客户 ', h('b', {}, customer.name), `　${customer.phone}。可以勾选这位客户在`, h('b', {}, `同一苗圃（${order.nursery}）`),
      '尚未结算的单子，用同一个出园日确认一次，一起结账；每张单仍按自己的进园日、盆栽、暂停分别计算、各自取整。'));
    const rows = orders.map((o) => {
      const box = h('input', {
        type: 'checkbox', 'aria-label': `一起结账 ${o.id}`, checked: o.self || keep.has(o.id), disabled: o.self || !o.selectable,
      });
      if (!o.self && o.selectable) {
        checks.set(o.id, box);
        box.addEventListener('change', () => { box.closest('tr').classList.toggle('sel-row', box.checked); recalc(); });
      }
      return h('tr', { class: o.self || box.checked ? 'sel-row' : (o.selectable ? null : 'dis-row') },
        h('td', {}, box),
        h('td', {}, h('span', { class: 'ono' }, o.id), o.self ? h('span', { class: 'tag ok' }, '本单') : null,
          o.activePause ? h('div', { class: 'small pause-note' }, `参展中 · ${monthDay(o.activePause.returnsOn)}回园`) : null,
          o.selectable ? null : h('div', { class: 'small' }, otherNurseryText(o.nursery))),
        h('td', {}, o.nursery), h('td', {}, o.checkIn), h('td', {}, o.pickupDate), h('td', {}, badge(o.status)),
        h('td', { class: 'num' }, o.potCount));
    });
    groupCard.append(h('div', { class: 'table-wrap' }, h('table', { class: 'pick-table', 'aria-label': '同一客户尚未结算的单子' },
      h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr-only' }, '勾选')), h('th', {}, '单号'), h('th', {}, '苗圃'), h('th', {}, '进园日'),
        h('th', {}, '约定取回日'), h('th', {}, '状态'), h('th', { class: 'num' }, '盆数'))),
      h('tbody', {}, rows))));
    if (!checks.size) groupCard.append(h('p', { class: 'muted' }, ONLY_SELF_TEXT));
    const ex = excludedText(excluded);
    if (ex) groupCard.append(h('p', { class: 'muted small' }, ex));
    groupCard.append(h('p', { class: 'muted small' }, '只列客户电话完全相同的单子；没有客户资料的单子不会出现在这里。一起结账不限张数。'));
  }

  async function singleRecalc(my) {
    const value = input.value;
    const q = value ? `?checkOut=${enc(value)}` : '?checkOut=';
    const r = await get(`/api/v1/orders/${enc(id)}/checkout-preview${q}`);
    if (my !== seq) return;
    clear(preview);
    if (r.ok) {
      previewed = value;
      previewedIds = [order.id];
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

  function problemText(r, value) {
    const e = r.data?.error;
    if (r.status === 409) return CLOSED_TEXT[e?.code] ?? e?.message;
    return previewErrorMessages('checkOut', e, value).join(' ');
  }

  async function multiRecalc(my, ids) {
    const value = input.value;
    const q = value ? `?checkOut=${enc(value)}` : '?checkOut=';
    const results = await Promise.all(ids.map((x) => get(`/api/v1/orders/${enc(x)}/checkout-preview${q}`)));
    if (my !== seq) return; // 勾选或出园日已经又变了，丢弃过时的结果
    clear(preview);
    const okOnes = results.filter((r) => r.ok).map((r) => r.data.settlement);
    const problems = ids.map((x, i) => (results[i].ok ? null : { id: x, text: problemText(results[i], value) })).filter(Boolean);
    const rules = okOnes[0]?.rules;
    const rows = ids.map((x, i) => {
      const r = results[i];
      if (!r.ok) return h('tr', { class: 'preview-err' }, h('td', {}, h('span', { class: 'ono' }, x)), h('td', { colspan: 6 }, problems.find((p) => p.id === x).text));
      const s = r.data.settlement;
      return [
        h('tr', {},
          h('td', {}, h('span', { class: 'ono' }, x)), h('td', { class: 'num' }, `${s.careDays} 天`), h('td', { class: 'num' }, `${s.surchargeDays} 天`),
          h('td', { class: 'num' }, `${s.pauseDays ?? 0} 天`), h('td', { class: 'num' }, s.minimumFillDays ? `${s.minimumFillDays} 天 · ${fillAmount(s)}` : '—'),
          h('td', { class: 'num' }, s.potsSum), h('td', { class: 'num amt' }, h('b', {}, s.total))),
        h('tr', {}, h('td', { colspan: 7 }, h('details', {}, h('summary', {}, `明细 ${x}`), ...settlementCards(s, { preview: true }).filter(Boolean)))),
      ];
    });
    const total = problems.length ? null : sumYuan(okOnes.map((s) => s.total));
    preview.append(h('section', { class: 'card', 'aria-label': '结算预览' },
      h('h2', {}, previewTitle(ids.length), ' ', rules ? parts([shortVer(rules)]) : null),
      h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '一起结账的结算预览' },
        h('thead', {}, h('tr', {}, ['单号', '养护日', '其中加价日', '参展暂停不计', '保底补足', '逐盆相加', '应收（取整到角）']
          .map((t, i) => h('th', { class: i ? 'num' : null }, t)))),
        h('tbody', {}, rows))),
      total ? h('div', { class: 'group-sum', id: 'group-sum' },
        h('span', {}, `一起结账 ${ids.length} 张，各单应收相加 `), h('span', { class: 'amt' }, `${total} 元`)) : null));
    if (problems.length) {
      groupAlert.replaceChildren(h('div', { class: 'alert err' }, h('b', {}, REJECTED_TEXT),
        h('ul', {}, problems.map((p) => h('li', {}, `${p.id}：${p.text}`))),
        h('div', { class: 'small' }, '可以换一个出园日，或取消勾选这张单。')));
      return;
    }
    previewed = value;
    previewedIds = ids;
    confirm.disabled = false;
  }

  async function recalc() {
    seq += 1;
    const my = seq;
    previewed = null;
    previewedIds = null;
    confirm.disabled = true;
    resetInput();
    groupAlert.replaceChildren();
    if (pageAlert.dataset.kind === 'in_pause') { pageAlert.replaceChildren(); delete pageAlert.dataset.kind; }
    const ids = selected();
    confirm.textContent = confirmText(ids.length);
    if (ids.length > 1) await multiRecalc(my, ids);
    else await singleRecalc(my);
  }

  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);

  confirm.addEventListener('click', async () => {
    const ids = selected();
    if (previewed !== input.value || !same(previewedIds, ids)) {
      await recalc();
      return;
    }
    confirm.disabled = true;
    if (ids.length > 1) {
      const r = await post('/api/v1/checkout-groups', { orderIds: ids, checkOut: previewed });
      if (r.ok) {
        location.assign(`/checkout-groups/${enc(r.data.group.id)}`);
        return;
      }
      const e = r.data?.error;
      if (e?.code === 'group_checkout_rejected') {
        const keep = new Set(ids);
        await loadCompanions(keep);
        await recalc();
        groupAlert.replaceChildren(h('div', { class: 'alert err' }, h('b', {}, REJECTED_TEXT),
          h('ul', {}, e.orders.map((o) => h('li', {}, `${o.id}：${o.message}`)))));
        confirm.disabled = true;
        return;
      }
      groupAlert.replaceChildren(h('div', { class: 'alert err' }, e?.fields ? h('ul', {}, e.fields.map((f) => h('li', {}, f.message))) : (e?.message ?? '系统出错了，请稍后再试。')));
      confirm.disabled = false;
      return;
    }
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
      h('p', { class: 'small boundary', id: 'group-boundary' }, GROUP_BOUNDARY),
      h('p', { class: 'muted small', id: 'checkout-help' },
        '出园日默认今天，不能早于进园日，不能晚于今天，也不能落在参展暂停的开始日之后、回园日之前。下面是按这个出园日算出的结算预览，点“确认出园并结算”后才生效，生效后单子变为“已结束”，不能撤销。')),
    groupCard,
    groupAlert,
    preview,
    h('div', { class: 'actions end' }, h('span', { class: 'muted small' }, '确认后结算原样保存，不能撤销或修改。'), h('a', { class: 'btn', href: base }, '取消'), confirm),
  );
  await loadCompanions();
  await recalc();
}

loadTopbar().then(render);
