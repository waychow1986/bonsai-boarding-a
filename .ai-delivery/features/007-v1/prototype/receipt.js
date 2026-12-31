// 凭条页（新增页面，推荐地址 /orders/{id}/receipt）：屏幕上有操作条，打印时只印凭条本身
(function () {
  var X = window.PROTO, P = window.P, R = X.R, O = X.O, ID = X.ID, esc = X.esc, tbd = X.tbd, H = X.H;
  document.title = '〔寄养〕盆栽交接凭条 · ' + ID;
  var back = X.link('order.html', {});
  var deny = X.denyReason(R);
  var body;

  // 下载文件内容：与打印的凭条相同，只含凭条本身，可脱离系统打开并打印
  var RC_CSS = [
    '@page { size: 76mm auto; margin: 5mm; }',
    'body { margin: 0; background: #fff; }',
    '.rc { font-family: "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif; color: #000; font-size: 10pt; line-height: 1.45; width: 66mm; }',
    '@media screen { body { padding: 5mm; } }',
    '.rc .rc-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 8pt; }',
    '.rc .rc-no { font-weight: 700; font-size: 9pt; }',
    '.rc h1 { text-align: center; font-size: 13pt; margin: 2mm 0 1.5mm; letter-spacing: 1px; }',
    '.rc dl { display: grid; grid-template-columns: 20mm 1fr; gap: .6mm 2mm; margin: 0; }',
    '.rc dt { color: #333; } .rc dd { margin: 0; font-weight: 600; }',
    '.rc .pots-h { margin-top: .6mm; color: #333; }',
    '.rc .pots { margin: .3mm 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 0 4mm; font-size: 9.5pt; }',
    '.rc .pots li { display: flex; justify-content: space-between; white-space: nowrap; }',
    '.rc .tear { display: flex; align-items: center; gap: 2mm; margin: 3.5mm 0; font-size: 8pt; color: #333; }',
    '.rc .tear::before, .rc .tear::after { content: ""; flex: 1; border-top: 1px dashed #000; }',
    '.rc .part-label { font-size: 8pt; margin-bottom: 1mm; }',
    '.rc .big4 { font-size: 16pt; font-weight: 700; letter-spacing: 2px; }',
    '.rc .foot { margin-top: 3mm; padding-top: 1.5mm; border-top: 1px solid #000; text-align: center; font-size: 9pt; }'
  ].join('\n');
  function fileDoc(at) {
    return '<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n<title>〔寄养〕盆栽交接凭条 · ' + ID + '</title>\n<style>\n' + RC_CSS + '\n</style>\n</head>\n<body>\n' + X.receiptInner(at) + '\n</body>\n</html>\n';
  }

  var head = '<div class="crumb"><a href="index.html">寄养单</a> › <a href="' + back + '">' + ID + '</a> › 交接凭条</div>';

  if (deny) {
    // 直接打开不能生成的凭条地址：不显示寄养信息，不留生成记录
    body = '<main style="max-width:760px">' + head +
      '<div class="card"><h1>不能生成凭条</h1><p>' + esc(deny) + '</p>' +
      '<p class="muted">没有生成凭条，也没有生成下载文件，没有留下生成记录。' + tbd('R10', '直接打开或请求不能生成的凭条地址：显示“不能生成凭条”与原因，不显示任何寄养信息，不留记录。') + '</p>' +
      '<p><a class="btn" href="' + back + '">返回寄养单详情</a></p></div></main>';
    document.body.innerHTML = X.protoBar('凭条页 · 不能生成') + X.topbar() + body;
    return;
  }

  if (H.err) {
    var retry = 'receipt.html#' + X.qs({ r: R.key, id: ID, g: H.g, just: 1 });
    body = '<main style="max-width:760px">' + head +
      '<div class="alert err"><b>凭条没有生成。</b>保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。' + tbd('R11', '生成记录与凭条同时成功或同时不成：记录保存不了就不出凭条。') + '</div>' +
      '<p class="actions"><a class="btn primary" href="' + retry + '">重试</a><a class="btn" href="' + X.link('order.html', { g: (H.g || '').split(',').slice(0, -1).join(',') }) + '">返回寄养单详情</a></p></main>';
    document.body.innerHTML = X.protoBar('凭条页 · 生成失败') + X.topbar() + body;
    return;
  }

  var at, idx;
  if (H.just && X.G.length) { at = P.genTime(X.G.length); }
  else { var all = X.allRecords(); at = all.length ? all[0].at : null; }

  if (!at) {
    body = '<main style="max-width:760px">' + head + '<div class="card"><h1>这张单还没有生成过凭条</h1><p>请在寄养单详情页点“生成凭条”。' + tbd('R2') + '</p><p><a class="btn" href="' + back + '">返回寄养单详情</a></p></div></main>';
    document.body.innerHTML = X.protoBar('凭条页') + X.topbar() + body;
    return;
  }

  var fname = ID + '_hx.html';
  var msg = H.just
    ? '<div class="alert ok">已生成凭条，交接时点 ' + X.dtLong(at) + '，已记入这张单的凭条生成记录。</div>'
    : '<div class="alert info">这是这张单最近一次生成的凭条（交接时点 ' + X.dtLong(at) + '）。刷新或重新打开本页不算再次生成；要补打新的凭条，请回详情页再点“生成凭条”。' + tbd('R2', '刷新或重新打开凭条页：显示最近一次生成的凭条，交接时点不变，不另记生成记录。') + '</div>';

  body = '<div class="receipt-tools">' + head +
    '<div class="page-head"><div><h1>盆栽交接凭条 · ' + ID + '<span class="newtag">新增页面</span>' + tbd('R1') + tbd('R13', '浏览器标签标题“〔寄养〕盆栽交接凭条 · 寄养单号”，下载文件的标题相同。') + '</h1>' +
    '<span class="muted">标签页标题：' + esc(document.title) + '</span></div></div>' + msg +
    '<div class="card"><div class="actions">' +
    '<button class="btn primary" id="print" type="button">打印</button>' +
    '<button class="btn" id="dl" type="button">下载留底（' + fname + '）</button>' +
    '<a class="btn" href="' + back + '">返回寄养单详情</a>' +
    '<label class="small muted" style="margin-left:auto"><input type="checkbox" id="guide" checked> 显示 5 毫米页边距参考线（只在屏幕上）</label></div>' +
    '<p class="small muted" style="margin:8px 0 0" id="dlnote">打印与下载都不算再次生成，不另记生成记录。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。' + tbd('R14') +
    (ID === 'JY27QS0008' ? '<br>原型预览可能拦截打印对话框与下载；可直接看下载文件样例：<a href="JY27QS0008_hx.html">JY27QS0008_hx.html</a>（第一次生成，交接时点 2027 年 6 月 20 日 14:32）。' : '<br>原型预览可能拦截打印对话框与下载，可用浏览器菜单“打印”查看打印预览。') + '</p></div></div>' +
    '<div class="paper-wrap"><div><div class="paper guides" id="paper">' + X.receiptInner(at) + '</div>' +
    '<div class="guide-note">纸宽 76 毫米 · 页边距 5 毫米 · 可印宽度 66 毫米' + tbd('R3', '留存联只印凭条编号、交接时点、寄养单号、盆数、每盆盆径；不印苗圃、操作人、客户。') + tbd('R4', '日期写法：交接时点“2027年6月20日 14:32”，约定取回日“2027年7月20日”。') + tbd('R5', '每盆盆径按盆序号逐个列出，两列排；盆多时全部列出，凭条随之变长；不标大盆。') + '</div></div></div>';

  document.body.className = 'receipt-page';
  document.body.innerHTML = X.protoBar('凭条页') + X.topbar() + body;

  document.getElementById('print').onclick = function () { try { window.print(); } catch (e) { } };
  document.getElementById('guide').onchange = function () { document.getElementById('paper').classList.toggle('guides', this.checked); };
  document.getElementById('dl').onclick = function () {
    try {
      var url = URL.createObjectURL(new Blob([fileDoc(at)], { type: 'text/html;charset=utf-8' }));
      var a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    } catch (e) { }
  };
})();
