// 单子详情页（现有页面 /orders/{id}，本次只加“生成凭条”按钮与“凭条生成记录”一块）
(function () {
  var X = window.PROTO, P = window.P, R = X.R, O = X.O, ID = X.ID, esc = X.esc, tbd = X.tbd;
  var STC = { '在养': 'st-zy', '待取': 'st-dq', '代管': 'st-dg', '待处置': 'st-dc', '已结束': 'st-js', '已作废': 'st-zf' };
  document.title = '寄养单详情 · 苗圃寄养';

  var deny = X.denyReason(R);
  var btns = [], reasons = [];
  function b(text, ok) { btns.push(ok ? '<a class="btn" href="#">' + text + '</a>' : '<span class="btn disabled" aria-disabled="true">' + text + '</span>'); }

  // 现有按钮（行为与现有系统一致，只为画面完整）
  var fin = R.role === 'finance';
  var ended = O.status === '已结束', voided = O.status === '已作废';
  if (ended) b('查看结算明细', true);
  b('登记出园', !fin && !ended && !voided);
  b('办理续寄', !fin && !ended && !voided);
  b('转苗圃', !fin && !ended && !voided && O.status !== '待处置');
  b('作废', !fin && !ended && !voided && R.role === 'supervisor');
  // 新增：生成凭条
  var genHref = 'receipt.html#' + X.qs({ r: R.key, id: ID, g: X.G.concat([R.key]).join(','), just: 1 });
  btns.push(deny
    ? '<span class="btn disabled new" aria-disabled="true" title="' + esc(deny) + '">生成凭条</span>'
    : '<a class="btn primary new" href="' + genHref + '">生成凭条</a>');
  btns.push(tbd('R1', '入口放在操作按钮行最后；点一下即生成，在同一标签页打开凭条页，不自动弹出打印。'));

  if (fin) {
    reasons.push('财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃<b class="new">、生成凭条</b>。<span class="newtag">句末新增</span>' + tbd('R9'));
  } else {
    if (voided) reasons.push('这张单子已作废，不能再办理任何业务。');
    else if (ended) reasons.push('这张单已出园结算，不能再登记出园、续寄、转苗圃或作废。');
    else if (R.role !== 'supervisor') reasons.push('只有主管可以作废单子。需要作废时请联系主管。');
    if (O.status === '待处置') reasons.push('待处置的单子不能转苗圃。');
    if (deny) reasons.push('<span class="new"><b>生成凭条：</b>' + esc(deny) + '</span>' + tbd('R9', '不能生成时写一句原因；几个原因同时成立时只写第一个：财务 → 没有登记所属苗圃 → 已作废 → 已结束 → 不是本苗圃。'));
  }

  // 状态进度条
  var steps = ['在养', '待取', '代管', '待处置', '已结束'];
  var cur = steps.indexOf(O.status);
  var flow = '<div class="flow">' + steps.map(function (s, i) {
    var c = voided ? '' : (i < cur ? 'done' : (i === cur ? 'cur' : ''));
    return '<div class="stp ' + c + '">' + s + '</div>';
  }).join('') + '</div>';

  var pots = O.pots.map(function (p, i) {
    return '<tr><td>第 ' + (i + 1) + ' 盆</td><td>' + p[0] + ' 厘米' + (p[0] >= 35 ? '<span class="tag big">大盆 ×1.5</span>' : '') + '</td><td>' + p[1].toFixed(2) + ' 元/天</td></tr>';
  }).join('');

  // 凭条生成记录（新增）
  var kept = X.kept();
  var recHtml;
  if (kept.length === 0) {
    recHtml = '<p class="muted" style="margin:0">还没有生成过凭条。' + tbd('R6', '没有生成过时，这一块只写这一句，不显示任何记录。') + '</p>';
  } else {
    recHtml = '<table><thead><tr><th style="width:60px">#</th><th>生成时刻</th><th>操作人</th></tr></thead><tbody>' +
      kept.map(function (x, i) { return '<tr><td class="muted">' + (i === 0 ? '最近' : '') + '</td><td>' + X.dtLong(x.at) + '</td><td>' + esc(x.name) + '（' + esc(x.login) + '）</td></tr>'; }).join('') +
      '</tbody></table><p class="muted small" style="margin:8px 0 0">只保留最近 3 次生成记录，更早的不再显示。' + tbd('R6', '最近的在前；列生成时刻（到分钟）与操作人（姓名与账号）。') + '</p>';
  }
  var recExtra = '';
  if ((ended || voided) && kept.length) recExtra = '<p class="muted small" style="margin:8px 0 0">这张单已' + (ended ? '结束' : '作废') + '，不能再生成凭条；以前的生成记录照常显示。' + tbd('R7') + '</p>';
  if (fin) recExtra += '<p class="muted small" style="margin:8px 0 0">财务可以查看生成记录，不能生成。' + tbd('R8') + '</p>';

  var voidBox = voided ? '<div class="alert warn"><b>这张单已作废</b>　作废日期 ' + X.dLong(O.voided.on) + ' · 操作的主管 ' + esc(O.voided.by) + ' · 原因：' + esc(O.voided.reason) + '</div>' : '';

  document.body.innerHTML = X.protoBar() + X.topbar() + '<main>' +
    '<div class="crumb"><a href="index.html">寄养单</a> › ' + ID + '</div>' +
    '<div class="page-head"><div class="big"><h1>' + ID + ' <span class="st ' + STC[O.status] + '">' + O.status + '</span></h1>' +
    '<span class="muted">' + esc(O.progress || '') + '</span></div></div>' +
    '<div class="card"><div class="actions">' + btns.join('') + '</div>' +
    (reasons.length ? '<ul class="reasons">' + reasons.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
    voidBox +
    '<div class="card"><h2>状态</h2>' + flow + '</div>' +
    '<div class="grid2"><div class="card"><h2>寄养信息</h2><dl class="kv">' +
    '<dt>寄养单号</dt><dd>' + ID + '<span class="tag">系统给号</span></dd>' +
    '<dt>苗圃</dt><dd>' + O.nursery + '</dd>' +
    '<dt>下单日期</dt><dd>' + X.dLong(O.orderedOn) + '</dd>' +
    '<dt>进园日</dt><dd>' + X.dLong(O.checkIn) + '</dd>' +
    '<dt>约定取回日</dt><dd>' + X.dLong(O.pickupDate) + '</dd>' +
    '<dt>出园日</dt><dd>' + (O.checkOut ? X.dLong(O.checkOut) : '—') + '</dd>' +
    '</dl></div>' +
    '<div class="card"><h2>客户</h2><dl class="kv"><dt>客户姓名</dt><dd>' + esc(O.customer.name) + '</dd><dt>客户电话</dt><dd>' + O.customer.phone + '</dd></dl>' +
    '<p class="muted small">客户姓名与电话不印在凭条上（意图假设）。</p></div></div>' +
    '<div class="card"><h2>盆栽（' + O.pots.length + ' 盆）</h2><table><thead><tr><th>盆</th><th>盆径</th><th>日单价</th></tr></thead><tbody>' + pots + '</tbody></table>' +
    '<p class="muted small" style="margin:8px 0 0">按第 2 版口径：盆径 35 厘米及以上为大盆。</p></div>' +
    '<div class="card new"><h2>凭条生成记录<span class="newtag">新增</span></h2>' + recHtml + recExtra + '</div>' +
    '<div class="card"><h2>参展暂停 · 取回通知</h2><p class="muted" style="margin:0">与现有系统一致，此处从略。</p></div>' +
    '</main>';
})();
