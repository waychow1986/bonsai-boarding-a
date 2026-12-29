// 对账单导出：原型不能下载文件，把 .xlsx 用 Excel 打开的样子画出来
(function () {
  var U = window.UI, P = U.P, esc = U.esc, tbd = U.tbd;
  U.shell('stmt');
  var r = U.role(), h = U.hp(), me = U.ROLES[r];
  var n = h.n || 'QS', m = h.m || '2027-06';
  var back = '<a class="btn" href="' + U.link('statement.html', { n: n, m: m }) + '">回到对账单</a>';
  if (r === 'qt' || r === 'zg0' || (r === 'zg' && n !== me.nursery)) {
    U.main('<div class="card denied"><div class="empty"><div class="icon" aria-hidden="true">🔒</div><h1>不能导出</h1><p>' +
      (r === 'qt' ? '对账单只有财务和苗圃主管可以导出。当前登录的是前台账号，没有生成文件。' : r === 'zg0' ? '你的主管账号还没有登记所属苗圃，不能导出对账单，没有生成文件。' : '主管只能导出本苗圃（QS）的对账单，没有生成文件。') +
      '</p>' + back + '</div></div>');
    return;
  }
  var s = P.statement(n, m);
  var fname = '对账单_' + n + '_' + m + '.xlsx';
  var cols = ['单号', '单号类别', '结算', '结算日期', '确认日期', '客户姓名', '普通养护费', '大盆多出来的', '代管和待处置加价', '保底补足天数', '保底补足金额', '取整差', '参展暂停扣掉天数', '应收', '一起结账标识', '一起结账组总额', '断号原因', '断号说明'];
  var L = 'ABCDEFGHIJKLMNOPQR';
  var rows = [];
  rows.push(['对账单 · ' + n + ' ' + U.nurseryName(n) + ' · ' + m]);
  rows.push(['导出时间 2027-07-05 10:32 · 导出人 ' + me.name]);
  rows.push([]);
  rows.push(cols.map(function (c) { return { v: c, b: 1 }; }));
  s.out.forEach(function (x) {
    if (x.t === 'seg') { rows.push([{ v: x.label, b: 1 }]); return; }
    if (x.t === 'gap') {
      var i = x.info || {}, d = '';
      if (x.why === 'void') d = '作废日期 ' + i.date + '；原因：' + i.reason;
      else if (x.why === 'other') d = '结算月份 ' + x.month;
      else if (x.why === 'open') d = '当前状态：' + i.status;
      else if (x.why === 'moved') d = '改为 ' + i.to;
      var row = [x.id, '系统单号', '', '', '', '', '', '', '', '', '', '', '', '', '', '', { v: P.whyText(x), red: x.why === 'void' }, d];
      rows.push(row); return;
    }
    var o = x.o, rr = o.r, g = o.group ? s.gidx[o.group] : null;
    rows.push([o.id, o.src === 'legacy' ? '旧单号' : '系统单号', o.kind === 'renew' ? '续寄' : '出园', o.date, o.confirmed, o.cust ? o.cust.name : '',
      { v: P.money(rr.normal), n: 1 }, { v: P.money(rr.big), n: 1 }, { v: P.money(rr.sur), n: 1 }, { v: rr.fd, n: 1 }, { v: P.money(rr.fill), n: 1 }, { v: P.money(rr.diff), n: 1 }, { v: rr.pd, n: 1 }, { v: P.money1(rr.total), n: 1, b: 1 },
      g ? g.id : '', g ? { v: P.money1(g.total), n: 1 } : '', '', '']);
  });
  var t = s.tot;
  rows.push([{ v: '合计（' + s.count + ' 张，断号行不计入）', b: 1 }, '', '', '', '', '', { v: P.money(t.normal), n: 1, b: 1 }, { v: P.money(t.big), n: 1, b: 1 }, { v: P.money(t.sur), n: 1, b: 1 }, { v: t.fd, n: 1, b: 1 }, { v: P.money(t.fill), n: 1, b: 1 }, { v: P.money(t.diff), n: 1, b: 1 }, { v: t.pd, n: 1, b: 1 }, { v: P.money1(t.total), n: 1, b: 1 }]);

  var html = '<div class="crumb"><a href="' + U.link('statement.html', { n: n, m: m }) + '">对账单</a> › 导出</div>';
  html += '<div class="alert ok"><b>已导出 ' + esc(fname) + '</b>：' + s.count + ' 张单、' + s.gaps + ' 行断号、应收合计 ' + P.money1(t.total) + ' 元，与屏幕上的对账单逐项相同。文件中没有客户电话。' + tbd('R11', '文件名、工作表与列') + '</div>';
  html += '<div class="proto-note">原型不能下载文件。下面是这个 .xlsx 文件用 Excel 打开时的样子：工作表名“对账单”；前两行写苗圃、月份、导出时间与导出人；第 4 行为表头（加粗、冻结）；日期写成 YYYY-MM-DD 文本，金额、天数写成数值；行的先后与屏幕相同（系统单号按年份分段、断号行插在原位置，旧单号在后）。</div>';
  html += '<div class="excel-chrome"><div class="excel-title">' + esc(fname) + ' - Excel</div><table class="sheet"><thead><tr><th></th>' + cols.map(function (c, i) { return '<th>' + L[i] + '</th>'; }).join('') + '</tr></thead><tbody>';
  rows.forEach(function (row, i) {
    html += '<tr' + (i === 3 ? ' class="hdr"' : '') + '><td class="rn">' + (i + 1) + '</td>';
    for (var k = 0; k < cols.length; k++) {
      var c = row[k]; if (c == null) c = ''; var o = typeof c === 'object' ? c : { v: c };
      var st = (o.n ? 'text-align:right;' : '') + (o.b ? 'font-weight:700;' : '') + (o.red ? 'color:#b42323;font-weight:700;background:#fdeeee;' : '');
      html += '<td' + (st ? ' style="' + st + '"' : '') + '>' + esc(o.v) + '</td>';
    }
    html += '</tr>';
  });
  html += '</tbody></table><div class="sheet-tabs"><span>对账单</span></div></div>';
  html += '<p class="actions top">' + back + '</p>';
  U.main(html);
})();
