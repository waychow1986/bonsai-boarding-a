// 导出一次（004 计划 6.2；规格 FR-043、FR-047～FR-050、ER-6、ER-7、R3）：
// 带着点“导出 Excel”那一刻的条件快照取导出数据（服务端已脱敏），分批写 .xlsx（每 500 行让出一次主线程并更新进度），写完后下载。
// 页面收到 pagehide（打开单子详情、关闭、刷新）或 boarding:leaving（顶栏“退出”）时取消：中止请求、丢弃已写的内容、不下载。

import { h, clear } from './dom.mjs';
import { get } from './api.mjs';
import { createSheetWriter } from './xlsx.mjs';

const HEADER = ['单号', '客户姓名', '客户电话', '苗圃', '进园日', '约定取回日', '盆数'];
const WIDTHS = [18, 12, 14, 8, 12, 12, 6];
const BATCH = 500;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const yieldToBrowser = () => new Promise((resolve) => { setTimeout(resolve, 0); });
const stripStop = (text) => String(text).replace(/[。.]$/, '');

function validShape(d) {
  return d && typeof d.fileName === 'string' && typeof d.sheetName === 'string' && Array.isArray(d.items)
    && Number.isInteger(d.total) && d.total === d.items.length;
}

/**
 * statusEl：导出状态块（role=status）；onBusy(busy)：按钮随之切换；
 * onInvalid(params)、onForbidden()：可选，给直接请求导出的页面自己画（不给时写成“导出没有完成”）。
 */
export function createExporter({ statusEl, onBusy = () => {}, onInvalid = null, onForbidden = null }) {
  let job = null;

  const setBusy = (busy) => onBusy(busy);
  const show = (cls, ...children) => {
    clear(statusEl);
    if (children.length) statusEl.append(h('div', { class: `export-box ${cls}`.trim() }, children));
  };

  function cancel() {
    if (!job) return;
    job.ctrl.abort();
    job = null;
    show('');
    setBusy(false);
  }
  window.addEventListener('pagehide', cancel);
  window.addEventListener('boarding:leaving', cancel);

  function fail(reason) {
    show('err', h('b', {}, '导出没有完成'), `：${stripStop(reason)}。没有下载文件，可以再导出一次。`);
  }

  async function run(query, summary) {
    if (job) return;
    const me = { ctrl: new AbortController() };
    job = me;
    const alive = () => job === me && !me.ctrl.signal.aborted;
    setBusy(true);
    try {
      show('', h('b', {}, '正在查询要导出的寄养单…'));
      const qs = query.toString();
      const res = await get(`/api/v1/exports/orders${qs ? `?${qs}` : ''}`, { signal: me.ctrl.signal });
      if (!alive()) return;
      if (res.status === 403) {
        if (onForbidden) { show(''); onForbidden(); } else fail('只有主管可以导出寄养单');
        return;
      }
      if (res.status === 400 && res.data?.error?.code === 'invalid_query') {
        if (onInvalid) { show(''); onInvalid(res.data.error.params ?? []); } else fail('列表条件不合要求');
        return;
      }
      if (!res.ok) { fail(res.status === 0 ? '网络连接出错' : '系统出错了'); return; }
      const data = res.data;
      if (!validShape(data)) { fail('返回的数据不完整'); return; }
      if (data.total === 0) {
        show('none', h('b', {}, '没有可导出的单子'), `：按当前条件（${summary}）查出 0 张寄养单，没有生成文件。`);
        return;
      }
      const n = data.total;
      const bar = h('progress', { max: n, value: 0, 'aria-label': '导出进度' });
      const count = h('span', {}, `已写入 0 / ${n} 行。`);
      show('', h('b', {}, `正在导出 ${n} 张寄养单`), h('div', {}, bar),
        h('div', { class: 'small' }, count,
          `导出的是点“导出 Excel”那一刻的条件（${summary}）查出的全部单子；在列表里滚动、翻页、换条件不影响这次导出；`
          + '离开寄养单列表（打开单子详情、退出）会取消这次导出。'));
      let parts;
      try {
        const writer = createSheetWriter(HEADER, { widths: WIDTHS });
        for (let i = 0; i < n; i += BATCH) {
          for (const r of data.items.slice(i, i + BATCH)) {
            writer.addRow([r.id, r.customerName, r.customerPhoneMasked, r.nursery, r.checkIn, r.pickupDate, r.potCount]);
          }
          bar.value = writer.rowCount;
          count.textContent = `已写入 ${writer.rowCount} / ${n} 行。`;
          await yieldToBrowser();
          if (!alive()) return;
        }
        parts = writer.toBlobParts(data.sheetName);
      } catch {
        fail('生成文件时出错');
        return;
      }
      if (!alive()) return;
      download(new Blob(parts, { type: XLSX_TYPE }), data.fileName);
      show('done', h('div', {}, h('b', {}, `导出完成：${data.fileName}，共 ${n} 行数据`)),
        h('div', { class: 'small' }, `文件已开始下载。条件：${summary}。文件中的客户电话已脱敏（如 138****5678），页面上的显示不受影响。 `,
          h('button', { type: 'button', class: 'linkish', onclick: () => show('') }, '关闭提示')));
    } finally {
      if (job === me) {
        job = null;
        setBusy(false);
      }
    }
  }

  return { run, cancel, get busy() { return job !== null; } };
}

function download(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: fileName, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
