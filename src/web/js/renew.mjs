// 办理续寄（FR-070～FR-075；LF-012）：原单结算预览 + 新单表单，确认后两件一起生效。

import { h, clear, enc, orderIdFromPath, setFlash } from './dom.mjs';
import { get, post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { liveBadge } from './progress.mjs';
import { settlementCards } from './settlement-view.mjs';
import { previewErrorMessages } from './messages.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const base = `/orders/${enc(id)}`;

function field(label, input, { hint, errorId } = {}) {
  const err = h('div', { class: 'ferr', id: errorId, role: 'alert' });
  return {
    err,
    node: h('div', { class: 'f' },
      h('label', { for: input.id, class: 'f-label' }, h('span', {}, label)), input, err,
      hint ? h('p', { class: 'muted small', id: `${input.id}-hint` }, hint) : null),
  };
}

async function render() {
  const res = await get(`/api/v1/orders/${enc(id)}`);
  if (!res.ok) {
    pageError(main, '没有这张寄养单', `寄养单 ${id} 不存在，请检查单号。`);
    return;
  }
  const { order, today, permissions } = res.data;
  document.title = `续寄 ${order.id} · 苗圃寄养`;
  const status = liveBadge(order.status, order.id);
  clear(main);
  main.append(
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', h('a', { href: base }, order.id), ' › 办理续寄'),
    h('div', { class: 'page-head' }, h('div', { class: 'big' },
      h('h1', {}, `办理续寄 · ${order.id} `, status.node),
      h('span', { class: 'muted' }, '客户电话说再寄放一段时间：原单在续寄当天结算并结束，盆栽不动，开一张新单从续寄当天起单独计费。'))),
  );
  if (!permissions.canRenew) {
    main.append(h('div', { class: 'alert warn', role: 'alert' }, '已结束的单子不能办理续寄。 ', h('a', { href: base }, '返回单子详情')));
    return;
  }

  const renewOn = h('input', { type: 'date', id: 'renew-on', name: 'renewOn', value: today, 'aria-describedby': 'renew-on-hint' });
  const newId = h('input', { type: 'text', id: 'new-order-id', name: 'newOrderId', autocomplete: 'off', placeholder: '如 JY27QS0042' });
  const newPickup = h('input', { type: 'date', id: 'new-pickup', name: 'newPickupDate' });
  const fRenew = field('续寄日', renewOn, { hint: '续寄日 = 原单出园日 = 新单进园日；不能早于原单进园日，不能晚于今天。', errorId: 'renew-on-error' });
  const fId = field('新寄养单号', newId, { hint: '按现有做法手工填写，不能与已有单号相同。', errorId: 'new-order-id-error' });
  const fPickup = field('新约定取回日', newPickup, { hint: '必须晚于续寄日。', errorId: 'new-pickup-error' });
  const fields = { renewOn: [renewOn, fRenew.err], newOrderId: [newId, fId.err], newPickupDate: [newPickup, fPickup.err] };
  const orderedOn = h('input', { type: 'text', id: 'new-ordered-on', readonly: true, value: `${today}（取续寄当天）` });
  const pots = order.pots.map((p) => `${p.diameterCm} 厘米 / ${p.dailyPrice} 元`).join('、');

  const previewCard = h('section', { class: 'card', 'aria-label': '原单结算预览' });
  const pageAlert = h('div', {});
  const confirm = h('button', { type: 'button', class: 'btn primary', disabled: true }, '确认续寄');
  let previewed = null;

  const clearErrors = () => {
    for (const [input, err] of Object.values(fields)) {
      input.classList.remove('bad');
      input.removeAttribute('aria-invalid');
      err.textContent = '';
    }
  };
  const showError = (name, text) => {
    const [input, err] = fields[name];
    input.classList.add('bad');
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', `${err.id} ${input.id}-hint`);
    err.textContent = err.textContent ? `${err.textContent} ${text}` : text;
  };

  async function recalc() {
    const value = renewOn.value;
    previewed = null;
    confirm.disabled = true;
    fRenew.err.textContent = '';
    renewOn.classList.remove('bad');
    orderedOn.value = value ? `${value}（取续寄当天）` : '（取续寄当天）';
    const r = await get(`/api/v1/orders/${enc(id)}/renewal-preview?renewOn=${enc(value)}`);
    clear(previewCard);
    if (!r.ok) {
      if (r.status === 409) {
        pageAlert.replaceChildren(h('div', { class: 'alert warn', role: 'alert' }, '这张单子已经结束，不能办理续寄。 ', h('a', { href: base }, '返回单子详情')));
        await status.refresh();
        return;
      }
      previewCard.append(h('h2', {}, `原单 ${order.id} 结算（预览）`), h('p', { class: 'muted' }, '续寄日不合要求，改好后会重新计算原单结算。'));
      showError('renewOn', previewErrorMessages('renewOn', r.data?.error, value).join(' '));
      return;
    }
    const s = r.data.settlement;
    previewed = value;
    confirm.disabled = false;
    const detail = h('div', { id: 'renew-detail', hidden: true }, settlementCards(s, { preview: true }));
    const toggle = h('button', {
      type: 'button', class: 'btn', 'aria-expanded': 'false', 'aria-controls': 'renew-detail',
      onclick() {
        const open = toggle.getAttribute('aria-expanded') === 'true';
        toggle.setAttribute('aria-expanded', String(!open));
        detail.hidden = open;
        toggle.textContent = open ? '展开原单结算明细' : '收起原单结算明细';
      },
    }, '展开原单结算明细');
    const fill = s.minimumFillDays ? `，保底补足 ${s.minimumFillDays} 个` : '';
    previewCard.append(
      h('h2', {}, `原单 ${order.id} 按 ${s.checkOut} 出园结算（预览）`),
      h('p', { class: 'summary-line' }, `${s.careDays} 个养护日${fill}，其中加价 ${s.surchargeDays} 天（之前的代管、待处置加价照算）；`,
        h('b', {}, `合计 ${s.total} 元`), '。确认后原单变为“已结束”，不能撤销。'),
      h('p', {}, toggle), detail);
  }

  confirm.addEventListener('click', async () => {
    if (previewed !== renewOn.value) {
      await recalc();
      return;
    }
    clearErrors();
    confirm.disabled = true;
    const r = await post(`/api/v1/orders/${enc(id)}/renewal`, { renewOn: renewOn.value, newOrderId: newId.value.trim(), newPickupDate: newPickup.value });
    if (r.ok) {
      setFlash(`新单 ${r.data.newOrder.id} 已建立，续自 ${order.id}；原单已按 ${renewOn.value} 结算并结束。`);
      location.assign(`/orders/${enc(r.data.newOrder.id)}`);
      return;
    }
    if (r.status === 409) {
      pageAlert.replaceChildren(h('div', { class: 'alert warn', role: 'alert' }, '这张单子已经结束，没有办理续寄，也没有生成新单。 ', h('a', { href: base }, '返回单子详情')));
      await status.refresh();
      return;
    }
    confirm.disabled = false;
    const errs = r.data?.error?.fields;
    if (errs?.length) {
      for (const f of errs) showError(f.name, f.message);
      fields[errs[0].name][0].focus();
    } else {
      pageAlert.replaceChildren(h('div', { class: 'alert err', role: 'alert' }, r.data?.error?.message ?? '系统出错了，请稍后再试。'));
    }
  });

  renewOn.addEventListener('change', recalc);
  main.append(
    pageAlert,
    previewCard,
    h('section', { class: 'card', 'aria-label': '新单' }, h('h2', {}, '新单'),
      h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); confirm.click(); } },
        h('div', { class: 'grid2' },
          h('div', {}, fRenew.node, fId.node, fPickup.node),
          h('div', {},
            h('label', { class: 'f' }, h('span', {}, '苗圃'), h('input', { type: 'text', readonly: true, value: order.nursery })),
            h('label', { class: 'f' }, h('span', {}, '下单日期'), orderedOn),
            h('label', { class: 'f' }, h('span', {}, '盆栽（沿用原单，不能修改）'),
              h('input', { type: 'text', readonly: true, class: 'wide-input', value: `${order.pots.length} 盆：${pots}` })))),
        h('p', { class: 'muted small' }, '新单状态、保底、代管和待处置天数都按新单单独判断，不继承原单的状态。'))),
    h('div', { class: 'actions end' }, h('a', { class: 'btn', href: base }, '取消'), confirm),
  );
  await recalc();
}

loadTopbar().then(render);
