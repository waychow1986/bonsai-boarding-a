// 登记参展暂停（FR-002～FR-004；LF-011；ER-1）。

import { h, setFlash } from './dom.mjs';
import { post } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { dateRange, yearOf } from './format.mjs';
import { pauseFieldText, pauseDenyText, MAX_PAUSES_PER_YEAR } from './pause-text.mjs';
import { orderId, orderBase, loadDetail, subHead, deniedCard, errorBox, spanDays } from './sub-page.mjs';

const main = document.getElementById('main');

async function render(me) {
  const data = await loadDetail(main);
  if (!data) return;
  const { order, permissions, today } = data;
  subHead(main, order, '登记参展暂停');
  if (!permissions.canPause) {
    main.append(deniedCard(pauseDenyText(permissions.pauseDeniedReason, order.status.label)));
    return;
  }
  const start = h('input', { type: 'date', id: 'pause-start', name: 'startsOn', 'aria-label': '开始日期' });
  const ret = h('input', { type: 'date', id: 'pause-return', name: 'returnsOn', 'aria-label': '回园日期' });
  const daysText = h('p', { 'aria-live': 'polite' });
  const yearText = h('dd', {});
  const errors = h('div', { id: 'pause-error', tabindex: '-1' });
  const active = order.pauses.filter((p) => p.state !== 'revoked');

  const update = () => {
    const n = spanDays(start.value, ret.value);
    daysText.replaceChildren(...(n === null ? ['填好开始日期与回园日期后显示共几天。'] : ['首尾都算，共 ', h('b', {}, String(n)), ` 天。这 ${n} 天都不计养护日。`]));
    const year = start.value ? yearOf(start.value) : yearOf(today);
    yearText.textContent = `${order.pauseCounts[String(year)] ?? 0} / ${MAX_PAUSES_PER_YEAR} 次（按开始日所在年份计）`;
    yearText.previousSibling.textContent = `${year} 年已登记`;
  };
  start.addEventListener('input', update);
  ret.addEventListener('input', update);

  const submit = h('button', { type: 'submit', class: 'btn primary' }, '登记');
  const form = h('form', {
    novalidate: true,
    async onsubmit(event) {
      event.preventDefault();
      submit.disabled = true;
      const r = await post(`/api/v1/orders/${encodeURIComponent(orderId)}/pauses`, { startsOn: start.value, returnsOn: ret.value });
      submit.disabled = false;
      for (const el of [start, ret]) { el.classList.remove('bad'); el.removeAttribute('aria-invalid'); }
      if (r.ok) {
        const p = r.data.pause;
        setFlash(`已登记参展暂停：${dateRange(p.startsOn, p.returnsOn)}，共 ${p.days} 天。`);
        location.assign(orderBase);
        return;
      }
      const fields = r.data?.error?.fields;
      if (fields?.length) {
        for (const f of fields) {
          const el = f.name === 'startsOn' ? start : ret;
          el.classList.add('bad');
          el.setAttribute('aria-invalid', 'true');
        }
        errorBox(errors, '不受理，没有保存：', fields.map((f) => pauseFieldText(f, { startsOn: start.value, returnsOn: ret.value })));
      } else {
        errorBox(errors, '不受理，没有保存：', [r.data?.error?.message ?? '系统出错了，请稍后再试。']);
      }
    },
  },
  h('div', { class: 'card narrow' },
    h('h2', {}, '暂停日期'),
    h('label', { class: 'f' }, h('span', {}, '开始日期（盆栽离园当天）'), start),
    h('label', { class: 'f' }, h('span', {}, '回园日期（盆栽回园当天）'), ret),
    daysText,
    h('dl', { class: 'kv' },
      h('dt', {}, '登记人'), h('dd', {}, `${me.account.name}（自动取当前账号）`),
      h('dt', {}, ''), yearText,
      h('dt', {}, '已登记的暂停'), h('dd', {}, active.length ? active.map((p) => dateRange(p.startsOn, p.returnsOn)).join('；') : '无')),
    h('p', { class: 'muted small' }, '规则：单次首尾共不超过 14 天；同一张单同一年最多 2 次；开始日不早于进园日，回园日不早于开始日；不能与已登记的暂停重叠。日期可以是过去或将来的日子。')),
  h('div', { class: 'actions' }, submit, h('a', { class: 'btn', href: orderBase }, '取消')));
  main.append(errors, form);
  update();
}

loadTopbar().then(render);
