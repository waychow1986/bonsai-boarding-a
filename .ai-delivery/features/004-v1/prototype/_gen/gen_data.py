# 生成原型用的写死数据 data.js（演示“今天”= 2027-06-15）。只在原型目录内运行：
#   python3 -I prototype/_gen/gen_data.py prototype/data.js
import json, random, sys, datetime as dt

D = dt.date
TODAY = D(2027, 6, 15)
rnd = random.Random(4004)

SUR = "王李张刘陈杨黄赵吴周徐孙马朱胡郭何林高罗郑梁谢宋唐许韩冯邓曹彭曾萧田董潘袁蔡蒋余于杜叶程魏苏吕丁任卢姚沈钟姜崔谭陆范汪廖石金贾"
GIV = ["建华", "秀英", "海燕", "志强", "丽娟", "国平", "晓东", "玉兰", "文静", "伟", "敏", "磊", "婷", "军", "红梅", "子涵", "思远", "春生", "淑珍", "立新", "雅琴", "德明", "佳怡", "宏亮", "桂芳", "永康", "梦瑶", "振宇", "慧敏", "少华"]
used_phones = set()


def phone():
    while True:
        p = rnd.choice(["13", "15", "18", "17", "19"]) + str(rnd.randint(0, 9)) + "".join(str(rnd.randint(0, 9)) for _ in range(8))
        if p[-4:] in ("5678", "8888") or p in used_phones:
            continue
        used_phones.add(p)
        return p


def name():
    return rnd.choice(SUR) + rnd.choice(GIV)


def iso(d):
    return d.isoformat()


def pots(n):
    out = []
    for _ in range(n):
        d = rnd.choice([18, 22, 25, 28, 30, 34, 35, 38, 40, 45])
        price = rnd.choice(["2.80", "3.15", "3.50", "4.20", "5.00", "6.35", "8.00"])
        out.append({"d": d, "price": price})
    return out


orders = []


def add(status, nursery, check_in, pickup, **kw):
    o = {"nursery": nursery, "checkIn": iso(check_in), "pickupDate": iso(pickup), "orderedOn": iso(kw.pop("ordered", check_in - dt.timedelta(days=rnd.randint(0, 6)))),
         "checkOut": None, "status": status, "voidedOn": None, "transferredOn": None, "renewedFrom": None, "renewedTo": None,
         "noticeCount": 0, "lastNotice": None, "pause": None, "formerIds": [], "movedOn": None, "idSource": "system", "hidden": False}
    n = kw.pop("pots", rnd.choice([1, 1, 1, 2, 2, 3, 4]))
    o["pots"] = pots(n)
    o["potCount"] = n
    o.update(kw)
    if "name" not in o:
        o["name"] = name()
        o["phone"] = phone()
    orders.append(o)
    return o


NURS = ["LS", "LS", "LS", "QS", "QS", "HQ"]

# —— 专门设计的单子 ——
# 张丽华 13812345678：3 张（一张已结束、由它续成的一张待取、一张在养）
zl = dict(name="张丽华", phone="13812345678")
a = add("已结束", "LS", D(2027, 3, 2), D(2027, 4, 30), checkOut="2027-04-30", key="zl1", pots=2, **zl)
b = add("待取", "LS", D(2027, 4, 30), D(2027, 6, 12), key="zl2", pots=2, noticeCount=1, lastNotice="2027-06-12", **zl)
c = add("在养", "QS", D(2027, 6, 2), D(2027, 7, 20), key="zl3", pots=1, **zl)
# 后四位 5678 的另外两位客户
add("代管", "HQ", D(2027, 4, 8), D(2027, 5, 20), key="lj1", noticeCount=2, lastNotice="2027-06-01", name="李建国", phone="13965435678")
add("在养", "LS", D(2027, 5, 18), D(2027, 8, 1), key="lj2", name="李建国", phone="13965435678")
add("已作废", "QS", D(2027, 5, 6), D(2027, 6, 30), key="zx1", voidedOn="2027-05-07", name="赵小红", phone="15800005678")
# 转过苗圃的单子（按原单号能找到）
add("在养", "QS", D(2027, 5, 10), D(2027, 7, 10), key="mv", movedOn="2027-05-20")
# 参展中的单子
add("在养", "LS", D(2027, 4, 20), D(2027, 7, 1), key="pz", pause={"startsOn": "2027-06-10", "returnsOn": "2027-06-20"})

counts_target = {"在养": 45, "待取": 12, "代管": 8, "待处置": 3, "已结束": 46, "已作废": 6}
for s in list(counts_target):
    counts_target[s] -= sum(1 for o in orders if o["status"] == s)

for _ in range(counts_target["在养"]):
    ci = TODAY - dt.timedelta(days=rnd.randint(0, 100))
    add("在养", rnd.choice(NURS), ci, TODAY + dt.timedelta(days=rnd.randint(1, 70)))
