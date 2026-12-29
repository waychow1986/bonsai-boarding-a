// 作废寄养单（主管；FR-041～FR-046；R5；LF-014；AC-21～AC-24）。

import { h, setFlash } from './dom.mjs';
import { post } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { voidDenyText } from './pause-text.mjs';
import { orderId, orderBase, loadDetail, subHead, deniedCard, errorBox } from './sub-page.mjs';

const main = document.getElementById('main');
const MAX = 200;

async function render(me) {
  const data = await loadDetail(main);
  if (!data) return;
  const { order, permissions, today } = data;
  subHead(main, order, '作废寄养单');
  if (!permissions.canVoid) {
    main.append(deniedCard(voidDenyText(permissions.voidDeniedReason, permissions.voidRenewedTo)));
    return;
  }
  const reason = h('textarea', { id: 'void-reason', name: 'reason', 'aria-label': '作废原因', 'aria-describedby': 'void-count', placeholder: '例如：盆数登记错误，已重新下单' });
  const count = h('div', { class: 'muted small char-count', id: 'void-count', 'aria-live': 'polite' });
  const errors = h('div', { id: 'void-error', tabindex: '-1' });
  const update = () => {
    const n = [...reason.value.trim()].length;
    count.textContent = `已输入 ${n} / ${MAX} 字`;
  };
  reason.addEventListener('input', update);
  const confirm = h('button', {
    type: 'button', class: 'btn warn',
    async onclick() {
      confirm.disabled = true;
      const r = await post(`/api/v1/orders/${encodeURIComponent(orderId)}/void`, { reason: reason.value });
      confirm.disabled = false;
      if (r.ok) {
        setFlash(`已作废 ${order.id}。作废不可恢复，单号不再使用。`);
        location.assign(orderBase);
        return;
      }
      const fields = r.data?.error?.fields;
      if (fields?.length) {
        reason.classList.add('bad');
        reason.setAttribute('aria-invalid', 'true');
        errorBox(errors, '没有作废：', fields.map((f) => f.message));
      } else {
        errorBox(errors, '没有作废：', [r.data?.error?.message ?? '系统出错了，请稍后再试。']);
      }
    },
  }, '确认作废');
  main.append(errors,
    h('div', { class: 'card narrow' },
      h('div', { class: 'alert warn' }, h('b', {}, '作废后不可恢复。'),
        `作废的单子不产生结算，不能再记通知、登记或修改暂停、出园、续寄、转待处置、转苗圃；单号 ${order.id} 不再使用。`),
      h('dl', { class: 'kv' },
        h('dt', {}, '苗圃'), h('dd', {}, order.nursery),
        h('dt', {}, '进园日'), h('dd', {}, order.checkIn),
        h('dt', {}, '盆数'), h('dd', {}, String(order.pots.length)),
        h('dt', {}, '操作的主管'), h('dd', {}, `${me.account.name}（自动取当前账号）`),
        h('dt', {}, '作废日期'), h('dd', {}, `${today}（今天）`)),
      h('div', { class: 'spacer' }),
      h('label', { class: 'f', for: 'void-reason' }, h('span', {}, `作废原因（必填，最多 ${MAX} 字）`)),
      reason, count),
    h('div', { class: 'actions' }, confirm, h('a', { class: 'btn', href: orderBase }, '取消')));
  update();
}

loadTopbar().then(render);
