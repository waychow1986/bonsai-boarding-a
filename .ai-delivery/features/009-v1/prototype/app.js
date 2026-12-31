// 原型 · 重打凭条逐次留底。数据写死、不连后端；页面状态全部记在地址的 # 后面
// （账号 r、单号 id、本次演示中新做的操作 ops、提示 flash、文件 kind、第几次重打 n）。
// ops 是按先后排的字母串：g = 点了一次“生成凭条”，r = 点了一次“重打凭条”。
'use strict';

// ---------- 工具 ----------
function h(tag, attrs) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (let i = 2; i < arguments.length; i += 1) append(el, arguments[i]);
  return el;
}
function append(el, c) {
  if (c === null || c === undefined || c === false) return;
  if (Array.isArray(c)) { c.forEach((x) => append(el, x)); return; }
  el.append(c instanceof Node ? c : document.createTextNode(String(c)));
}
const put = (el, ...cs) => append(el, cs);
const TZ = 'Asia/Shanghai';
const part = (ps, t) => ps.find((p) => p.type === t).value;
// 页面上的日期时间一律用浏览器自带的 Intl.DateTimeFormat（zh-CN）
function atText(iso) {
  const ps = new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  return `${part(ps, 'year')}年${part(ps, 'month')}月${part(ps, 'day')}日 ${part(ps, 'hour')}:${part(ps, 'minute')}`;
}
function longDate(d) {
  const ps = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(`${d}T00:00:00Z`));
  return `${part(ps, 'year')}年${part(ps, 'month')}月${part(ps, 'day')}日`;
}
const KEYS = ['r', 'id', 'ops', 'flash', 'kind', 'fail', 'n', 'err'];
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const s = {};
  KEYS.forEach((k) => { s[k] = p.get(k) || ''; });
  s.r = s.r || 'qt';
  s.id = s.id || 'JY27QS0021';
  return s;
}
function hrefOf(page, s) {
  const p = new URLSearchParams();
  KEYS.forEach((k) => { if (s[k]) p.set(k, s[k]); });
  return `${page}#${p.toString()}`;
}
const pendTag = (id) => h('span', { class: 'pend-tag', title: '原型里出现、意图没有的规则，等产品负责人决定' }, `待定 ${id}`);

// ---------- 账号 ----------
const ACCOUNTS = {
  qt: { role: 'front', roleLabel: '前台', name: '王小雨', login: 'wangxy', nursery: 'QS', label: '前台 · QS（王小雨）' },
  zg: { role: 'supervisor', roleLabel: '主管', name: '何晓东', login: 'hexd', nursery: 'QS', label: '主管 · QS（何晓东）' },
  ls: { role: 'front', roleLabel: '前台', name: '李娜', login: 'lina', nursery: 'LS', label: '前台 · LS（李娜）' },
  nn: { role: 'supervisor', roleLabel: '主管', name: '杜鹏', login: 'dupeng', nursery: null, label: '主管 · 未登记苗圃（杜鹏）' },
  cw: { role: 'finance', roleLabel: '财务', name: '苏敏', login: 'sumin', nursery: null, label: '财务（苏敏）' },
};
const PEOPLE = { wangxy: '王小雨', hexd: '何晓东', lina: '李娜', zhaoq: '赵晴', sumin: '苏敏', dupeng: '杜鹏' };

