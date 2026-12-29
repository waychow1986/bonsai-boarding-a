# 原型页面生成脚本（只生成静态 HTML，数据写死）。在任意目录执行：python3 -I gen.py
# 输出到上一级目录（prototype/）。改数据或版式后重新执行即可。
import os
from datetime import date, timedelta
from decimal import Decimal as D, ROUND_HALF_UP
from html import escape

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SWITCH = date(2027, 3, 1)
WK = "一二三四五六日"


def d(s):
    return date.fromisoformat(s)


def iso(x):
    return x.isoformat() if x else "—"


def wd(x):
    return f"{x.isoformat()} 周{WK[x.weekday()]}"


# ---------------- 口径 ----------------
VER = {
    1: dict(name="老口径（第 1 版）", short="第 1 版", big=D(40), n=8, cls="v1",
            desc="大盆：盆径 40 厘米及以上 ×1.5；约定取回日之后第 1～7 个养护日待取，第 8 个起代管"),
    2: dict(name="新口径（第 2 版，2027 年 3 月 1 日起）", short="第 2 版", big=D(35), n=6, cls="v2",
            desc="大盆：盆径 35 厘米及以上 ×1.5；约定取回日之后第 1～5 个养护日待取，第 6 个起代管"),
}


def ver_by(day):
    return 2 if day >= SWITCH else 1


def ver_badge(v):
    return f'<span class="ver {VER[v]["cls"]}">{VER[v]["name"]}</span>'


def tbd(rid, title):
    return f'<span class="tbd" title="{escape(title)}">待定 {rid}</span>'


class Order:
    def __init__(self, id, nursery, ordered, inn, rd, pots, pauses=(), notices=(), out=None,
                 settled_by="王敏", transferred=None, renewed_from=None, renewed_to=None, kind="出园"):
        self.id, self.nursery = id, nursery
        self.ordered, self.inn, self.rd = d(ordered), d(inn), d(rd)
        self.pots = [(D(str(a)), D(str(b))) for a, b in pots]
        self.pauses = [(d(a), d(b)) for a, b in pauses]
        self.notices = [d(x) for x in notices]
        self.out = d(out) if out else None
        self.settled_by = settled_by
        self.transferred = (d(transferred[0]), transferred[1]) if transferred else None
        self.renewed_from, self.renewed_to, self.kind = renewed_from, renewed_to, kind

    def is_pause(self, x):
        return any(a <= x <= b for a, b in self.pauses)

    def nth_after_rd(self, n):
        x, c = self.rd, 0
        while True:
            x += timedelta(days=1)
            if not self.is_pause(x):
                c += 1
                if c == n:
                    return x

    def custody_start(self, v):
        return self.nth_after_rd(VER[v]["n"])

    def earliest_transfer(self, v):
        return self.nth_after_rd(VER[v]["n"] + 30)

    def postponed(self, v):
        """代管开始日因暂停顺延了几天。"""
        return (self.custody_start(v) - self.rd).days - VER[v]["n"]

    def version_for(self, today):
        # 已结束的按出园日，未结束的按今天
        return ver_by(self.out) if self.out else ver_by(today)

    def count_nonpause(self, a, b):
        c, x = 0, a
        while x <= b:
            if not self.is_pause(x):
                c += 1
            x += timedelta(days=1)
        return c

    def status(self, today):
        """返回 (代码, 名称, 进度文字)。"""
        v = self.version_for(today)
        if self.out:
            return "js", "已结束", f"{self.out.isoformat()} {'续寄' if self.kind == '续寄' else '出园'}"
        if self.transferred:
            return "dc", "待处置", f"{self.transferred[0].isoformat()} 转入"
        cs = self.custody_start(v)
        if today >= cs:
            return "dg", "代管", f"代管第 {self.count_nonpause(cs, today)} 个养护日"
        if today >= self.rd:
            return "dq", "待取", f"{(cs - today).days} 天后转代管"
        return "zy", "在养", f"还有 {(self.rd - today).days} 天到约定取回日"

    def valid_notices(self, today):
        return [n for n in self.notices if n <= today and n >= self.rd]

    def pausing(self, today):
        for a, b in self.pauses:
            if a <= today <= b and not self.out:
                return (a, b)
        return None


def money(x, places=2):
    q = D(1).scaleb(-places)
    return str(x.quantize(q, rounding=ROUND_HALF_UP)) if x == x.quantize(q) or places >= 2 else str(x)


def exact(x):
    """不取整显示：至少两位小数，去掉多余的 0。"""
    s = format(x.normalize(), "f")
    if "." not in s:
        s += ".00"
    elif len(s.split(".")[1]) < 2:
        s += "0"
    return s


def bill(o, out, v):
    """按出园日 out、口径 v 计算结算。"""
    cs = o.custody_start(v)
    days = []
    x = o.inn + timedelta(days=1)
    while x <= out:
        if o.is_pause(x):
            t = "pause"
        elif o.transferred and x >= o.transferred[0]:
            t = "dc"
        elif x >= cs:
            t = "dg"
        else:
            t = "normal"
        days.append((x, t))
        x += timedelta(days=1)
    cnt = {k: sum(1 for _, t in days if t == k) for k in ("normal", "dg", "dc", "pause")}
    billable = cnt["normal"] + cnt["dg"] + cnt["dc"]
    fill = max(0, 3 - billable)
    rows = []
    for diam, price in o.pots:
        big = diam >= VER[v]["big"]
        rate = price * (D("1.5") if big else 1)
        amt = rate * (cnt["normal"] + fill) + rate * 2 * (cnt["dg"] + cnt["dc"])
        rows.append(dict(diam=diam, price=price, big=big, rate=rate, amt=amt))
    s = sum((r["amt"] for r in rows), D(0))
    total = s.quantize(D("0.1"), rounding=ROUND_HALF_UP)
    segs = []
    for x, t in days:
        if segs and segs[-1][2] == t and segs[-1][1] + timedelta(days=1) == x:
            segs[-1][1] = x
        else:
            segs.append([x, x, t])
    return dict(v=v, out=out, days=days, cnt=cnt, fill=fill, rows=rows, sum=s, total=total,
                segs=segs, cs=cs, billable=billable)


# ---------------- 页面外壳 ----------------
USERS = {"qt": ("前台", "", "王敏（qiantai01）"), "zg": ("主管", "mgr", "李建国（zhuguan01）")}
PAGES = {}


