// 直接打开导出地址 /statements/export（005 计划 6.3；FR-074、FR-080、FR-081）：
// 地址上的查询串原样交给 GET /api/v1/statements；200 时就地写文件并下载，403、400 时不生成文件、不显示单子与金额。

import { h, clear, enc } from './dom.mjs';
import { get } from './api.mjs';
import { loadTopbar } from './topbar.mjs';
import { yearMonth } from './format.mjs';
import { paramProblemText, deniedText } from './statement-text.mjs';
import { downloadStatement } from './statement-export.mjs';

const main = document.getElementById('main');

async function render(me) {
  const res = await get(`/api/v1/statements${location.search}`);
  clear(main);
  const box = h('div', { class: 'card narrow export-page' });
  main.append(h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: '/statements' }, '对账单'), ' › 导出'), box);
  if (res.ok) {
    const s = res.data;
    const done = downloadStatement(s, me);
    const view = `/statements?nursery=${enc(s.nursery ?? '')}&month=${enc(s.month)}`;
    box.append(h('h1', {}, '导出对账单'),
      h('p', {}, `苗圃 ${s.nursery ?? '—'} · ${yearMonth(s.month)}`),
      h('div', { class: 'alert ok', role: 'status' }, done),
      h('div', { class: 'actions top' }, h('a', { class: 'btn', href: view }, '查看这张对账单')));
    return;
  }
  const err = res.data?.error;
  box.append(h('h1', {}, '不能导出'));
  if (res.status === 400 && err?.params) {
    box.append(h('div', { class: 'alert err', role: 'alert' }, h('b', {}, '对账单条件不合要求'), '，没有生成文件：',
      h('ul', {}, err.params.map((p) => h('li', {}, paramProblemText(p, err.options?.months))))));
    box.append(h('div', { class: 'actions top' }, h('a', { class: 'btn', href: '/statements' }, '回到对账单')));
    return;
  }
  const t = deniedText(err);
  box.append(h('div', { class: 'alert err', role: 'alert' }, `${t.text}没有生成文件。`));
  box.append(h('div', { class: 'actions top' }, err?.reason === 'other_nursery'
    ? h('a', { class: 'btn primary', href: `/statements?nursery=${enc(err.ownNursery)}` }, '查看本苗圃的对账单')
    : h('a', { class: 'btn', href: '/orders' }, '回到寄养单列表')));
}

loadTopbar('statements').then(render);
