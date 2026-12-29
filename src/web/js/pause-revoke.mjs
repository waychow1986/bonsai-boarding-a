// 撤销参展暂停的确认页（FR-006；R2、R4；AC-13、AC-104）：确认一次，不填原因。

import { h, setFlash } from './dom.mjs';
import { post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { dateRange, yearOf } from './format.mjs';
import { pauseEditDenyText, MAX_PAUSES_PER_YEAR, FINANCE_DENIED_TEXT } from './pause-text.mjs';
import { orderId, orderBase, loadDetail, subHead, deniedCard, errorBox } from './sub-page.mjs';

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
  subHead(main, order, '撤销参展暂停');
  if (data.permissions.actionsDeniedReason === 'finance') {
    main.append(deniedCard(FINANCE_DENIED_TEXT));
    return;
  }
  const range = dateRange(pause.startsOn, pause.returnsOn);
  if (pause.editDeniedReason) {
    main.append(deniedCard(`${range}的暂停：${pauseEditDenyText(pause.editDeniedReason)}。`));
    return;
  }
  const year = yearOf(pause.startsOn);
  const errors = h('div', { tabindex: '-1' });
  const confirm = h('button', {
    type: 'button', class: 'btn warn',
    async onclick() {
      confirm.disabled = true;
      const r = await post(`/api/v1/orders/${encodeURIComponent(orderId)}/pauses/${seq}/revoke`, {});
      if (r.ok) {
        const left = (order.pauseCounts[String(year)] ?? 1) - 1;
        setFlash(`已撤销 ${range}的参展暂停。${year} 年已登记 ${left} / ${MAX_PAUSES_PER_YEAR} 次，还能再登记 ${MAX_PAUSES_PER_YEAR - left} 次。`);
        location.assign(orderBase);
        return;
      }
      confirm.disabled = false;
      errorBox(errors, '没有撤销：', [r.data?.error?.message ?? '系统出错了，请稍后再试。']);
    },
  }, '确认撤销');
  main.append(errors,
    h('div', { class: 'card narrow' },
      h('h2', {}, `撤销 ${range}的参展暂停？`),
      h('dl', { class: 'kv' },
        h('dt', {}, '暂停日期'), h('dd', {}, `${pause.startsOn} 至 ${pause.returnsOn}，共 ${pause.days} 天`),
        h('dt', {}, '登记人'), h('dd', {}, pause.registeredByName),
        h('dt', {}, '撤销人'), h('dd', {}, `${me.account.name}（自动取当前账号）`)),
      h('ul', {},
        h('li', {}, `撤销后这次暂停不计入 ${year} 年的次数，也不再扣养护日；`),
        h('li', {}, '暂停记录仍保留在单子详情里，标“已撤销”；'),
        h('li', {}, '撤销不填原因，确认后不能恢复，如需要可以重新登记。'))),
    h('div', { class: 'actions' }, confirm, h('a', { class: 'btn', href: orderBase }, '取消')));
}

loadTopbar().then(render);
