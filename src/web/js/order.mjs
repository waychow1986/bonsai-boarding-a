// 单子详情（FR-030～FR-032、FR-040～FR-043、FR-051、FR-053、FR-055、FR-074；002：FR-001、FR-010、FR-045、FR-056；
// LF-005～LF-010、LF-013；002 原型 LF-006～LF-010）。

import { h, append, clear, enc, orderIdFromPath, takeFlash, setFlash, flashBar, parts } from './dom.mjs';
import { statusRulesParts, closedRulesParts, custodyChangeParts, potsRulesParts, settlementSummaryParts, shortVer } from './rules-text.mjs';
import { get, post, loginUrl } from './api.mjs';
import { loadTopbar, pageError } from './topbar.mjs';
import { badge, progressNodes, timelineList } from './progress.mjs';
import { dash, monthDay, yearOf } from './format.mjs';
import { transferCard, noticesTable, groupBanner } from './order-parts.mjs';
import { listHref } from './list-memory.mjs';
import {
  handoverText, receiptDenyText, generateFlash, reprintFlash, recordKindText, latestReceiptLine, LATEST_HINT, REPRINT_HINT,
  REPRINT_NOT_GENERATED_TEXT, recordsNote, endedRecordsNote, NO_COPY_TEXT, GENERATE_NO_COPY_TITLE, copyLinkText, copyLinkTitle,
  thenIdText, THEN_ID_NOTE, copyStatusText,
} from './receipt-doc.mjs';
import {
  activePauseLabel, pauseDenyText, pauseEditDenyText, voidDenyText, moveDenyText, actionsDenyText, retiredText,
  PAUSE_RULES, PAUSE_EFFECT, MAX_PAUSES_PER_YEAR, FINANCE_NOTE,
} from './pause-text.mjs';

const main = document.getElementById('main');
const id = orderIdFromPath();

function takeBlocked() {
  try {
    const raw = sessionStorage.getItem('boarding.transferBlocked');
    sessionStorage.removeItem('boarding.transferBlocked');
    const value = raw ? JSON.parse(raw) : null;
    return value && value.id === id ? value.items : null;
  } catch {
    return null;
  }
}

const disabledBtn = (label, title) => h('button', { type: 'button', class: 'btn', disabled: true, 'aria-disabled': 'true', title }, label);

/** 详情 receipt 中的拒绝原因 → receiptDenyText 的参数（单子苗圃、出园日取详情 order）。 */
const receiptDenied = (data) => (data.receipt.deniedReason ? {
  reason: data.receipt.deniedReason, checkOut: data.order.checkOut, orderNursery: data.order.nursery, accountNursery: data.receipt.accountNursery,
} : null);

/** “生成凭条”（007 FR-004、计划 6.1）：点一下即生成，成功后同一标签页打开凭条页；失败时凭条页显示失败与“重试”。 */
async function generateReceipt(event, order) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = '正在生成…';
  const target = `/orders/${enc(order.id)}/receipt`;
  const res = await post(`/api/v1/orders/${enc(order.id)}/receipts`, {});
  if (res.status === 201) {
    setFlash(generateFlash(res.data.receipt));
  } else if (![403, 404, 409].includes(res.status)) {
    // 500、网络出错：凭条页显示“凭条没有生成”与“重试”；拒绝等情况由凭条页按当时的情况显示原因
    try { sessionStorage.setItem('boarding.receiptFailed', order.id); } catch { /* 忽略 */ }
  }
  location.assign(target);
}

function receiptButton(data) {
  const denied = receiptDenied(data);
  if (denied) return disabledBtn('生成凭条', receiptDenyText(denied));
  return h('button', { type: 'button', class: 'btn', id: 'receipt-generate', onclick: (e) => generateReceipt(e, data.order) }, '生成凭条');
}

/** 详情 receipt 中不能重打的原因 → receiptDenyText 的参数；没生成过为 { reason: 'not_generated' }。 */
const reprintDenied = (data) => (data.receipt.reprintDeniedReason ? {
  reason: data.receipt.reprintDeniedReason, checkOut: data.order.checkOut, orderNursery: data.order.nursery, accountNursery: data.receipt.accountNursery,
} : null);

