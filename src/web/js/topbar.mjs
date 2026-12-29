// 顶栏（LF-002）：品牌、导航“寄养单”（财务、主管另有“对账单”，005 LF-001）、角色标签、“姓名（账号）”、退出。

import { h, clear } from './dom.mjs';
import { api, get } from './api.mjs';
import { forgetListSearch } from './list-memory.mjs';

const ROLE_CLASS = { supervisor: ' mgr', finance: ' fin' };

/** current：当前所在的导航项（'orders' 或 'statements'）。 */
export async function loadTopbar(current = 'orders') {
  const { data } = await get('/api/v1/me');
  const me = data;
  const bar = document.getElementById('topbar');
  const role = me.account.role;
  const link = (key, href, text) => h('a', { class: current === key ? 'on' : null, href, 'aria-current': current === key ? 'page' : null }, text);
  clear(bar);
  bar.append(
    h('span', { class: 'brand' }, h('a', { href: '/orders' }, '苗圃寄养')),
    h('nav', { 'aria-label': '主导航' }, link('orders', '/orders', '寄养单'),
      role === 'finance' || role === 'supervisor' ? [' ', link('statements', '/statements', '对账单')] : null),
    h('span', { class: 'user' },
      h('span', { class: `role${ROLE_CLASS[role] ?? ''}` }, me.account.roleLabel),
      h('span', { class: 'who' }, `${me.account.name}（${me.account.login}）`),
      h('button', {
        type: 'button',
        class: 'linkish',
        async onclick() {
          // 先让进行中的导出取消，再清除记住的列表条件（004 R3、A3）
          window.dispatchEvent(new Event('boarding:leaving'));
          forgetListSearch();
          await api('DELETE', '/api/v1/session');
          location.assign('/login');
        },
      }, '退出')),
  );
  return me;
}

/** 页面的整体错误（例如单号不存在）。 */
export function pageError(main, title, text) {
  clear(main);
  main.append(
    h('div', { class: 'crumb' }, h('a', { href: '/orders' }, '寄养单')),
    h('div', { class: 'card' }, h('div', { class: 'empty' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🪴'),
      h('h1', {}, title), h('p', {}, text), h('a', { class: 'btn', href: '/orders' }, '返回寄养单列表'))),
  );
}