// ---------- 寄养单（演示用“今天”= 2027 年 7 月 5 日；本功能演示上线时刻 = 2027 年 7 月 1 日 0:00） ----------
const LAUNCH = '2027-07-01T00:00:00+08:00';
const LAUNCH_TEXT = '2027 年 7 月 1 日';
const STATUS = { zy: '在养', dq: '待取', dg: '代管', dc: '待处置', js: '已结束', zf: '已作废' };
const ev = (t, at, by, idAt) => ({ t, at: `${at}:00+08:00`, by, idAt: idAt || null });
const pots = (list) => list.map(([d, p], i) => ({ seq: i + 1, d, p }));
const many = () => {
  const list = [ev('g', '2027-07-01T08:30', 'wangxy')];
  const times = ['07-01T09:05', '07-01T10:40', '07-01T13:15', '07-01T16:02', '07-02T08:50', '07-02T11:31', '07-02T15:47',
    '07-03T09:12', '07-03T10:58', '07-03T14:26', '07-03T17:40', '07-04T09:03', '07-04T13:36', '07-04T16:55'];
  times.forEach((t, i) => list.push(ev('r', `2027-${t}`, ['wangxy', 'zhaoq', 'hexd'][i % 3])));
  return list;
};
const ORDERS = {
  JY27QS0021: { nursery: 'QS', st: 'zy', orderedOn: '2027-07-02', checkIn: '2027-07-02', pickup: '2027-08-02', checkOut: null,
    customer: { name: '陈立', phone: '13812341234' }, pots: pots([[40, '6.35'], [25, '3.15']]),
    history: [ev('g', '2027-07-02T14:32', 'wangxy')],
    note: '在养，上线后生成过 1 次凭条，还没有重打过' },
  JY27QS0026: { nursery: 'QS', st: 'zy', orderedOn: '2027-07-01', checkIn: '2027-07-01', pickup: '2027-07-31', checkOut: null,
    customer: { name: '林岚', phone: '13811112222' }, pots: pots([[36, '5.80'], [28, '3.15'], [22, '2.80']]),
    history: [ev('g', '2027-07-01T09:00', 'wangxy'), ev('r', '2027-07-01T15:10', 'wangxy'), ev('r', '2027-07-02T11:25', 'zhaoq'),
      ev('r', '2027-07-03T16:40', 'hexd'), ev('r', '2027-07-04T10:05', 'wangxy')],
    note: '在养，上线后生成 1 次、重打 4 次，共 5 条记录' },
  JY27QS0018: { nursery: 'QS', st: 'dq', orderedOn: '2027-06-01', checkIn: '2027-06-02', pickup: '2027-07-05', checkOut: null,
    customer: { name: '周晓', phone: '13900001111' }, pots: pots([[30, '4.20'], [30, '4.20'], [36, '5.80']]),
    history: [ev('g', '2027-06-02T09:12', 'wangxy'), ev('r', '2027-06-28T16:40', 'zhaoq'), ev('r', '2027-07-03T10:05', 'wangxy')],
    note: '待取；第 1 次重打在上线前（没有留底），第 2 次在上线后（有留底）' },
  JY27QS0012: { nursery: 'QS', st: 'dg', orderedOn: '2027-04-28', checkIn: '2027-05-02', pickup: '2027-06-10', checkOut: null,
    customer: { name: '吴海', phone: '13600002222' }, pots: pots([[45, '7.00']]), genAt: '2027-05-02T11:20:00+08:00',
    history: [ev('r', '2027-05-30T15:02', 'wangxy'), ev('r', '2027-06-12T09:48', 'zhaoq'), ev('r', '2027-06-25T17:31', 'wangxy')],
    note: '代管；上线前已重打 3 次，都没有留底；生成那条记录上线前已按“只留 3 条”删掉' },
  JY27QS0016: { nursery: 'QS', st: 'dc', orderedOn: '2027-03-01', checkIn: '2027-03-02', pickup: '2027-04-01', checkOut: null,
    customer: { name: '郑楠', phone: '13700003333' },
    pots: pots([[20, '2.80'], [22, '2.80'], [24, '3.00'], [26, '3.15'], [28, '3.15'], [30, '4.20'], [32, '4.20'], [35, '5.20'], [38, '5.80'], [40, '6.35'], [42, '6.35'], [50, '8.00']]),
    history: [ev('g', '2027-03-02T10:00', 'wangxy'), ev('r', '2027-04-15T14:20', 'wangxy'), ev('g', '2027-07-04T15:00', 'hexd')],
    note: '待处置，12 盆；上线前重打过 1 次，上线后又生成过 1 次' },
  JY27QS0033: { nursery: 'QS', st: 'dq', orderedOn: '2027-06-03', checkIn: '2027-06-03', pickup: '2027-07-03', checkOut: null,
    customer: { name: '钱程', phone: '13822223333' }, pots: pots([[26, '3.15']]),
    history: many(), note: '待取，记录很多：生成 1 次、重打 14 次，共 15 条' },
  JY27LS0031: { nursery: 'LS', st: 'zy', orderedOn: '2027-06-30', checkIn: '2027-06-30', pickup: '2027-07-30', checkOut: null,
    customer: { name: '方圆', phone: '13833334444' }, pots: pots([[38, '5.80'], [24, '3.00']]),
    moves: [{ on: '2027-07-04', from: 'QS', to: 'LS', formerId: 'JY27QS0019', by: '何晓东' }],
    history: [ev('g', '2027-07-01T10:20', 'wangxy', 'JY27QS0019'), ev('r', '2027-07-02T15:45', 'zhaoq', 'JY27QS0019')],
    note: '7 月 4 日从 QS 转到 LS，单号由 JY27QS0019 改为 JY27LS0031；转之前重打过 1 次' },
  JY27QS0025: { nursery: 'QS', st: 'zy', orderedOn: '2027-07-01', checkIn: '2027-07-01', pickup: '2027-08-01', checkOut: null,
    customer: { name: '孙雨', phone: '13500004444' }, pots: pots([[28, '3.15']]),
    history: [], note: '在养，从没生成过凭条' },
  JY27QS0009: { nursery: 'QS', st: 'js', orderedOn: '2027-05-20', checkIn: '2027-05-20', pickup: '2027-06-30', checkOut: '2027-07-02',
    customer: { name: '刘洋', phone: '13300005555' }, pots: pots([[32, '4.20'], [26, '3.15']]),
    history: [ev('g', '2027-05-20T10:15', 'wangxy'), ev('r', '2027-06-18T11:00', 'zhaoq'), ev('r', '2027-07-01T09:40', 'wangxy')],
    note: '已结束（7 月 2 日出园结算）；结束前上线后重打过 1 次' },
  JY27QS0007: { nursery: 'QS', st: 'zf', orderedOn: '2027-07-01', checkIn: '2027-07-01', pickup: '2027-08-01', checkOut: null,
    customer: { name: '马丽', phone: '13200006666' }, pots: pots([[25, '3.15']]),
    voidInfo: { on: '2027-07-03', by: '何晓东', reason: '客户登记错了盆数，重新开单' },
    history: [ev('g', '2027-07-01T09:30', 'wangxy'), ev('r', '2027-07-02T10:12', 'wangxy')],
    note: '已作废（7 月 3 日）；作废前上线后重打过 1 次' },
  JY27LS0004: { nursery: 'LS', st: 'zy', orderedOn: '2027-06-25', checkIn: '2027-06-25', pickup: '2027-07-25', checkOut: null,
    customer: { name: '黄薇', phone: '13100007777' }, pots: pots([[30, '4.20']]),
    history: [ev('g', '2027-06-25T13:45', 'lina'), ev('r', '2027-07-03T11:20', 'lina')],
    note: 'LS 苗圃的单子（QS 的前台、主管打开时不能重打，也不能下载）' },
};