/** “重打凭条”（008 FR-006、FR-007、计划 6.1）：不弹确认，点一下即重打，同一标签页打开凭条页；保存出错时凭条页显示“凭条没有重打”与“重试”。 */
async function reprintReceipt(event, order) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = '正在重打…';
  const res = await post(`/api/v1/orders/${enc(order.id)}/receipt-reprints`, {});
  if (res.status === 201) setFlash(reprintFlash(res.data.receipt, res.data.copyFileName));
  else if (![403, 404, 409].includes(res.status)) {
    // 500、网络出错；拒绝、没生成过、停用单号由凭条页按当时的情况显示
    try { sessionStorage.setItem('boarding.reprintFailed', order.id); } catch { /* 忽略 */ }
  }
  location.assign(`/orders/${enc(order.id)}/receipt`);
}

function reprintButton(data) {
  const denied = reprintDenied(data);
  if (denied) {
    const title = denied.reason === 'not_generated' ? '这张单还没有生成过凭条。' : receiptDenyText(denied, { verb: 'reprint' });
    const button = disabledBtn('重打凭条', title);
    button.id = 'receipt-reprint';
    return button;
  }
  return h('button', { type: 'button', class: 'btn primary', id: 'receipt-reprint', onclick: (e) => reprintReceipt(e, data.order) }, '重打凭条');
}

/** 能重打时按钮行下方的提示（FR-005）。 */
const reprintHint = (data) => (data.receipt.canReprint
  ? h('div', { class: 'alert info reprint-hint', role: 'note' }, h('p', { id: 'reprint-hint' }, REPRINT_HINT))
  : null);

/** 按钮区：登记出园、办理续寄、转苗圃、作废、生成凭条；不能用的为禁用按钮，下方逐条写原因（LF-006）。 */
function headActions(data) {
  const { order, permissions: p } = data;
  const base = `/orders/${enc(order.id)}`;
  const voided = order.status.code === 'voided';
  return h('div', { class: 'actions' },
    order.settlementSummary ? h('a', { class: 'btn primary', href: `${base}/settlement` }, '查看结算明细') : null,
    p.canCheckout ? h('a', { class: 'btn primary', href: `${base}/checkout` }, '登记出园') : disabledBtn('登记出园', actionsDenyText(p.actionsDeniedReason)),
    p.canRenew ? h('a', { class: 'btn', href: `${base}/renew` }, '办理续寄') : disabledBtn('办理续寄', actionsDenyText(p.actionsDeniedReason)),
    p.canMove ? h('a', { class: 'btn', href: `${base}/move` }, '转苗圃') : disabledBtn('转苗圃', moveDenyText(p.moveDeniedReason, order.status.label)),
    voided ? null
      : p.canVoid ? h('a', { class: 'btn warn', href: `${base}/void` }, '作废') : disabledBtn('作废', voidDenyText(p.voidDeniedReason, p.voidRenewedTo)),
    receiptButton(data),
    reprintButton(data));
}

const isFinance = (p) => p.actionsDeniedReason === 'finance';

function actionNotes(data) {
  const { order, permissions: p } = data;
  if (isFinance(p)) return h('div', { class: 'card action-notes', id: 'action-notes' }, h('p', { class: 'muted small' }, FINANCE_NOTE));
  const notes = [];
  if (p.actionsDeniedReason) notes.push(actionsDenyText(p.actionsDeniedReason));
  if (p.moveDeniedReason && p.actionsDeniedReason !== 'voided') notes.push(moveDenyText(p.moveDeniedReason, order.status.label));
  if (p.voidDeniedReason && p.voidDeniedReason !== 'voided') notes.push(voidDenyText(p.voidDeniedReason, p.voidRenewedTo));
  const receiptNote = receiptDenyText(receiptDenied(data), { prefix: true });
  if (receiptNote) notes.push(receiptNote);
  const rd = reprintDenied(data);
  const reprintNote = rd?.reason === 'not_generated' ? REPRINT_NOT_GENERATED_TEXT : receiptDenyText(rd, { prefix: true, verb: 'reprint' });
  if (!notes.length && !reprintNote) return null;
  return h('div', { class: 'card action-notes', id: 'action-notes' }, notes.map((t) => h('p', { class: 'muted small' }, t)),
    reprintNote ? h('p', { class: 'muted small', id: 'reprint-deny-note' }, reprintNote) : null);
}

