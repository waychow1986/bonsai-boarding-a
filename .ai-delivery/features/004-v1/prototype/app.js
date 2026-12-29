// 寄养单查询、分页和导出 · 界面原型脚本（数据写死，不连后端）
(function () {
  'use strict';
  var DATA = window.PROTO_DATA;
  var TODAY = DATA.today;
  var body = document.body;
  var PAGE = body.getAttribute('data-page');
  var ROLE = body.getAttribute('data-role') || 'qt';
  var USERS = {
    qt: { role: '前台', cls: '', name: '王敏', login: 'qiantai01' },
    zg: { role: '主管', cls: 'mgr', name: '陈静', login: 'zhuguan01' }
  };
  var STATUS = [
    { k: 'all', label: '全部' },
    { k: 'boarding', label: '在养', cls: 'st-zy' },
    { k: 'awaiting_pickup', label: '待取', cls: 'st-dq' },
    { k: 'custody', label: '代管', cls: 'st-dg', hot: true },
    { k: 'pending_disposal', label: '待处置', cls: 'st-dc', hot: true },
    { k: 'closed', label: '已结束', cls: 'st-js' },
    { k: 'voided', label: '已作废', cls: 'st-zf' }
  ];
  var STATUS_RANK = { '待处置': 0, '代管': 1, '待取': 2, '在养': 3, '已结束': 4, '已作废': 5 };
  var SORTS = [
    { k: 'checkin_desc', label: '进园日：从新到旧' },
    { k: 'checkin_asc', label: '进园日：从旧到新' },
    { k: 'status', label: '按状态', title: '待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废' }
  ];
  var PERS = ['20', '50', '100'];
  var PARAM_NAMES = { status: '状态', nursery: '苗圃', id: '寄养单号', phone: '客户电话', per: '每页条数', sort: '排序', page: '页码' };
  var PROTO_PARAMS = ['demo']; // 原型专用（演示 5000 张单），不属于列表条件

  // ---------- 工具 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var DTF = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  var DTF_MD = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  var DTF_WD = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' });
  function toDate(iso) { return new Date(iso + 'T00:00:00Z'); }
  // 页面显示日期：用浏览器自带的 Intl.DateTimeFormat（组织决策），拼成 YYYY-MM-DD 与现有页面一致
  function fd(iso) {
    if (!iso) return '—';
    var p = {};
    DTF.formatToParts(toDate(iso)).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }
  function fmd(iso) { return DTF_MD.format(toDate(iso)); }
  function days(a, b) { return Math.round((toDate(b) - toDate(a)) / 86400000); }
  function maskPhone(p) { return p ? p.slice(0, 3) + '****' + p.slice(7) : ''; }
  function tbd(n, title) { return '<span class="tbd" title="' + esc(title) + '">待定 ' + n + '</span>'; }
  var RULES = {
    R1: '没有客户资料的单子（补录没覆盖到的），列表与详情的姓名、电话处怎么显示。推荐：显示“—”。备选：留白；显示“未登记”。',
    R2: '导出文件的格式与名字。推荐：.xlsx，文件名“寄养单_导出日期.xlsx”，工作表名“寄养单”。备选：.csv（UTF-8 带 BOM，Excel 能直接打开）。',
    R3: '导出进行中的行为。推荐：按钮显示“正在导出…”，不能同时再发起一次；在列表里翻页、换条件不影响这次导出；离开列表页（打开详情、退出）会取消导出。备选：离开列表页也继续，回到列表时提供下载。',
    R4: '一次导出的数量上限。推荐：不设上限（5000 张须 60 秒内完成）。备选：上限 10000 张，超过时提示缩小查询条件。',
    R5: '页面上客户电话的写法。推荐：11 位连写（13812345678），与前台输入的一致。备选：分成 3-4-4 段显示（138 1234 5678）。',
    R6: '补录表格的文件格式。推荐：CSV（UTF-8），三列，第一行表头“单号,客户姓名,客户电话”。备选：.xlsx，第一个工作表。',
    R7: '补录问题清单里的“行号”怎么数。推荐：按表格里的行号，表头是第 1 行，第一条数据是第 2 行（用 Excel 打开能直接对上）。备选：数据行从第 1 行数起。'
  };
  function T(n) { return tbd(n, n + '：' + RULES[n]); }

  // ---------- 数据 ----------
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function addDays(iso, n) { var d = toDate(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function bigData(base) {
    // 演示“查询结果很多”：在 120 张之外补足到 5000 张（2024 年起的已结束单为主）
    var r = mulberry(5000), out = base.slice(), seq = {};
    var sur = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何林高罗郑梁谢宋唐许韩冯邓', giv = ['建华', '秀英', '海燕', '志强', '丽娟', '国平', '晓东', '玉兰', '文静', '伟', '敏', '磊', '婷', '军', '红梅'];
    var nurs = ['LS', 'LS', 'QS', 'QS', 'HQ'];
    for (var i = out.length; i < 5000; i++) {
      var ci = addDays('2024-01-02', Math.floor(r() * 860));
      var pk = addDays(ci, 7 + Math.floor(r() * 50));
      var n = nurs[Math.floor(r() * nurs.length)], y = ci.slice(2, 4), k = n + y;
      seq[k] = (seq[k] || 3000) + 1;
      var ph = '1' + (3 + Math.floor(r() * 7)) + String(Math.floor(r() * 1e9)).padStart(9, '0');
      out.push({ id: 'JY' + y + n + seq[k], nursery: n, checkIn: ci, pickupDate: pk, checkOut: addDays(pk, Math.floor(r() * 4)), orderedOn: ci,
        status: '已结束', potCount: 1 + Math.floor(r() * 4), name: sur[Math.floor(r() * sur.length)] + giv[Math.floor(r() * giv.length)], phone: ph,
        formerIds: [], idSource: 'system', noticeCount: 0, pots: [] });
    }
    return out;
  }
  function allOrders(demo) {
    var base = DATA.orders.filter(function (o) { return !o.hidden; });
    return demo === '5000' ? bigData(base) : base;
  }
  function findOrder(id) {
    for (var i = 0; i < DATA.orders.length; i++) if (DATA.orders[i].id === id) return DATA.orders[i];
    return null;
  }
  var NURSERIES = ['HQ', 'LS', 'QS'];

  // ---------- 列表条件（原型把条件放在地址的 # 之后，实际系统放在查询参数里） ----------
  function parseHash(h) {
    var sp = new URLSearchParams((h || location.hash).replace(/^#/, ''));
    var raw = {}, errs = [], q = { status: 'all', nursery: '', id: '', phone: '', per: '20', sort: 'checkin_desc', page: 1, demo: '' };
    sp.forEach(function (v, k) { (raw[k] = raw[k] || []).push(v); });
    Object.keys(raw).forEach(function (k) {
      var vals = raw[k], v = vals[0];
      if (PROTO_PARAMS.indexOf(k) >= 0) { q[k] = v; return; }
      if (!PARAM_NAMES[k]) { errs.push({ k: k, msg: '“' + k + '”不是列表认识的条件' }); return; }
      if (vals.length > 1) { errs.push({ k: k, msg: PARAM_NAMES[k] + '出现了不止一次' }); return; }
      if (k === 'phone') v = v.trim();
      if (v === '') { errs.push({ k: k, msg: PARAM_NAMES[k] + '为空' }); return; }
      if (k === 'status' && !STATUS.some(function (s) { return s.k === v; })) errs.push({ k: k, msg: '状态不是可选的取值' });
      else if (k === 'nursery' && NURSERIES.indexOf(v) < 0) errs.push({ k: k, msg: '没有这个苗圃' });
      else if (k === 'phone' && !/^(\d{11}|\d{4})$/.test(v)) errs.push({ k: k, msg: '客户电话须为 11 位手机号或手机号后四位数字' });
      else if (k === 'per' && PERS.indexOf(v) < 0) errs.push({ k: k, msg: '每页条数只能是 20、50、100' });
      else if (k === 'sort' && !SORTS.some(function (s) { return s.k === v; })) errs.push({ k: k, msg: '排序只能是“进园日从新到旧”“进园日从旧到新”“按状态”' });
      else if (k === 'page' && !/^[1-9]\d*$/.test(v)) errs.push({ k: k, msg: '页码须为正整数' });
      else q[k] = k === 'page' ? parseInt(v, 10) : v;
    });
    return { q: q, errs: errs, raw: raw };
  }
  function toHash(q, over) {
    var o = Object.assign({}, q, over || {}), sp = new URLSearchParams();
    if (o.status !== 'all') sp.set('status', o.status);
    if (o.nursery) sp.set('nursery', o.nursery);
    if (o.id) sp.set('id', o.id);
    if (o.phone) sp.set('phone', o.phone);
    if (o.per !== '20') sp.set('per', o.per);
    if (o.sort !== 'checkin_desc') sp.set('sort', o.sort);
    if (o.page > 1) sp.set('page', String(o.page));
    if (o.demo) sp.set('demo', o.demo);
    var s = sp.toString();
    return s ? '#' + s : '#';
  }
  function withRaw(h, k, v) { var sp = new URLSearchParams(h.replace(/^#/, '')); sp.set(k, v); return '#' + sp.toString(); }
  function statusLabel(k) { for (var i = 0; i < STATUS.length; i++) if (STATUS[i].k === k) return STATUS[i].label; return ''; }
  function stCls(label) { for (var i = 0; i < STATUS.length; i++) if (STATUS[i].label === label) return STATUS[i].cls; return ''; }

  // 按苗圃、单号、电话筛选（状态标签计数也按这几项统计，不受状态条件影响）
  function baseFilter(list, q) {
    return list.filter(function (o) {
      if (q.nursery && o.nursery !== q.nursery) return false;
      if (q.id && o.id !== q.id && (o.formerIds || []).indexOf(q.id) < 0) return false;
      if (q.phone) {
        if (!o.phone) return false;
        if (q.phone.length === 11 ? o.phone !== q.phone : o.phone.slice(7) !== q.phone) return false;
      }
      return true;
    });
  }
  function sortList(list, sort) {
    var a = list.slice();
    function byId(x, y) { return x.id < y.id ? -1 : x.id > y.id ? 1 : 0; }
    if (sort === 'checkin_desc') a.sort(function (x, y) { return x.checkIn < y.checkIn ? 1 : x.checkIn > y.checkIn ? -1 : byId(x, y); });
    else if (sort === 'checkin_asc') a.sort(function (x, y) { return x.checkIn < y.checkIn ? -1 : x.checkIn > y.checkIn ? 1 : byId(x, y); });
    else a.sort(function (x, y) {
      var r = STATUS_RANK[x.status] - STATUS_RANK[y.status];
      if (r) return r;
      var kx, ky, desc = false;
      if (x.status === '已结束') { kx = x.checkOut; ky = y.checkOut; desc = true; }
      else if (x.status === '已作废') { kx = x.voidedOn; ky = y.voidedOn; desc = true; }
      else { kx = x.pickupDate; ky = y.pickupDate; }
      if (kx !== ky) return (kx < ky ? -1 : 1) * (desc ? -1 : 1);
      return byId(x, y);
    });
    return a;
  }
  function query(q) {
    var all = allOrders(q.demo);
    var base = baseFilter(all, q);
    var counts = { all: base.length };
    STATUS.forEach(function (s) { if (s.k !== 'all') counts[s.k] = base.filter(function (o) { return o.status === s.label; }).length; });
    var rows = q.status === 'all' ? base : base.filter(function (o) { return o.status === statusLabel(q.status); });
    rows = sortList(rows, q.sort);
    var per = parseInt(q.per, 10), total = rows.length, pages = Math.max(1, Math.ceil(total / per));
    return { counts: counts, rows: rows, total: total, per: per, pages: pages };
  }
  function progress(o) {
    if (o.status === '在养') return '还有 ' + days(TODAY, o.pickupDate) + ' 天到约定取回日';
    if (o.status === '待取') {
      var k = days(o.pickupDate, TODAY);
      return k === 0 ? '今天到约定取回日，6 天后转代管' : '过约定取回日第 ' + k + ' 天，' + (6 - k) + ' 天后转代管';
    }
    if (o.status === '代管') return '代管第 ' + (days(o.pickupDate, TODAY) - 5) + ' 个养护日';
    if (o.status === '待处置') return fd(o.transferredOn) + ' 转入';
    if (o.status === '已结束') return fd(o.checkOut) + ' 出园';
    return fd(o.voidedOn) + ' 作废';
  }
  function custName(o) { return o.name ? esc(o.name) : '<span class="cust-none">—</span>'; }
  function custPhone(o, q) {
    if (!o.phone) return '<span class="cust-none">—</span>';
    if (q && q.phone) {
      if (q.phone.length === 11) return '<mark>' + o.phone + '</mark>';
      return o.phone.slice(0, 7) + '<mark>' + o.phone.slice(7) + '</mark>';
    }
    return o.phone;
  }

  // ---------- 页面外壳 ----------
  function weekday(iso) { return DTF_WD.format(toDate(iso)); }
  function protoBar(extra) {
    return '<div class="proto-bar"><span>界面原型 · 数据写死 · 演示用“今天”= <span class="today">' + fd(TODAY) + ' ' + weekday(TODAY) +
      '</span> · 黄色虚线框“待定 Rn”是等产品负责人决定的规则' + (extra || '') + '</span><a href="index.html">返回原型目录</a></div>';
  }
  function topbar(listHref) {
    var u = USERS[ROLE];
    return '<header class="topbar"><span class="brand">苗圃寄养</span><nav aria-label="主导航"><a class="on" href="' + listHref + '">寄养单</a></nav>' +
      '<span class="user"><span class="role ' + u.cls + '">' + u.role + '</span>' + u.name + '（' + u.login + '）<a href="login.html#out">退出</a></span></header>';
  }
  function otherRoleLink(file) {
    var other = ROLE === 'qt' ? 'zg' : 'qt';
    return ' · <a href="' + other + '-' + file + location.hash + '">换成' + USERS[other].role + '账号看这一页</a>';
  }
  var VER_LINE = '<div class="ver-line" id="status-rules">状态按 <span class="ver v2">新口径（第 2 版，2027 年 3 月 1 日起）</span> 判断：约定取回日之后第 1～5 个养护日待取，第 6 个起代管。</div>';

  // ---------- 寄养单列表 ----------
  var exportJob = null; // 进行中的导出（在列表内翻页、换条件不影响）

  function renderList() {
    var parsed = parseHash(), q = parsed.q, errs = parsed.errs;
    var bad = {};
    errs.forEach(function (e) { bad[e.k] = e.msg; });
    var html = protoBar(otherRoleLink('orders.html')) + topbar(ROLE + '-orders.html') + '<main>';
    var res = errs.length ? null : query(q);
    if (res && q.page > res.pages) { errs.push({ k: 'page', msg: '页码超出总页数（共 ' + res.pages + ' 页）' }); bad.page = errs[errs.length - 1].msg; res = null; }

    // 标题与导出
    html += '<div class="page-head"><div><h1>寄养单</h1>' + (q.demo === '5000' ? '<span class="tag fill">演示：查询结果很多（5000 张）</span>' : '') + '</div><div class="actions">';
    if (ROLE === 'zg') {
      var busy = exportJob && !exportJob.done;
      html += '<button type="button" class="btn primary" id="export-btn"' + (busy || !res ? ' disabled' : '') + '>' + (busy ? '正在导出…' : '导出 Excel') + '</button>' +
        '<span class="btn-help">导出当前查询结果的全部 ' + (res ? res.total : '') + ' 张单，不只是这一页</span>';
    } else {
      html += '<button type="button" class="btn" disabled aria-describedby="export-why">导出 Excel</button><span class="btn-help" id="export-why">只有主管可以导出</span>';
    }
    html += '</div></div>';
    html += '<div id="export-area">' + exportBox() + '</div>';

    html += '<div class="card">' + VER_LINE + '<div class="spacer"></div>';
    // 状态标签
    if (res) {
      html += '<div class="tabs" role="tablist" aria-label="状态筛选">';
      STATUS.forEach(function (s) {
        html += '<a role="tab" aria-selected="' + (q.status === s.k) + '" class="' + (q.status === s.k ? 'on ' : '') + (s.hot && res.counts[s.k] ? 'hot' : '') + '" href="' +
          toHash(q, { status: s.k, page: 1 }) + '">' + s.label + '<span class="cnt">' + res.counts[s.k] + '</span></a>';
      });
      html += '</div>';
    }
    // 查询条件
    var rawPhone = parsed.raw.phone ? parsed.raw.phone[0] : '';
    var rawId = parsed.raw.id ? parsed.raw.id[0] : '';
    html += '<form class="toolbar" id="qform" autocomplete="off">' +
      '<select aria-label="苗圃" name="nursery"' + (bad.nursery ? ' class="bad"' : '') + '><option value="">全部苗圃</option>' +
      NURSERIES.map(function (n) { return '<option' + (q.nursery === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select>' +
      '<input type="text" name="id" placeholder="输入完整寄养单号查找" aria-label="寄养单号" value="' + esc(bad.id ? '' : rawId) + '">' +
      '<span class="phone-field"><input type="text" name="phone" inputmode="numeric" maxlength="20" placeholder="客户电话：11 位手机号或后四位" aria-label="客户电话"' +
      ' value="' + esc(rawPhone.trim()) + '"' + (bad.phone ? ' class="bad" aria-invalid="true" aria-describedby="phone-err"' : '') + '>' +
      (bad.phone ? '<span class="ferr" id="phone-err">' + esc(bad.phone) + '</span>' : '') + '</span>' +
      '<button class="btn" type="submit">查找</button>' +
      (q.nursery || q.id || q.phone || q.status !== 'all' || errs.length ? '<a href="' + toHash({ status: 'all', nursery: '', id: '', phone: '', per: q.per, sort: q.sort, page: 1, demo: q.demo }) + '">清空查找条件</a>' : '') +
      '</form>';

    var ctrls = '<span class="list-ctrls">' +
      '<label class="inl">排序 <select class="sm' + (bad.sort ? ' bad' : '') + '" id="sort" name="sort" aria-label="排序">' + (bad.sort ? '<option selected disabled>不合要求</option>' : '') +
      SORTS.map(function (s) { return '<option value="' + s.k + '"' + (q.sort === s.k && !bad.sort ? ' selected' : '') + (s.title ? ' title="' + esc(s.title) + '"' : '') + '>' + esc(s.label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="inl">每页 <select class="sm' + (bad.per ? ' bad' : '') + '" id="per" name="per" aria-label="每页条数">' + (bad.per ? '<option selected disabled>不合要求</option>' : '') +
      PERS.map(function (p) { return '<option' + (q.per === p && !bad.per ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select> 条</label>' +
      '</span>';
    if (!res) {
      html += '<div class="result-line"><span></span>' + ctrls + '</div>';
      html += '<div class="alert err" role="alert"><b>列表条件不合要求</b>，列表没有显示：<ul>' +
        errs.map(function (e) { return '<li>' + esc(e.msg) + (PARAM_NAMES[e.k] ? '（条件：' + PARAM_NAMES[e.k] + '）' : '') + '</li>'; }).join('') +
        '</ul><div class="small" style="margin-top:6px">请改正上面标红的条件后重新查找，或 <a href="' + toHash({ status: 'all', nursery: '', id: '', phone: '', per: '20', sort: 'checkin_desc', page: 1, demo: q.demo }) + '">回到默认列表</a>。</div></div>';
    } else {
      html += resultTable(q, res, ctrls);
    }
    html += '</div></main>';
    body.innerHTML = html;
    bindList(q);
  }

  function condText(q) {
    var t = [];
    if (q.status !== 'all') t.push('状态：' + statusLabel(q.status));
    if (q.nursery) t.push('苗圃：' + q.nursery);
    if (q.id) t.push('单号：' + q.id);
    if (q.phone) t.push(q.phone.length === 11 ? '客户电话：' + q.phone : '电话后四位：' + q.phone);
    return t;
  }
  function sortLabel(k) { for (var i = 0; i < SORTS.length; i++) if (SORTS[i].k === k) return k === 'status' ? '按状态排序（待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废）' : SORTS[i].label; return ''; }

  function resultTable(q, res, ctrls) {
    var from = (q.page - 1) * res.per, rows = res.rows.slice(from, from + res.per);
    var conds = condText(q);
    var html = '<div class="result-line"><span>共 <b>' + res.total + '</b> 张单' + (res.total ? ' · 第 ' + (from + 1) + '–' + (from + rows.length) + ' 张' : '') +
      ' · ' + esc(sortLabel(q.sort)) + '</span><span class="conds">' +
      (conds.length ? '查找条件：' + conds.map(function (c) { return '<span class="tag">' + esc(c) + '</span>'; }).join(' ') : '<span class="muted">没有查找条件</span>') + '</span><span class="grow"></span>' + ctrls + '</div>';
    if (!res.total) {
      var why = q.phone ? (q.phone.length === 11 ? '没有客户电话为 ' + esc(q.phone) + ' 的寄养单' : '没有客户电话后四位为 ' + esc(q.phone) + ' 的寄养单') : '没有符合条件的寄养单';
      return html + '<div class="empty"><div class="icon">🪴</div><p>' + why + (q.status !== 'all' && q.phone ? '（当前只看“' + statusLabel(q.status) + '”，可以切到“全部”再看）' : '') + '。</p>' +
        (q.phone ? '<p class="small">还没有补录客户资料的单子按电话查不到，可以改用寄养单号查找。</p>' : '') + '</div>';
    }
    var back = encodeURIComponent(location.hash.replace(/^#/, ''));
    html += '<div class="table-wrap"><table class="list" aria-label="寄养单列表"><thead><tr><th>寄养单号</th><th class="newcol">客户姓名</th><th class="newcol">客户电话 ' + T('R5') + '</th>' +
      '<th>苗圃</th><th>进园日</th><th>约定取回日</th><th>出园日</th><th class="num">盆数</th><th>状态</th><th>进度</th><th>最近通知</th><th></th></tr></thead><tbody>';
    var noCustShown = false;
    rows.forEach(function (o) {
      var href = ROLE + '-order.html#id=' + encodeURIComponent(o.id) + '&back=' + back;
      var notes = [];
      if (q.id && o.id !== q.id) notes.push('<div class="renamed found-by">按原单号找到：' + esc(q.id) + ' 已于 ' + fd(o.movedOn) + '转苗圃改为 ' + esc(o.id) + '</div>');
      if (o.idSource === 'legacy') notes.push('<span class="tag">旧单号</span>');
      if (o.renewedFrom) notes.push('<span class="tag">续自 ' + esc(o.renewedFrom) + '</span>');
      if (o.pause && o.pause.startsOn <= TODAY && TODAY <= o.pause.returnsOn) notes.push('<span class="tag pause">参展中 · ' + fmd(o.pause.returnsOn) + '回园</span>');
      var nameCell = custName(o);
      if (!o.name && !noCustShown) { nameCell += ' ' + T('R1'); noCustShown = true; }
      html += '<tr' + (o.status === '已作废' ? ' class="void"' : '') + '><td class="wrap"><a class="ono" href="' + href + '">' + esc(o.id) + '</a>' +
        (notes.length ? '<div class="id-notes">' + notes.join('') + '</div>' : '') + '</td>' +
        '<td class="newcol">' + nameCell + '</td><td class="newcol ono">' + custPhone(o, q) + '</td>' +
        '<td>' + o.nursery + '</td><td>' + fd(o.checkIn) + '</td><td>' + fd(o.pickupDate) + '</td><td>' + fd(o.checkOut) + '</td>' +
        '<td class="num">' + o.potCount + '</td><td><span class="st ' + stCls(o.status) + '">' + o.status + '</span></td><td class="wrap">' + progress(o) + '</td>' +
        '<td>' + (o.noticeCount ? fd(o.lastNotice) + '（共 ' + o.noticeCount + ' 次）' : '<span class="muted">未记录</span>') + '</td>' +
        '<td><a href="' + href + '" aria-label="查看 ' + esc(o.id) + '">查看</a></td></tr>';
    });
    html += '</tbody></table></div>' + pager(q, res);
    return html;
  }

  function pager(q, res) {
    var n = res.pages, p = q.page, out = '<nav class="pager" aria-label="分页"><span class="muted">共 ' + res.total + ' 张 · ' + n + ' 页</span>';
    out += p > 1 ? '<a href="' + toHash(q, { page: p - 1 }) + '">上一页</a>' : '<a class="dis" aria-disabled="true">上一页</a>';
    var shown = [], last = 0;
    for (var i = 1; i <= n; i++) if (i <= 2 || i > n - 2 || Math.abs(i - p) <= 2) shown.push(i);
    shown.forEach(function (i) {
      if (i - last > 1) out += '<span class="gap">…</span>';
      out += i === p ? '<span class="cur" aria-current="page">' + i + '</span>' : '<a href="' + toHash(q, { page: i }) + '" aria-label="第 ' + i + ' 页">' + i + '</a>';
      last = i;
    });
    out += p < n ? '<a href="' + toHash(q, { page: p + 1 }) + '">下一页</a>' : '<a class="dis" aria-disabled="true">下一页</a>';
    if (n > 7) out += '<form id="jump" class="inline-form" style="margin-left:8px">跳到第 <input type="text" inputmode="numeric" name="p" aria-label="页码" style="width:56px;min-width:0"> 页 <button class="btn small" type="submit">跳转</button></form>';
    return out + '</nav>';
  }

  // ---------- 导出（主管） ----------
  var FILE_NAME = '寄养单_' + fd(TODAY) + '.xlsx';
  function exportBox() {
    var j = exportJob;
    if (!j) return '';
    var conds = condText(j.q), ct = (conds.length ? conds.join('，') : '没有查找条件') + '；' + sortLabel(j.q.sort);
    if (j.none) return '<div class="export-box none" role="status"><b>没有可导出的单子</b>：按当前条件（' + esc(ct) + '）查出 0 张寄养单，没有生成文件。</div>';
    if (!j.done) {
      var pct = Math.min(100, Math.floor(j.progress * 100));
      return '<div class="export-box" role="status" aria-live="polite"><b>正在导出 ' + j.total + ' 张寄养单</b> ' + T('R3') + T('R4') +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="small">已写入 ' + Math.floor(j.total * j.progress) + ' / ' + j.total + ' 行。导出的是点“导出”那一刻的条件（' + esc(ct) + '）查出的全部单子。' +
        '导出进行中可以照常滚动、翻页、切换状态标签和条件，不影响这次导出；离开寄养单列表（例如打开单子详情、退出）会取消这次导出。</div></div>';
    }
    var href = 'export-preview.html' + toHash(j.q, { page: 1 });
    return '<div class="export-box done" role="status"><b>导出完成</b>：' + esc(FILE_NAME) + T('R2') + '，共 ' + j.total + ' 行数据（另有 1 行表头），用时 ' + j.secs + ' 秒。' +
      '<div class="small">文件已开始下载。条件：' + esc(ct) + '。文件中的客户电话已脱敏（如 138****5678），页面上的显示不受影响。' +
      ' <a href="' + href + '">（原型）看文件内容</a> · <a href="#" id="export-dismiss">关闭提示</a></div></div>';
  }
  function refreshExport() {
    var area = document.getElementById('export-area');
    if (area) area.innerHTML = exportBox();
    var btn = document.getElementById('export-btn');
    if (btn) { var busy = exportJob && !exportJob.done && !exportJob.none; btn.disabled = !!busy; btn.textContent = busy ? '正在导出…' : '导出 Excel'; }
    var d = document.getElementById('export-dismiss');
    if (d) d.onclick = function (e) { e.preventDefault(); exportJob = null; refreshExport(); };
  }
  function startExport(q) {
    var res = query(q);
    var snap = Object.assign({}, q, { page: 1 });
    if (!res.total) { exportJob = { q: snap, none: true, done: true }; refreshExport(); return; }
    // 原型按行数模拟耗时：120 张约 2 秒，5000 张约 9 秒（验收界限 60 秒内）
    var ms = Math.min(9000, 1500 + res.total * 1.5), t0 = Date.now();
    exportJob = { q: snap, total: res.total, progress: 0, done: false };
    refreshExport();
    var job = exportJob;
    var timer = setInterval(function () {
      if (exportJob !== job) { clearInterval(timer); return; }
      job.progress = Math.min(1, (Date.now() - t0) / ms);
      if (job.progress >= 1) { job.done = true; job.secs = Math.max(1, Math.round((Date.now() - t0) / 1000)); clearInterval(timer); }
      refreshExport();
    }, 200);
  }

  function sel(id) { return document.getElementById(id); }
  function bindList(q) {
    var f = document.getElementById('qform');
    if (f) {
      f.onsubmit = function (e) {
        e.preventDefault();
        var phone = f.phone.value.trim();
        var h = toHash(q, { nursery: f.nursery.value, id: f.id.value.trim(), phone: '', page: 1, sort: sel('sort').value, per: sel('per').value });
        // 电话不合要求时也照样写进地址，由列表按“条件不合要求”处理（提示、不显示列表）
        location.hash = phone ? withRaw(h, 'phone', phone) : h;
      };
      sel('sort').onchange = sel('per').onchange = function () { f.onsubmit({ preventDefault: function () {} }); };
    }
    var jf = document.getElementById('jump');
    if (jf) jf.onsubmit = function (e) { e.preventDefault(); location.hash = withRaw(toHash(q, { page: 1 }), 'page', jf.p.value.trim()); };
    var b = document.getElementById('export-btn');
    if (b) b.onclick = function () { if (!(exportJob && !exportJob.done)) startExport(q); };
    refreshExport();
  }

  // ---------- 单子详情 ----------
  function hashParams() { return new URLSearchParams(location.hash.replace(/^#/, '')); }
  function flow(o) {
    var steps = ['在养', '待取', '代管', '待处置', '已结束'], cur = steps.indexOf(o.status);
    if (o.status === '已作废') return '<p class="muted">这张单已作废。</p>';
    return '<ol class="flow">' + steps.map(function (s, i) {
      var cls = i < cur ? 'done' : i === cur ? 'cur' : '';
      if (o.status === '已结束' && i > 0 && i < 4) cls = 'skip';
      return '<li class="stp ' + cls + '">' + s + '</li>';
    }).join('') + '</ol>';
  }
  function custCard(o, note) {
    return '<div class="card cust-card" style="border-left:4px solid #8fbfa8"><h2>客户</h2><dl class="kv">' +
      '<dt>客户姓名</dt><dd>' + custName(o) + (o.name ? '' : ' ' + T('R1')) + '</dd>' +
      '<dt>客户电话</dt><dd class="ono">' + (o.phone ? o.phone : '<span class="cust-none">—</span>') + '</dd></dl>' +
      (o.name ? '' : '<p class="small muted" style="margin:8px 0 0">这张单还没有补录客户资料，按客户电话查不到。客户资料由运维补录，网页上不能填写。</p>') +
      (note || '') + '</div>';
  }
  function renderOrder() {
    var hp = hashParams(), id = hp.get('id'), back = hp.get('back') || '', o = findOrder(id);
    var listHref = ROLE + '-orders.html' + (back ? '#' + back : '');
    var html = protoBar(otherRoleLink('order.html')) + topbar(listHref) + '<main>';
    if (!o) { body.innerHTML = html + '<div class="card empty"><p>没有这张寄养单。</p><a href="' + listHref + '">回到寄养单列表</a></div></main>'; return; }
    html += '<div class="crumb"><a href="' + listHref + '">寄养单</a> › ' + esc(o.id) + (back ? '（返回时保留列表的查找条件、排序与页码）' : '') + '</div>';
    if (hp.get('renewed')) html += '<div class="alert ok">已办理续寄，新单 ' + esc(o.id) + ' 已生成，续自 ' + esc(o.renewedFrom) + '；客户姓名与电话沿用原单。</div>';
    var canRenew = ['在养', '待取', '代管'].indexOf(o.status) >= 0 && !o.hidden;
    html += '<div class="page-head"><div class="big"><h1><span class="ono">' + esc(o.id) + '</span> <span class="st ' + stCls(o.status) + '">' + o.status + '</span></h1>' +
      '<span class="muted">' + progress(o) + '</span></div><div class="actions">' +
      (o.status === '已结束' ? '<button class="btn" type="button">查看结算明细</button>' : '') +
      (o.status !== '已结束' && o.status !== '已作废' ? '<button class="btn" type="button">登记出园</button>' : '') +
      (canRenew && DATA.orders.some(function (x) { return x.hidden && x.renewedFrom === o.id; }) ? '<a class="btn" href="' + ROLE + '-renew.html#id=' + encodeURIComponent(o.id) + '&back=' + encodeURIComponent(back) + '">办理续寄</a>' : canRenew ? '<button class="btn" type="button">办理续寄</button>' : '') +
      '</div></div>';
    if (o.pause && o.pause.startsOn <= TODAY && TODAY <= o.pause.returnsOn) html += '<div class="pause-banner">盆栽外出参展，' + fmd(o.pause.returnsOn) + '回园；暂停期间不计养护日，回园前不能出园或续寄。</div>';
    html += custCard(o);
    html += '<div class="grid2"><div class="card"><h2>寄养信息</h2><dl class="kv">' +
      '<dt>寄养单号</dt><dd class="ono">' + esc(o.id) + ' <span class="tag">' + (o.idSource === 'legacy' ? '旧单号' : '系统给号') + '</span></dd>' +
      '<dt>苗圃</dt><dd>' + o.nursery + '</dd>' +
      (o.formerIds && o.formerIds.length ? '<dt>转苗圃</dt><dd class="small">原单号 ' + esc(o.formerIds[0]) + '（已停用）；' + fd(o.movedOn) + '由 陈静 从苗圃 LS 转入 ' + o.nursery + '，单号改为 ' + esc(o.id) + '</dd>' : '') +
      '<dt>下单日期</dt><dd>' + fd(o.orderedOn) + '</dd><dt>进园日</dt><dd>' + fd(o.checkIn) + '</dd><dt>约定取回日</dt><dd>' + fd(o.pickupDate) + '</dd>' +
      '<dt>出园日</dt><dd>' + fd(o.checkOut) + '</dd>' +
      (o.renewedFrom ? '<dt>续自</dt><dd><a class="ono" href="' + ROLE + '-order.html#id=' + o.renewedFrom + '">' + o.renewedFrom + '</a></dd>' : '') +
      (o.renewedTo ? '<dt>续成</dt><dd><a class="ono" href="' + ROLE + '-order.html#id=' + o.renewedTo + '">' + o.renewedTo + '</a></dd>' : '') +
      '</dl></div><div class="card"><h2>状态</h2>' + flow(o) + (o.status === '已结束' || o.status === '已作废' ? '' : VER_LINE) + '</div></div>';
    html += '<div class="card"><h2>盆栽（' + o.potCount + ' 盆）</h2><table><thead><tr><th>#</th><th class="num">盆径（厘米）</th><th class="num">日单价（元）</th><th></th></tr></thead><tbody>' +
      (o.pots || []).map(function (p, i) { return '<tr><td>' + (i + 1) + '</td><td class="num">' + p.d + '</td><td class="num">' + p.price + '</td><td>' + (p.d >= 35 && o.status !== '已结束' ? '<span class="tag big">大盆 ×1.5</span>' : '') + '</td></tr>'; }).join('') +
      '</tbody></table>' + (o.status === '已结束' ? '' : '<p class="small muted">按 新口径（第 2 版）：盆径 35 厘米及以上为大盆。</p>') + '</div>';
    html += '<div class="proto-note">原型从简：结算摘要、转待处置条件、参展暂停、取回通知等区域与现有系统相同，本次不改，这里略去。本次详情页只新增上面的“客户”一块。</div>';
    body.innerHTML = html + '</main>';
  }

  // ---------- 办理续寄（只画与客户资料有关的部分） ----------
  function renderRenew() {
    var hp = hashParams(), o = findOrder(hp.get('id')), back = hp.get('back') || '';
    var html = protoBar() + topbar(ROLE + '-orders.html' + (back ? '#' + back : '')) + '<main>';
    if (!o) { body.innerHTML = html + '<p>没有这张寄养单。</p></main>'; return; }
    var nw = DATA.orders.filter(function (x) { return x.hidden; })[0];
    html += '<div class="crumb"><a href="' + ROLE + '-orders.html">寄养单</a> › <a href="' + ROLE + '-order.html#id=' + o.id + '">' + esc(o.id) + '</a> › 办理续寄</div>' +
      '<div class="page-head"><div><h1>办理续寄 · <span class="ono">' + esc(o.id) + '</span></h1><span class="muted">原单今天结算，盆栽转入一张新单</span></div></div>';
    html += '<div class="grid2"><div class="card"><h2>新单</h2><dl class="kv"><dt>进园日</dt><dd>' + fd(TODAY) + '（今天）</dd>' +
      '<dt>约定取回日</dt><dd><input type="date" value="2027-08-15" aria-label="约定取回日"></dd><dt>盆栽</dt><dd>沿用原单 ' + o.potCount + ' 盆</dd></dl></div>' +
      '<div class="card cust-card" style="border-left:4px solid #8fbfa8"><h2>客户（沿用原单）</h2><dl class="kv"><dt>客户姓名</dt><dd>' + custName(o) + '</dd><dt>客户电话</dt><dd class="ono">' + (o.phone || '<span class="cust-none">—</span>') + '</dd></dl>' +
      '<p class="small muted" style="margin:8px 0 0">' + (o.name ? '续寄产生的新单沿用原单的客户姓名和电话，这里不能修改。' : '原单没有客户资料，续寄出的新单同样没有。') + '</p></div></div>';
    html += '<div class="card"><h2>原单结算预览</h2><p class="muted small">与现有续寄页相同，原型略去。</p></div>' +
      '<div class="actions"><a class="btn primary" href="' + ROLE + '-order.html#id=' + nw.id + '&renewed=1">确认续寄</a><a class="btn" href="' + ROLE + '-order.html#id=' + o.id + '">取消</a></div>';
    body.innerHTML = html + '</main>';
  }

  // ---------- 导出文件内容（原型里代替真的下载） ----------
  function renderPreview() {
    var parsed = parseHash(), q = parsed.q, res = query(q);
    var html = protoBar() + '<main><div class="page-head"><div><h1>导出文件内容（原型示意）</h1><span class="muted">原型不能真的下载文件，这里把文件用 Excel 打开后的样子画出来。</span></div>' +
      '<div class="actions"><a class="btn" href="zg-orders.html' + toHash(q) + '">回到寄养单列表</a></div></div>';
    var conds = condText(q);
    html += '<div class="card"><dl class="kv"><dt>文件名</dt><dd>' + esc(FILE_NAME) + ' ' + T('R2') + '</dd><dt>查找条件</dt><dd>' + esc(conds.length ? conds.join('，') : '没有查找条件（全部）') + '</dd>' +
      '<dt>排序</dt><dd>' + esc(sortLabel(q.sort)) + '（与屏幕一致）</dd><dt>行数</dt><dd>' + res.total + ' 行数据 + 1 行表头，不分页</dd>' +
      '<dt>脱敏</dt><dd>客户电话只留前 3 位和后 4 位；页面上的显示不受影响。苗圃写代码，日期写成 YYYY-MM-DD。没有客户资料的单子，姓名、电话两格留空。</dd></dl></div>';
    var cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G'], LIMIT = 200;
    html += '<div class="excel-chrome"><div class="excel-title">' + esc(FILE_NAME) + '</div><table class="sheet"><thead><tr><th></th>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      '<tr class="hdr"><td class="rn">1</td><td>单号</td><td>客户姓名</td><td>客户电话</td><td>苗圃</td><td>进园日</td><td>约定取回日</td><td>盆数</td></tr>';
    res.rows.slice(0, LIMIT).forEach(function (o, i) {
      html += '<tr><td class="rn">' + (i + 2) + '</td><td>' + esc(o.id) + '</td><td>' + esc(o.name || '') + '</td><td>' + maskPhone(o.phone) + '</td><td>' + o.nursery + '</td><td>' + o.checkIn + '</td><td>' + o.pickupDate + '</td><td style="text-align:right">' + o.potCount + '</td></tr>';
    });
    if (res.total > LIMIT) html += '<tr><td class="rn">…</td><td colspan="7" class="muted">（原型只画前 ' + LIMIT + ' 行；文件里共 ' + res.total + ' 行数据，最后一行是第 ' + (res.total + 1) + ' 行）</td></tr>';
    html += '</tbody></table><div class="sheet-tabs"><span>寄养单</span></div></div>';
    body.innerHTML = html + '</main>';
  }

  // ---------- 登录 ----------
  function renderLogin() {
    var out = location.hash === '#out';
    body.innerHTML = protoBar() + '<div class="login-wrap"><div class="card"><h1 class="login-title">苗圃寄养</h1><p class="muted login-sub">前台与主管登录</p>' +
      (out ? '<div class="alert info" role="alert">已退出。</div>' : '<div class="alert warn" role="alert">请先登录。登录后才能查看寄养单。</div>') +
      '<form id="lf"><label class="f"><span>账号</span><input type="text" id="login" value="qiantai01"></label><label class="f"><span>密码</span><input type="password" id="password" value="xxxxxxxx"></label>' +
      '<button class="btn primary block" type="submit">登录</button></form><p class="small muted">原型：账号以 zhuguan 开头的按主管登录，其余按前台。</p></div></div>';
    document.getElementById('lf').onsubmit = function (e) { e.preventDefault(); location.href = (/^zhuguan/.test(document.getElementById('login').value) ? 'zg' : 'qt') + '-orders.html'; };
  }

  var R = { list: renderList, order: renderOrder, renew: renderRenew, preview: renderPreview, login: renderLogin };
  if (R[PAGE]) {
    R[PAGE]();
    if (PAGE !== 'login') window.addEventListener('hashchange', function () { R[PAGE](); window.scrollTo(0, 0); });
  }
})();