/**
 * 写死的历史 + 本次演示中新做的操作（今天 10:00 起每次隔 3 分钟，操作人为当前账号）。
 * 每条重打带上：累计第几次 n、是否上线前（legacy，没有留底）、留底 snap（重打那一刻给出的整张凭条，之后不再变）。
 */
function historyOf(id, ops, acc) {
  const o = ORDERS[id];
  const list = o.history.slice();
  [...ops].forEach((t, i) => {
    const min = String(3 * (i + 1)).padStart(2, '0');
    list.push(ev(t, `2027-07-05T10:${min}`, acc.login));
  });
  let n = 0;
  let genAt = o.genAt || null;
  return list.map((e) => {
    const idAt = e.idAt || id;
    if (e.t === 'g') { genAt = e.at; return { ...e, idAt }; }
    n += 1;
    const legacy = new Date(e.at) < new Date(LAUNCH);
    const snap = legacy ? null : {
      orderId: idAt, receiptNo: `PZ-${idAt}`, last4: idAt.slice(-4), at: genAt, pickup: o.pickup, pots: o.pots, reprintNo: n,
      fileName: `${idAt}_hx_R${n}.html`,
    };
    return { ...e, idAt, n, legacy, snap };
  });
}
/** 最近一次给出的凭条（现有“下载留底”，按单子当前数据）：交接时点 = 最近一次生成的时刻；最近一条是重打时带“第 N 次打印”。 */
function currentReceipt(id, hist) {
  if (!hist.length) return null;
  const o = ORDERS[id];
  const lastGen = [...hist].reverse().find((e) => e.t === 'g');
  const last = hist[hist.length - 1];
  return {
    orderId: id, receiptNo: `PZ-${id}`, last4: id.slice(-4), at: lastGen ? lastGen.at : o.genAt, pickup: o.pickup,
    pots: o.pots, reprintNo: last.t === 'r' ? last.n : null, fileName: `${id}_hx.html`,
    totalReprints: hist.filter((e) => e.t === 'r').length,
  };
}

// ---------- 能否生成、重打、下载（顺序与现有“生成凭条”“下载留底”相同；重打另须生成过） ----------
function denyOf(acc, o) {
  if (acc.role === 'finance') return { reason: 'finance' };
  if (!acc.nursery) return { reason: 'no_nursery' };
  if (o.st === 'zf') return { reason: 'voided' };
  if (o.st === 'js') return { reason: 'closed' };
  if (o.nursery !== acc.nursery) return { reason: 'other_nursery' };
  return null;
}
function denyText(d, o, acc, verb) {
  return {
    finance: `财务账号只能查看，不能${verb}凭条。`,
    no_nursery: `你的账号没有登记所属苗圃，不能${verb}凭条。请联系运维为账号登记所属苗圃。`,
    voided: `这张单已作废，不能${verb}凭条。`,
    closed: o.checkOut ? `这张单已结束（${longDate(o.checkOut)}出园结算），不能${verb}凭条。` : '',
    other_nursery: `这张单在苗圃 ${o.nursery}，你的账号所属苗圃是 ${acc.nursery}，只能为本苗圃的寄养单${verb}凭条。`,
  }[d.reason];
}
const FINANCE_NOTE = '财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条、下载凭条。';

