// 原型页面脚本：单子详情（order.html）与凭条页（receipt.html）共用。
// 地址 # 后的参数：r 当前账号（qt / zg / qt0 / zg0 / cw），id 寄养单号，
// g 本次演示中已点过“生成凭条”的账号（逗号分隔，按先后），just=1 刚点过生成，err=1 演示保存失败。
(function () {
  var P = window.P;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hp() { var o = {}; location.hash.replace(/^#/, '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='); o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); }); return o; }
  function qs(o) { return Object.keys(o).filter(function (k) { return o[k] != null && o[k] !== ''; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
  function tbd(id, tip) { return '<span class="tbd" title="' + esc(tip || '') + '">待定 ' + id + '</span>'; }

  var H = hp();
  var R = P.ROLES[H.r] ? P.ROLES[H.r] : P.ROLES.qt;
  var ID = P.ORDERS[H.id] ? H.id : 'JY27QS0008';
  var O = P.ORDERS[ID];
  var G = (H.g || '').split(',').filter(function (k) { return P.ROLES[k]; });

  function link(page, extra) {
    var o = { r: R.key, id: ID, g: G.join(',') };
    for (var k in extra) o[k] = extra[k];
    return page + '#' + qs(o);
  }

  // 日期时间显示：浏览器自带 Intl.DateTimeFormat（zh-CN）
  function parts(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso); return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)); }
  var fD = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  var fT = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function dLong(iso) { return fD.format(parts(iso)); }
  function dtLong(iso) { var d = parts(iso); return fD.format(d) + ' ' + fT.format(d); }

  // 生成记录：原有记录 + 本次演示点出来的，最近的在前，只留最近 3 次
  function allRecords() {
    var list = O.records.map(function (x) { return { at: x[0], login: x[1], name: x[2] }; });
    G.forEach(function (k, i) { var u = P.ROLES[k]; list.push({ at: P.genTime(i + 1), login: u.login, name: u.name }); });
    list.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return list;
  }
  function kept() { return allRecords().slice(0, 3); }

  // 能否生成；不能时给出原因（多个原因只写第一个，先后见 R9）
  function denyReason(u) {
    if (u.role === 'finance') return '财务账号只能查看，不能生成凭条。';
    if (!u.nursery) return '你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。';
    if (O.status === '已作废') return '这张单已作废，不能生成凭条。';
    if (O.status === '已结束') return '这张单已结束（' + dLong(O.checkOut) + '出园结算），不能生成凭条。';
    if (O.nursery !== u.nursery) return '这张单在苗圃 ' + O.nursery + '，你的账号所属苗圃是 ' + u.nursery + '，只能为本苗圃的寄养单生成凭条。';
    return null;
  }

  function protoBar(note) {
    var sw = ['qt', 'zg', 'qt0', 'zg0', 'cw'].map(function (k) {
      var u = P.ROLES[k];
      var o = { r: k, id: ID, g: G.join(',') };
      return '<a class="' + (k === R.key ? 'on' : '') + '" href="' + location.pathname.split('/').pop() + '#' + qs(o) + '">' + u.label + '·' + u.name + (u.role === 'finance' ? '' : (u.nursery ? '（' + u.nursery + '）' : '（未登记苗圃）')) + '</a>';
    }).join('');
    return '<div class="proto-bar"><span>界面原型 · 数据写死 · 演示“今天”= 2027 年 6 月 20 日 · 黄色虚线“待定 Rn”是等产品负责人决定的规则，绿色虚线框是本次新增</span>' +
      '<span class="sw">切换账号：' + sw + '</span>' + (note ? '<span>' + note + '</span>' : '') +
      '<a href="index.html">返回原型目录</a></div>';
  }
  function topbar() {
    var nav = '<a class="on" href="index.html">寄养单</a>' + (R.role === 'front' ? '' : '<a href="#">对账单</a>');
    var nur = R.role === 'finance' ? '' : (R.nursery ? ' · 所属苗圃 ' + R.nursery : ' · 没有登记所属苗圃');
    return '<header class="topbar"><span class="brand">苗圃寄养</span><nav aria-label="主导航">' + nav + '</nav>' +
      '<span class="user"><span class="role' + R.cls + '">' + R.label + '</span>' + esc(R.name) + '（' + R.login + '）' + nur + '<a href="#">退出</a></span></header>';
  }

  // ---------- 凭条本身：打印画面与下载文件共用这一段 ----------
  function receiptInner(at) {
    var pots = O.pots.map(function (p, i) { return '<li><span>第 ' + (i + 1) + ' 盆</span><span>' + p[0] + ' 厘米</span></li>'; }).join('');
    return '<div class="rc">' +
      '<div class="rc-head"><span>留存联 · 苗圃留存</span><span class="rc-no">PZ-' + ID + '</span></div>' +
      '<h1>盆栽交接凭条</h1>' +
      '<dl>' +
      '<dt>交接时点</dt><dd>' + dtLong(at) + '</dd>' +
      '<dt>寄养单号</dt><dd>' + ID + '</dd>' +
      '<dt>盆数</dt><dd>' + O.pots.length + ' 盆</dd>' +
      '</dl>' +
      '<div class="pots-h">每盆盆径</div><ul class="pots">' + pots + '</ul>' +
      '<div class="tear">沿此撕开</div>' +
      '<div class="part-label">交接联 · 客户保留</div>' +
      '<dl>' +
      '<dt>单号后四位</dt><dd class="big4">' + ID.slice(-4) + '</dd>' +
      '<dt>约定取回日</dt><dd>' + dLong(O.pickupDate) + '</dd>' +
      '</dl>' +
      '<div class="foot">凭此联取回盆栽，遗失请到前台补打</div>' +
      '</div>';
  }
  window.PROTO = { esc: esc, hp: hp, qs: qs, tbd: tbd, link: link, dLong: dLong, dtLong: dtLong, allRecords: allRecords, kept: kept, denyReason: denyReason, protoBar: protoBar, topbar: topbar, receiptInner: receiptInner, R: R, ID: ID, O: O, G: G, H: H };
})();