def page(fn, title, today, body, role="qt", list_link=None):
    r = USERS[role]
    nav = list_link or "index.html"
    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)} · 苗圃寄养</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<div class="proto-bar"><span>界面原型 · 数据写死 · 演示用“今天”= <span class="today">{wd(today)}</span> · 黄色虚线框“待定 Rn”是等产品负责人决定的规则</span><a href="index.html">返回原型目录</a></div>
<header class="topbar"><span class="brand">苗圃寄养</span><nav><a class="on" href="{nav}">寄养单</a></nav><span class="user"><span class="role {r[1]}">{r[0]}</span>{r[2]}<a href="index.html">退出</a></span></header>
<main>
{body}
</main>
</body>
</html>
"""
    PAGES[fn] = html


def st_badge(code, name):
    return f'<span class="st st-{code}">{name}</span>'


R3_TIP = "列表和详情是否标出“状态按哪一版口径判断”。推荐：标出（列表在标签上方一行，详情在状态进度下一行）。备选：不标，只在结算明细里标版本。"


def status_rule_line(today):
    v = ver_by(today)
    extra = tbd("R6", R6_TIP) if v == 1 else ""
    return (f'<div class="ver-line">状态按 {ver_badge(v)} 判断：{VER[v]["desc"].split("；")[1]}。'
            f'{tbd("R3", R3_TIP)}{extra}</div>')


# ---------------- 列表 ----------------
TABS = [("all", "全部"), ("zy", "在养"), ("dq", "待取"), ("dg", "代管"), ("dc", "待处置"), ("js", "已结束"), ("zf", "已作废")]
ORDER_RANK = {"dc": 0, "dg": 1, "dq": 2, "zy": 3, "js": 4}


def lname(today, tab, role="qt"):
    return f"{'zg-' if role == 'zg' else ''}l{today:%m%d}-{tab}.html"


def oname(today, o, role="qt"):
    return f"{'zg-' if role == 'zg' else ''}o{today:%m%d}-{o.id}.html"


def build_list(today, orders, role="qt"):
    sts = {o.id: o.status(today) for o in orders}
    counts = {k: sum(1 for o in orders if sts[o.id][0] == k) for k, _ in TABS}
    counts["all"] = len(orders)
    counts["zf"] = 0
    for tab, tname in TABS:
        rows = [o for o in orders if tab == "all" or sts[o.id][0] == tab]
        rows.sort(key=lambda o: (ORDER_RANK[sts[o.id][0]],
                                 -(o.out.toordinal()) if o.out else o.rd.toordinal(), o.id))
        tabs = "".join(
            f'<a class="{"on " if t == tab else ""}{"hot" if t in ("dg", "dc") and counts[t] else ""}" href="{lname(today, t, role)}">{n}<span class="cnt">{counts[t]}</span></a>'
            for t, n in TABS)
        if rows:
            trs = []
            for o in rows:
                code, name, prog = sts[o.id]
                notes = []
                if o.renewed_from:
                    notes.append(f'<span class="tag">续自 {o.renewed_from}</span>')
                p = o.pausing(today)
                if p:
                    notes.append(f'<span class="tag pause">参展中 · {p[1]:%-m 月 %-d 日}回园</span>')
                vn = [n for n in o.notices if n <= today]
                last = f"{vn[-1].isoformat()}（共 {len(vn)} 次）" if vn else '<span class="muted">未记录</span>'
                trs.append(f"""<tr><td><a class="ono" href="{oname(today, o, role)}">{o.id}</a>{'<div class="id-notes">' + ''.join(notes) + '</div>' if notes else ''}</td>
<td>{o.nursery}</td><td>{o.inn.isoformat()}</td><td>{o.rd.isoformat()}</td><td>{iso(o.out)}</td><td class="num">{len(o.pots)}</td>
<td>{st_badge(code, name)}</td><td>{prog}</td><td>{last}</td><td><a href="{oname(today, o, role)}">查看</a></td></tr>""")
            table = f"""<div class="table-wrap"><table><thead><tr><th>寄养单号</th><th>苗圃</th><th>进园日</th><th>约定取回日</th><th>出园日</th><th class="num">盆数</th><th>状态</th><th>进度</th><th>最近通知</th><th></th></tr></thead>
<tbody>{''.join(trs)}</tbody></table></div>
<div class="pager"><span class="muted">共 {len(rows)} 条</span><span class="cur">1</span></div>"""
        else:
            table = f'<div class="empty"><div class="icon">🪴</div><p>没有“{tname}”的寄养单。</p></div>'
        body = f"""<div class="page-head"><div><h1>寄养单</h1><span class="muted">默认排序：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废</span></div></div>
