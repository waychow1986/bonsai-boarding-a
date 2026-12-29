// 原型数据（写死）与计算。金额以“厘”（0.001 元）为单位的整数计算，避免二进制浮点误差。
// 演示用“今天”= 2027-07-05。
var P = window.P = {};
P.TODAY = '2027-07-05';
P.V2_FROM = '2027-03-01';
P.NURSERIES = [{ code: 'LS', name: '临山苗圃' }, { code: 'QS', name: '青石苗圃' }];
P.MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07'];

// ---------- 日期 ----------
P.addDays = function (d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
P.fmtDate = function (d) { // 页面显示用浏览器自带 Intl.DateTimeFormat
  var parts = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' }).formatToParts(new Date(d + 'T00:00:00Z'));
  var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
  return o.year + ' 年 ' + o.month + ' 月 ' + o.day + ' 日';
};
P.fmtMonth = function (m) {
  var parts = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'numeric', timeZone: 'UTC' }).formatToParts(new Date(m + '-01T00:00:00Z'));
  var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
  return o.year + ' 年 ' + o.month + ' 月';
};
P.version = function (date) { return date >= P.V2_FROM ? 2 : 1; };
P.bigLine = function (v) { return v === 2 ? 35 : 40; };
P.custodyFrom = function (v) { return v === 2 ? 6 : 8; };

// ---------- 金额 ----------
// 厘 → 文本：至少两位小数，有第三位时显示三位
P.money = function (li) {
  var neg = li < 0; var a = Math.abs(li);
  var s = Math.floor(a / 1000) + '.' + String(a % 1000).padStart(3, '0');
  if (s.slice(-1) === '0') s = s.slice(0, -1);
  return (neg ? '-' : '') + s;
};
P.money1 = function (li) { // 应收：一位小数（到角）
  var neg = li < 0; var a = Math.abs(li);
  return (neg ? '-' : '') + Math.floor(a / 1000) + '.' + Math.floor((a % 1000) / 100);
};
P.round10 = function (li) { // 四舍五入到角（100 厘）
  return Math.floor((li + 50) / 100) * 100;
};

// 按天数算一张单的结算与拆分。pots: [{d 盆径, p 日单价（分）}]
P.calc = function (pots, nd, sd, pd, date) {
  var v = P.version(date); var line = P.bigLine(v);
  var billed = nd + sd; var fd = billed < 3 ? 3 - billed : 0;
  var r = { v: v, nd: nd, sd: sd, pd: pd, fd: fd, normal: 0, big: 0, sur: 0, fill: 0, pots: [] };
  pots.forEach(function (pt) {
    var base = pt.p * 10; var isBig = pt.d >= line; var mult = isBig ? 15 : 10; // 倍率 ×10
    var x = { d: pt.d, p: pt.p, big: isBig };
    x.normal = base * billed;
    x.bigx = isBig ? base * billed / 2 : 0;
    x.sur = base * mult / 10 * sd;
    x.fill = base * mult / 10 * fd;
    x.amount = x.normal + x.bigx + x.sur + x.fill;
    r.normal += x.normal; r.big += x.bigx; r.sur += x.sur; r.fill += x.fill;
    r.pots.push(x);
  });
  r.exact = r.normal + r.big + r.sur + r.fill;
  r.total = P.round10(r.exact);
  r.diff = r.total - r.exact;
  return r;
};

// 按日期算（出园登记处的预览）：进园次日至出园日，扣暂停日，代管从约定取回日后第 n 个非暂停日起
P.isPause = function (o, d) { return (o.pauses || []).some(function (p) { return d >= p[0] && d <= p[1]; }); };
P.custodyStart = function (o, v) {
  var n = 0, d = o.agreed;
  while (n < P.custodyFrom(v)) { d = P.addDays(d, 1); if (!P.isPause(o, d)) n++; }
  return d;
};
P.calcByDate = function (o, out) {
  var v = P.version(out); var cs = P.custodyStart(o, v); var nd = 0, sd = 0, pd = 0;
  for (var d = P.addDays(o.entry, 1); d <= out; d = P.addDays(d, 1)) {
    if (P.isPause(o, d)) pd++; else if (d >= cs) sd++; else nd++;
  }
  var r = P.calc(o.pots, nd, sd, pd, out); r.custodyStart = cs; return r;
};
P.checkoutProblems = function (o, out) {
  var e = [];
  if (!out) { e.push('请填写出园日'); return e; }
  if (out < o.entry) e.push('出园日不能早于进园日（' + P.fmtDate(o.entry) + '）');
  if (out > P.TODAY) e.push('出园日不能晚于今天（' + P.fmtDate(P.TODAY) + '）');
  (o.pauses || []).forEach(function (p) {
    if (out > p[0] && out < p[1]) e.push('盆栽还在参展暂停中（' + P.fmtDate(p[0]) + '外出，' + P.fmtDate(p[1]) + '回园），' + P.fmtDate(P.addDays(p[0], 1)) + '至 ' + P.fmtDate(P.addDays(p[1], -1)) + '不能作为出园日。请在 ' + P.fmtDate(p[1]) + '回园当天或以后登记出园。');
  });
  return e;
};

