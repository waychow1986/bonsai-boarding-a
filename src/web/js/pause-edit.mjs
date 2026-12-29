// 修改回园日（FR-005、FR-007、FR-008；R3、R4；AC-12、AC-103、AC-104）：只改回园日，不填原因。

import { h, setFlash } from './dom.mjs';
import { api } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { monthDay, dateRange } from './format.mjs';
import { pauseFieldText, pauseEditDenyText, FINANCE_DENIED_TEXT } from './pause-text.mjs';
import { orderId, orderBase, loadDetail, subHead, deniedCard, errorBox, spanDays } from './sub-page.mjs';

const main = document.getElementById('main');
const seq = Number(/\/pauses\/(\d+)\//.exec(location.pathname)?.[1]);

async function render(me) {
  const data = await loadDetail(main);
  if (!data) return;
  const { order } = data;
  const pause = order.pauses.find((p) => p.seq === seq);
  if (!pause) {
    pageError(main, '没有这次参展暂停', `寄养单 ${order.id} 没有这一次参展暂停。`);
    return;
  }
  subHead(main, order, '修改回园日');
  if (data.permissions.actionsDeniedReason === 'finance') {
    main.append(deniedCard(FINANCE_DENIED_TEXT));
    return;
  }
  if (pause.editDeniedReason) {
    main.append(deniedCard(`${dateRange(pause.startsOn, pause.returnsOn)}的暂停：${pauseEditDenyText(pause.editDeniedReason)}。`));
    return;
  }
  const ret = h('input', { type: 'date', id: 'pause-return', name: 'returnsOn', 'aria-label': '新的回园日期', value: pause.returnsOn });
  const daysText = h('p', { 'aria-live': 'polite' });
  const errors = h('div', { id: 'pause-error', tabindex: '-1' });
  const update = () => {
    const n = spanDays(pause.startsOn, ret.value);
    daysText.replaceChildren(...(n === null ? ['新的回园日期不能早于开始日期。'] : ['首尾都算，共 ', h('b', {}, String(n)), ' 天。']));
  };
  ret.addEventListener('input', update);
  const save = h('button', { type: 'submit', class: 'btn primary' }, '保存');
  const form = h('form', {
    novalidate: true,
    async onsubmit(event) {
      event.preventDefault();
      save.disabled = true;
      const r = await api('PATCH', `/api/v1/orders/${encodeURIComponent(orderId)}/pauses/${seq}`, { returnsOn: ret.value });
      save.disabled = false;
      ret.classList.remove('bad');
      if (r.ok) {
        const p = r.data.pause;
        setFlash(`已把 ${monthDay(p.startsOn)}起暂停的回园日改为 ${monthDay(p.returnsOn)}，共 ${p.days} 天。`);
        location.assign(orderBase);
        return;
      }
      const fields = r.data?.error?.fields;
      if (fields?.length) {
        ret.classList.add('bad');
        ret.setAttribute('aria-invalid', 'true');
        errorBox(errors, '不受理，回园日没有修改：', fields.map((f) => pauseFieldText(f, { returnsOn: ret.value })));
      } else {
        errorBox(errors, '不受理，回园日没有修改：', [r.data?.error?.message ?? '系统出错了，请稍后再试。']);
      }
    },
  },
  h('div', { class: 'card narrow' },
    h('dl', { class: 'kv' },
      h('dt', {}, '开始日'), h('dd', {}, `${pause.startsOn}（不能修改）`),
      h('dt', {}, '原回园日'), h('dd', {}, pause.returnsOn),
      h('dt', {}, '修改人'), h('dd', {}, `${me.account.name}（自动取当前账号）`)),
    h('div', { class: 'spacer' }),
    h('label', { class: 'f' }, h('span', {}, '新的回园日期'), ret),
    daysText,
    h('p', { class: 'muted small' }, '回园日可以提前（盆栽提前回园时补记，可以是今天以前）也可以推后；不能早于开始日，首尾共不超过 14 天，不能与另一次暂停重叠。回园日当天及以后不能再修改或撤销。')),
  h('div', { class: 'actions' }, save, h('a', { class: 'btn', href: orderBase }, '取消')));
  main.append(errors, form);
  update();
}

loadTopbar().then(render);