<div class="card">
{status_rule_line(today)}
<div class="spacer"></div>
<div class="tabs">{tabs}</div>
<div class="toolbar"><select aria-label="苗圃"><option>全部苗圃</option><option>HQ</option><option>LS</option><option>QS</option></select>
<input type="text" placeholder="输入完整寄养单号查找" aria-label="寄养单号"><button class="btn" type="button">查找</button></div>
{table}
</div>"""
        page(lname(today, tab, role), f"寄养单 · {tname}", today, body, role, lname(today, "all", role))


# ---------------- 详情 ----------------
R4_TIP = "待取的单子是否也显示“转待处置条件”（含最早可转日期）。推荐：待取、代管都显示，待取时注明“转为代管后才能转入”。备选：只在状态进度条“待处置”下写“最早可转 {日期}”；或在养时也显示。"
R5_TIP = "3 月 1 日起改按新口径后，原来已到约定取回日的未结束单子代管开始日提前（代管第几天会跳增、部分待取的单子直接变为代管），详情是否说明。推荐：说明一行“按新口径，代管从 X 起算（老口径为 Y）”。备选：不说明。"


def conditions(o, today, v):
    ea = o.earliest_transfer(v)
    vn = o.valid_notices(today)
    c1 = today >= ea
    c2 = len(vn) >= 2
    c3 = None if not c2 else (vn[-1] - vn[0]).days >= 5
    def li(ok, text):
        mark = {True: '<span class="y" aria-hidden="true">✓</span>', False: '<span class="n" aria-hidden="true">✗</span>',
                None: '<span class="u" aria-hidden="true">?</span>'}[ok]
        lab = {True: "已满足", False: "未满足", None: "暂无法判断"}[ok]
        return f"<li>{mark}<span>{text} <span class=\"muted small\">· {lab}</span></span></li>"
    dg_n = o.count_nonpause(o.custody_start(v), today) if today >= o.custody_start(v) else 0
    t1 = f"代管满 30 个养护日（现在代管第 {dg_n} 个养护日）· 最早可转日期 <b>{ea.isoformat()}</b>" if dg_n else \
        f"代管满 30 个养护日（还没有进入代管）· 最早可转日期 <b>{ea.isoformat()}</b>"
    if o.postponed(v):
        t1 += f"（因参展暂停顺延 {o.postponed(v)} 天）"
    t2 = f"有效取回通知至少 2 次（现有 {len(vn)} 次{'：' + '、'.join(x.isoformat() for x in vn) if vn else ''}）"
    t3 = "最早与最晚一次有效通知相差不少于 5 天" + (f"（相差 {(vn[-1] - vn[0]).days} 天）" if c2 else "（有效通知不足 2 次）")
    return c1 and c2 and bool(c3), f'<ul class="checks">{li(c1, t1)}{li(c2, t2)}{li(c3, t3)}</ul>'


def build_detail(today, o, role="qt", flash=None):
    code, name, prog = o.status(today)
    v = o.version_for(today)
    fn = oname(today, o, role)
    lst = lname(today, "all", role) if (today, "all") in LIST_DATES else "index.html"
    acts, notes = [], []
    pz = role == "zg"
    if code == "js":
        acts.append(f'<a class="btn primary" href="s-{o.id}.html">查看结算明细</a>')
        for b in ("登记出园", "办理续寄", "转苗圃", "作废"):
            acts.append(f'<button class="btn disabled" disabled>{b}</button>')
        notes.append("这张单已经结束，不能再办理出园、续寄、转苗圃或作废。")
    else:
        acts.append(f'<a class="btn primary" href="c{today:%m%d}-{o.id}{"-zg" if pz else ""}.html">登记出园</a>')
        acts.append(f'<a class="btn" href="r{today:%m%d}-{o.id}.html">办理续寄</a>' if not pz else '<a class="btn" href="unchanged.html">办理续寄</a>')
        if code == "dg":
            if pz:
                acts.append(f'<a class="btn" href="t{today:%m%d}-{o.id}.html">转为待处置</a>')
            else:
                acts.append('<button class="btn disabled" disabled>转为待处置</button>')
                notes.append("只有主管可以转待处置。条件满足时请联系主管处理。")
        if code == "dc":
            acts.append('<button class="btn disabled" disabled>转苗圃</button>')
            notes.append("待处置的单子不能转苗圃。")
        else:
            acts.append('<a class="btn" href="unchanged.html">转苗圃</a>')
        if pz:
            acts.append('<a class="btn" href="unchanged.html">作废</a>')
        else:
            acts.append('<button class="btn disabled" disabled>作废</button>')
            notes.append("只有主管可以作废单子。需要作废时请联系主管。")
    out = [f'<div class="crumb"><a href="{lst}">寄养单</a> › {o.id}</div>']
    if flash:
        out.append(f'<div class="alert ok">{flash}</div>')
    out.append(f"""<div class="page-head"><div class="big"><h1><span class="ono">{o.id}</span> {st_badge(code, name)}</h1><span class="muted">{prog}</span></div>
<div class="actions">{''.join(acts)}</div></div>""")
    if notes:
        out.append('<div class="card action-notes">' + "".join(f'<p class="muted small">{n}</p>' for n in notes) + "</div>")
    p = o.pausing(today)
    if p:
        out.append(f'<div class="pause-banner">盆栽外出参展中（{p[0].isoformat()} 外出，{p[1].isoformat()} 回园）。暂停期间不计养护日；回园前不能出园或续寄。</div>')
    # 状态进度
    cs = o.custody_start(v)
    def stp(cls, label, sub=""):
        return f'<li class="stp {cls}">{label}{"<br><span class=small>" + sub + "</span>" if sub else ""}</li>'
    order = ["zy", "dq", "dg", "dc", "js"]
    cur = order.index(code)
    def cl(i):
        return "cur" if i == cur else ("done" if i < cur else "")
    dg_sub = cs.isoformat() if (code in ("dg", "dc") or (o.out and o.out >= cs)) else f"预计 {cs.isoformat()}"
    if o.out and o.out < cs:
        dg_sub = ""
    if o.postponed(v) and dg_sub:
        dg_sub += f'<span class="postponed">（因参展暂停顺延 {o.postponed(v)} 天）</span>'
    flow = (stp(cl(0), "在养", o.inn.isoformat()) + stp(cl(1), "待取", o.rd.isoformat()) + stp(cl(2), "代管", dg_sub)
            + stp(cl(3), "待处置", o.transferred[0].isoformat() if o.transferred else "")
            + stp(cl(4), "已结束", o.out.isoformat() if o.out else ""))
    if code == "js":
        rule = f'<div class="ver-line">这张单已结算，按 {ver_badge(v)} 计算（按出园日判断）。</div>'
    else:
        rule = status_rule_line(today)
    if code != "js" and today >= SWITCH and o.rd < SWITCH and not o.transferred and o.custody_start(1) != cs:
        rule += (f'<div class="ver-line">按新口径，代管从 <b>{cs.isoformat()}</b> 起算（老口径下为 {o.custody_start(1).isoformat()}）。'
                 f'{tbd("R5", R5_TIP)}</div>')
    out.append(f'<div class="card" aria-label="状态进度"><ol class="flow">{flow}</ol>{rule}</div>')
    # 寄养信息 + 盆栽
    info = [("寄养单号", f'<span class="ono">{o.id}</span> <span class="tag ok">系统给号</span>'), ("苗圃", o.nursery),
            ("下单日期", o.ordered.isoformat()), ("进园日", o.inn.isoformat()), ("约定取回日", o.rd.isoformat()), ("出园日", iso(o.out))]
    if o.renewed_from:
        info.append(("续自", f'<span class="ono">{o.renewed_from}</span>'))
    if o.renewed_to:
        info.append(("续成", f'<span class="ono">{o.renewed_to}</span>'))
    pots = "".join(
        f'<tr><td>第 {i} 盆</td><td class="num">{dm} 厘米{" <span class=\"tag big\">大盆 ×1.5</span>" if dm >= VER[v]["big"] else ""}</td><td class="num">{exact(pr)} 元</td></tr>'
        for i, (dm, pr) in enumerate(o.pots, 1))
    pot_note = (f'按 {ver_badge(v)}：盆径 {VER[v]["big"]} 厘米及以上为大盆。'
                + ("（已结束的单按结算时的口径）" if code == "js" else "（未结束的单按今天适用的口径）"))
    out.append(f"""<div class="grid2"><div class="card"><h2>寄养信息</h2><dl class="kv">{''.join(f'<dt>{a}</dt><dd>{b}</dd>' for a, b in info)}</dl></div>
