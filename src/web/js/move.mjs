// 转苗圃（FR-051～FR-058；R6～R9；LF-015；AC-27～AC-31、AC-108）。

import { h, setFlash, enc } from './dom.mjs';
import { post } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { yearOf } from './format.mjs';
import { moveDenyText, serialExhaustedText } from './pause-text.mjs';
import { orderId, orderBase, loadDetail, subHead, deniedCard, errorBox } from './sub-page.mjs';

const main = document.getElementById('main');

async function render(me) {
  const data = await loadDetail(main);
  if (!data) return;
  const { order, permissions } = data;
  subHead(main, order, '转苗圃');
  if (!permissions.canMove) {
    main.append(deniedCard(moveDenyText(permissions.moveDeniedReason, order.status.label)));
    return;
  }
  const select = h('select', { id: 'move-to', name: 'toNursery', 'aria-label': '转入苗圃' },
    h('option', { value: '' }, '请选择'), order.moveTargets.map((n) => h('option', { value: n }, n)));
  const errors = h('div', { id: 'move-error', tabindex: '-1' });
  const system = order.idSource === 'system';
  const yy = String(yearOf(order.orderedOn) % 100).padStart(2, '0');
  const pattern = h('span', { class: 'ono' }, `JY${yy}○○○○○○`);
  select.addEventListener('change', () => {
    pattern.textContent = `JY${yy}${select.value || '（转入苗圃）'}○○○○`;
    select.classList.remove('bad');
    confirm.disabled = false;
  });
  const confirm = h('button', {
    type: 'button', class: 'btn primary',
    async onclick() {
      confirm.disabled = true;
      const r = await post(`/api/v1/orders/${enc(orderId)}/move`, { toNursery: select.value });
      if (r.ok) {
        const o = r.data.order;
        setFlash(o.formerId
          ? `已转到苗圃 ${o.nursery}，单号改为 ${o.id}（系统给出），原单号 ${o.formerId} 已停用。`
          : `已转到苗圃 ${o.nursery}，单号不变。`);
        location.assign(`/orders/${enc(o.id)}`);
        return;
      }
      const err = r.data?.error;
      if (err?.code === 'serial_exhausted') {
        errorBox(errors, '没有转苗圃，单子不变：', [serialExhaustedText(err.serial, '转苗圃')]);
        return;
      }
      confirm.disabled = false;
      if (err?.fields?.length) {
        select.classList.add('bad');
        select.setAttribute('aria-invalid', 'true');
        errorBox(errors, '没有转苗圃：', err.fields.map((f) => f.message));
      } else {
        errorBox(errors, '没有转苗圃：', [err?.message ?? '系统出错了，请稍后再试。']);
      }
    },
  }, '确认转苗圃');
  main.append(errors,
    h('div', { class: 'card narrow' },
      h('dl', { class: 'kv' },
        h('dt', {}, '当前苗圃'), h('dd', {}, order.nursery),
        h('dt', {}, '当前单号'), h('dd', {}, h('span', { class: 'ono' }, order.id), ' ',
          system ? h('span', { class: 'tag ok' }, '系统给号') : h('span', { class: 'tag' }, '旧单号'))),
      h('div', { class: 'spacer' }),
      h('label', { class: 'f' }, h('span', {}, '转入苗圃'), select),
      h('p', { class: 'muted small hint-under' }, '只能选系统中已有的苗圃，不含当前苗圃。'),
      h('h3', {}, '单号'),
      system
        ? h('p', {}, `确认后在转入苗圃按正式编号给新单号：年份仍取这张单的下单日期（${yearOf(order.orderedOn)} 年），接着转入苗圃该年的流水编，形如 `, pattern,
          `。原单号 ${order.id} 停用、不再使用，单上记下原单号，按原单号仍能查到。`)
        : h('p', {}, `这张单是旧单号，转苗圃后单号不变（仍为 ${order.id}），只改苗圃。`),
      h('h3', {}, '转过去仍是同一张单'),
      h('p', { class: 'muted' }, `进园日、约定取回日、盆栽、取回通知、参展暂停与计费都延续，养护日从原进园日起连续计算。记下转入日期（今天）和操作人 ${me.account.name}；不填原因。`)),
    h('div', { class: 'actions' }, confirm, h('a', { class: 'btn', href: orderBase }, '取消')));
}

loadTopbar().then(render);
