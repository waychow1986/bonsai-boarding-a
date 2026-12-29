// 单子详情的几块卡片：转待处置条件（FR-051；LF-008）与取回通知（FR-043；LF-009）。转待处置确认页也用条件说明。

import { h, parts } from './dom.mjs';
import { monthDay } from './format.mjs';
import { custodyDaysDetail, transferAwaitingParts } from './rules-text.mjs';
import { groupBannerText } from './group-text.mjs';

/**
 * 一起结账说明条（005 计划 6.6；FR-105、LF-013）：同组其他单号链接到 hrefOf(单号)。group 为 null 时不显示。
 */
export function groupBanner(group, currentId, hrefOf) {
  if (!group) return null;
  const t = groupBannerText(group, currentId);
  return h('section', { class: 'group-banner', id: 'group-banner', role: 'region', 'aria-label': '一起结账' },
    t.before, t.others.map((x, i) => [i ? '、' : '', h('a', { class: 'ono', href: hrefOf(x) }, x)]), t.middle,
    h('span', { class: 'gtag g0' }, group.id), t.after);
}

export const CONDITION_TITLES = {
  custody_days: '代管满 30 个养护日（第 31 个代管养护日起可转）',
  notice_count: '有效取回通知至少 2 次（约定取回日当天及以后）',
  notice_span: '最早与最晚一次有效通知相差不少于 5 天',
};

export function conditionDetail(item) {
  switch (item.key) {
    case 'custody_days':
      return custodyDaysDetail(item);
    case 'notice_count': {
      const ignored = item.ignoredDates.length ? `；${item.ignoredDates.map(monthDay).join('、')} 早于约定取回日，不计入` : '';
      return `有效通知 ${item.validCount} 次${ignored}`;
    }
    case 'notice_span':
      if (item.result === 'undetermined') return '有效通知不足 2 次，暂无法判断';
      return `${monthDay(item.first)} 至 ${monthDay(item.last)}，相差 ${item.spanDays} 天`;
    default:
      return '';
  }
}

/** 条件说明的节点：最早可转日期加粗（003 原型写法）。 */
function detailNodes(item) {
  const text = conditionDetail(item);
  if (item.key !== 'custody_days' || item.result !== 'unmet') return text;
  const i = text.lastIndexOf(item.earliestOn);
  return [text.slice(0, i), h('b', {}, item.earliestOn)];
}

const MARK = { met: ['y', '✓', '满足'], unmet: ['n', '✗', '不满足'], undetermined: ['u', '–', '暂无法判断'] };

export function conditionList(items) {
  return h('ul', { class: 'checks' }, items.map((item) => {
    const [cls, sign, text] = MARK[item.result];
    return h('li', {},
      h('span', { class: cls, 'aria-hidden': 'true' }, sign),
      h('div', {}, h('span', { class: 'sr-only' }, `${text}：`), CONDITION_TITLES[item.key], h('br'),
        h('span', { class: 'muted small' }, detailNodes(item))));
  }));
}

/** 被卡住时的提示框：列出全部不满足的条件（暂无法判断的不列）。 */
export function blockedAlert(items) {
  const unmet = items.filter((i) => i.result === 'unmet');
  return h('div', { class: 'alert err', role: 'alert' },
    h('b', {}, '没有转为待处置，单子保持“代管”。'), '还差以下条件：',
    h('ul', {}, unmet.map((i) => h('li', {}, `${CONDITION_TITLES[i.key]}：${conditionDetail(i)}`))));
}

export function transferCard(data, { blocked, onTransfer }) {
  const { order, permissions } = data;
  const t = order.transfer;
  const isSupervisor = permissions.canTransfer;
  const finance = permissions.transferDeniedReason === 'finance'; // 财务只读：不显示“转为待处置”按钮（005 FR-112）
  // 待取时也显示条件，注明转为代管后才能转入，不给操作按钮（003 规格 FR-008、LF-007）
  const awaiting = order.status.code === 'awaiting_pickup';
  return h('section', { class: 'card', 'aria-label': '转待处置' },
    h('h2', {}, '转待处置 ', t.allMet ? h('span', { class: 'tag ok' }, '可转') : h('span', { class: 'tag no' }, '条件未满足')),
    awaiting ? h('p', { class: 'muted small', id: 'transfer-awaiting' }, parts(transferAwaitingParts(order.rules))) : null,
    blocked ? blockedAlert(blocked) : null,
    conditionList(t.items),
    awaiting || finance ? null : h('div', { class: 'actions top' },
      isSupervisor
        ? [h('button', { type: 'button', class: 'btn warn', onclick: onTransfer }, '转为待处置'),
          h('span', { class: 'muted small' }, '点击后先确认；确认时系统再校验一次条件，条件不满足不会转。')]
        : [h('button', { type: 'button', class: 'btn', disabled: true, title: '只有主管可以转待处置' }, '转为待处置'),
          h('span', { class: 'muted small' }, '只有主管可以转待处置。条件满足时请联系主管处理。')]));
}

export function noticesTable(order) {
  if (!order.notices.length) return h('p', { class: 'muted' }, '还没有记录取回通知。');
  return h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '取回通知记录' },
    h('thead', {}, h('tr', {}, h('th', {}, '通知日期'), h('th', {}, '是否计入'), h('th', {}, '记录人'))),
    h('tbody', {}, order.notices.map((n) => h('tr', {},
      h('td', {}, n.date),
      h('td', {}, n.counted ? h('span', { class: 'tag' }, '计入转待处置条件') : h('span', { class: 'tag no' }, '早于约定取回日，不计入')),
      h('td', { class: 'muted' }, n.recordedByName))))));
}