function renamedLines(order) {
  return order.moves.filter((m) => m.formerId).map((m) => h('span', { class: 'renamed' },
    `原单号 ${m.formerId}，${monthDay(m.on)}转苗圃后改为 ${m.newId}`));
}

function pauseBanner(order) {
  const p = order.activePause;
  if (!p) return null;
  return h('div', { class: 'pause-banner', role: 'status', id: 'pause-banner' },
    h('b', {}, activePauseLabel(p)), `。盆栽 ${monthDay(p.startsOn)}外出参展，暂停期间不计养护日；回园前不能出园或续寄。`);
}

function voidBanner(order) {
  const v = order.voidInfo;
  if (!v) return null;
  return h('section', { class: 'void-banner', 'aria-label': '作废说明' },
    h('b', {}, '这张单已作废。'), `${monthDay(v.on)}由主管 ${v.byName} 作废，不产生结算，不能恢复。`,
    h('dl', { class: 'kv' },
      h('dt', {}, '作废日期'), h('dd', {}, v.on),
      h('dt', {}, '操作的主管'), h('dd', {}, v.byName),
      h('dt', {}, '作废原因'), h('dd', {}, v.reason)));
}

function moveLines(order) {
  return order.moves.map((m) => h('div', {},
    m.formerId ? ['原单号 ', h('span', { class: 'ono' }, m.formerId), '（已停用）；'] : null,
    `${monthDay(m.on)}由 ${m.byName} 从苗圃 ${m.fromNursery} 转入 ${m.toNursery}`,
    m.formerId ? `，单号改为 ${m.newId}` : '（旧单号，单号不变）'));
}

function infoCard(order) {
  const rows = [
    ['苗圃', order.nursery], ['下单日期', order.orderedOn], ['进园日', order.checkIn], ['约定取回日', order.pickupDate], ['出园日', dash(order.checkOut)],
  ];
  return h('section', { class: 'card', 'aria-label': '寄养信息' }, h('h2', {}, '寄养信息'),
    h('dl', { class: 'kv' },
      h('dt', {}, '寄养单号'),
      h('dd', {}, h('span', { class: 'ono' }, order.id), ' ',
        order.idSource === 'system' ? h('span', { class: 'tag ok' }, '系统给号') : h('span', { class: 'tag' }, '旧单号')),
      rows.slice(0, 1).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
      order.moves.length ? [h('dt', {}, '转苗圃'), h('dd', {}, moveLines(order))] : null,
      rows.slice(1).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
      order.renewedFrom ? [h('dt', {}, '续自'), h('dd', {}, h('a', { href: `/orders/${enc(order.renewedFrom)}` }, `续自 ${order.renewedFrom}`),
        h('span', { class: 'muted small kv-link' }, `（原单在 ${order.checkIn} 续寄结算）`))] : null,
      order.renewedTo ? [h('dt', {}, '续成'), h('dd', {}, h('a', { href: `/orders/${enc(order.renewedTo)}` }, `续成 ${order.renewedTo}`),
        h('span', { class: 'muted small kv-link' }, `（本单在 ${order.checkOut} 办理续寄）`))] : null));
}

/** “客户”一块（004 FR-006、FR-007、LF-009）：只读；没有客户资料时两项为“—”并说明。 */
export function customerCard(customer) {
  return h('section', { class: 'card cust-card', 'aria-label': '客户' }, h('h2', {}, '客户'),
    h('dl', { class: 'kv' },
      h('dt', {}, '客户姓名'), h('dd', {}, customer ? customer.name : h('span', { class: 'cust-none' }, '—')),
      h('dt', {}, '客户电话'), h('dd', {}, customer ? h('span', { class: 'ono' }, customer.phone) : h('span', { class: 'cust-none' }, '—'))),
    customer ? null : h('p', { class: 'muted small', id: 'customer-note' }, '这张单还没有补录客户资料，按客户电话查不到。客户资料由运维补录，网页上不能填写。'));
}