// ---------- 已结算的单子（对账单的来源） ----------
// kind: 'checkout' 出园 / 'renew' 续寄；date 出园日或续寄日；confirmed 点确认的那天；group 一起结账标识
function S(o) { o.src = o.src || 'system'; o.confirmed = o.confirmed || o.date; o.kind = o.kind || 'checkout'; return o; }
var C = {
  zlh: { name: '张丽华', phone: '13812345678' }, csy: { name: '陈思远', phone: '13698761234' },
  lf: { name: '刘芳', phone: '15900002468' }, lm: { name: '李明', phone: '13900001111' },
  zm: { name: '赵敏', phone: '18611112222' }, zt: { name: '周婷', phone: '13755556666' },
  sl: { name: '孙磊', phone: '13533334444' }, wjg: { name: '王建国', phone: '13022223333' },
  hx: { name: '何欣', phone: '18877776666' }, ma: { name: '马骏', phone: '13344445555' }
};
P.CUST = C;
P.SETTLED = [
  // QS 2027-06
  S({ id: 'JY26QS0087', n: 'QS', cust: C.wjg, pots: [{ d: 30, p: 500 }], nd: 150, sd: 32, pd: 6, date: '2027-06-03', entry: '2026-12-02' }),
  S({ id: 'JY26QS0090', n: 'QS', cust: C.hx, pots: [{ d: 38, p: 420 }, { d: 22, p: 260 }], nd: 21, sd: 0, pd: 0, date: '2027-06-18', kind: 'renew', renewTo: 'JY27QS0017', entry: '2027-05-28' }),
  S({ id: 'JY27QS0001', n: 'QS', cust: C.zlh, pots: [{ d: 40, p: 635 }, { d: 25, p: 315 }], nd: 7, sd: 0, pd: 0, date: '2027-06-10', entry: '2027-06-03', note: 'AC4 算例一' }),
  S({ id: 'JY27QS0004', n: 'QS', cust: C.csy, pots: [{ d: 40, p: 1000 }], nd: 2, sd: 1, pd: 0, date: '2027-06-12', entry: '2027-06-09', note: 'AC4 算例二' }),
  S({ id: 'JY27QS0006', n: 'QS', cust: C.lf, pots: [{ d: 25, p: 315 }], nd: 1, sd: 0, pd: 0, date: '2027-06-15', entry: '2027-06-14', note: 'AC4 算例三' }),
  S({ id: 'JY27QS0008', n: 'QS', cust: C.lm, pots: [{ d: 36, p: 480 }, { d: 28, p: 300 }], nd: 12, sd: 0, pd: 0, date: '2027-06-20', entry: '2027-06-08', group: 'HJ270620QS01' }),
  S({ id: 'JY27QS0010', n: 'QS', cust: C.lm, pots: [{ d: 20, p: 220 }], nd: 9, sd: 0, pd: 0, date: '2027-06-20', entry: '2027-06-11', group: 'HJ270620QS01' }),
  S({ id: 'JY27QS0011', n: 'QS', cust: C.zm, pots: [{ d: 50, p: 880 }, { d: 32, p: 410 }, { d: 18, p: 150 }], nd: 14, sd: 4, pd: 5, date: '2027-06-21', entry: '2027-05-29' }),
  S({ id: 'JY27QS0012', n: 'QS', cust: C.zt, pots: [{ d: 26, p: 260 }], nd: 15, sd: 0, pd: 0, date: '2027-06-28', entry: '2027-06-13', group: 'HJ270628QS01' }),
  S({ id: 'JY27QS0013', n: 'QS', cust: C.zt, pots: [{ d: 35, p: 455 }], nd: 2, sd: 0, pd: 0, date: '2027-06-28', entry: '2027-06-26', group: 'HJ270628QS01' }),
  S({ id: 'JY27QS0014', n: 'QS', cust: C.zt, pots: [{ d: 24, p: 199 }, { d: 24, p: 199 }], nd: 20, sd: 0, pd: 0, date: '2027-06-28', entry: '2027-06-08', group: 'HJ270628QS01' }),
  S({ id: 'JY27QS0016', n: 'QS', cust: C.sl, pots: [{ d: 33, p: 365 }], nd: 18, sd: 0, pd: 0, date: '2027-06-30', confirmed: '2027-07-02', entry: '2027-06-12' }),
  S({ id: 'QS-2026-031', n: 'QS', src: 'legacy', cust: null, pots: [{ d: 42, p: 600 }], nd: 200, sd: 0, pd: 0, date: '2027-06-08', entry: '2026-11-20' }),
  S({ id: 'QS-2026-044', n: 'QS', src: 'legacy', cust: C.ma, pots: [{ d: 28, p: 330 }], nd: 180, sd: 12, pd: 0, date: '2027-06-25', kind: 'renew', renewTo: 'JY27QS0018', entry: '2026-12-15' }),
  // QS 2027-01、2027-02（第 1 版口径）
  S({ id: 'JY26QS0101', n: 'QS', cust: C.wjg, pots: [{ d: 45, p: 500 }], nd: 10, sd: 0, pd: 0, date: '2027-01-31', confirmed: '2027-02-02', entry: '2027-01-21', note: 'AC3：1 月 31 日出园、2 月 2 日才确认' }),
  S({ id: 'JY26QS0103', n: 'QS', cust: C.lf, pots: [{ d: 38, p: 400 }], nd: 6, sd: 0, pd: 0, date: '2027-01-15', entry: '2027-01-09', note: '第 1 版：38 厘米不算大盆' }),
  S({ id: 'QS-2026-012', n: 'QS', src: 'legacy', cust: null, pots: [{ d: 30, p: 350 }], nd: 40, sd: 0, pd: 0, date: '2027-01-09', entry: '2026-11-30' }),
  S({ id: 'JY26QS0102', n: 'QS', cust: C.csy, pots: [{ d: 41, p: 520 }], nd: 30, sd: 0, pd: 0, date: '2027-02-10', kind: 'renew', renewTo: 'JY27QS0003', entry: '2027-01-11', note: 'AC3：续寄日 2 月 10 日' }),
  S({ id: 'JY26QS0104', n: 'QS', cust: C.hx, pots: [{ d: 20, p: 240 }], nd: 25, sd: 0, pd: 0, date: '2027-02-02', entry: '2027-01-08' }),
  // QS 其他月份（断号行里“在其他月份结算”用）
  S({ id: 'JY27QS0005', n: 'QS', cust: C.zm, pots: [{ d: 20, p: 200 }], nd: 8, sd: 0, pd: 0, date: '2027-05-19', entry: '2027-05-11' }),
  S({ id: 'JY26QS0088', n: 'QS', cust: C.sl, pots: [{ d: 30, p: 300 }], nd: 90, sd: 0, pd: 0, date: '2027-04-06', entry: '2027-01-06' }),
  // LS 2027-06
  S({ id: 'JY27LS0028', n: 'LS', cust: C.ma, pots: [{ d: 36, p: 500 }], nd: 9, sd: 0, pd: 0, date: '2027-06-04', entry: '2027-05-26' }),
  S({ id: 'JY27LS0029', n: 'LS', cust: C.hx, pots: [{ d: 22, p: 280 }], nd: 16, sd: 0, pd: 2, date: '2027-06-11', entry: '2027-05-24' }),
  S({ id: 'JY27LS0031', n: 'LS', cust: C.zm, pots: [{ d: 30, p: 350 }], nd: 30, sd: 0, pd: 0, date: '2027-06-19', entry: '2027-05-20', oldIds: ['JY27QS0007'] }),
  S({ id: 'JY27LS0033', n: 'LS', cust: C.sl, pots: [{ d: 34, p: 390 }], nd: 22, sd: 6, pd: 0, date: '2027-06-26', entry: '2027-05-29' })
];