// ---------- 顶部：演示条 + 顶栏 ----------
function chrome(s, extra) {
  const acc = ACCOUNTS[s.r];
  const sel = h('select', { 'aria-label': '切换演示账号', onchange: (e) => { location.hash = new URL(hrefOf('x', { ...s, r: e.target.value, flash: '' }), location.href).hash; } },
    Object.entries(ACCOUNTS).map(([k, a]) => h('option', { value: k, selected: k === s.r }, a.label)));
  const bar = h('div', { class: 'proto-bar' },
    h('span', {}, `界面原型 · 数据写死 · 演示用“今天”= 2027 年 7 月 5 日，本功能上线 = ${LAUNCH_TEXT}`), h('label', {}, '当前账号 ', sel), extra || null,
    h('span', { class: 'grow' }), h('a', { href: 'index.html' }, '返回原型目录'));
  const roleCls = { supervisor: ' mgr', finance: ' fin' }[acc.role] || '';
  const top = h('header', { class: 'topbar' }, h('span', { class: 'brand' }, '苗圃寄养'),
    h('nav', { 'aria-label': '主导航' }, h('a', { class: 'on', href: 'index.html' }, '寄养单'), acc.role !== 'front' ? h('a', { href: 'index.html' }, '对账单') : null),
    h('span', { class: 'user' }, h('span', { class: `role${roleCls}` }, acc.roleLabel), `${acc.name}（${acc.login}）`, h('a', { href: 'index.html' }, '退出')));
  return [bar, top];
}

// ---------- 凭条（与现有凭条完全相同；按记录下载时用重打那一刻的留底） ----------
function receiptTree(rc) {
  const mark = (cls) => (rc.reprintNo ? h('div', { class: `rc-mark ${cls}` }, h('span', {}, `第 ${rc.reprintNo} 次打印`)) : null);
  return h('article', { class: 'rc', 'aria-label': '盆栽交接凭条' },
    h('section', { class: 'rc-keep', 'aria-label': '留存联' },
      h('div', { class: 'rc-head' }, h('span', { class: 'rc-part' }, '留存联 · 苗圃留存'), h('span', { class: 'rc-no' }, rc.receiptNo)),
      h('h2', { class: 'rc-title' }, '盆栽交接凭条'),
      mark('rc-mark-keep'),
      h('dl', { class: 'rc-kv' },
        h('dt', {}, '交接时点'), h('dd', {}, atText(rc.at)),
        h('dt', {}, '寄养单号'), h('dd', { class: 'rc-id' }, rc.orderId),
        h('dt', {}, '盆数'), h('dd', {}, `${rc.pots.length} 盆`)),
      h('div', { class: 'rc-pots-h' }, '每盆盆径'),
      h('ul', { class: 'rc-pots' }, rc.pots.map((p) => h('li', {}, h('span', {}, `第 ${p.seq} 盆`), h('span', {}, `${p.d} 厘米`))))),
    h('div', { class: 'rc-tear' }, '沿此撕开'),
    h('section', { class: 'rc-give', 'aria-label': '交接联' },
      h('div', { class: 'rc-part' }, '交接联 · 客户保留'),
      mark('rc-mark-give'),
      h('dl', { class: 'rc-kv' },
        h('dt', { class: 'rc-last4-k' }, '单号后四位'), h('dd', { class: 'rc-last4' }, rc.last4),
        h('dt', {}, '约定取回日'), h('dd', {}, longDate(rc.pickup)))),
    h('footer', { class: 'rc-foot' }, '凭此联取回盆栽，遗失请到前台补打'));
}
const markWord = (rc) => (rc.reprintNo ? `重打 · 第 ${rc.reprintNo} 次打印` : '生成的凭条，没有“第 N 次打印”标记');

// ---------- 单子详情页 ----------
const dis = (label, title, id) => h('button', { type: 'button', class: 'btn', disabled: true, 'aria-disabled': 'true', title, id }, label);
const inert = (label, cls) => h('button', { type: 'button', class: `btn${cls ? ` ${cls}` : ''}`, title: '原型中不展开（与现有系统相同）' }, label);