<div class="card"><h2>盆栽（{len(o.pots)} 盆）</h2><table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价</th></tr></thead><tbody>{pots}</tbody></table>
<div class="ver-line">{pot_note}</div></div></div><div class="spacer"></div>""")
    if o.transferred:
        out.append(f'<div class="card"><h2>待处置</h2><p>{o.transferred[0].isoformat()} 由主管 {o.transferred[1]} 转入待处置。</p></div>')
    if code == "js":
        b = bill(o, o.out, v)
        out.append(f"""<div class="card"><h2>结算摘要</h2><p class="summary-line">{o.kind}结算 · 合计 <b>{b['total']}</b> 元 · {ver_badge(v)}</p>
<p class="muted small">养护日 {b['billable']} 个{f"，其中参展暂停 {b['cnt']['pause']} 天不计" if b['cnt']['pause'] else ''}。结算人 {o.settled_by}。<a href="s-{o.id}.html">查看结算明细</a></p></div>""")
    if code in ("dg", "dq"):
        ok, ul = conditions(o, today, v)
        head = "转待处置条件"
        hint = ("三条都满足时，主管可以转为待处置；系统只校验条件，不会自动转。" if code == "dg"
                else f"现在是待取，转为代管后才能转入待处置。下面的日期按 {ver_badge(v)} 推算。")
        extra = tbd("R4", R4_TIP) if code == "dq" else ""
        out.append(f'<div class="card"><h2>{head}{extra}</h2><p class="muted small">{hint}</p>{ul}</div>')
    # 暂停
    if o.pauses:
        prs = "".join(f'<tr><td class="dates">{a.isoformat()}</td><td>{b.isoformat()}</td><td class="num">{(b - a).days + 1} 天</td><td>王敏</td><td>{"已回园" if today > b else ("参展中" if today >= a else "未开始")}</td></tr>' for a, b in o.pauses)
        ptab = f'<table><thead><tr><th>开始日</th><th>回园日</th><th class="num">共几天</th><th>登记人</th><th>状态</th></tr></thead><tbody>{prs}</tbody></table>'
    else:
        ptab = '<p class="muted">这张单还没有登记参展暂停。</p>'
    yr = sum(1 for a, _ in o.pauses if a.year == today.year)
    out.append(f'<div class="card" id="pause"><h2>参展暂停 <span class="meter">{today.year} 年已登记 {yr} / 2 次</span></h2>{ptab}<p class="muted small">本次未改动参展暂停的规则与页面。</p></div>')
    vn = [n for n in o.notices if n <= today]
    if vn:
        nt = "".join(f'<tr><td>{n.isoformat()}</td><td>王敏</td><td>{"计入转待处置条件" if n >= o.rd else "早于约定取回日，不计入"}</td></tr>' for n in vn)
        ntab = f'<table><thead><tr><th>通知日期</th><th>记录人</th><th>是否计入</th></tr></thead><tbody>{nt}</tbody></table>'
    else:
        ntab = '<p class="muted">还没有记录取回通知。</p>'
    form = "" if code == "js" else f'<h3>记录一次取回通知</h3><div class="inline-form"><input type="date" value="{today.isoformat()}" aria-label="通知日期"><button class="btn primary" type="button">记录</button></div>'
    out.append(f'<div class="card"><h2>取回通知（{len(vn)} 次）</h2>{ntab}{form}</div>')
    page(fn, o.id, today, "\n".join(out), role, lst)


# ---------------- 结算明细（出园预览、出园结算、续寄预览共用） ----------------
import copy

R1_TIP = "口径版本在页面上的叫法。推荐：“老口径（第 1 版）”“新口径（第 2 版，2027 年 3 月 1 日起）”。备选：“第 1 版口径／第 2 版口径”；“2027 年 3 月前口径／2027 年 3 月起口径”。"
R2_TIP = "结算明细上口径版本的显示位置与说明。推荐：明细顶部一条说明（版本、按哪一天判断、本单代管从哪天起算、大盆界线），合计旁再标一次版本。备选：只在合计旁写一行版本。"
R6_TIP = "3 月 1 日以前，未结束的单子是否提前提示“3 月 1 日起改按新口径，状态会变化”。推荐：不提示，到 3 月 1 日当天直接按新口径显示。备选：3 月 1 日前在详情上提示一行切换后的代管开始日。"
TYPE = {"normal": ("普通", "tag", ""), "dg": ("代管加价 ×2", "tag sur", "sur"), "dc": ("待处置加价 ×2", "tag sur", "sur"),
        "pause": ("参展暂停 · 不计费", "tag pause", "pause")}


def settle_view(o, b, by="出园日"):
    v = b["v"]
    cmp = "在 2027-03-01 及以后" if v == 2 else "早于 2027-03-01"
    whole = "整张单（包括 3 月 1 日以前的养护日）都按新口径计算。" if v == 2 else "按老口径计算。"
    cs_txt = (f"本单代管从 {b['cs'].isoformat()} 起算（约定取回日 {o.rd.isoformat()} 之后第 {VER[v]['n']} 个养护日"
              + (f"，因参展暂停顺延 {o.postponed(v)} 天" if o.postponed(v) else "") + "）")
    bar = f"""<div class="ver-bar {VER[v]['cls']}"><div>{ver_badge(v)}{tbd('R1', R1_TIP)}{tbd('R2', R2_TIP)}</div>
<div><p>这张单按 <b>{VER[v]['name']}</b> 计算：{by} {b['out'].isoformat()} {cmp}，{whole}</p>
<p class="small muted">{VER[v]['desc']}。{cs_txt}。</p></div></div>"""
    rows = []
    c = b["cnt"]
    for i, r in enumerate(b["rows"], 1):
        rate = r["rate"]
        rows.append(f"""<tr><td>第 {i} 盆</td><td class="num">{r['diam']} 厘米</td><td class="num">{exact(r['price'])}</td>