/** 按记录下载页的地址（009 计划 5.5）：详情页“下载”链接的 href，也是没有下载到时显示原因的页面。 */
const copyPageHref = (orderId, n) => `/orders/${enc(orderId)}/receipt-reprints/${n}`;

/**
 * 点“下载 {文件名}”（009 R2、FR-015、计划 6.1）：不打开预览页、不弹确认，在本页取文件并下载；
 * 没有下载到时把结果交给下载页（boarding.copyFailed）并在同一标签页打开它显示原因（FR-020、FR-021）。
 */
async function downloadCopy(event, orderId, record, status) {
  event.preventDefault();
  const link = event.currentTarget;
  if (link.getAttribute('aria-busy') === 'true') return;
  link.setAttribute('aria-busy', 'true');
  status.textContent = '正在下载…';
  let res = null;
  try {
    res = await fetch(`/api/v1/orders/${enc(orderId)}/receipt-reprints/${record.reprintNo}/file`, { credentials: 'same-origin' });
  } catch {
    res = null;
  }
  link.removeAttribute('aria-busy');
  if (res?.status === 401) {
    location.assign(loginUrl());
    return;
  }
  if (res?.ok) {
    const url = URL.createObjectURL(await res.blob());
    const a = h('a', { href: url, download: record.copyFileName, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    status.textContent = copyStatusText(record.copyFileName);
    return;
  }
  let error = null;
  if (res) {
    try { error = (await res.json()).error ?? null; } catch { error = null; }
  }
  try {
    sessionStorage.setItem('boarding.copyFailed', JSON.stringify({ id: orderId, n: String(record.reprintNo), status: res ? res.status : 0, error }));
  } catch { /* 忽略：下载页会重新请求 */ }
  location.assign(copyPageHref(orderId, record.reprintNo));
}

/** “留底”格（009 FR-010、R1、R5）：生成记录“—”；上线前的重打注明没有留底；上线后的重打能下载时为链接，不能时为禁用按钮。 */
function copyCell(r, data, status) {
  if (r.copy === null) return h('span', { class: 'muted', title: GENERATE_NO_COPY_TITLE }, '—');
  if (r.copy === 'none') return h('span', { class: 'muted small no-copy' }, NO_COPY_TEXT);
  const denied = receiptDenied(data);
  if (denied) return disabledBtn('下载', receiptDenyText(denied, { verb: 'download' }));
  return h('a', {
    class: 'dl', href: copyPageHref(data.order.id, r.reprintNo), title: copyLinkTitle(r.reprintNo),
    onclick: (e) => downloadCopy(e, data.order.id, r, status),
  }, '下载 ', h('span', { class: 'fname' }, r.copyFileName));
}

/**
 * “凭条生成记录”（007 FR-037、FR-038；008 FR-019～FR-022；009 FR-008～FR-015、计划 6.1）：
 * 最近一次给出的凭条、全部生成与重打记录（最近的在前）、每条上线后的重打可下载那一次的留底。
 */
function receiptRecordsCard(data) {
  const { receipt, order } = data;
  const code = order.status.code;
  const ended = code === 'closed' || code === 'voided';
  const latest = receipt.latest;
  const records = receipt.records;
  const [lead, which, rest] = latest ? latestReceiptLine(latest, receipt.reprintCount, receipt.timeZone) : [];
  const head = h('h2', {}, '凭条生成记录',
    records.length ? [' ', h('span', { class: 'meter', id: 'receipt-records-count' }, `共 ${records.length} 条`)] : null);
  const card = h('section', { class: 'card receipt-records', id: 'receipt-records', 'aria-label': '凭条生成记录' }, head);
  if (!records.length) return append(card, [h('p', { class: 'muted' }, '还没有生成过凭条。')]);
  const status = h('p', { class: 'muted small', id: 'copy-download-status', role: 'status' });
  const thenId = (r) => (r.idAt && r.idAt !== order.id ? r.idAt : null);
  const hasThenId = records.some(thenId);
  const hasCopy = records.some((r) => r.copy === 'kept');
  const denied = receiptDenied(data);
  return append(card, [
    latest ? h('div', { class: 'receipt-latest', id: 'receipt-latest' }, lead, h('b', {}, which), rest,
      h('div', { class: 'muted small' }, LATEST_HINT)) : null,
    h('div', { class: records.length > 8 ? 'table-wrap rec-many' : 'table-wrap' }, h('table', { 'aria-label': '凭条生成记录' },
      h('thead', {}, h('tr', {}, h('th', {}, '时刻'), h('th', {}, '类别'), h('th', {}, '操作人'), h('th', {}, '留底'))),
      h('tbody', {}, records.map((r) => h('tr', {},
        h('td', { class: 'dates' }, handoverText(r.at, receipt.timeZone)),
        h('td', {}, h('span', { class: r.kind === 'reprint' ? 'tag rp' : 'tag gen' }, recordKindText(r)),
          thenId(r) ? h('div', { class: 'muted small then-id' }, thenIdText(r.idAt)) : null),
        h('td', {}, `${r.byName}（${r.byLogin}）`),
        h('td', { class: 'copy-cell' }, copyCell(r, data, status))))))),
    hasThenId ? h('p', { class: 'muted small' }, THEN_ID_NOTE) : null,
    hasCopy && denied ? h('p', { class: 'muted small deny-dl', id: 'download-deny-note' }, receiptDenyText(denied, { prefix: true, verb: 'download' })) : null,
    h('p', { class: 'muted small', id: 'records-note' }, recordsNote(receipt.copiesSince)),
    ended ? h('p', { class: 'muted small' }, endedRecordsNote(code)) : null,
    status,
  ]);
}

function potsCard(order) {
  return h('section', { class: 'card', 'aria-label': '盆栽' }, h('h2', {}, `盆栽（${order.pots.length} 盆）`),
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '盆'), h('th', { class: 'num' }, '盆径'), h('th', { class: 'num' }, '日单价'))),
      h('tbody', {}, order.pots.map((p) => h('tr', {},
        h('td', {}, `第 ${p.seq} 盆`),
        h('td', { class: 'num' }, `${p.diameterCm} 厘米`, p.isLarge ? [' ', h('span', { class: 'tag big' }, '大盆 ×1.5')] : null),
        h('td', { class: 'num' }, `${p.dailyPrice} 元`)))))),
    // 大盆界线跟随该单适用的口径（003 规格 FR-017、LF-006）
    h('p', { class: 'rules-line', id: 'pots-rules' }, parts(potsRulesParts(order.rules, order.rules.basis === 'checkOut'))));
}