// 不在任何对账单里、但出现在断号判断中的号（作废、尚未结算、转苗圃停用）；查不到的号 = 号码未使用
P.NUMS = {
  JY26QS0089: { why: 'void', date: '2026-12-28', reason: '客户改期，盆栽没有送来', by: '主管 何晓东' },
  JY27QS0002: { why: 'void', date: '2027-01-20', reason: '登记重复，客户只寄养一批', by: '主管 何晓东' },
  JY27QS0003: { why: 'open', status: '代管' },
  JY27QS0007: { why: 'moved', to: 'JY27LS0031', date: '2027-03-02' },
  JY27QS0015: { why: 'open', status: '在养' },
  JY26QS0105: { why: 'open', status: '待处置' }
};
P.NUMS.JY27LS0030 = { why: 'void', date: '2027-05-30', reason: '客户放弃寄养', by: '主管 林海' };
P.NUMS.JY27LS0032 = { why: 'open', status: '待取' };

// LS 2026-12：数据很多的月份（约 170 张单），用来看长表
(function () {
  var names = ['郑涛', '冯雪', '褚亮', '卫红', '蒋波', '沈洁', '韩冬', '杨柳', '朱晨', '秦岚', '尤佳', '许诺', '吕宁', '施强', '张蕾'];
  var groups = { 20: 'HJ261209LS01', 21: 'HJ261209LS01', 75: 'HJ261218LS01', 76: 'HJ261218LS01', 77: 'HJ261218LS01', 132: 'HJ261228LS01', 133: 'HJ261228LS01' };
  var gdate = { HJ261209LS01: '2026-12-09', HJ261218LS01: '2026-12-18', HJ261228LS01: '2026-12-28' };
  for (var i = 1; i <= 180; i++) {
    var id = 'JY26LS' + String(i).padStart(4, '0');
    if (i % 29 === 0) { P.NUMS[id] = { why: 'void', date: '2026-' + (i < 90 ? '10' : '11') + '-' + String(1 + i % 27).padStart(2, '0'), reason: ['客户取消寄养', '登记错误，重新登记', '盆栽未送达'][i % 3], by: '主管 林海' }; continue; }
    if (i % 13 === 0) { P.NUMS[id] = { why: 'other', month: i % 2 ? '2026-11' : '2027-01' }; continue; }
    if (i % 41 === 0) { P.NUMS[id] = { why: 'open', status: '代管' }; continue; }
    if (i === 88) continue; // 号码未使用
    var g = groups[i]; var nm = g ? names[i % 3] : names[i % names.length];
    var cust = { name: nm, phone: '13' + String(100000000 + i * 7919).slice(0, 9) };
    if (g) cust.phone = '139' + String(i < 50 ? 11112222 : i < 110 ? 33334444 : 55556666);
    var day = g ? gdate[g] : '2026-12-' + String(1 + (i * 7) % 31).padStart(2, '0');
    var pots = [{ d: 20 + (i * 3) % 30, p: 150 + (i * 37) % 600 }];
    if (i % 4 === 0) pots.push({ d: 15 + (i * 5) % 30, p: 120 + (i * 11) % 300 });
    var nd = i % 17 === 0 ? 1 : 3 + (i * 5) % 40; var sd = i % 9 === 0 ? 2 + i % 6 : 0; var pd = i % 11 === 0 ? 3 : 0;
    P.SETTLED.push(S({ id: id, n: 'LS', cust: cust, pots: pots, nd: nd, sd: sd, pd: pd, date: day, entry: P.addDays(day, -(nd + sd + pd)), kind: i % 23 === 0 ? 'renew' : 'checkout', renewTo: i % 23 === 0 ? 'JY27LS' + String(i).padStart(4, '0') : undefined, group: g }));
  }
  ['LS-2025-201', 'LS-2025-207', 'LS-2025-215'].forEach(function (id, k) {
    P.SETTLED.push(S({ id: id, n: 'LS', src: 'legacy', cust: null, pots: [{ d: 30 + k * 6, p: 400 + k * 50 }], nd: 60 + k * 20, sd: 0, pd: 0, date: '2026-12-' + (10 + k * 7), entry: '2026-09-01' }));
  });
})();

