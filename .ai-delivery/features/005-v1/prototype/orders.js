// 寄养单列表（orders.html）与单子详情（order.html）：只画本次相关的部分（财务只读、登记出园入口、一起结账标识）
(function () {
  var U = window.UI, P = U.P, esc = U.esc, tbd = U.tbd;
  U.shell('orders');
  var r = U.role(), h = U.hp(), page = document.body.getAttribute('data-page');
  var isFin = r === 'cw';
  var all = P.OPEN.map(function (o) { return { o: o, st: o.status }; }).concat(['JY27QS0001', 'JY27QS0008', 'JY27QS0010', 'JY27QS0016', 'JY27LS0031', 'QS-2026-031'].map(function (id) { return { o: P.byId(id), st: '已结束' }; }));
  var cls = { '在养': 'st-zy', '待取': 'st-dq', '代管': 'st-dg', '待处置': 'st-dc', '已结束': 'st-js' };

  if (page === 'list') {
    var html = '<div class="page-head"><div><h1>寄养单</h1><span class="muted">原型只列出与本次有关的几张单；列表的其他功能与现有系统相同。</span></div>' +
      (r === 'zg' || r === 'zg0' ? '<a class="btn" href="javascript:void 0">导出 Excel</a>' : '<span><span class="btn disabled">导出 Excel</span><div class="small muted">只有主管可以导出</div></span>') + '</div>';
    if (isFin) html += '<div class="alert info">财务账号可以查看所有苗圃的寄养单列表与详情（只读），不能办理寄养单业务。</div>';
    html += '<div class="card"><table class="list"><thead><tr><th>寄养单号</th><th>客户姓名</th><th>客户电话</th><th>苗圃</th><th>进园日</th><th>状态</th><th></th></tr></thead><tbody>' +
      all.map(function (x) { var o = x.o; return '<tr><td><a href="' + U.link('order.html', { id: o.id }) + '">' + esc(o.id) + '</a>' + (o.src === 'legacy' ? '<span class="tag">旧单号</span>' : '') + (o.group ? '<div class="small muted">一起结账 ' + o.group + '</div>' : '') + '</td><td>' + U.custText(o.cust) + '</td><td>' + (o.cust ? esc(o.cust.phone) : '<span class="cust-none">—</span>') + '</td><td>' + o.n + '</td><td>' + P.fmtDate(o.entry) + '</td><td><span class="st ' + cls[x.st] + '">' + x.st + '</span></td><td><a href="' + U.link('order.html', { id: o.id }) + '">查看</a></td></tr>'; }).join('') +
      '</tbody></table></div>';
    U.main(html); return;
  }

  // 详情
  var id = h.id || 'JY27QS0021';
  var open = P.openById(id), done = P.byId(id), o = open || done, st = open ? open.status : '已结束';
  var html2 = '<div class="crumb"><a href="' + U.link('orders.html') + '">寄养单</a> › ' + esc(id) + '</div>';
  html2 += '<div class="page-head big"><div><h1>' + esc(id) + ' <span class="st ' + cls[st] + '">' + st + '</span></h1><span class="muted">苗圃 ' + o.n + ' · ' + esc(U.nurseryName(o.n)) + '</span></div></div>';
  var btns = [];
  function b(text, href, reason) {
    if (isFin) return '<span class="btn disabled" title="财务账号只能查看">' + text + '</span>';
    if (reason) return '<span class="btn disabled" title="' + esc(reason) + '">' + text + '</span>';
    return '<a class="btn' + (text === '登记出园' ? ' primary' : '') + '" href="' + href + '">' + text + '</a>';
  }
  if (done) btns.push('<a class="btn" href="' + U.link('settlement.html', { id: id }) + '">查看结算明细</a>');
  btns.push(b('登记出园', U.link('checkout.html', { id: id }), done ? '已结束的单子不能再登记出园' : ''));
  btns.push(b('办理续寄', 'javascript:void 0', done ? '已结束的单子不能续寄' : ''));
  btns.push(b('转苗圃', 'javascript:void 0', done ? '已结束的单子不能转苗圃' : ''));
  btns.push(b('作废', 'javascript:void 0', done ? '已结算的单子不能作废' : r === 'qt' ? '只有主管可以作废单子' : ''));
  html2 += '<div class="card"><div class="actions">' + btns.join('') + '</div>';
  if (isFin) html2 += '<p class="small muted" style="margin:8px 0 0">财务账号只能查看寄养单，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃；直接提交这些操作会被拒绝（“财务账号不能办理寄养单业务。”）。</p>';
  else if (open && open.cust) html2 += '<p class="small muted" style="margin:8px 0 0">登记出园时可以勾选这位客户在同一苗圃尚未结算的其他单子一起结账。</p>';
  html2 += '</div>';
  if (done && done.group) html2 += '<div class="alert info">这张单是一起结账的，标识 <span class="gtag g0">' + done.group + '</span>（' + P.SETTLED.filter(function (s) { return s.group === done.group; }).map(function (s) { return esc(s.id); }).join('、') + '）。' + tbd('R16') + '</div>';
  html2 += '<div class="grid2"><div class="card"><h2>寄养信息</h2><dl class="kv"><dt>寄养单号</dt><dd>' + esc(id) + (o.src === 'legacy' ? '<span class="tag">旧单号</span>' : '<span class="tag">系统给号</span>') + '</dd><dt>苗圃</dt><dd>' + o.n + '</dd><dt>进园日</dt><dd>' + P.fmtDate(o.entry) + '</dd>' +
    (open ? '<dt>约定取回日</dt><dd>' + P.fmtDate(open.agreed) + '</dd>' : '<dt>出园日</dt><dd>' + P.fmtDate(done.date) + '</dd>') + '</dl></div>' +
    '<div class="card cust-card"><h2>客户</h2><dl class="kv"><dt>客户姓名</dt><dd>' + U.custText(o.cust) + '</dd><dt>客户电话</dt><dd>' + (o.cust ? esc(o.cust.phone) : '<span class="cust-none">—</span>') + '</dd></dl></div></div>';
  html2 += '<div class="card"><h2>取回通知</h2>' + (isFin ? '<p class="muted">没有记录。</p><p class="small muted">财务账号看不到“记录通知”表单。</p>' : '<div class="inline-form"><input type="date" value="' + P.TODAY + '"><span class="btn' + (done ? ' disabled' : '') + '">记录通知</span></div>') + '</div>';
  U.main(html2);
})();