<td>{'×1.5（大盆）' if r['big'] else '×1'}</td>
<td class="num">{f"{c['normal']} 天 × {exact(rate)}" if c['normal'] else '—'}</td>
<td class="num">{f"{c['dg'] + c['dc']} 天 × {exact(rate * 2)}" if c['dg'] + c['dc'] else '—'}</td>
<td class="num">{f"{b['fill']} 天 × {exact(rate)}" if b['fill'] else '—'}</td>
<td class="num">{f"{c['pause']} 天" if c['pause'] else '—'}</td>
<td class="num"><b>{exact(r['amt'])}</b></td></tr>""")
    n_all = len(b["days"])
    expl = (f"{o.inn.isoformat()} 进园当天不计，{b['out'].isoformat()} {by[:2]}当天计，共 {n_all} 天"
            + (f"；其中参展暂停 {c['pause']} 天不计" if c['pause'] else "")
            + f"；养护日 {b['billable']} 个（普通 {c['normal']} 天"
            + (f"，代管加价 {c['dg']} 天" if c['dg'] else "") + (f"，待处置加价 {c['dc']} 天" if c['dc'] else "") + "）"
            + (f"，不足 3 个按 3 个计，保底补足 {b['fill']} 天" if b['fill'] else "")
            + f"。逐盆相加 {exact(b['sum'])} 元，只取整一次，四舍五入到角。")
    segs = "".join(
        f'<tr class="{TYPE[t][2]}"><td>{a.isoformat()}{" 至 " + z.isoformat() if z != a else ""}</td><td class="num">{(z - a).days + 1} 天</td><td><span class="{TYPE[t][1]}">{TYPE[t][0]}</span></td></tr>'
        for a, z, t in b["segs"])
    if b["fill"]:
        segs += f'<tr class="fill"><td>保底补足（不带日期）</td><td class="num">{b["fill"]} 天</td><td><span class="tag fill">保底补足</span></td></tr>'
    heads = "".join(f'<th class="num">第 {i} 盆（元）</th>' for i in range(1, len(b["rows"]) + 1))
    daily = []
    for x, t in b["days"]:
        cells = "".join(
            f'<td class="num">{"0.00" if t == "pause" else exact(r["rate"] * (2 if t in ("dg", "dc") else 1))}</td>'
            for r in b["rows"])
        daily.append(f'<tr class="{TYPE[t][2]}"><td>{wd(x)}</td><td>{"" if t == "normal" else f"<span class=\"{TYPE[t][1]}\">{TYPE[t][0]}</span>"}</td>{cells}</tr>')
    return f"""{bar}
<div class="card"><h2>逐盆明细</h2><div class="table-wrap"><table><thead><tr><th>盆</th><th class="num">盆径</th><th class="num">日单价（元）</th><th>倍率</th><th class="num">普通养护日</th><th class="num">加价养护日（×2）</th><th class="num">保底补足</th><th class="num">参展暂停（不计费）</th><th class="num">金额（元，不取整）</th></tr></thead>
<tbody>{''.join(rows)}</tbody><tfoot><tr><td colspan="8">逐盆金额相加</td><td class="num">{exact(b['sum'])}</td></tr></tfoot></table></div>
<div class="total"><span class="muted">{expl}</span><span class="amt-label">合计 <span class="amt">{b['total']}</span> 元 <span class="ver {VER[v]['cls']}">{VER[v]['short']}</span></span></div></div>
<div class="card"><h2>养护日、加价日与参展暂停</h2><table><thead><tr><th>日期</th><th class="num">天数</th><th>计费</th></tr></thead><tbody>{segs}</tbody></table>
<details><summary>每日明细（{n_all} 行）</summary><div class="table-wrap"><table><thead><tr><th>日期</th><th>类型</th>{heads}</tr></thead><tbody>{''.join(daily)}</tbody></table></div></details>
<p class="muted small">加价日为处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。暂停的天（开始日、回园日都算）不计养护日，也不算进代管天数。</p></div>"""


def build_settlement(fn, today, o, back, role="qt", extra=""):
    v = ver_by(o.out)
    b = bill(o, o.out, v)
    kind = "续寄结算" if o.kind == "续寄" else "出园结算"
    head = f"""<div class="crumb"><a href="{lname(today, 'all', role) if (today, 'all') in LIST_DATES else 'index.html'}">寄养单</a> › <a href="{back}">{o.id}</a> › {kind}</div>
<div class="page-head"><div class="big"><h1>{kind} · <span class="ono">{o.id}</span> {st_badge('js', '已结束')}</h1>
<span class="muted">进园 {o.inn.isoformat()} · 约定取回 {o.rd.isoformat()} · {'续寄' if o.kind == '续寄' else '出园'} {o.out.isoformat()} · 结算人 {o.settled_by}</span></div>
<div class="actions"><a class="btn" href="{back}">返回单子详情</a></div></div>{extra}"""
    page(fn, f"{kind} {o.id}", today, head + settle_view(o, b, "续寄日" if o.kind == "续寄" else "出园日"), role)


LIST_DATES = set()


def build_checkout(today, o, out=None, variants=(), role="qt"):
    out = out or today
    suf = "" if out == today else f"-{out:%m%d}"
    fn = f"c{today:%m%d}-{o.id}{suf}{'-zg' if role == 'zg' else ''}.html"
    sfn = f"s{today:%m%d}-{o.id}{suf}.html"
    det = oname(today, o, role)
    oo = copy.copy(o)
    oo.out, oo.kind = out, "出园"
    oo.settled_by = USERS[role][2].split("（")[0]
    v = ver_by(out)
    b = bill(oo, out, v)
    vlinks = ""
    if variants:
        vlinks = '<div class="proto-note">原型演示：出园日改为 ' + "".join(
            f'<a href="c{today:%m%d}-{o.id}{"" if x == today else f"-{x:%m%d}"}.html">{x.isoformat()}</a>' for x in variants) + \
            "（真实页面改日期后预览自动刷新）</div>"
    body = f"""<div class="crumb"><a href="{lname(today, 'all', role) if (today, 'all') in LIST_DATES else 'index.html'}">寄养单</a> › <a href="{det}">{o.id}</a> › 登记出园</div>
<div class="page-head"><div class="big"><h1>登记出园 · <span class="ono">{o.id}</span></h1><span class="muted">进园 {o.inn.isoformat()} · 约定取回 {o.rd.isoformat()} · {len(o.pots)} 盆</span></div></div>
{vlinks}
<div class="card narrow"><label class="f"><span>出园日</span><input type="date" value="{out.isoformat()}"></label>
<p class="small muted hint-under">出园日在 2027-03-01 及以后的单子按新口径（第 2 版）计算，早于此日按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。</p></div>
<h2>结算预览 <span class="muted small">（确认前不生效）</span></h2>
{settle_view(oo, b)}
<div class="actions end"><a class="btn" href="{det}">取消</a><a class="btn primary" href="{sfn}">确认出园并结算</a></div>"""
    page(fn, f"登记出园 {o.id}", today, body, role)
    build_settlement(sfn, today, oo, det, role, '<div class="alert ok">出园已登记并结算，单子已结束。</div>')
    return fn


RENEW_SEQ = {}


def build_renew(today, o, new_rd):
    fn = f"r{today:%m%d}-{o.id}.html"
    det = oname(today, o)
    RENEW_SEQ[o.nursery] = RENEW_SEQ.get(o.nursery, 300) + 1
    nid = f"JY{today:%y}{o.nursery}{RENEW_SEQ[o.nursery]:04d}"
    oo = copy.copy(o)
    oo.out, oo.kind, oo.renewed_to = today, "续寄", nid
    b = bill(oo, today, ver_by(today))
    new = Order(nid, o.nursery, today.isoformat(), today.isoformat(), new_rd.isoformat(),
                [(str(a), str(p)) for a, p in o.pots], renewed_from=o.id)
    sfn = f"s{today:%m%d}-{o.id}-renew.html"
    nfn = f"o{today:%m%d}-{nid}-new.html"
    body = f"""<div class="crumb"><a href="{lname(today, 'all') if (today, 'all') in LIST_DATES else 'index.html'}">寄养单</a> › <a href="{det}">{o.id}</a> › 办理续寄</div>