/** 状态进度下方：判断口径一行与代管起算对比一行（003 规格 FR-015、FR-016、LF-005）。作废的单子不写。 */
function statusRulesLines(order) {
  if (order.status.code === 'voided') return null;
  return [
    h('p', { class: 'rules-line', id: 'status-rules' },
      parts(order.rules.basis === 'checkOut' ? closedRulesParts(order.rules) : statusRulesParts(order.rules))),
    order.custodyStartChange ? h('p', { class: 'rules-line', id: 'custody-change' }, parts(custodyChangeParts(order.custodyStartChange, order.rules))) : null,
  ];
}

const PAUSE_STATE = { upcoming: ['tag pause', '未开始'], active: ['tag pause', '参展中'], returned: ['tag ok', '已回园'], revoked: ['tag', '已撤销'] };

function pauseRow(order, p, readOnly) {
  const base = `/orders/${enc(order.id)}/pauses/${p.seq}`;
  const [cls, text] = PAUSE_STATE[p.state];
  let ops;
  if (p.state === 'revoked' || readOnly) ops = null;
  else if (!p.editDeniedReason) {
    ops = [
      h('a', { href: `${base}/edit`, 'aria-label': `修改 ${monthDay(p.startsOn)}起暂停的回园日` }, '修改回园日'), ' · ',
      h('a', { href: `${base}/revoke`, 'aria-label': `撤销 ${monthDay(p.startsOn)}起的暂停` }, '撤销'),
    ];
  } else {
    ops = [disabledBtn('修改回园日'), ' ', disabledBtn('撤销'), h('div', { class: 'muted small' }, pauseEditDenyText(p.editDeniedReason))];
    ops[0].classList.add('small');
    ops[2].classList.add('small');
  }
  return h('tr', { class: p.state === 'revoked' ? 'revoked' : null },
    h('td', { class: 'dates' }, p.startsOn),
    h('td', { class: 'dates' }, p.returnsOn,
      p.modifiedOn && p.state !== 'revoked' ? h('div', { class: 'muted small' }, `${monthDay(p.modifiedOn)}由 ${p.modifiedByName} 改过回园日`) : null),
    h('td', { class: 'num' }, `${p.days} 天`),
    h('td', {}, p.registeredByName),
    h('td', {}, h('span', { class: cls }, text),
      p.state === 'revoked' ? [' ', h('span', { class: 'muted small' }, `${p.revokedByName} ${monthDay(p.revokedOn)} 撤销`)] : null),
    h('td', {}, ops));
}

