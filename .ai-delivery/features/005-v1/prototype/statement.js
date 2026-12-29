// 月度对账单页面
(function () {
  var U = window.UI, P = U.P, esc = U.esc, tbd = U.tbd;
  U.shell('stmt');
  var r = U.role(), h = U.hp(), me = U.ROLES[r];
  var head = '<div class="crumb">对账单</div><div class="page-head"><div><h1>月度对账单</h1><span class="muted">选一个苗圃、一个月份，列出这个月结算的寄养单与应收合计。出园的按出园日归月，续寄的原单按续寄日归月；金额取确认时保存的结算，不重算。</span></div></div>';

  function denied(title, text) {
    U.main((r === 'qt' ? '' : head) + '<div class="card denied"><div class="empty"><div class="icon" aria-hidden="true">🔒</div><h1>' + esc(title) + '</h1><p>' + text + '</p>' +
      '<a class="btn" href="' + U.link('orders.html') + '">回到寄养单列表</a></div></div>');
  }
  if (r === 'qt') return denied('不能查看对账单', '对账单只有财务和苗圃主管可以查看。当前登录的是前台账号，页面上不显示任何对账单中的单子与金额。<br><span class="muted small">前台的顶栏没有“对账单”入口；这是直接打开对账单地址时看到的样子。</span>');
  if (r === 'zg0') return denied('看不到对账单', '你的主管账号还没有登记所属苗圃，看不到任何苗圃的对账单。所属苗圃由运维设定，请联系运维处理。');

  // 缺省：主管为本苗圃，财务为第一个苗圃；月份缺省为上个月（R2）
  var n = h.n || (r === 'zg' ? me.nursery : P.NURSERIES[0].code);
  var m = h.m || '2027-06';
  var nurseries = r === 'zg' ? P.NURSERIES.filter(function (x) { return x.code === me.nursery; }) : P.NURSERIES;

  var ctl = '<div class="card"><div class="toolbar" style="margin-bottom:0">' +
    '<label class="inl">苗圃 <select id="selN" class="sm"' + (r === 'zg' ? ' disabled' : '') + '>' + nurseries.map(function (x) { return '<option value="' + x.code + '"' + (x.code === n ? ' selected' : '') + '>' + x.code + ' · ' + esc(x.name) + '</option>'; }).join('') + '</select></label>' +
    (r === 'zg' ? '<span class="muted small">主管只能查看本苗圃（QS）的对账单</span>' : '') +
    '<label class="inl">月份 <select id="selM" class="sm">' + P.MONTHS.slice().reverse().map(function (x) { return '<option value="' + x + '"' + (x === m ? ' selected' : '') + '>' + P.fmtMonth(x) + (x === '2027-07' ? '（本月）' : '') + '</option>'; }).join('') + '</select></label>' +
    tbd('R1', '可选月份：最早有结算的月份至本月，不能选将来的月份') + tbd('R2', '打开时缺省上个月') +
    '<span class="grow"></span>' +
    '<a class="btn primary" id="btnExport" href="' + U.link('export.html', { n: n, m: m }) + '">导出 Excel（.xlsx）</a>' +
    '</div></div>';

  if (r === 'zg' && n !== me.nursery) {
    U.main(head + ctl + '<div class="card denied"><div class="empty"><div class="icon" aria-hidden="true">🔒</div><h1>只能查看本苗圃的对账单</h1><p>你是青石苗圃（QS）的主管，不能查看 ' + esc(n) + ' 苗圃的对账单，页面上不显示其中的单子与金额。</p><a class="btn" href="' + U.link('statement.html', { n: me.nursery, m: m }) + '">查看 QS 的对账单</a></div></div>');
    document.getElementById('btnExport').outerHTML = '<span class="btn disabled">导出 Excel（.xlsx）</span>';
    bind(); return;
  }
  if (P.MONTHS.indexOf(m) < 0) {
    U.main(head + ctl + '<div class="alert err"><b>月份不合要求</b><ul><li>月份（m）：只能选 ' + P.fmtMonth(P.MONTHS[0]) + '至本月（' + P.fmtMonth('2027-07') + '），不能选将来的月份。' + tbd('R1') + '</li></ul></div>');
    document.getElementById('btnExport').outerHTML = '<span class="btn disabled">导出 Excel（.xlsx）</span>';
    bind(); return;
  }

  var s = P.statement(n, m);
  var html = head + ctl;
  html += '<h2 style="margin-top:4px">' + esc(n) + ' · ' + esc(U.nurseryName(n)) + ' · ' + P.fmtMonth(m) + ' 对账单</h2>';
  if (m === '2027-07') html += '<div class="alert info">本月还没有结束：对账单截至今天（' + P.fmtDate(P.TODAY) + '），之后结算的单子还会加进来。' + tbd('R1') + '</div>';
  if (s.late.length) html += '<div class="alert warn">有 ' + s.late.length + ' 张单是本月结束后才确认出园的（补登），已按出园日算在本月：' + s.late.map(function (o) { return '<b>' + esc(o.id) + '</b>（' + P.fmtDate(o.date) + '出园，' + P.fmtDate(o.confirmed) + '确认）'; }).join('、') + '。如果本月已经对过账，请核对这张单。' + tbd('R10', '月底后补登的单子在对账单上标出') + '</div>';

  html += '<div class="sum-tiles">' +
    '<div class="tile main"><div class="k">应收合计（元）</div><div class="v">' + P.money1(s.tot.total) + '</div></div>' +
    '<div class="tile"><div class="k">结算的单子</div><div class="v">' + s.count + ' 张</div><div class="small muted">出园 ' + (s.count - s.renew) + ' · 续寄原单 ' + s.renew + '</div></div>' +
    '<div class="tile' + (s.gaps ? ' bad' : '') + '"><div class="k">断号</div><div class="v">' + s.gaps + ' 个</div><div class="small muted">其中作废 ' + s.voids + ' 个</div></div>' +
    '<div class="tile"><div class="k">一起结账</div><div class="v">' + s.groups.length + ' 组</div><div class="small muted">' + s.groups.reduce(function (a, g) { return a + g.members.length; }, 0) + ' 张单</div></div>' +
    '<div class="tile"><div class="k">参展暂停扣掉</div><div class="v">' + s.tot.pd + ' 天</div><div class="small muted">只列天数，不列金额</div></div>' +
    '</div>';

  if (!s.count) {
    html += '<div class="card"><div class="empty"><div class="icon" aria-hidden="true">🧾</div><h2>' + P.fmtMonth(m) + '这个苗圃没有结算的单子</h2><p>应收合计 <b>0.0</b> 元。</p><p class="muted small">没有单子时仍可以导出，文件里只有表头与合计 0。' + tbd('R12', '空的对账单也能导出') + '</p></div></div>';
    U.main(html); bind(); return;
  }

  html += '<div class="card"><div class="legend"><span><i style="background:#c4ccc8"></i>断号行（不计入合计）</span><span><i style="background:#b42323"></i>作废的号（醒目显示）</span><span>一起结账：同一标识的几张单是一起结的，点标识可以把这一组标亮</span>' +
    '<span>一页列出全部单子，不分页，表头随滚动固定' + tbd('R3', '对账单不分页') + '</span><span class="grow"></span><span>每行应收 = 五项相加；拆开的金额不取整，按实际位数显示' + tbd('R5', '拆分金额至少两位小数，按实际位数显示') + '</span></div>';
  html += '<div class="table-wrap"><table class="stmt"><thead><tr><th rowspan="2">单号</th><th rowspan="2">结算' + tbd('R9', '列出结算种类：出园 / 续寄') + '</th><th rowspan="2">客户' + tbd('R4', '只显示姓名，不显示电话') + '</th>' +
    '<th class="grp" colspan="5">应收拆开（五项相加 = 应收）</th><th rowspan="2" class="num">参展暂停<br>扣掉</th><th rowspan="2" class="num">应收（元）</th><th rowspan="2">一起结账' + tbd('R6', '标识写法') + '</th><th rowspan="2"></th></tr>' +
    '<tr><th class="num">普通养护费</th><th class="num">大盆多出来的</th><th class="num">代管和待处置加价</th><th class="num">保底补足</th><th class="num">取整差</th></tr></thead><tbody>';
  s.out.forEach(function (x) {
    if (x.t === 'seg') { html += '<tr class="seg"><td colspan="12">' + esc(x.label) + (x.legacy ? '' : ' · 本月最小 ' + x.lo + '，最大 ' + x.hi + '；两者之间不在本对账单里的号逐个列为断号') + '</td></tr>'; return; }
    if (x.t === 'gap') { html += gapRow(x); return; }
    var o = x.o, rr = o.r, g = o.group ? s.gidx[o.group] : null;
    html += '<tr data-g="' + (o.group || '') + '"><td><a href="' + U.link('settlement.html', { id: o.id }) + '">' + esc(o.id) + '</a>' + (o.src === 'legacy' ? '<span class="tag">旧单号</span>' : '') + (o.oldIds ? '<div class="small muted">原单号 ' + o.oldIds.join('、') + '（转苗圃改号）</div>' : '') + '</td>' +
      '<td>' + (o.kind === 'renew' ? '续寄 · ' + P.fmtDate(o.date) + '<div class="small muted">续成 ' + esc(o.renewTo) + '</div>' : '出园 · ' + P.fmtDate(o.date)) + (o.confirmed !== o.date ? '<div class="small" style="color:#a35a00">' + P.fmtDate(o.confirmed) + '补登</div>' : '') + '</td>' +
      '<td>' + U.custText(o.cust) + '</td>' +
      '<td class="num">' + P.money(rr.normal) + '</td><td class="num' + (rr.big ? '' : ' zero') + '">' + P.money(rr.big) + '</td><td class="num' + (rr.sur ? '' : ' zero') + '">' + P.money(rr.sur) + '</td>' +
      '<td class="num' + (rr.fill ? '' : ' zero') + '">' + (rr.fd ? rr.fd + ' 天 · ' : '') + P.money(rr.fill) + '</td><td class="num' + (rr.diff ? '' : ' zero') + '">' + P.money(rr.diff) + '</td>' +
      '<td class="num' + (rr.pd ? '' : ' zero') + '">' + rr.pd + ' 天</td><td class="num amt">' + P.money1(rr.total) + '</td>' +
      '<td>' + (g ? '<a href="javascript:void 0" class="gtag g' + g.idx + '" data-hl="' + g.id + '">' + g.id + '</a><div class="small muted">' + g.members.length + ' 张共 ' + P.money1(g.total) + ' 元</div>' : '') + '</td>' +
      '<td><a class="small" href="' + U.link('settlement.html', { id: o.id }) + '">结算明细</a></td></tr>';
  });
  var t = s.tot;
  html += '</tbody><tfoot><tr><td colspan="3">合计（' + s.count + ' 张；断号行不计入）</td><td class="num">' + P.money(t.normal) + '</td><td class="num">' + P.money(t.big) + '</td><td class="num">' + P.money(t.sur) + '</td><td class="num">' + t.fd + ' 天 · ' + P.money(t.fill) + '</td><td class="num">' + P.money(t.diff) + '</td><td class="num">' + t.pd + ' 天</td><td class="num amt" style="font-size:16px">' + P.money1(t.total) + '</td><td colspan="2"></td></tr></tfoot></table></div></div>';

  if (s.groups.length) {
    html += '<div class="card"><h2>本月一起结账（' + s.groups.length + ' 组）' + tbd('R7', '一组的总额在这里逐组列出，表格每行另写组总额') + '</h2><table><thead><tr><th>一起结账标识</th><th>出园日</th><th>客户</th><th>一起结的单子</th><th class="num">这一组的总额（元）</th></tr></thead><tbody>' +
      s.groups.map(function (g) { return '<tr data-g="' + g.id + '"><td><a href="javascript:void 0" class="gtag g' + g.idx + '" data-hl="' + g.id + '">' + g.id + '</a></td><td>' + P.fmtDate(g.date) + '</td><td>' + U.custText(g.cust) + '</td><td>' + g.members.map(function (o) { return esc(o.id) + ' <span class="muted">' + P.money1(o.r.total) + '</span>'; }).join('；') + '</td><td class="num amt">' + g.members.map(function (o) { return P.money1(o.r.total); }).join(' + ') + ' = <b>' + P.money1(g.total) + '</b></td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  html += '<p class="muted small">查看或导出对账单不改变任何单子的结算；点单号或“结算明细”可以打开这张单确认时保存的结算，金额与这里的应收相同。</p>';
  U.main(html); bind();

  function gapRow(x) {
    var d = '', i = x.info || {};
    if (x.why === 'void') d = '作废日期 ' + P.fmtDate(i.date) + ' · 原因：' + esc(i.reason) + ' · ' + esc(i.by);
    else if (x.why === 'other') d = '在 <a href="' + U.link('statement.html', { n: n, m: x.month }) + '">' + P.fmtMonth(x.month) + '</a>的对账单里';
    else if (x.why === 'open') d = '当前状态：' + esc(i.status) + tbd('R8', '尚未结算的断号行附上当前状态');
    else if (x.why === 'moved') d = '已于 ' + P.fmtDate(i.date) + '转苗圃，改为 <b>' + esc(i.to) + '</b>';
    else d = '这个号没有给任何单子';
    return '<tr class="gap' + (x.why === 'void' ? ' void' : '') + '"><td>' + (x.why === 'void' ? '⚠ ' : '') + '<s>' + esc(x.id) + '</s></td><td colspan="11"><span class="why">断号 · ' + P.whyText(x) + '</span> · ' + d + '</td></tr>';
  }
  function bind() {
    function go() { location.hash = U.qs({ r: r, n: document.getElementById('selN').value, m: document.getElementById('selM').value }); }
    var a = document.getElementById('selN'), b = document.getElementById('selM');
    if (a) a.onchange = go; if (b) b.onchange = go;
    Array.prototype.forEach.call(document.querySelectorAll('[data-hl]'), function (el) {
      el.onclick = function () { var id = el.getAttribute('data-hl'); Array.prototype.forEach.call(document.querySelectorAll('tr[data-g]'), function (tr) { tr.classList.toggle('hl', tr.getAttribute('data-g') === id); }); };
    });
  }
})();