function renderOrder() {
  const s = readHash();
  const o = ORDERS[s.id];
  const acc = ACCOUNTS[s.r];
  const main = h('main', {});
  document.title = `〔寄养〕寄养单详情 · ${s.id}`;
  document.body.replaceChildren(...chrome(s), main);
  if (!o) { put(main, h('div', { class: 'card empty' }, `寄养单 ${s.id} 不存在。`)); return; }
  const hist = historyOf(s.id, s.ops, acc);
  const rc = currentReceipt(s.id, hist);
  const d = denyOf(acc, o);
  const finance = acc.role === 'finance';
  const ended = o.st === 'js' || o.st === 'zf';

  const genBtn = d ? dis('生成凭条', denyText(d, o, acc, '生成'))
    : h('a', { class: 'btn', id: 'receipt-generate', href: hrefOf('receipt.html', { ...s, ops: s.ops + 'g', flash: 'gen' }) }, '生成凭条');
  let rpBtn;
  if (d) rpBtn = dis('重打凭条', denyText(d, o, acc, '重打'), 'receipt-reprint');
  else if (!rc) rpBtn = dis('重打凭条', '这张单还没有生成过凭条。', 'receipt-reprint');
  else rpBtn = h('a', { class: 'btn primary', id: 'receipt-reprint', href: hrefOf('receipt.html', s.fail ? { ...s, flash: 'fail' } : { ...s, ops: s.ops + 'r', flash: 'rp' }) }, '重打凭条');

  const actions = h('div', { class: 'actions' },
    o.st === 'js' ? inert('查看结算明细', 'primary') : null,
    finance || ended ? dis('登记出园') : inert('登记出园', 'primary'),
    finance || ended ? dis('办理续寄') : inert('办理续寄'),
    finance || ended ? dis('转苗圃') : inert('转苗圃'),
    o.st === 'zf' ? null : (acc.role === 'supervisor' && !ended ? inert('作废', 'warn') : dis('作废')),
    genBtn, rpBtn);

  // 不能用的原因（现有：财务只写一句；其他逐条写）
  const notes = [];
  if (finance) notes.push(FINANCE_NOTE);
  else {
    if (o.st === 'js') notes.push('这张单已结束，不能再办理出园、续寄、转苗圃、作废。');
    if (o.st === 'zf') notes.push('这张单已作废，不能再办理出园、续寄、转苗圃。');
    if (o.st !== 'zf' && acc.role !== 'supervisor') notes.push('只有主管可以作废单子。需要作废时请联系主管。');
    if (d) {
      notes.push(`生成凭条：${denyText(d, o, acc, '生成')}`);
      notes.push(h('span', { id: 'reprint-deny-note' }, `重打凭条：${denyText(d, o, acc, '重打')}`));
    } else if (!rc) {
      notes.push(h('span', { id: 'reprint-deny-note' }, '重打凭条：这张单还没有生成过凭条。第一次给客户凭条请点“生成凭条”。'));
    }
  }
  const hint = !d && rc ? h('p', { class: 'small btn-hint', id: 'reprint-hint' },
    '客户的凭条丢了或弄脏了，要补一张：请点“重打凭条”（交接时点不变，凭条两联标题下印“第 N 次打印”）。“生成凭条”会生成一张交接时点为现在的新凭条。') : null;

  put(main,
    h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: 'index.html' }, '寄养单'), ` › ${s.id}`),
    h('div', { class: 'page-head' },
      h('div', { class: 'big' }, h('h1', {}, s.id, ' ', h('span', { class: `st st-${o.st}` }, STATUS[o.st]))),
      h('div', {}, actions)),
    hint ? h('div', { class: 'alert info' }, hint) : null,
    notes.length ? h('div', { class: 'card action-notes', id: 'action-notes' }, notes.map((t) => h('p', { class: 'muted small' }, t))) : null,
    o.voidInfo ? h('section', { class: 'void-banner' }, h('b', {}, '这张单已作废。'), `${longDate(o.voidInfo.on)}由主管 ${o.voidInfo.by} 作废，不产生结算，不能恢复。作废原因：${o.voidInfo.reason}`) : null,
    flowCard(o),
    h('div', { class: 'grid2' },
      h('div', { class: 'stack' }, infoCard(s.id, o), custCard(o), h('div', { class: 'card muted small' }, '结算摘要、参展暂停、取回通知等其他内容与现有详情页相同，原型中省略。')),
      h('div', { class: 'stack' }, potsCard(o), recordsCard(s, o, acc, hist, rc))));
}

function flowCard(o) {
  const steps = ['zy', 'dq', 'dg', 'dc', 'js'];
  const cur = steps.indexOf(o.st);
  return h('section', { class: 'card', 'aria-label': '状态' }, h('ol', { class: 'flow' },
    steps.map((k, i) => h('li', { class: `stp${o.st === 'zf' ? ' skip' : i < cur ? ' done' : i === cur ? ' cur' : ''}` }, STATUS[k]))));
}
function infoCard(id, o) {
  const mv = (o.moves || []).map((m) => h('div', {}, '原单号 ', h('span', { class: 'ono' }, m.formerId), `（已停用）；${longDate(m.on)}由 ${m.by} 从苗圃 ${m.from} 转入 ${m.to}，单号改为 ${id}`));
  return h('section', { class: 'card', 'aria-label': '寄养信息' }, h('h2', {}, '寄养信息'),
    h('dl', { class: 'kv' },
      h('dt', {}, '寄养单号'), h('dd', {}, h('span', { class: 'ono' }, id), ' ', h('span', { class: 'tag ok' }, '系统给号')),
      h('dt', {}, '苗圃'), h('dd', {}, o.nursery),
      mv.length ? [h('dt', {}, '转苗圃'), h('dd', {}, mv)] : null,
      h('dt', {}, '下单日期'), h('dd', {}, o.orderedOn),
      h('dt', {}, '进园日'), h('dd', {}, o.checkIn),
      h('dt', {}, '约定取回日'), h('dd', {}, o.pickup),
      h('dt', {}, '出园日'), h('dd', {}, o.checkOut || '—')));
}
function custCard(o) {
  return h('section', { class: 'card cust-card', 'aria-label': '客户' }, h('h2', {}, '客户'),
    h('dl', { class: 'kv' }, h('dt', {}, '客户姓名'), h('dd', {}, o.customer.name), h('dt', {}, '客户电话'), h('dd', {}, h('span', { class: 'ono' }, o.customer.phone))));
}
function potsCard(o) {
  return h('section', { class: 'card', 'aria-label': '盆栽' }, h('h2', {}, `盆栽（${o.pots.length} 盆）`),
    h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '盆'), h('th', { class: 'num' }, '盆径'), h('th', { class: 'num' }, '日单价'))),
      h('tbody', {}, o.pots.map((p) => h('tr', {}, h('td', {}, `第 ${p.seq} 盆`),
        h('td', { class: 'num' }, `${p.d} 厘米`, p.d >= 35 ? [' ', h('span', { class: 'tag big' }, '大盆 ×1.5')] : null),
        h('td', { class: 'num' }, `${p.p} 元`)))))));
}