function pauseCard(data) {
  const { order, permissions: p, today } = data;
  const year = yearOf(today);
  const used = order.pauseCounts[String(year)] ?? 0;
  return h('section', { class: 'card', id: 'pause', 'aria-label': '参展暂停' },
    h('h2', {}, '参展暂停 ', order.status.code === 'voided' ? null : h('span', { class: 'meter' }, `${year} 年已登记 ${used} / ${MAX_PAUSES_PER_YEAR} 次`)),
    order.pauses.length
      ? h('div', { class: 'table-wrap' }, h('table', { 'aria-label': '参展暂停记录' },
        h('thead', {}, h('tr', {}, h('th', {}, '开始日'), h('th', {}, '回园日'), h('th', { class: 'num' }, '共几天（首尾都算）'),
          h('th', {}, '登记人'), h('th', {}, '状态'), h('th', {}, '操作'))),
        h('tbody', {}, order.pauses.map((x) => pauseRow(order, x, isFinance(p))))))
      : h('p', { class: 'muted' }, '这张单还没有登记参展暂停。'),
    isFinance(p) ? null : h('div', { class: 'actions top' },
      p.canPause
        ? [h('a', { class: 'btn primary', href: `/orders/${enc(order.id)}/pauses/new` }, '登记参展暂停'), h('span', { class: 'muted small' }, PAUSE_RULES)]
        : [disabledBtn('登记参展暂停'), h('span', { class: 'muted small' }, pauseDenyText(p.pauseDeniedReason, order.status.label))]),
    h('p', { class: 'muted small' }, PAUSE_EFFECT));
}

function pendingCard(order) {
  return h('section', { class: 'card', 'aria-label': '待处置' }, h('h2', {}, '待处置'),
    h('p', {}, `${order.transferInfo.on} 由主管 ${order.transferInfo.byName} 转入待处置。`),
    h('p', { class: 'muted small' }, '待处置的单子不会退回代管、待取或在养；从转入当天起，每个养护日按待处置加价（日单价 ×2，再乘大盆倍率）。仍可登记出园或办理续寄。'));
}

function settlementCard(order) {
  const s = order.settlementSummary;
  const fill = s.minimumFillDays ? `，保底补足 ${s.minimumFillDays} 个` : '';
  const pause = s.pauseDays ? `，参展暂停 ${s.pauseDays} 天不计` : '';
  return h('section', { class: 'card', 'aria-label': '结算' }, h('h2', {}, '结算'),
    h('div', { class: 'total' },
      h('span', { class: 'muted' }, `${s.careDays} 个养护日${fill}，加价 ${s.surchargeDays} 天${pause}`),
      h('span', { class: 'amt-label' }, '合计 ', h('span', { class: 'amt' }, s.total), ' 元 ', parts([shortVer(order.rules)]))),
    h('p', { class: 'rules-line', id: 'settlement-rules' }, parts(settlementSummaryParts(order.rules))),
    h('p', { class: 'actions end' }, h('a', { href: `/orders/${enc(order.id)}/settlement` }, '查看结算明细 ›')));
}

