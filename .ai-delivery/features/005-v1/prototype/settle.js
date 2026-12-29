// 一起结账的结果页（checkout-done.html）与出园结算页（settlement.html）
(function () {
  var U = window.UI, P = U.P, esc = U.esc, tbd = U.tbd;
  U.shell('orders');
  var h = U.hp(), page = document.body.getAttribute('data-page');

  function gid(ids, date, n) { return ids.length > 1 ? 'HJ' + date.slice(2).replace(/-/g, '') + n + '01' : ''; }
  function resultOf(id, date) { // 已保存的结算，或本原型中刚确认的结算
    var s = P.byId(id); if (s) return { o: s, r: s.r, date: s.date, kind: s.kind, group: s.group };
    var o = P.openById(id); return { o: o, r: P.calcByDate(o, date), date: date, kind: 'checkout' };
  }

  if (page === 'done') {
    var ids = (h.ids || 'JY27QS0021').split(','), date = h.date || P.TODAY;
    var first = P.openById(ids[0]); var g = gid(ids, date, first.n);
    var list = ids.map(function (id) { return resultOf(id, date); }); var sum = list.reduce(function (a, x) { return a + x.r.total; }, 0);
    var html = '<div class="crumb"><a href="' + U.link('orders.html') + '">寄养单</a> › 登记出园 › 完成</div>';
    html += '<div class="alert ok"><b>' + (ids.length > 1 ? '已一起结账：' + ids.length + ' 张单都已结束。' : '已出园并结算。') + '</b> 出园日 ' + P.fmtDate(date) + '。' +
      (g ? '系统给这次一起结账记了标识 <span class="gtag g0">' + g + '</span>' + tbd('R6', '标识写法：HJ + 出园日 YYMMDD + 苗圃代码 + 当天序号') + '，这一组共 <b>' + P.money1(sum) + '</b> 元。' : '') + '</div>';
    html += '<div class="card"><h2>' + (g ? '这一组的单子' : '结算结果') + '</h2><table><thead><tr><th>单号</th><th>客户</th><th class="num">养护日</th><th class="num">应收（元）</th><th></th></tr></thead><tbody>' +
      list.map(function (x) { return '<tr><td>' + esc(x.o.id) + '</td><td>' + U.custText(x.o.cust) + '</td><td class="num">' + (x.r.nd + x.r.sd) + ' 天</td><td class="num amt"><b>' + P.money1(x.r.total) + '</b></td><td><a href="' + U.link('settlement.html', { id: x.o.id, date: date, ids: ids.join(',') }) + '">查看结算明细</a></td></tr>'; }).join('') +
      '</tbody>' + (g ? '<tfoot><tr><td colspan="3">一起结账 ' + ids.length + ' 张，各单应收相加' + tbd('R15', '确认后到这张结果页') + '</td><td class="num">' + P.money1(sum) + '</td><td></td></tr></tfoot>' : '') + '</table>' +
      '<p class="muted small">每张单的应收与它单独按同一出园日结账时相同；这几张单会出现在 ' + first.n + ' ' + P.fmtMonth(date.slice(0, 7)) + '的对账单里，并带同一个一起结账标识。</p></div>';
    html += '<p class="actions"><a class="btn" href="' + U.link('orders.html') + '">回到寄养单列表</a></p>';
    U.main(html); return;
  }

  // 出园结算页
  var x = resultOf(h.id || 'JY27QS0001', h.date || P.TODAY), o = x.o, rr = x.r;
  var members = [], group = x.group;
  if (group) members = P.SETTLED.filter(function (s) { return s.group === group; });
  else if (h.ids && h.ids.split(',').length > 1) { group = gid(h.ids.split(','), x.date, o.n); members = h.ids.split(',').map(function (id) { var y = resultOf(id, x.date); return { id: id, r: y.r }; }); }
  var html2 = '<div class="crumb"><a href="' + U.link('orders.html') + '">寄养单</a> › <a href="' + U.link('order.html', { id: o.id }) + '">' + esc(o.id) + '</a> › 出园结算</div>';
  html2 += '<div class="page-head"><div><h1>出园结算 · ' + esc(o.id) + '</h1><span class="muted">' + (x.kind === 'renew' ? '续寄结算 · 续寄日 ' : '出园日 ') + P.fmtDate(x.date) + ' · 苗圃 ' + o.n + '</span></div></div>';
  html2 += '<div class="ver-bar' + (rr.v === 1 ? ' v1' : '') + '"><span class="ver v' + rr.v + '">第 ' + rr.v + ' 版</span><p>这张单按' + (rr.v === 2 ? '新口径（第 2 版，2027 年 3 月 1 日起）' : '老口径（第 1 版）') + '计算（按' + (x.kind === 'renew' ? '续寄日' : '出园日') + '判断）：盆径 ' + P.bigLine(rr.v) + ' 厘米及以上为大盆。下面是确认时保存的结算，原样显示。</p></div>';
  if (group) {
    var gs = members.reduce(function (a, m) { return a + m.r.total; }, 0);
    html2 += '<div class="alert info">这张单是一起结账的：<span class="gtag g0">' + group + '</span> 共 ' + members.length + ' 张（' + members.map(function (m) { return m.id === o.id ? '<b>' + esc(m.id) + '</b>' : '<a href="' + U.link('settlement.html', { id: m.id, date: h.date, ids: h.ids }) + '">' + esc(m.id) + '</a>'; }).join('、') + '），这一组共 ' + P.money1(gs) + ' 元。这张单的金额按它自己计算。' + tbd('R16', '结算明细页显示一起结账标识') + '</div>';
  }
  html2 += '<div class="card"><h2>逐盆明细</h2><table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价</th><th class="num">倍率</th><th class="num">普通养护日</th><th class="num">加价养护日</th><th class="num">保底补足</th><th class="num">参展暂停</th><th class="num">金额</th></tr></thead><tbody>' +
    rr.pots.map(function (p, i) { return '<tr><td>第 ' + (i + 1) + ' 盆' + (p.big ? '<span class="tag big">大盆 ×1.5</span>' : '') + '</td><td class="num">' + p.d + ' 厘米</td><td class="num">' + P.money(p.p * 10) + '</td><td class="num">' + (p.big ? '1.5' : '1') + '</td><td class="num">' + rr.nd + '</td><td class="num">' + rr.sd + '</td><td class="num">' + rr.fd + '</td><td class="num">' + rr.pd + ' 天不计</td><td class="num">' + P.money(p.amount) + '</td></tr>'; }).join('') +
    '</tbody></table><div class="total"><span class="muted">逐盆相加 ' + P.money(rr.exact) + ' 元' + (rr.pd ? ' · 其中参展暂停 ' + rr.pd + ' 天不计' : '') + '</span><span>合计 <span class="ver v' + rr.v + '">第 ' + rr.v + ' 版</span></span><span class="amt">' + P.money1(rr.total) + ' 元</span></div></div>';
  html2 += '<p class="muted small">这个合计就是月度对账单上这张单的应收。查看或导出对账单不改变这里的金额与明细。</p>';
  U.main(html2);
})();
