// 直接请求导出 /exports/orders（004 计划 6.3；规格 FR-041、FR-042、LF-011、D-15）。
// 地址上的 page、pageSize 先在页面检查：合要求的去掉，不合要求的逐条提示、不调导出接口、不下载；其余参数原样转给导出接口，
// 由接口校验（任何条件不合要求都不会被静默忽略）。主管就地导出并下载；前台显示“不能导出”。

import { h, clear } from './dom.mjs';
import { loadTopbar } from './topbar.mjs';

let roleLabel = '前台';
import { splitExportAddress, paramProblemText, conditionSummary } from './list-text.mjs';
import { createExporter } from './export-run.mjs';

const main = document.getElementById('main');
const original = new URLSearchParams(location.search).toString();
const backHref = original ? `/orders?${original}` : '/orders';

function backLink(cls = 'btn') {
  return h('a', { class: cls, href: backHref }, '回到寄养单列表');
}

function render() {
  clear(main);
  const title = h('h1', {}, '导出寄养单');
  const body = h('div', {});
  const status = h('div', { id: 'export-status', role: 'status', 'aria-live': 'polite' });
  const box = h('div', { class: 'card narrow export-page' }, title, body, status, h('div', { class: 'actions top' }, backLink()));
  main.append(box);

  const problemsAlert = (params, extra) => h('div', { class: 'alert err', role: 'alert' },
    h('b', {}, '列表条件不合要求'), '，没有导出：',
    h('ul', {}, params.map((p) => h('li', {}, paramProblemText(p)))),
    extra ? h('div', { class: 'small' }, extra) : null);

  const { forward, problems } = splitExportAddress(location.search);
  if (problems.length) {
    body.append(problemsAlert(problems, '改正以上条件后再导出；其余条件在导出时检查。'));
    return;
  }
  body.append(h('p', { class: 'muted' }, `条件：${conditionSummary(forward)}。导出的是这些条件查出的全部单子，不只是一页。`));
  const exporter = createExporter({
    statusEl: status,
    onInvalid(params) {
      clear(body);
      body.append(problemsAlert(params));
    },
    onForbidden() {
      title.textContent = '不能导出';
      clear(body);
      body.append(h('div', { class: 'alert err', role: 'alert' }, `只有主管可以导出寄养单。当前登录的是${roleLabel}账号，没有生成文件。`));
    },
  });
  exporter.run(forward, conditionSummary(forward));
}

loadTopbar().then((me) => { roleLabel = me?.account?.roleLabel ?? '前台'; render(); });