<div class="page-head"><div class="big"><h1>办理续寄 · <span class="ono">{o.id}</span></h1><span class="muted">原单按续寄日结算并结束；新单沿用原单的苗圃与盆栽</span></div></div>
<div class="grid2"><div class="card"><label class="f"><span>续寄日（即原单出园日）</span><input type="date" value="{today.isoformat()}"></label>
<p class="small muted hint-under">续寄日在 2027-03-01 及以后，原单按新口径（第 2 版）结算；早于此日按老口径（第 1 版）。</p>
<label class="f"><span>新约定取回日</span><input type="date" value="{new_rd.isoformat()}"></label></div>
<div class="card"><h2>新单</h2><dl class="kv"><dt>新寄养单号</dt><dd>确认后由系统给出：JY + 续寄日年份 + 原单苗圃 {o.nursery} + 四位流水</dd><dt>苗圃</dt><dd>{o.nursery}</dd><dt>下单日期</dt><dd>{today.isoformat()}（续寄日）</dd><dt>盆栽</dt><dd>沿用原单 {len(o.pots)} 盆</dd></dl>
<p class="small muted">新单日后出园时，按它自己的出园日判断适用哪一版口径。</p></div></div>
<div class="spacer"></div><h2>原单结算预览 <span class="muted small">（确认前不生效）</span></h2>
{settle_view(oo, b, "续寄日")}
<div class="actions end"><a class="btn" href="{det}">取消</a><a class="btn primary" href="{nfn}">确认续寄</a></div>"""
    page(fn, f"办理续寄 {o.id}", today, body)
    build_settlement(sfn, today, oo, det, "qt", f'<div class="alert info">续成新单 <a class="ono" href="{nfn}">{nid}</a>。</div>')
    nd_html = f'续寄已办理，新单号 <b class="ono">{nid}</b>。原单 {o.id} 已按 {VER[b["v"]]["name"]} 结算：<a href="{sfn}">查看原单结算明细</a>'
    build_detail(today, new, flash=nd_html)
    PAGES[nfn] = PAGES.pop(oname(today, new)).replace(f'href="r{today:%m%d}-{nid}.html"', 'href="unchanged.html"')
    cfn = build_checkout(today, new)
    for k in (cfn, f"s{today:%m%d}-{nid}.html"):
        PAGES[k] = PAGES[k].replace(f'href="{oname(today, new)}"', f'href="{nfn}"')
    return fn


def build_transfer(today, o):
    v = ver_by(today)
    code, name, prog = o.status(today)
    ok, ul = conditions(o, today, v)
    fn = f"t{today:%m%d}-{o.id}.html"
    det = oname(today, o, "zg")
    common = f"""<div class="crumb"><a href="index.html">寄养单</a> › <a href="{det}">{o.id}</a> › 转为待处置</div>
<div class="page-head"><div class="big"><h1>转为待处置 · <span class="ono">{o.id}</span> {st_badge(code, name)}</h1><span class="muted">{prog}（按 {VER[v]['name']}，代管从 {o.custody_start(v).isoformat()} 起算）</span></div></div>"""
    body = common + f"""<div class="card"><h2>转入后的影响</h2><p>转入待处置后不能退回代管；转入当天起的养护日按待处置加价（日单价 ×2，再乘大盆倍率）。确认时系统按当天重新校验条件。</p></div>
<div class="card"><h2>条件（三条都满足才转）</h2>{ul}</div>
<div class="actions end"><a class="btn" href="{det}">取消</a><a class="btn warn" href="{fn[:-5]}-fail.html">确认转为待处置</a></div>"""
    page(fn, f"转为待处置 {o.id}", today, body, "zg")
    fail = common + f"""<div class="alert err">没有转为待处置，单子保持“代管”。<ul><li>代管还没满 30 个养护日，最早可转日期 {o.earliest_transfer(v).isoformat()}。</li></ul></div>
