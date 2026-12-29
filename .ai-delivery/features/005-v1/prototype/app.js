// 原型页面脚本：所有页面共用。账号角色放在地址 # 后的 r 参数里（qt 前台 / zg 主管·QS / zg0 主管·未登记苗圃 / cw 财务）。
(function () {
  var P = window.P;
  var ROLES = {
    qt: { label: '前台', cls: '', name: '王小雨（qt01）' },
    zg: { label: '主管', cls: ' mgr', name: '何晓东（zg-qs）', nursery: 'QS' },
    zg0: { label: '主管', cls: ' mgr', name: '杜鹏（zg03）', nursery: null },
    cw: { label: '财务', cls: ' fin', name: '苏敏（cw01）' }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hp() { var o = {}; location.hash.replace(/^#/, '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='); o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); }); return o; }
  function qs(o) { return Object.keys(o).filter(function (k) { return o[k] != null && o[k] !== ''; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
  function role() { var r = hp().r; return ROLES[r] ? r : 'cw'; }
  function link(page, o) { o = o || {}; o.r = o.r || role(); return page + '#' + qs(o); }
  function tbd(id, tip) { return '<span class="tbd" title="' + esc(tip || '') + '">待定 ' + id + '</span>'; }
  function canStatement(r) { return r === 'cw' || r === 'zg' || r === 'zg0'; }
  function nurseryName(c) { for (var i = 0; i < P.NURSERIES.length; i++) if (P.NURSERIES[i].code === c) return P.NURSERIES[i].name; return c; }
  function custText(c) { return c ? esc(c.name) : '<span class="cust-none">—</span>'; }

  function shell(active) {
    var r = role(); var me = ROLES[r];
    var nav = '<a' + (active === 'orders' ? ' class="on"' : '') + ' href="' + link('orders.html') + '">寄养单</a>';
    if (canStatement(r)) nav += '<a' + (active === 'stmt' ? ' class="on"' : '') + ' href="' + link('statement.html') + '">对账单</a>';
    var bar = '<div class="proto-bar"><span>界面原型 · 数据写死 · 演示用“今天”= <span class="today">2027 年 7 月 5 日</span> · 当前账号：' + me.label + ' ' + esc(me.name) +
      (r === 'zg' ? '（所属苗圃 QS）' : r === 'zg0' ? '（没有登记所属苗圃）' : '') +
      ' · 黄色虚线框“待定 Rn”是等产品负责人决定的规则</span><span>切换账号：' +
      ['cw', 'zg', 'zg0', 'qt'].map(function (k) { var h = hp(); h.r = k; return '<a href="#' + qs(h) + '">' + ROLES[k].label + (k === 'zg' ? '·QS' : k === 'zg0' ? '·未登记苗圃' : '') + '</a>'; }).join(' ') +
      ' · <a href="index.html">返回原型目录</a></span></div>';
    var top = '<header class="topbar"><span class="brand">苗圃寄养</span><nav aria-label="主导航">' + nav + '</nav><span class="user"><span class="role' + me.cls + '">' + me.label + '</span>' + esc(me.name) + '<a href="index.html">退出</a></span></header>';
    document.body.insertAdjacentHTML('afterbegin', bar + top);
  }
  function main(html) { document.getElementById('main').innerHTML = html; }

  window.UI = { P: P, ROLES: ROLES, esc: esc, hp: hp, qs: qs, role: role, link: link, tbd: tbd, shell: shell, main: main, canStatement: canStatement, nurseryName: nurseryName, custText: custText };
  window.addEventListener('hashchange', function () { location.reload(); });
})();