// 每张已结算单子的计算结果（确认时保存的结算；对账单只读取，不重算）
P.SETTLED.forEach(function (o) { o.r = P.calc(o.pots, o.nd, o.sd, o.pd, o.date); o.month = o.date.slice(0, 7); });
P.byId = function (id) { for (var i = 0; i < P.SETTLED.length; i++) if (P.SETTLED[i].id === id) return P.SETTLED[i]; return null; };

// ---------- 对账单 ----------
P.statement = function (n, m) {
  var rows = P.SETTLED.filter(function (o) { return o.n === n && o.month === m; });
  var sys = rows.filter(function (o) { return o.src === 'system'; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  var leg = rows.filter(function (o) { return o.src === 'legacy'; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  var segs = {}; sys.forEach(function (o) { var y = o.id.slice(2, 4); (segs[y] = segs[y] || []).push(o); });
  var out = []; var gaps = 0, voids = 0;
  Object.keys(segs).sort().forEach(function (y) {
    var list = segs[y]; var pre = 'JY' + y + n;
    var lo = +list[0].id.slice(-4), hi = +list[list.length - 1].id.slice(-4);
    var have = {}; list.forEach(function (o) { have[o.id] = o; });
    out.push({ t: 'seg', label: '20' + y + ' 年系统单号（' + pre + '0001 起）', y: y, lo: pre + String(lo).padStart(4, '0'), hi: pre + String(hi).padStart(4, '0') });
    for (var k = lo; k <= hi; k++) {
      var id = pre + String(k).padStart(4, '0');
      if (have[id]) { out.push({ t: 'row', o: have[id] }); continue; }
      var info = P.NUMS[id]; var s = P.byId(id);
      var g = { t: 'gap', id: id };
      if (s) { g.why = 'other'; g.month = s.month; }
      else if (info) { g.why = info.why; g.info = info; if (info.why === 'other') g.month = info.month; }
      else g.why = 'unused';
      gaps++; if (g.why === 'void') voids++;
      out.push(g);
    }
  });
  if (leg.length) { out.push({ t: 'seg', label: '旧单号（不做断号判断）', legacy: true }); leg.forEach(function (o) { out.push({ t: 'row', o: o }); }); }
  var tot = { total: 0, normal: 0, big: 0, sur: 0, fill: 0, fd: 0, diff: 0, pd: 0 };
  rows.forEach(function (o) { var r = o.r; tot.total += r.total; tot.normal += r.normal; tot.big += r.big; tot.sur += r.sur; tot.fill += r.fill; tot.fd += r.fd; tot.diff += r.diff; tot.pd += r.pd; });
  var groups = {}; rows.forEach(function (o) { if (o.group) (groups[o.group] = groups[o.group] || []).push(o); });
  var gl = Object.keys(groups).sort().map(function (k, i) {
    var mem = groups[k].sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    return { id: k, idx: i % 4, members: mem, date: mem[0].date, cust: mem[0].cust, total: mem.reduce(function (s, o) { return s + o.r.total; }, 0) };
  });
  var gidx = {}; gl.forEach(function (g) { gidx[g.id] = g; });
  return { n: n, m: m, rows: rows, out: out, tot: tot, count: rows.length, renew: rows.filter(function (o) { return o.kind === 'renew'; }).length, gaps: gaps, voids: voids, groups: gl, gidx: gidx, late: rows.filter(function (o) { return o.confirmed.slice(0, 7) !== o.month; }) };
};
P.whyText = function (g) {
  if (g.why === 'void') return '作废';
  if (g.why === 'other') return '在其他月份结算';
  if (g.why === 'open') return '尚未结算';
  if (g.why === 'moved') return '转苗圃停用';
  return '号码未使用';
};

// ---------- 出园登记处（尚未结算的单子） ----------
P.OPEN = [
  { id: 'JY27QS0021', n: 'QS', cust: C.zlh, entry: '2027-06-20', agreed: '2027-07-01', pots: [{ d: 35, p: 420 }, { d: 20, p: 260 }], status: '待取', pauses: [] },
  { id: 'JY27QS0024', n: 'QS', cust: C.zlh, entry: '2027-05-10', agreed: '2027-06-20', pots: [{ d: 30, p: 380 }], status: '代管', pauses: [] },
  { id: 'JY27QS0026', n: 'QS', cust: C.zlh, entry: '2027-06-25', agreed: '2027-07-20', pots: [{ d: 28, p: 300 }, { d: 45, p: 760 }], status: '在养', pauses: [['2027-07-01', '2027-07-08']] },
  { id: 'JY27LS0040', n: 'LS', cust: C.zlh, entry: '2027-06-15', agreed: '2027-07-10', pots: [{ d: 25, p: 300 }], status: '在养', pauses: [] },
  { id: 'JY27QS0030', n: 'QS', cust: C.zt, entry: '2027-06-28', agreed: '2027-07-12', pots: [{ d: 22, p: 260 }], status: '在养', pauses: [] },
  { id: 'JY26QS0077', n: 'QS', cust: null, entry: '2027-04-01', agreed: '2027-06-01', pots: [{ d: 40, p: 500 }], status: '代管', pauses: [] }
];
// 同一客户已结束、已作废的单子（只计数，不列入勾选）
P.CLOSED_SAME = { '13812345678': [{ id: 'JY27QS0018', st: '已结束' }, { id: 'JY27QS0019', st: '已作废' }] };
P.openById = function (id) { for (var i = 0; i < P.OPEN.length; i++) if (P.OPEN[i].id === id) return P.OPEN[i]; return null; };