/**
 * “凭条生成记录”：全部记录，最近的在前（意图范围 3）；每条上线后的重打记录可下载那一次的留底（范围 2、7），
 * 上线前的重打注明“上线前的重打没有留底”（范围 4），生成记录不提供下载（非目标）。
 */
function recordsCard(s, o, acc, hist, rc) {
  const ended = o.st === 'js' || o.st === 'zf';
  const head = (n) => h('h2', {}, '凭条生成记录', n ? [' ', h('span', { class: 'meter' }, `共 ${n} 条`)] : null);
  if (!hist.length) {
    return h('section', { class: 'card receipt-records', id: 'receipt-records', 'aria-label': '凭条生成记录' }, head(0), h('p', { class: 'muted' }, '还没有生成过凭条。'));
  }
  const d = denyOf(acc, o);
  const shown = hist.slice().reverse();
  const hasCopy = shown.some((e) => e.t === 'r' && !e.legacy);
  const hasRenamed = shown.some((e) => e.idAt !== s.id);
  const copyCell = (e) => {
    if (e.t === 'g') return h('span', { class: 'muted', title: '生成的凭条不另存留底' }, '—');
    if (e.legacy) return h('span', { class: 'muted small no-copy' }, '上线前的重打没有留底');
    if (d) return dis('下载', `${denyText(d, o, acc, '下载')}`);
    return h('a', { class: 'dl', href: hrefOf('file.html', { r: s.r, id: s.id, ops: s.ops, kind: 'rec', n: String(e.n) }),
      title: `下载第 ${e.n} 次打印的凭条（重打那一刻的原样）` }, '下载 ', h('span', { class: 'fname' }, e.snap.fileName));
  };
  return h('section', { class: 'card receipt-records', id: 'receipt-records', 'aria-label': '凭条生成记录' }, head(hist.length),
    h('div', { class: 'cur-receipt', id: 'current-receipt' },
      '最近一次给出的凭条：', h('b', {}, markWord(rc)), `，交接时点 ${atText(rc.at)}。`,
      `这张单累计重打 ${rc.totalReprints} 次。`,
      h('div', { class: 'muted small' }, '客户拿来的凭条：没有“第 N 次打印”的是生成的凭条，按交接时点对照；印了“第 N 次打印”的，N 就是第几次重打，可在下表下载那一次的凭条对照。')),
    h('div', { class: `table-wrap${hist.length > 8 ? ' rec-many' : ''}` }, h('table', { 'aria-label': '凭条生成记录' },
      h('thead', {}, h('tr', {}, h('th', {}, '时刻'), h('th', {}, '类别'), h('th', {}, '操作人'), h('th', {}, '留底 ', pendTag('R1')))),
      h('tbody', {}, shown.map((e, i) => h('tr', { class: i === 0 && s.ops ? 'row-new' : null },
        h('td', { class: 'dates' }, atText(e.at)),
        h('td', {}, e.t === 'r' ? h('span', { class: 'tag rp' }, `重打 · 第 ${e.n} 次打印`) : h('span', { class: 'tag gen' }, '生成'),
          e.idAt !== s.id ? h('div', { class: 'muted small' }, `当时单号 ${e.idAt}`) : null),
        h('td', {}, `${PEOPLE[e.by]}（${e.by}）`),
        h('td', { class: 'copy-cell' }, copyCell(e))))))),
    hist.length > 8 ? h('p', { class: 'muted small' }, `共 ${hist.length} 条，全部列出，不分页、不折叠。`, pendTag('R7')) : null,
    hasRenamed ? h('p', { class: 'muted small' }, '“当时单号”：重打后转过苗圃、改过单号的，下载到的凭条印的是当时的单号。', pendTag('R4')) : null,
    hasCopy && d ? h('p', { class: 'muted small deny-dl', id: 'download-deny-note' }, `下载凭条：${denyText(d, o, acc, '下载')}`, pendTag('R5')) : null,
    h('p', { class: 'muted small' },
      '生成和重打的记录全部保留，最近的在前。每次重打都留一份底，下载到的是那一次给出的凭条原样，不会被后来的重打或生成替换；',
      `${LAUNCH_TEXT}以前的重打没有留底，不能下载。生成的凭条不另存留底，最近一次给出的凭条请在凭条页“下载留底”。`, pendTag('R6')),
    ended ? h('p', { class: 'muted small' }, `这张单已${o.st === 'js' ? '结束' : '作废'}，不能再生成或重打凭条，也不能下载以前的凭条；以前的记录照常显示。`) : null);
}

