// 顶栏（LF-002）：品牌、导航“寄养单”、角色标签、“姓名（账号）”、退出。

import { h, clear } from './dom.mjs';
import { api, get } from './api.mjs';
import { forgetListSearch } from './list-memory.mjs';

export async function loadTopbar() {
  const { data } = await get('/api/v1/me');
  const me = data;
  const bar = document.getElementById('topbar');
  clear(bar);
  bar.append(
    h('span', { class: 'brand' }, h('a', { href: '/orders' }, '苗圃寄养')),
    h('nav', { 'aria-label': '主导航' }, h('a', { class: 'on', href: '/orders', 'aria-current': 'page' }, '寄养单')),
    h('span', { class: 'user' },
      h('span', { class: `role${me.account.role === 'supervisor' ? ' mgr' : ''}` }, me.account.roleLabel),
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
