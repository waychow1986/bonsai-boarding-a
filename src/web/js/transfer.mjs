// 转待处置确认页（FR-052～FR-056；LF-013）。

import { h, clear, enc, orderIdFromPath, setFlash } from './dom.mjs';
import { get, post } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { badge } from './progress.mjs';
import { conditionList } from './order-parts.mjs';
import { transferConfirmText } from './rules-text.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();
const base = `/orders/${enc(id)}`;

async function render(notice = null) {
  const res = await get(`/api/v1/orders/${enc(id)}`);
  if (!res.ok) {
    pageError(main, '没有这张寄养单', `寄养单 ${id} 不存在，请检查单号。`);
    return;
  }
  const { order, permissions } = res.data;
  clear(main);
  main.append(h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/orders' }, '寄养单'), ' › ', h('a', { href: base }, order.id), ' › 转为待处置'));
  const card = h('div', { class: 'card narrow' });
  main.append(card);

  if (permissions.transferDeniedReason === 'finance') {
    card.append(h('h1', {}, `${order.id} 不能转为待处置`),
      h('div', { class: 'alert warn', role: 'alert' }, '财务账号不能办理寄养单业务。'),
      h('div', { class: 'actions' }, h('a', { class: 'btn', href: base }, '返回单子详情')));
    return;
  }
  if (order.status.code !== 'custody') {
    card.append(h('h1', {}, `${order.id} 不能转为待处置`),
      ...(notice ? [h('div', { class: 'alert err', role: 'alert' }, notice)] : []),
      order.status.code === 'voided'
        ? h('p', {}, '当前状态 ', badge(order.status), '。单子已作废，不能转待处置。')
        : h('p', {}, '当前状态 ', badge(order.status), '。只有代管的单子可以转待处置。'),
      h('div', { class: 'actions' }, h('a', { class: 'btn', href: base }, '返回单子详情')));
    return;
  }
  if (!permissions.canTransfer) {
    card.append(h('h1', {}, `把 ${order.id} 转为待处置？`),
      h('div', { class: 'alert warn', role: 'alert' }, '只有主管可以转待处置。条件满足时请联系主管处理。'),
      h('div', { class: 'actions' }, h('a', { class: 'btn', href: base }, '返回单子详情')));
    return;
  }

  const t = order.transfer;
  const alertBox = h('div', {});
  const confirm = h('button', {
    type: 'button', class: 'btn warn',
    async onclick() {
      confirm.disabled = true;
      const r = await post(`/api/v1/orders/${enc(id)}/transfer`, {});
      if (r.ok) {
        const info = r.data.order.transferInfo;
        setFlash(`已转为待处置（${info.on}，主管 ${info.byName}）。`);
        location.assign(base);
        return;
      }
      if (r.data?.error?.code === 'transfer_conditions_unmet') {
        try {
          sessionStorage.setItem('boarding.transferBlocked', JSON.stringify({ id, items: r.data.error.transfer.items }));
        } catch { /* 忽略 */ }
        location.assign(base);
        return;
      }
      if (r.status === 409 || r.status === 404) {
        // 单子已在别处变了状态（如已出园）：按最新数据重画，页面上的状态与实际一致
        await render(r.data?.error?.message);
        return;
      }
      alertBox.replaceChildren(h('div', { class: 'alert err', role: 'alert' }, r.data?.error?.message ?? '系统出错了，请稍后再试。'));
    },
  }, '确认转为待处置');

  card.append(
    h('h1', {}, `把 ${order.id} 转为待处置？`),
    alertBox,
    h('p', { id: 'transfer-status' }, '当前状态 ', badge(order.status), `，${transferConfirmText(order.status.custodyDay, order.rules)}，`,
      t.allMet ? h('b', {}, '可转待处置') : h('b', {}, '转待处置条件未满足'), '。'),
    h('ul', {},
      h('li', {}, '转入后不能退回代管、待取或在养；'),
      h('li', {}, '从转入当天起，每个养护日按待处置加价（日单价 ×2，再乘大盆倍率）；'),
      h('li', {}, '系统会在确认时校验条件，条件不满足不会转，并告诉您还差什么。')),
    h('h2', {}, '当前条件'),
    conditionList(t.items),
    h('div', { class: 'actions top' }, h('a', { class: 'btn', href: base }, '取消'), confirm),
  );
}

loadTopbar().then(() => render());