// ---------- 交接凭条页（现有，只改重打成功提示、出错提示与下载说明） ----------
function renderReceipt() {
  const s = readHash();
  const o = ORDERS[s.id];
  const acc = ACCOUNTS[s.r];
  const main = h('main', {});
  document.title = `〔寄养〕盆栽交接凭条 · ${s.id}`;
  document.body.className = 'receipt-page';
  const back = h('a', { class: 'btn', href: hrefOf('order.html', { ...s, flash: '' }) }, '返回寄养单详情');
  const crumb = h('nav', { class: 'crumb', 'aria-label': '面包屑' }, h('a', { href: 'index.html' }, '寄养单'), ' › ',
    h('a', { href: hrefOf('order.html', { ...s, flash: '' }) }, s.id), ' › 交接凭条');
  document.body.replaceChildren(...chrome(s), main);
  if (!o) { put(main, crumb, h('div', { class: 'card empty' }, `寄养单 ${s.id} 不存在。`)); return; }

  const d = denyOf(acc, o);
  if (d) {
    put(main, crumb, h('div', { class: 'card receipt-state', id: 'receipt-denied' },
      h('h1', {}, '不能生成或重打凭条'),
      h('p', { id: 'receipt-reason' }, denyText(d, o, acc, '生成或重打')),
      h('p', { class: 'muted' }, '没有生成或重打凭条，也没有生成下载文件，没有留下记录。'),
      h('p', {}, back)));
    return;
  }
  // 重打时记录与留底一起保存，出错时两样都没有（R8）
  if (s.flash === 'fail') {
    put(main, crumb,
      h('div', { class: 'alert err', id: 'receipt-error', role: 'alert' }, h('b', {}, '凭条没有重打。'),
        '保存重打记录和留底时出错，这次没有记下，也没有留底，重打次数不变，没有凭条可打印或下载。请重试。', pendTag('R8')),
      h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: hrefOf('receipt.html', { ...s, fail: '', ops: s.ops + 'r', flash: 'rp' }) }, '重试'), back));
    return;
  }
  const hist = historyOf(s.id, s.ops, acc);
  const rc = currentReceipt(s.id, hist);
  if (!rc) {
    put(main, crumb, h('div', { class: 'card receipt-state' }, h('h1', {}, '这张单还没有生成过凭条'),
      h('p', {}, '请在寄养单详情页点“生成凭条”。还没有生成过凭条的单子不能重打。'), h('p', {}, back)));
    return;
  }
  const at = atText(rc.at);
  const lastRec = hist[hist.length - 1];
  let alert;
  if (s.flash === 'rp') {
    alert = h('div', { class: 'alert ok', role: 'status', id: 'receipt-flash' },
      h('b', {}, `已重打凭条（第 ${rc.reprintNo} 次打印）。`), `交接时点仍为 ${at}，已记入这张单的凭条生成记录，并留了一份底（${lastRec.snap.fileName}），以后可在记录里再下载这一次的凭条。请打印后交给客户。`, pendTag('R8'));
  } else if (s.flash === 'gen') {
    alert = h('div', { class: 'alert ok', role: 'status', id: 'receipt-flash' }, `已生成凭条，交接时点 ${at}，已记入这张单的凭条生成记录。`);
  } else {
    alert = h('div', { class: 'alert info', role: 'status', id: 'receipt-flash' },
      rc.reprintNo
        ? `这是这张单最近一次重打的凭条（第 ${rc.reprintNo} 次打印，交接时点 ${at}）。刷新或重新打开本页不算再次重打；客户还要补一张时，请回详情页点“重打凭条”。`
        : `这是这张单最近一次生成的凭条（交接时点 ${at}）。刷新或重新打开本页不算再次生成；客户的凭条丢了或弄脏了要补一张时，请回详情页点“重打凭条”。`);
  }
  const keep = { ...s, flash: '' };
  put(main, crumb,
    h('div', { class: 'receipt-tools' },
      h('div', { class: 'page-head' }, h('h1', {}, `盆栽交接凭条 · ${s.id}`, rc.reprintNo ? [' ', h('span', { class: 'tag rp' }, `第 ${rc.reprintNo} 次打印`)] : null)),
      alert,
      h('div', { class: 'card' },
        h('div', { class: 'actions' },
          h('a', { class: 'btn primary', id: 'receipt-print', href: hrefOf('file.html', { ...keep, kind: 'print' }) }, '打印'),
          h('a', { class: 'btn', id: 'receipt-download', href: hrefOf('file.html', { ...keep, kind: 'file' }) }, `下载留底（${rc.fileName}）`),
          back),
        h('p', { class: 'muted small' },
          `打印与下载都不算再次生成或重打，不另记记录，凭条上的${rc.reprintNo ? '重打次数' : '内容'}也不变。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。`),
        h('p', { class: 'muted small' }, '这里下载的是最近一次给出的凭条。以前某一次重打的凭条，请在详情页“凭条生成记录”里下载那一条。'))),
    h('div', { class: 'paper' }, receiptTree(rc)));
}

