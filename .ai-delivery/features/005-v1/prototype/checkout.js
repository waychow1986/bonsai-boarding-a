// 登记出园（含几张单一起结账）
(function () {
  var U = window.UI, P = U.P, esc = U.esc, tbd = U.tbd;
  U.shell('orders');
  var r = U.role(), h = U.hp();
  var o = P.openById(h.id || 'JY27QS0021');
  var date = h.date || P.TODAY;
  var crumb = '<div class="crumb"><a href="' + U.link('orders.html') + '">寄养单</a> › <a href="' + U.link('order.html', { id: o.id }) + '">' + esc(o.id) + '</a> › 登记出园</div>';
  if (r === 'cw') {
    U.main(crumb + '<div class="card denied"><div class="empty"><div class="icon" aria-hidden="true">🔒</div><h1>不能登记出园</h1><p>财务账号只能查看寄养单，不能办理出园、一起结账等业务。直接提交出园也会被拒绝：“财务账号不能办理寄养单业务。”</p><a class="btn" href="' + U.link('order.html', { id: o.id }) + '">回到单子详情</a></div></div>');
    return;
  }
  var sel = (h.sel ? h.sel.split(',') : []).filter(function (x) { return x && x !== o.id; });
  var same = o.cust ? P.OPEN.filter(function (x) { return x.id !== o.id && x.cust && x.cust.phone === o.cust.phone; }) : [];
  var ok = same.filter(function (x) { return x.n === o.n; }), other = same.filter(function (x) { return x.n !== o.n; });
  var closed = o.cust ? (P.CLOSED_SAME[o.cust.phone] || []) : [];
  var chosen = [o].concat(ok.filter(function (x) { return sel.indexOf(x.id) >= 0; }));
  var v = P.version(date);

  var html = crumb + '<div class="page-head"><div><h1>登记出园 · ' + esc(o.id) + '</h1><span class="muted">苗圃 ' + o.n + ' · ' + esc(U.nurseryName(o.n)) + ' · 当前状态 ' + o.status + '</span></div></div>';
  html += '<div class="card"><label class="f"><span>出园日</span><input type="date" id="outDate" value="' + date + '" max="' + P.TODAY + '"></label>' +
    '<div class="ver-line">出园日在 2027-03-01 及以后的单子按新口径（第 2 版）计算，早于此日按老口径（第 1 版）；与哪天点“确认出园并结算”无关。一起结账的每张单都用这个出园日，各自判断口径。</div></div>';

  // 一起结账
  html += '<div class="card"><h2>和同一客户的其他单子一起结账</h2>';
  if (!o.cust) {
    html += '<div class="alert info" style="margin-bottom:0">这张单没有客户资料，不能和其他单子一起结账，只能单独出园。客户资料由运维补录，网页上不能填写。</div>';
  } else {
    html += '<p>客户 <b>' + esc(o.cust.name) + '</b>（' + esc(o.cust.phone) + '）。可以勾选这位客户在<b>同一苗圃（' + o.n + '）</b>尚未结算的单子，用同一个出园日确认一次，一起结账；每张单仍按自己的进园日、盆栽、暂停分别计算、各自取整。</p>';
    html += '<table class="pick-table"><thead><tr><th></th><th>单号</th><th>苗圃</th><th>进园日</th><th>约定取回日</th><th>状态</th><th class="num">盆数</th><th>说明</th></tr></thead><tbody>';
    html += row(o, true, true, '本单');
    ok.forEach(function (x) { html += row(x, sel.indexOf(x.id) >= 0, false, ''); });
    other.forEach(function (x) { html += row(x, false, false, '苗圃不同（' + x.n + ' · ' + U.nurseryName(x.n) + '），不能一起结', true); });
    html += '</tbody></table>';
    if (!ok.length) html += '<p class="muted">这位客户在 ' + o.n + ' 没有其他尚未结算的单子，只能单独出园。</p>';
    if (closed.length) html += '<p class="muted small">这位客户另有 ' + closed.map(function (c) { return c.id + '（' + c.st + '）'; }).join('、') + '，已结算或已作废的单子不能一起结，不列出。' + tbd('R13', '列表里列哪些单子') + '</p>';
    html += '<p class="muted small">只列客户电话完全相同的单子；没有客户资料的单子不会出现在这里。一起结账不限张数。' + tbd('R14', '一次一起结账的张数上限') + '</p>';
  }
  html += '</div>';

  // 预览
  var problems = [], sum = 0;
  html += '<div class="card"><h2>结算预览' + (chosen.length > 1 ? '（' + chosen.length + ' 张一起结账）' : '') + ' <span class="ver v' + v + '">第 ' + v + ' 版</span></h2><table><thead><tr><th>单号</th><th class="num">养护日</th><th class="num">其中加价日</th><th class="num">参展暂停不计</th><th class="num">保底补足</th><th class="num">逐盆相加</th><th class="num">应收（取整到角）</th><th></th></tr></thead><tbody>';
  chosen.forEach(function (x) {
    var e = P.checkoutProblems(x, date);
    if (e.length) { problems.push({ id: x.id, e: e }); html += '<tr class="gap void"><td>' + esc(x.id) + '</td><td colspan="7" style="color:#8d1c1c">' + e.map(esc).join('<br>') + '</td></tr>'; return; }
    var c = P.calcByDate(x, date); sum += c.total;
    html += '<tr><td>' + esc(x.id) + '</td><td class="num">' + (c.nd + c.sd) + ' 天</td><td class="num">' + c.sd + ' 天</td><td class="num">' + c.pd + ' 天</td><td class="num">' + (c.fd ? c.fd + ' 天 · ' + P.money(c.fill) : '—') + '</td><td class="num">' + P.money(c.exact) + '</td><td class="num amt"><b>' + P.money1(c.total) + '</b></td><td><a class="small" href="javascript:void 0">展开明细</a></td></tr>';
  });
  html += '</tbody></table>';
  if (chosen.length > 1 && !problems.length) html += '<div class="total"><span>一起结账 ' + chosen.length + ' 张，各单应收相加</span><span class="amt">' + P.money1(sum) + ' 元</span></div>';
  else if (!problems.length) html += '<div class="total"><span>合计</span><span class="amt">' + P.money1(sum) + ' 元</span></div>';
  html += '</div>';

  if (problems.length) {
    html += '<div class="alert err"><b>' + (chosen.length > 1 ? '这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。' : '不能按这个出园日出园。') + '</b><ul>' +
      problems.map(function (p) { return '<li>' + esc(p.id) + '：' + p.e.map(esc).join('；') + '</li>'; }).join('') + '</ul>' + (chosen.length > 1 ? '<div class="small">可以换一个出园日，或取消勾选这张单。</div>' : '') + '</div>';
    html += '<p class="actions"><span class="btn disabled">' + (chosen.length > 1 ? '确认 ' + chosen.length + ' 张一起出园并结算' : '确认出园并结算') + '</span><a class="btn" href="' + U.link('order.html', { id: o.id }) + '">取消</a></p>';
  } else {
    html += '<p class="actions"><a class="btn primary" href="' + U.link('checkout-done.html', { ids: chosen.map(function (x) { return x.id; }).join(','), date: date }) + '">' + (chosen.length > 1 ? '确认 ' + chosen.length + ' 张一起出园并结算' : '确认出园并结算') + '</a><a class="btn" href="' + U.link('order.html', { id: o.id }) + '">取消</a>' +
      '<span class="muted small">确认后结算原样保存，不能撤销或修改。</span></p>';
  }
  U.main(html);

  document.getElementById('outDate').onchange = function () { var x = U.hp(); x.date = this.value; location.hash = U.qs(x); };
  Array.prototype.forEach.call(document.querySelectorAll('input[data-pick]'), function (cb) {
    cb.onchange = function () {
      var ids = Array.prototype.filter.call(document.querySelectorAll('input[data-pick]'), function (c) { return c.checked; }).map(function (c) { return c.getAttribute('data-pick'); });
      var x = U.hp(); x.sel = ids.join(','); location.hash = U.qs(x);
    };
  });

  function row(x, checked, self, note, dis) {
    return '<tr class="' + (dis ? 'dis-row' : checked ? 'sel-row' : '') + '"><td><input type="checkbox"' + (checked ? ' checked' : '') + (self || dis ? ' disabled' : ' data-pick="' + x.id + '"') + ' aria-label="一起结账 ' + x.id + '"></td>' +
      '<td>' + esc(x.id) + (P.isPause(x, P.TODAY) ? '<div class="small" style="color:#2459a8">参展中 · ' + P.fmtDate(x.pauses[0][1]) + '回园</div>' : '') + '</td><td>' + x.n + '</td><td>' + P.fmtDate(x.entry) + '</td><td>' + P.fmtDate(x.agreed) + '</td><td>' + x.status + '</td><td class="num">' + x.pots.length + '</td><td class="small">' + esc(note) + '</td></tr>';
  }
})();