<div class="card"><h2>条件（三条都满足才转）</h2>{ul}</div><div class="actions end"><a class="btn" href="{det}">返回单子详情</a></div>"""
    page(fn[:-5] + "-fail.html", f"转为待处置 {o.id}", today, fail, "zg")
    return fn


# ---------------- 数据 ----------------
A = Order("JY27LS0031", "LS", "2027-02-02", "2027-02-03", "2027-02-10", [(36, "3.00"), (22, "2.00")], notices=["2027-02-11", "2027-02-17"])
FEB = [A,
       Order("JY27LS0025", "LS", "2027-01-30", "2027-02-01", "2027-02-14", [(28, "2.50")], notices=["2027-02-14"]),
       Order("JY27QS0020", "QS", "2027-02-15", "2027-02-16", "2027-03-20", [(42, "5.00"), (30, "2.80")]),
       Order("JY27HQ0012", "HQ", "2027-01-20", "2027-01-22", "2027-02-10", [(38, "4.20")], out="2027-02-12"),
       Order("JY26LS0119", "LS", "2026-11-25", "2026-11-28", "2026-12-20", [(45, "6.00")],
             notices=["2026-12-22", "2027-01-05"], transferred=("2027-02-05", "李建国"))]
B = Order("JY27LS0102", "LS", "2027-05-08", "2027-05-10", "2027-06-01", [(38, "4.50")], notices=["2027-06-01", "2027-06-20"])
C = Order("JY27QS0045", "QS", "2027-05-12", "2027-05-15", "2027-06-01", [(33, "3.20"), (35, "4.00")],
          pauses=[("2027-06-03", "2027-06-05")], notices=["2027-06-02"])
JUN = [B, C,
       Order("JY27LS0098", "LS", "2027-05-18", "2027-05-20", "2027-07-01", [(26, "2.60")]),
       Order("JY27HQ0040", "HQ", "2027-04-08", "2027-04-10", "2027-05-10", [(40, "5.50"), (20, "1.80")],
             notices=["2027-05-10", "2027-05-20", "2027-06-03"]),
       Order("JY27QS0044", "QS", "2027-02-26", "2027-03-01", "2027-04-01", [(50, "8.00")],
             notices=["2027-04-02", "2027-04-20"], transferred=("2027-06-02", "李建国")),
       Order("JY27LS0090", "LS", "2027-05-01", "2027-05-02", "2027-05-25", [(36, "3.60")], out="2027-05-30")]
DD = Order("JY27LS0040", "LS", "2027-03-02", "2027-03-03", "2027-03-10", [(40, "6.35"), (25, "3.15")])
E = Order("JY27LS0041", "LS", "2027-03-02", "2027-03-03", "2027-03-20", [(35, "4.00"), ("34.9", "3.00")])
F = Order("JY27QS0021", "QS", "2027-02-08", "2027-02-10", "2027-02-20", [(30, "2.00")])
G = Order("JY27HQ0015", "HQ", "2027-01-30", "2027-02-01", "2027-02-15", [(36, "3.00"), (20, "2.00")])
H = Order("JY27LS0018", "LS", "2027-02-14", "2027-02-15", "2027-02-22", [(38, "5.00"), (30, "2.50")], out="2027-02-25")
I = Order("JY27QS0023", "QS", "2027-02-18", "2027-02-20", "2027-02-25", [(38, "4.00")], notices=["2027-02-26", "2027-03-03"])

FEB_DATES = [d("2027-02-17"), d("2027-02-18"), d("2027-02-28"), d("2027-03-01")]
JUN_DATES = [d("2027-06-06"), d("2027-06-07"), d("2027-06-09"), d("2027-06-10")]
for x in FEB_DATES + JUN_DATES:
    LIST_DATES.add((x, "all"))
ENDED_DONE = set()


def full(today, o):
    build_detail(today, o)
    code = o.status(today)[0]
    if code == "js":
        if o.id not in ENDED_DONE:
            ENDED_DONE.add(o.id)
            build_settlement(f"s-{o.id}.html", today, o, oname(today, o))
    else:
        build_checkout(today, o)
        build_renew(today, o, today + timedelta(days=30))


for x in FEB_DATES:
    build_list(x, FEB)
    for o in FEB:
        full(x, o)
for x in JUN_DATES:
    build_list(x, JUN)
    for o in JUN:
        full(x, o)
T10, T02, T05 = d("2027-03-10"), d("2027-03-02"), d("2027-03-05")
for o in (DD, E):
    build_detail(T10, o)
    build_checkout(T10, o)
build_detail(T02, F)
build_checkout(T02, F)
build_detail(T02, G)
for x in (d("2027-02-28"), d("2027-03-01"), T02):
    build_checkout(T02, G, x, variants=(d("2027-02-28"), d("2027-03-01"), T02))
build_detail(T10, H)
build_settlement(f"s-{H.id}.html", T10, H, oname(T10, H), extra=(
    '<div class="proto-note">这张单在上线前（2027-02-25）已出园结算。上线后打开，倍率（×1）、每盆金额与合计都与上线前相同，不重算；只多了顶部的口径版本说明。</div>'))
for o, x in ((DD, T10), (E, T10), (F, T02), (G, T02)):
    build_renew(x, o, x + timedelta(days=30))
build_detail(T05, I)
build_checkout(T05, I)
RENEW_SEQ["QS"] = 23
build_renew(T05, I, d("2027-04-05"))
T0706 = d("2027-07-06")
build_detail(T0706, B, "zg")
build_checkout(T0706, B, role="zg")
build_transfer(T0706, B)

page("unchanged.html", "本次未改动", d("2027-03-01"), """<div class="card narrow"><h1>本次未改动这个页面</h1>
<p>这次调整只改动列表与详情上的状态、进度与盆栽“大盆”标记，以及出园、续寄、结算明细上的计费和口径版本。转苗圃、作废、参展暂停登记、取回通知等页面与现有系统一致，原型里没有再画。</p>
<p><a class="btn" href="index.html">原型目录</a></p></div>""")


# ---------------- 原型目录 ----------------
RULES = [
    ("R1", "口径版本在页面上的叫法", "“老口径（第 1 版）”“新口径（第 2 版，2027 年 3 月 1 日起）”；合计旁的小标签简写为“第 1 版”“第 2 版”",
     "“第 1 版口径／第 2 版口径”；“2027 年 3 月前口径／2027 年 3 月起口径”"),
    ("R2", "结算明细（出园预览、出园结算、续寄的原单预览）上口径版本的显示位置与说明内容",
     "明细顶部一条说明：版本、按出园日（续寄日）判断、本单代管从哪天起算、大盆界线；合计旁再标一次版本；出园日、续寄日输入框下写一行分界说明",
     "只在合计旁写一行版本，不写说明"),
    ("R3", "列表和详情是否标出“状态按哪一版口径判断”",
     "标出：列表在状态标签上方一行，详情在状态进度下方一行（写明第几个养护日起代管）", "不标，只在结算明细里标版本"),
    ("R4", "待取的单子是否显示“转待处置条件”（验收标准 AC12 要在待取时看到最早可转日期）",
     "待取、代管时都显示该卡片，待取时注明“转为代管后才能转入”；在养时不显示",
     "只在状态进度条“待处置”节点下写“最早可转 {日期}”；在养时也显示"),
    ("R5", "3 月 1 日起改按新口径后，原来已到约定取回日、仍未结束的单子代管开始日提前（代管第几天跳增，部分待取的单子当天直接变为代管），详情是否说明",
     "说明一行“按新口径，代管从 X 起算（老口径下为 Y）”，只对约定取回日早于 3 月 1 日、未结束、未转待处置的单子显示", "不说明"),
    ("R6", "3 月 1 日以前，未结束的单子是否提前提示“3 月 1 日起改按新口径”",
     "不提示，到 3 月 1 日当天直接按新口径显示", "3 月 1 日前在详情上提示一行切换后的代管开始日与转待处置最早日期"),
]


def L(fn, text):
    assert fn in PAGES, fn
    return f'<a href="{fn}">{text}</a>'


AC_ROWS = [
    ("AC1", "出园日 2027-03-10：35 厘米盆倍率 1.5、金额 42.00；34.9 厘米盆倍率 1", [L("c0310-JY27LS0041.html", "登记出园预览"), L("s0310-JY27LS0041.html", "出园结算")]),
    ("AC2", "甲 40 厘米 6.35 元、乙 25 厘米 3.15 元，7 天，合计 88.7 元", [L("c0310-JY27LS0040.html", "登记出园预览"), L("s0310-JY27LS0040.html", "出园结算")]),
    ("AC3", "3 月 1 日前已结算、含 38 厘米盆的单子：倍率 1，金额不变，标老口径", [L("s-JY27LS0018.html", "出园结算"), L("o0310-JY27LS0018.html", "单子详情")]),
    ("AC4", "约定取回日 06-01：06-06 待取，06-07 代管第 1 个养护日", [L("l0606-dq.html", "06-06 待取筛选"), L("l0606-dg.html", "06-06 代管筛选"), L("o0606-JY27LS0102.html", "06-06 详情"),
                                                                   L("l0607-dq.html", "06-07 待取筛选"), L("l0607-dg.html", "06-07 代管筛选"), L("o0607-JY27LS0102.html", "06-07 详情")]),
    ("AC5", "06-03 至 06-05 暂停：06-09 仍待取，06-10 起代管", [L("o0609-JY27QS0045.html", "06-09 详情"), L("l0609-all.html", "06-09 列表"), L("o0610-JY27QS0045.html", "06-10 详情"), L("l0610-dg.html", "06-10 代管筛选")]),
    ("AC6", "02-10 进园、02-20 约定取回、03-02 出园：20 天，普通 15、代管加价 5，合计 50.0，新口径", [L("c0302-JY27QS0021.html", "登记出园预览"), L("s0302-JY27QS0021.html", "出园结算")]),
    ("AC7", "最早可转日期 2027-07-07；07-06 主管确认时未满足、保持代管", [L("zg-o0706-JY27LS0102.html", "07-06 详情（主管）"), L("t0706-JY27LS0102.html", "转待处置确认"), L("t0706-JY27LS0102-fail.html", "确认后被拒")]),
    ("AC8", "续寄日 03-05：原单预览与续寄后原单结算按新口径", [L("r0305-JY27QS0023.html", "办理续寄"), L("s0305-JY27QS0023-renew.html", "原单续寄结算"), L("o0305-JY27QS0024-new.html", "续成的新单")]),
    ("AC9", "出园结算、登记出园预览、续寄预览都标口径版本", [L("c0310-JY27LS0040.html", "出园预览（第 2 版）"), L("s-JY27LS0018.html", "结算（第 1 版）"), L("r0305-JY27QS0023.html", "续寄预览（第 2 版）")]),
    ("AC10", "任何页面都没有选择口径的选项；版本只由出园日（续寄日）或今天决定", ["所有页面都没有口径开关、下拉框或选项。" + L("c0302-JY27HQ0015.html", "登记出园页")]),
    ("AC11", "03-02 补登出园日 02-28：36 厘米盆倍率 1，代管从约定取回日后第 8 个养护日起，老口径；改为 03-01 则 1.5，新口径",
     [L("c0302-JY27HQ0015-0228.html", "出园日 02-28 预览"), L("s0302-JY27HQ0015-0228.html", "确认后的结算"), L("c0302-JY27HQ0015-0301.html", "出园日改为 03-01 预览")]),
    ("AC12", "约定取回日 02-10：02-17 待取、最早可转 03-20；02-18 代管第 1 个；03-01 代管第 14 个、最早可转 03-18",
     [L("o0217-JY27LS0031.html", "02-17 详情"), L("l0217-all.html", "02-17 列表"), L("o0218-JY27LS0031.html", "02-18 详情"), L("o0228-JY27LS0031.html", "02-28 详情"),
      L("o0301-JY27LS0031.html", "03-01 详情"), L("l0301-dg.html", "03-01 代管筛选")]),
]


def build_index():
    acs = "".join(f"<tr><td><b>{a}</b></td><td>{t}</td><td>{' '.join(ls)}</td></tr>" for a, t, ls in AC_ROWS)
    lists = "".join(f'<tr><td>{x.isoformat()}</td><td>{" ".join(L(lname(x, t), n) for t, n in TABS)}</td></tr>' for x in FEB_DATES + JUN_DATES)
    rules = "".join(f"<tr><td><b>{r}</b> <span class=\"tbd\">待定</span></td><td>{a}</td><td>{b}</td><td>{c}</td></tr>" for r, a, b, c in RULES)
    body = f"""<div class="page-head"><div><h1>原型目录 · 计费和代管按新口径调整</h1>