// ---------- 打印预览、下载文件用浏览器打开的样子 ----------
function fileChrome(text, back) {
  const a = h('a', { href: back }, '← 回到上一页');
  a.style.color = '#9fd8bd';
  return h('div', { class: 'file-chrome' }, text, a);
}
function renderFile() {
  const s = readHash();
  const o = ORDERS[s.id];
  const acc = ACCOUNTS[s.r];
  const hist = o ? historyOf(s.id, s.ops, acc) : [];
  if (s.kind === 'rec') { renderRecordFile(s, o, acc, hist); return; }
  const rc = currentReceipt(s.id, hist);
  const back = hrefOf('receipt.html', { ...s, kind: '' });
  document.title = s.kind === 'file' ? `〔寄养〕盆栽交接凭条 · ${s.id}` : `〔寄养〕打印预览 · ${s.id}`;
  if (!rc) { document.body.replaceChildren(h('p', {}, '没有凭条。')); return; }
  if (s.kind === 'file') {
    document.body.className = 'file-view';
    const wrap = h('div', { class: 'rc-file-wrap' }, receiptTree(rc));
    wrap.style.padding = '5mm';
    document.body.replaceChildren(
      fileChrome(h('span', {}, '原型示意：下载得到的文件 ', h('b', {}, rc.fileName), ' 用浏览器打开的样子（最近一次给出的凭条，与现有相同）；下载不另记记录，重打次数不变'), back),
      wrap);
  } else {
    document.body.className = 'print-preview';
    const sheet = h('div', { class: 'sheet' }, receiptTree(rc));
    sheet.style.marginTop = '24px';
    document.body.replaceChildren(
      fileChrome(h('span', {}, '原型示意：点“打印”调出浏览器打印，只印凭条（纸宽 76 毫米、页边距 5 毫米）；打印不另记记录，重打次数不变'), back),
      sheet);
  }
}

/** 按记录下载（kind=rec&n=N）：先按下载那一刻的账号与单子状态判断，再取那一次重打的留底。 */
function renderRecordFile(s, o, acc, hist) {
  const back = hrefOf('order.html', { r: s.r, id: s.id, ops: s.ops });
  const n = Number(s.n);
  const rec = hist.find((e) => e.t === 'r' && e.n === n);
  document.title = `〔寄养〕盆栽交接凭条 · 第 ${n} 次打印`;
  const plain = (title, ...lines) => {
    document.body.className = 'file-view';
    const box = h('div', { class: 'card receipt-state dl-fail' }, h('h1', {}, title), lines.map((t) => h('p', {}, t)),
      h('p', {}, h('a', { class: 'btn', href: back }, '返回寄养单详情')));
    box.style.margin = '24px';
    box.style.maxWidth = '640px';
    document.body.replaceChildren(fileChrome(h('span', {}, '原型示意：点了“下载”但没有下载到文件时看到的页面'), back), box);
  };
  if (!o || !rec) { plain('没有这条重打记录', `寄养单 ${s.id} 没有第 ${n} 次重打的记录。`); return; }
  const d = denyOf(acc, o);
  if (d) { plain('不能下载凭条', denyText(d, o, acc, '下载'), '没有下载到文件；凭条记录与重打次数不变。'); return; }
  if (rec.legacy) { plain('这次重打没有留底', `第 ${n} 次重打在 ${LAUNCH_TEXT}以前（本功能上线前），当时没有留底，不能下载。`); return; }
  if (s.err) {
    plain('没有下载到凭条', '读取这一次的留底时出错，请稍后再试。凭条记录与重打次数不变。');
    document.querySelector('.dl-fail h1').append(pendTag('R9'));
    return;
  }
  const wrap = h('div', { class: 'rc-file-wrap' }, receiptTree(rec.snap));
  wrap.style.padding = '5mm';
  document.body.className = 'file-view';
  document.body.replaceChildren(
    fileChrome(h('span', {}, '原型示意：在记录上点“下载”直接下载文件 ', h('b', {}, rec.snap.fileName), pendTag('R2'), pendTag('R3'),
      `，这里是用浏览器打开它的样子：重打那一刻（${atText(rec.at)}）给出的凭条原样，只含凭条，可脱离系统打印。下载不另记记录，记录条数与累计重打次数不变。`), back),
    wrap);
}

window.addEventListener('hashchange', () => window.render && window.render());
window.render = { order: renderOrder, receipt: renderReceipt, file: renderFile }[document.body.dataset.page];
if (window.render) window.render();