for _ in range(counts_target["待取"]):
    pk = TODAY - dt.timedelta(days=rnd.randint(0, 5))
    add("待取", rnd.choice(NURS), pk - dt.timedelta(days=rnd.randint(10, 60)), pk, noticeCount=rnd.choice([0, 1]),
        lastNotice=None)
for _ in range(counts_target["代管"]):
    pk = TODAY - dt.timedelta(days=rnd.randint(6, 34))
    add("代管", rnd.choice(NURS), pk - dt.timedelta(days=rnd.randint(10, 60)), pk, noticeCount=rnd.choice([1, 2, 3]),
        lastNotice=iso(pk + dt.timedelta(days=rnd.randint(0, 5))))
for i in range(counts_target["待处置"]):
    pk = D(2027, 3, 20) + dt.timedelta(days=i * 9)
    add("待处置", rnd.choice(NURS), pk - dt.timedelta(days=40), pk, noticeCount=2,
        lastNotice=iso(pk + dt.timedelta(days=8)), transferredOn=iso(pk + dt.timedelta(days=37)))
for i in range(counts_target["已结束"]):
    ci = D(2026, 9, 1) + dt.timedelta(days=rnd.randint(0, 250))
    pk = ci + dt.timedelta(days=rnd.randint(7, 60))
    co = min(pk + dt.timedelta(days=rnd.randint(-3, 6)), TODAY - dt.timedelta(days=1))
    co = max(co, ci + dt.timedelta(days=1))
    o = add("已结束", rnd.choice(NURS), ci, pk, checkOut=iso(co))
for _ in range(counts_target["已作废"]):
    ci = D(2026, 12, 1) + dt.timedelta(days=rnd.randint(0, 180))
    add("已作废", rnd.choice(NURS), ci, ci + dt.timedelta(days=30), voidedOn=iso(ci + dt.timedelta(days=rnd.randint(0, 3))))

for o in orders:
    if o["status"] == "待取" and o["lastNotice"] is None and o["noticeCount"]:
        o["lastNotice"] = o["pickupDate"]

# 旧单子没有客户资料（补录没覆盖）：挑 2026 年进园的 6 张
old = [o for o in orders if o["checkIn"] < "2026-12-01" and "key" not in o][:6]
for o in old:
    o["name"] = None
    o["phone"] = None
# 旧单号（legacy）2 张
for o in [o for o in orders if o["checkIn"] < "2026-10-15" and "key" not in o][:2]:
    o["idSource"] = "legacy"

# —— 给号：按苗圃 + 下单年份，按下单日期顺序 ——
orders.sort(key=lambda o: (o["orderedOn"], o["checkIn"]))
seq = {}
for o in orders:
    y = o["orderedOn"][2:4]
    k = (o["nursery"], y)
    seq[k] = seq.get(k, 0) + 1 + (1 if rnd.random() < 0.08 else 0)  # 偶有作废号跳过
    if o.get("key") == "mv":
        seq[k] += 0
    o["id"] = f"JY{y}{o['nursery']}{seq[k]:04d}"
for i, o in enumerate([o for o in orders if o["idSource"] == "legacy"]):
    o["id"] = f"LS-2026-{118 + i * 7:03d}"

byk = {o.get("key"): o for o in orders if o.get("key")}
# 转苗圃的原单号取 LS 苗圃 2027 年流水里空出来的号（原单转走后停用）
used = {o["id"] for o in orders}
free = next(f"JY27LS{i:04d}" for i in range(1, 100) if f"JY27LS{i:04d}" not in used)
byk["mv"]["formerIds"] = [free]
byk["zl1"]["renewedTo"] = byk["zl2"]["id"]
byk["zl2"]["renewedFrom"] = byk["zl1"]["id"]

# 续寄演示用的新单（办理续寄后才出现，不在列表数据里）
y = "27"
seq[("LS", y)] += 1
new = dict(byk["zl2"])
new.update(id=f"JY27LS{seq[('LS', y)]:04d}", key="renewed", hidden=True, status="在养", orderedOn=iso(TODAY), checkIn=iso(TODAY),
           pickupDate="2027-08-15", renewedFrom=byk["zl2"]["id"], renewedTo=None, noticeCount=0, lastNotice=None)
orders.append(new)

assert len([o for o in orders if not o["hidden"]]) == 120
ids = [o["id"] for o in orders]
assert len(set(ids)) == len(ids)
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write("// 原型写死数据（由 _gen/gen_data.py 生成，演示“今天”= 2027-06-15）\n")
    f.write("window.PROTO_DATA = ")
    json.dump({"today": iso(TODAY), "orders": orders}, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
print({s: sum(1 for o in orders if o["status"] == s and not o["hidden"]) for s in ["在养", "待取", "代管", "待处置", "已结束", "已作废"]})
print(free, {k: (o["id"], o["status"]) for k, o in byk.items()}, new["id"])