function noticeCard(data, rerender) {
  const { order, permissions, today } = data;
  const section = h('section', { class: 'card', 'aria-label': `取回通知（${order.notices.length} 次）` },
    h('h2', {}, `取回通知（${order.notices.length} 次）`), noticesTable(order));
  if (isFinance(permissions)) return section;
  if (!permissions.canNote) {
    section.append(h('p', { class: 'muted small' }, order.status.code === 'voided' ? '单子已作废，不能再记录取回通知。' : '单子已结束，不能再记录通知。'));
    return section;
  }
  const input = h('input', { type: 'date', name: 'date', id: 'notice-date', 'aria-label': '通知日期', value: today, 'aria-describedby': 'notice-help' });
  const err = h('div', { class: 'ferr', id: 'notice-error', role: 'alert' });
  const button = h('button', { class: 'btn primary', type: 'submit' }, '记录');
  const form = h('form', {
    class: 'inline-form note-form', novalidate: true,
    async onsubmit(event) {
      event.preventDefault();
      button.disabled = true;
      const res = await post(`/api/v1/orders/${enc(order.id)}/notices`, { date: input.value });
      button.disabled = false;
      if (res.ok) {
        setFlash(`已记录 ${res.data.notice.date} 的取回通知。`);
        rerender();
        return;
      }
      input.classList.add('bad');
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', 'notice-error notice-help');
      err.textContent = res.data?.error?.fields?.map((f) => f.message).join(' ') ?? res.data?.error?.message ?? '记录失败，请稍后再试。';
    },
  }, input, button);
  section.append(h('h3', {}, '记录一次取回通知'), form, err,
    h('p', { class: 'muted small', id: 'notice-help' },
      '打电话通知客户来取后在这里记下日期，只记日期，记录人自动记为当前登录账号。日期不能晚于今天、不能早于进园日；同一天只能记一次；记录后不能删除或修改。早于约定取回日的通知会保存，但不计入转待处置条件。'));
  return section;
}

function retiredPage(err) {
  clear(main);
  main.append(
    h('div', { class: 'crumb' }, h('a', { href: '/orders' }, '寄养单')),
    h('div', { class: 'card' }, h('div', { class: 'empty' }, h('div', { class: 'icon', 'aria-hidden': 'true' }, '🪴'),
      h('h1', {}, '单号已停用'),
      h('p', { role: 'status' }, retiredText(id, err.movedOn, err.currentId)),
      h('a', { class: 'btn primary', href: `/orders/${enc(err.currentId)}` }, `查看 ${err.currentId}`))));
}

async function render() {
  const res = await get(`/api/v1/orders/${enc(id)}`);
  if (!res.ok) {
    if (res.status === 404 && res.data?.error?.currentId) return retiredPage(res.data.error);
    pageError(main, res.status === 404 ? '没有这张寄养单' : '加载失败', res.status === 404 ? `寄养单 ${id} 不存在，请检查单号。` : (res.data?.error?.message ?? '系统出错了，请稍后再试。'));
    return undefined;
  }
  const data = res.data;
  const { order } = data;
  document.title = `${order.id} · 苗圃寄养`;
  const blocked = takeBlocked();
  clear(main);
  append(main, [
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: listHref() }, '寄养单'), ' › ', order.id),
    h('div', { class: 'page-head' },
      h('div', { class: 'big' }, h('h1', {}, h('span', { class: 'ono' }, order.id), ' ', badge(order.status)),
        h('span', { class: 'muted' }, progressNodes(order.status), renamedLines(order).map((n) => [' · ', n]))),
      headActions(data)),
    reprintHint(data),
    actionNotes(data),
    flashBar(takeFlash()),
    pauseBanner(order),
    voidBanner(order),
    groupBanner(order.checkoutGroup, order.id, (x) => `/orders/${enc(x)}`),
    customerCard(order.customer),
    h('div', { class: 'card', 'aria-label': '状态进度' }, timelineList(order.timeline), statusRulesLines(order)),
    h('div', { class: 'grid2' }, infoCard(order), h('div', { class: 'stack' }, potsCard(order), receiptRecordsCard(data))),
    h('div', { class: 'spacer' }),
    order.status.code === 'pending_disposal' ? pendingCard(order) : null,
    order.settlementSummary ? settlementCard(order) : null,
    order.transfer ? transferCard(data, { blocked, onTransfer: () => location.assign(`/orders/${enc(order.id)}/transfer`) }) : null,
    pauseCard(data),
    noticeCard(data, render),
  ]);
  return undefined;
}

loadTopbar().then(render);