<span class="muted">第 1 轮 · 只画本次改动的画面；其他页面与现有系统一致</span></div></div>
<div class="card"><h2>怎么看</h2>
<ul>
<li>每个页面顶部黄色条写着演示用的“今天”。状态与“今天”有关，所以同一张单按不同日期各画了一页。</li>
<li>口径版本只由日期决定：<b>已结束、出园、续寄的结算按出园日（续寄日）</b>，<b>未结束单子的状态与大盆标记按今天</b>；2027-03-01（含）起为 {ver_badge(2)}，之前为 {ver_badge(1)}。</li>
<li>没有任何让前台或主管选择口径的地方（AC10）。</li>
<li>黄色虚线框“待定 Rn”是原型里出现、意图没有写的规则，见页底。</li>
</ul></div>
<div class="card"><h2>按验收标准</h2><table class="idx-table"><thead><tr><th>编号</th><th>要看的</th><th>页面</th></tr></thead><tbody>{acs}</tbody></table></div>
<div class="card"><h2>寄养单列表（按演示日期）</h2><p class="muted small">2 月、3 月的几天看 3 月 1 日切换前后（JY27LS0031、JY27LS0025 两张单在 3 月 1 日状态发生变化）；6 月的几天看新口径下转代管。“已作废”标签演示空状态。</p>
<table class="idx-table"><tbody>{lists}</tbody></table></div>
<div class="card"><h2>待定规则（第 1 轮）</h2><table class="idx-table"><thead><tr><th>编号</th><th>规则</th><th>推荐（已画出）</th><th>备选</th></tr></thead><tbody>{rules}</tbody></table></div>"""
    page("index.html", "原型目录", d("2027-03-01"), body)
    PAGES["index.html"] = PAGES["index.html"].replace('<div class="proto-bar"><span>界面原型 · 数据写死 · 演示用“今天”= <span class="today">2027-03-01 周一</span> ·', '<div class="proto-bar"><span>界面原型 · 数据写死 · 各页演示日期不同 ·')


build_index()
for fn, html in PAGES.items():
    with open(os.path.join(OUT, fn), "w", encoding="utf-8") as f:
        f.write(html)
print(len(PAGES), "pages")
