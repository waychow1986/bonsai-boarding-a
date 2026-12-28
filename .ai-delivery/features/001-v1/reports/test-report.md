# 测试报告：寄养计费和逾期代管（第 9 步独立核验，第 1 轮）

- 被测环境：`AIDH_SERVICE_WEB_URL`（https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com），候选提交 `a80fc4972ce244229494e0a40dbbdf1ffd15b508`
- 核验范围：`verificationScope = full`，`recheck.round = 1`、无指定条目 → 全部条目都验。
- 依据：意图第 3 版 AC1–AC16；规格 `spec.md` 第 6.1 节细化、第 6.2 节 AC-101～AC-115、第 7 节 LF-001～LF-014；原型批准决定 GR-220fbec7270b46ffb5c7595f97ceac7c:1（R1–R17）；计划审查决定 DC-…-0001～0003；团队寄养口径（技能 plant-boarding-rules）。接口与造数入口按编码计划第 5、7 节。
- 操作方式：临时 Playwright 脚本（放在 `/tmp/qa`，仓库外）驱动 Chromium，以测试身份 `test-verify-qiantai`（前台）、`test-verify-zhuguan`（主管）登录；“今天”用编码计划 7.2 的业务时钟请求头 `X-Test-Now` 指定；寄养单用造数入口 `POST /api/test/orders` 建在自取的测试苗圃（`TV` + 4 位）里。令牌与口令不写入证据（证据中以 `***` 代替）。
- 证据目录：`evidence/`，每组条目一个子目录，`steps.md` 为可复现的操作步骤与页面文字 / 接口返回，`*.png` 为截图（每张都已打开查看）。

## 进度

- 已验：全部 45 项（AC1–AC16、AC-101～AC-115、LF-001～LF-014），结论与证据见“逐条结论”与“观感检查点”。
- 剩余：无。
- 下一步：无（本轮完成；测试数据已清理）。

## 要判定的条目与预期结果

| 编号 | 考什么 | 风险 | 预期结果（先算好） |
| --- | --- | --- | --- |
| AC1 | 出园结算算例 | 高 | 3/3 进园、3/10 出园：甲 40cm 6.35 → 7 天 × 9.525 = 66.675；乙 25cm 3.15 → 7 天 × 3.15 = 22.05；逐盆相加 88.725；合计 88.7（不是 88.8）；甲倍率“×1.5（大盆）” |
| AC2 | 大盆分界 | 高 | 40cm 4.00 → 每天 6.00；39cm 4.00 → 每天 4.00（7 天：42.00 / 28.00，合计 70.0） |
| AC3 | 保底 | 高 | 3/3→3/4：1 个养护日 + 保底补足 2 天，18.00 / 6.00，合计 24.0；3/3→3/3：0 个养护日 + 补足 3 天，合计 24.0；补足不标加价 |
| AC4 | 状态随日期 | 高 | 进园 5/20、约定 6/1：5/31 在养；6/1 待取“今天是约定取回日”；6/8 待取“过约定取回日第 7 天，明天转代管”；6/9 代管“代管第 1 个养护日”；6/9 进度条 在养 5/20、待取 6/1、代管 6/9 |
| AC5 | 列表筛选 | 中 | 五种状态混合时“代管”“待处置”只列且列全该状态；每行显示状态；“全部”含已结束；标签带数量 |
| AC6 | 不退回、可直接出园 | 高 | 四种状态都能出园→已结束；已结束不能再出园（按钮不可用，重复确认 409，结算不变）；待处置不退回 |
| AC7 | 代管加价 | 高 | 5/30 进、6/1 约定、6/10 出，25cm 4.00：11 天，5/31–6/8 9 天普通 ×4.00，6/9–6/10 2 天代管加价 ×8.00，合计 52.0；40cm 4.00 加价日 12.00 |
| AC8 | 待处置加价 | 高 | 5/20 进、6/1 约定、7/9 转待处置、7/10 出，25cm 4.00：51 天；19 天普通 76.00 + 30 天代管加价 240.00 + 2 天待处置加价 16.00 = 332.0 |
| AC9 | 通知记录 | 中 | 记 6/1、6/6 后详情显示两条及记录人，“取回通知（2 次）” |
| AC10 | 转待处置成功 | 高 | 约定 6/1、通知 6/1+6/6，主管 7/9 转 → 待处置，“已转为待处置（2027-07-09，主管 核验主管）”，进度条待处置 7 月 9 日，列表进度“7 月 9 日 转入待处置” |
| AC11 | 条件不满足被卡 | 高 | (a) 7/8：“今天是第 30 个代管养护日，最早 7 月 9 日 可转”；(b) 1 次通知：有效通知不足 2 次，条件三“暂无法判断”不列入；(c) 6/1+6/5：“6 月 1 日 至 6 月 5 日，相差 4 天”；(d) 5/30+6/3：5/30 标不计入，有效不足 2 次；多条不满足全部列出；状态保持代管 |
| AC12 | 只有主管能转 | 高 | 前台按钮不可用、说明“只有主管可以转待处置”；前台直接 POST → 403，状态仍代管；主管可转 |
| AC13 | 续寄原单结算 | 高 | 5/20 进、6/1 约定、6/10 续寄：预览 21 天、加价 2 天、92.0；确认后原单已结束；19×4 + 2×8 = 92.0 |
| AC14 | 续寄新单 | 高 | 新单进园 6/10、约定 6/30、下单日 6/10、苗圃同原单；6/11 在养；6/11 出园 → 1 天 + 补 2 天 = 12.0；7/9 出园 → 29 天，7/8、7/9 代管加价：27×4 + 2×8 = 124.0；续自 / 续成链接 |
| AC15 | 可续寄的状态 | 高 | 在养、待取、代管、待处置都能续寄；已结束不能 |
| AC16 | 登录 | 高 | 未登录打开任一页 → 登录页“请先登录…”，接口 401 无数据；正确账号进入；错密码、不存在账号同样提示“账号或密码不正确” |
| AC-101 | 登录锁定 | 高 | 连错 5 次后第 6 次正确也失败；15 分钟后可登录（借登录时钟） |
| AC-102 | 12 小时无操作退出 | 中 | 11:59 仍可见；再过 12 小时要求重新登录（借登录时钟） |
| AC-103 | 出园日不合要求 | 高 | 进园 6/10、今天 7/9：填 6/09 → “出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。”；填 7/10 → 不能晚于今天；不变；填 6/10 → 保底 3 天 |
| AC-104 | 先预览再生效 | 高 | 预览后取消 → 不变、出园日空；确认 → 已结束、金额与预览一致；无撤销操作 |
| AC-105 | 通知日期规则 | 中 | 进园 6/25、今天 7/9、已记 7/5：再记 7/5 → 重复提示；7/10、6/24 → 提示原因；列表不变；6/26 可存并标“早于约定取回日，不计入” |
| AC-106 | 通知不能删改、已结束不能记 | 中 | 页面无删改操作；PUT/PATCH/DELETE 不生效；已结束不能记 |
| AC-107 | 转待处置可取消、只对代管 | 中 | 确认页取消 → 仍代管、无转入日期；待取单无操作，直接 POST 不转 |
| AC-108 | 续寄填错不生效 | 高 | 单号重复、新约定 ≤ 续寄日、续寄日早于进园或晚于今天：提示原文，原单与新单都不变 |
| AC-109 | 列表排序 | 中 | E、D、C、B、A、G、F |
| AC-110 | 分页 | 中 | 27 条：第 1 页 20 条“共 27 条，第 1–20 条，每页 20 条”，第 2 页 7 条 |
| AC-111 | 苗圃筛选与单号查找 | 中 | 只列且列全所选苗圃；与代管组合；单号查找；查无结果说明（用测试苗圃代替 LS，见计划 7.4） |
| AC-112 | 列表条件不合要求 | 高 | 非法状态、页码 0/超页、不存在苗圃、空单号、重复参数：提示条件名与原因、不回显原值、不显示列表；接口 400 指明参数名 |
| AC-113 | 未登录不能改数据 | 高 | 未登录 POST 出园 / 通知 / 续寄 / 转待处置 → 401，数据不变 |
| AC-114 | 不显示客户姓名电话 | 中 | 列表、详情、结算页无客户姓名、电话 |
| AC-115 | 凭据不进代码和日志 | 高 | 日志中不出现密码；代码部分核验不可读 → 测试缺口 |
| LF-001～LF-014 | 观感检查点 | 中 | 见规格第 7 节，逐屏对照原型 |

## 逐条结论

### AC1 出园结算算例 — 达标
- 操作：造单（3/3 进园、3/10 约定，甲 40cm 6.35、乙 25cm 3.15），前台在业务时钟 2027-03-10 打开登记出园页，出园日 2027-03-10 → 重新计算 → 确认出园并结算。
- 看到：预览与结算页都是 甲“7 天 × 9.525”金额 66.675、倍率“×1.5（大盆）”；乙“7 天 × 3.15”22.05；“逐盆金额相加 88.725”；“合计 88.7 元”（预览为“预计合计 88.7 元”）；接口 `settlement.total = "88.7"`。原句与细化都满足。
- 证据：`evidence/AC1-AC3/AC1-2-preview.png`、`evidence/AC1-AC3/AC1-3-settlement.png`、`evidence/AC1-AC3/AC1-4-settlement-daily.png`、`evidence/AC1-AC3/steps.md`

### AC2 大盆分界 — 达标
- 同单 40cm 4.00 与 39cm 4.00，7 个养护日：40cm“7 天 × 6.00”= 42.00、倍率 ×1.5（大盆）；39cm“7 天 × 4.00”= 28.00、倍率 ×1；合计 70.0。另 AC7 第二张单 40cm 4.00 普通日 6.00 也一致。
- 证据：`evidence/AC1-AC3/AC2-3-settlement.png`、`evidence/AC1-AC3/steps.md`

### AC3 保底 — 达标
- 3/3→3/4：养护日 1 个、保底补足 2 个；两盆“1 天 × 6.00 + 2 天 × 6.00 = 18.00”“1 天 × 2.00 + 2 天 × 2.00 = 6.00”，合计 24.0；区间表单列“保底补足 2 天 整单不足 3 个养护日，按 3 个计，补足的天不加价”，每日明细类型“保底”，不标加价。
- 3/3→3/3：显示“养护日 0 个…保底补足 3 个”，两盆 18.00 / 6.00，合计 24.0。原句与细化都满足。
- 证据：`evidence/AC1-AC3/AC3a-3-settlement.png`、`evidence/AC1-AC3/AC3a-4-settlement-daily.png`、`evidence/AC1-AC3/AC3b-3-settlement.png`、`evidence/AC1-AC3/AC3b-4-settlement-daily.png`、`evidence/AC1-AC3/steps.md`

### AC4 状态随日期变化 — 达标
- 同一前台会话内只切换业务时钟（未被退出）：5/31 列表与详情“在养”“还有 1 天到约定取回日”；6/1“待取”“今天是约定取回日”；6/2“过约定取回日第 1 天，7 天后转代管”；6/8“待取”“过约定取回日第 7 天，明天转代管”；6/9“代管”“代管第 1 个养护日”，进度条 在养 2027-05-20、待取 2027-06-01、代管 2027-06-09（原型同样写 YYYY-MM-DD）。
- 证据：`evidence/AC4/2027-05-31-detail.png`、`evidence/AC4/2027-06-01-list.png`、`evidence/AC4/2027-06-08-detail.png`、`evidence/AC4/2027-06-09-detail.png`、`evidence/AC4/2027-06-09-list.png`、`evidence/AC4/steps.md`

### AC7 代管加价与明细 — 达标
- 一盆 25cm 4.00（5/30 进、6/1 约定、6/10 出）：11 个养护日，“9 天 × 4.00”+“2 天 × 8.00”= 52.00，合计 52.0；区间表“2027-05-31 至 2027-06-08 9 天 普通”“2027-06-09 至 2027-06-10 2 天 代管加价 ×2”，每日明细 6/9、6/10 标“代管加价”。
- 同日期 40cm 4.00：“2 天 × 12.00”，加价日每天 12.00（两盆单合计 130.0）。
- 证据：`evidence/AC7/JY27TVKG9571-settlement.png`、`evidence/AC7/JY27TVKG9572-settlement.png`、`evidence/AC7/steps.md`

### AC8 待处置期间加价 — 达标
- 单子（5/20 进、6/1 约定、25cm 4.00）由主管 7/9 转待处置，7/10 出园：51 个养护日；区间“2027-05-21 至 2027-06-08 19 天 普通”“2027-06-09 至 2027-07-08 30 天 代管加价 ×2”“2027-07-09 至 2027-07-10 2 天 待处置加价 ×2”；合计 332.0（76 + 240 + 16）。
- 证据：`evidence/AC8/1-preview.png`、`evidence/AC8/2-settlement.png`、`evidence/AC8/steps.md`

### AC9 取回通知记录 — 达标
- 前台分别在 6/1、6/6 于详情页记录；卡片标题“取回通知（2 次）”，两行 2027-06-01、2027-06-06，均“计入转待处置条件”，记录人“核验前台”。
- 证据：`evidence/AC9/note-2027-06-06.png`、`evidence/AC9/notices-card.png`、`evidence/AC9/steps.md`

### AC10 转待处置成功 — 达标
- 主管 7/9 打开该单：进度“代管第 31 个养护日，可转待处置”，卡片“可转”三条 ✓；点“转为待处置”→ 确认页“把 … 转为待处置？”（三条说明）→ 确认；详情状态“待处置”、提示条“已转为待处置（2027-07-09，主管 核验主管）。”、进度条待处置 2027-07-09、“待处置”卡片“2027-07-09 由主管 核验主管 转入待处置。”；列表（待处置）进度“7 月 9 日 转入待处置”。
- 证据：`evidence/AC10/1-detail-before.png`、`evidence/AC10/2-confirm.png`、`evidence/AC10/3-detail-after.png`、`evidence/AC10/4-list-pending.png`、`evidence/AC10/steps.md`

### AC11 条件不满足被卡住 — 达标
- (a) 7/8：提示框“没有转为待处置，单子保持‘代管’。还差以下条件：代管满 30 个养护日…：今天是第 30 个代管养护日，最早 7 月 9 日 可转”；(b) 只有 6/1：列“有效通知 1 次”，条件三“–”“有效通知不足 2 次，暂无法判断”不列入；(c) 6/1+6/5：列“6 月 1 日 至 6 月 5 日，相差 4 天”；(d) 5/30+6/3：5/30 标“早于约定取回日，不计入”，列“有效通知 1 次；5 月 30 日 早于约定取回日，不计入”；多条（7/8 且仅 1 次通知）两条都列出。每次之后接口状态仍 `custody`、`transferInfo = null`。
- 证据：`evidence/AC11/a-blocked.png`、`evidence/AC11/b-blocked.png`、`evidence/AC11/c-blocked.png`、`evidence/AC11/d-blocked.png`、`evidence/AC11/multi-blocked.png`、`evidence/AC11/steps.md`

### AC12 只有主管能转待处置 — 达标
- 前台 7/9 打开条件全满足的代管单：按钮 disabled，旁注“只有主管可以转待处置。条件满足时请联系主管处理。”；前台直接打开 `/transfer` 只有说明、无确认按钮；前台直接 `POST /api/v1/orders/{id}/transfer` → 403 `forbidden`“只有主管可以转待处置。”，之后状态仍 `custody`。主管可以转（见 AC10）。
- 证据：`evidence/AC12/1-front-detail.png`、`evidence/AC12/2-front-transfer-page.png`、`evidence/AC12/steps.md`、`evidence/AC10/3-detail-after.png`

### AC-107 转待处置可取消、只对代管 — 达标
- 主管在确认页点“取消”回到详情，状态仍 `custody`、`transferInfo = null`；待取单（约定 7/5、今天 7/9）详情没有“转为待处置”按钮，主管直接 POST → 409 `not_in_custody`“只有代管的单子可以转待处置。”，状态仍 `awaiting_pickup`。
- 证据：`evidence/AC-107/1-confirm.png`、`evidence/AC-107/2-after-cancel.png`、`evidence/AC-107/3-awaiting-detail.png`、`evidence/AC-107/steps.md`

### AC6 状态不退回、可直接出园 — 不达标（产品缺陷 · 数据与状态不一致）
- 达到的部分：在养、待取、代管、待处置四张单（进园 5/20；待处置一张由主管 7/9 转入）各从详情“登记出园”→确认，之后都为 `closed`“已结束”、出园日 2027-07-09；待处置单在 7/20、9/30 查看仍为待处置，记通知后仍为待处置，再提交转待处置得 409 且不变；已结束单详情“登记出园”“办理续寄”为 `aria-disabled` 按钮并说明“已结束的单子不能再登记出园或续寄。”；直接打开 `/checkout` 显示“这张单子已经结束，不能再登记出园。”；直接 POST 出园 → 409 `order_closed`，结算（出园日 2027-07-09、合计 324.0）不变。重复确认：两个标签页打开同一单的登记出园页，第 1 页确认后，第 2 页再确认 → 提示“这张单子已经结束，不能再登记出园。”，结算仍为第 1 次的出园日 2027-07-09、合计 164.0，只生成一次。
- 不符的现象：第 2 个标签页在确认被拒、显示“这张单子已经结束”之后，同一页面页头的状态徽标仍是“代管”（单子实际已是“已结束”），页面上显示的状态与实际状态不符（细化“第二次提示单子已结束”的同一画面中）。
- 证据：`evidence/AC6/double-2nd-tab-before.png`、`evidence/AC6/double-2nd-tab-after.png`、`evidence/AC6/closed-detail.png`、`evidence/AC6/closed-checkout-page.png`、`evidence/AC6/pending-detail.png`、`evidence/AC6/steps.md`

### AC13 续寄时原单结算结束 — 达标
- 前台 6/10 打开原单（5/20 进、6/1 约定、25cm 4.00）“办理续寄”：预览“原单 … 按 2027-06-10 出园结算（预览）21 个养护日，其中加价 2 天…；合计 92.0 元。确认后原单变为‘已结束’，不能撤销。”；填新单号、新约定 2027-06-30 → 确认续寄。原单 `closed`、出园日 2027-06-10、续成新单；结算 `kind=renewal`、careDays 21、区间 5/21–6/8 普通 19 天、6/9–6/10 代管加价 2 天、合计 92.0；原单详情“登记出园”“办理续寄”不可用，无撤销操作。
- 证据：`evidence/AC13/1-renew-preview.png`、`evidence/AC13/2-renew-preview-expanded.png`、`evidence/AC13/3-renew-form.png`、`evidence/AC13/3-after.png`、`evidence/AC13/4-orig-detail.png`、`evidence/AC13/5-orig-settlement.png`、`evidence/AC13/steps.md`

### AC14 续寄新单单独计费和判断状态 — 达标
- 新单：苗圃同原单、下单日期 2027-06-10、进园 2027-06-10、约定 2027-06-30、单号为手填单号、盆同原单；详情“续自 原单号”、原单“续成 新单号”（均为链接）。6/11 查看“在养”“还有 19 天到约定取回日”；6/11 出园预览“养护日 1 个…保底补足 2 个…预计合计 12.0 元”（取消后仍在养、出园日空）；7/9 出园：29 个养护日，6/11–7/7 普通 27 天、7/8–7/9 代管加价 2 天，合计 124.0。
- 证据：`evidence/AC14/1-new-detail-0611.png`、`evidence/AC14/2-new-checkout-preview-0611.png`、`evidence/AC14/3-new-settlement-0709.png`、`evidence/AC14/steps.md`

### AC15 可续寄的状态 — 达标
- 今天 7/9，在养（约定 7/20）、待取（7/5）、代管（6/1）、待处置（主管 7/9 转入）四张单都在续寄页完成续寄：原单 `closed`、出园日 7/9、续成新单；新单在养、续自原单。合计分别 200.0、200.0、324.0、324.0（50 天；代管 / 待处置单 19 天普通 + 31 天加价）。已结束单：详情“办理续寄”不可用；直接打开续寄页说明不能续寄；直接 POST → 409 `order_closed`，未生成新单（404）。
- 证据：`evidence/AC15/boarding-after.png`、`evidence/AC15/awaiting-after.png`、`evidence/AC15/custody-after.png`、`evidence/AC15/pending-after.png`、`evidence/AC15/closed-detail.png`、`evidence/AC15/closed-renew-page.png`、`evidence/AC15/steps.md`

### AC-103 出园日不合要求 — 达标
- 进园 6/10 的单、今天 7/9：填 2027-06-09 → 出园日下方“出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。”，不出预览；填 2027-07-10 →“出园日 2027-07-10 晚于今天 2027-07-09，请重新选择。”；两次之后状态 `custody`、出园日 null；接口预览 400（`params` 为 checkOut / before_check_in，不含原值），确认 422。填 2027-06-10 → 可出园，“养护日 0 个…保底补足 3 个”，合计 12.0。
- 证据：`evidence/AC-103/before.png`、`evidence/AC-103/after.png`、`evidence/AC-103/same-day-preview.png`、`evidence/AC-103/same-day-settlement.png`、`evidence/AC-103/steps.md`

### AC-104 先预览再生效 — 达标
- 登记出园页预览后点“取消”→ 回详情，状态 `custody`、出园日 null；再进入点“确认出园并结算”→ 已结束，预览“预计合计 164.0”，结算页“合计 164.0”一致；结算页与详情页没有撤销 / 修改结算的按钮或链接（按钮仅“退出”“展开每日明细”，详情“登记出园”“办理续寄”不可用）。
- 证据：`evidence/AC-104/1-preview.png`、`evidence/AC-104/2-after-cancel.png`、`evidence/AC-104/3-settlement.png`、`evidence/AC-104/4-detail-closed.png`、`evidence/AC-104/steps.md`

### AC-105 通知日期规则 — 达标
- 进园 6/25、约定 7/1、今天 7/9：记 7/5 成功；再记 7/5 →“2027-07-05 已经记录过一次通知，同一天不能重复记录。”；记 7/10 →“通知日期 2027-07-10 晚于今天 2027-07-09，不能记录。”；记 6/24 →“通知日期 2027-06-24 早于进园日 2027-06-25，不能记录。”；三次之后接口 notices 仍只有 7/5 一条；记 6/26 → 保存，标“早于约定取回日，不计入”。
- 证据：`evidence/AC-105/2-dup-0705.png`、`evidence/AC-105/3-future-0710.png`、`evidence/AC-105/4-before-checkin-0624.png`、`evidence/AC-105/5-0626-before-pickup.png`、`evidence/AC-105/steps.md`

### AC-106 通知不能删改、已结束不能记 — 达标
- 通知卡片中只有“记录”按钮，无删改操作；对 `…/notices` 与 `…/notices/2027-07-05` 的 PUT / PATCH / DELETE 全部 405“已记录的通知不能删除或修改。”，之后通知不变；已结束单卡片显示“单子已结束，不能再记录通知。”、无表单，直接 POST → 409，通知仍为空。
- 证据：`evidence/AC-106/1-card.png`、`evidence/AC-106/2-closed-card.png`、`evidence/AC-106/steps.md`

### AC-108 续寄填错不生效 — 达标
- 进园 6/10、约定 6/20、今天 7/9 的代管单：新单号填已有单号 →“寄养单 {单号} 已存在，请换一个单号。”；新约定 7/9（= 续寄日）与 7/1 →“新约定取回日必须晚于续寄日 2027-07-09。”；续寄日 6/09 →“续寄日 2027-06-09 早于原单进园日 2027-06-10，请重新选择。”、续寄日 7/10 →“续寄日 2027-07-10 晚于今天 2027-07-09，请重新选择。”（确认按钮不可用；绕过页面直接 POST 得 422 同样消息）。每种情况之后原单 `custody`、出园日 null、无续成，新单号查询 404（已存在那张单也未被改动，`renewedFrom = null`）。
- 证据：`evidence/AC-108/dup.png`、`evidence/AC-108/pickup-same.png`、`evidence/AC-108/pickup-before.png`、`evidence/AC-108/renew-before-checkin.png`、`evidence/AC-108/renew-after-today.png`、`evidence/AC-108/steps.md`、`evidence/AC-108/steps-dates.md`

### AC5 列表筛选 — 达标
- 一个测试苗圃 27 张单（待处置 3、代管 5、待取 4、在养 9、已结束 6）：标签“全部 27、在养 9、待取 4、代管 5、待处置 3、已结束 6”；点“代管”只列出且列全 5 张代管单，点“待处置”只列出且列全 3 张待处置单（逐个单号比对一致）；每行都有状态徽标与进度；“全部”第 2 页含 6 张已结束单（R3）。
- 证据：`evidence/AC5/1-all.png`、`evidence/AC5/2-custody.png`、`evidence/AC5/2-pending_disposal.png`、`evidence/AC5/steps.md`、`evidence/AC-110/2-page2.png`

### AC-109 列表排序 — 达标
- 按 A F C G E B D 的顺序造单，今天 7/9 选“全部”：依次为 E、D、C、B、A、G、F。
- 证据：`evidence/AC-109/1-sorted.png`、`evidence/AC-109/steps.md`

### AC-110 分页 — 达标
- 27 条：第 1 页 20 行、“共 27 条，第 1–20 条，每页 20 条”；点“第 2 页”7 行、“共 27 条，第 21–27 条，每页 20 条”。
- 证据：`evidence/AC-110/1-page1.png`、`evidence/AC-110/2-page2.png`、`evidence/AC-110/steps.md`

### AC-111 苗圃筛选与单号查找 — 达标
- 以测试苗圃 TVHPAN 代替 LS（编码计划 7.4：造数入口只接受测试苗圃代码，筛选按普通文字比较）：苗圃下拉选它后只列出且列全它的 7 张单（苗圃列只有该代码）；再点“代管”只剩它的 1 张代管单；单号查找已有单号列出该单；查找不存在的单号表格为空并说明“没有找到寄养单号为 … 的单子。请检查单号是否输入完整。”
- 证据：`evidence/AC-111/1-nursery.png`、`evidence/AC-111/2-nursery-custody.png`、`evidence/AC-111/3-search.png`、`evidence/AC-111/4-search-empty.png`、`evidence/AC-111/steps.md`

### AC-112 列表条件不合要求 — 达标
- `status=foo`、`page=0`、`page=99`、`page=abc`、不存在的苗圃、`id=`（空）、`status` 重复、未列出的参数名、多项同时错：页面都不显示表格，只显示“列表条件不合要求：{条件名}{原因}”（多项时全部列出），页面文字中不出现输入的原值；接口都返回 400 `invalid_query`，`params` 指明参数名与原因，错误体不含原值（未列出的参数按 DC-…-0002 拒绝，消息带参数名不带取值）。
- 证据：`evidence/AC-112/status-foo.png`、`evidence/AC-112/page-0.png`、`evidence/AC-112/page-99.png`、`evidence/AC-112/nursery-none.png`、`evidence/AC-112/id-empty.png`、`evidence/AC-112/status-dup.png`、`evidence/AC-112/multi.png`、`evidence/AC-112/steps.md`

### AC-114 不显示客户姓名、电话 — 达标
- 列表、详情、结算、登记出园、续寄页面与对应接口返回中都没有客户姓名、电话字段或数据；详情与续寄页出现的“客户”“电话”只在操作说明文字中（“打电话通知客户来取…”“客户电话说再寄放一段时间…”），不是客户信息。
- 证据：`evidence/AC-114/steps.md`、`evidence/AC-114/settlement.png`、`evidence/AC-114/JY27TVHPANE1.png`

### AC16 登录 — 达标
- 未登录打开 `/`、列表、详情、登记出园、结算、续寄、转待处置页都转到 `/login?reason=required…`，提示“请先登录。登录后才能查看寄养单。”，页面无单号；未登录请求列表、详情、结算、预览、`/me` 接口全部 401、无数据。错误密码与不存在账号的页面提示和接口响应完全相同（“账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。”）。正确账号密码进入列表，顶栏“前台 核验前台（test-verify-qiantai）退出”；退出后再开详情要求登录。原句与细化都满足。
- 证据：`evidence/AC16/1-login-required.png`、`evidence/AC16/2-wrong-password.png`、`evidence/AC16/3-no-such-user.png`、`evidence/AC16/4-logged-in.png`、`evidence/AC16/5-after-logout.png`、`evidence/AC16/steps.md`

### AC-101 登录锁定 — 达标
- 一次性账号（造数入口建，计划 7.4）、登录时钟 `X-Test-Auth-Now`（计划 7.2，不真等 15 分钟）：T0+1～5 秒连续 5 次错密码；T0+6 秒（第 6 次）正确密码仍失败；T0+65 秒、T0+904 秒（第 5 次输错后 14 分 59 秒）仍失败；T0+905 秒（整 15 分钟）正确密码登录成功。
- 证据：`evidence/AC-101/1-fifth-wrong.png`、`evidence/AC-101/2-sixth-correct-locked.png`、`evidence/AC-101/3-14m59s-locked.png`、`evidence/AC-101/4-15m-ok.png`、`evidence/AC-101/steps.md`

### AC-102 12 小时无操作自动退出 — 达标
- 一次性账号、登录时钟：T1 登录；T1+11h59m 打开列表可见 7 行；距上次操作 11h59m59s 再开仍可见；距上次操作整 12 小时打开详情 → 转登录页“请先登录…”，看不到单号；原会话 Cookie 请求接口 401。
- 证据：`evidence/AC-102/1-11h59m.png`、`evidence/AC-102/2-12h-logged-out.png`、`evidence/AC-102/steps.md`

### AC-113 未登录不能改数据 — 达标
- 不带会话直接 POST 出园、记通知、续寄、转待处置 → 全部 401；之后登录查看：在养单状态、出园日、通知数、续成都不变，续寄新单号 404；代管单仍代管、无转入信息。
- 证据：`evidence/AC-113/steps.md`

### AC-115 凭据不进代码和日志 — 无法验证（测试缺口）
- 日志部分已查：平台提供的测试环境服务日志（status ok，覆盖本会话全部登录成功 29 次、拒绝 14 次，含错误密码、不存在账号与锁定期间尝试）中，两个核验账号密码、造数令牌、本会话输入的错误密码样本、`password` 字样、会话 Cookie 名的出现次数都是 0。
- 未验证部分：“代码中没有写死的账号密码”需要读代码，核验不读源代码；编码计划 8.3 已把这一部分列为由 `scripts/check.mjs` 与 `tests-integration/logs.test.mjs` 证明的测试缺口。
- 证据：`evidence/AC-115/steps.md`

## 观感检查点（桌面 1440 逐屏对照原型；手机 390 看改动页面与顶栏）

原型截图 `evidence/LF/proto-*.png`（file:// 打开已批准原型），应用截图 `evidence/LF/app-*.png`（1440）、`evidence/LF/m390-*.png`（390），截图清单与页面宽度检查见 `evidence/LF/steps.md`、`evidence/LF/steps-m390.md`。手机 390 下各页面都没有页面级横向滚动（`scrollTo(400,0)` 后 `scrollX` 仍为 0；列表与明细表格在卡片内横向滚动，属于已申报的自定事项），按钮可点、内容可读。

| 编号 | 结论 | 看到的 | 证据 |
| --- | --- | --- | --- |
| LF-001 | 达标 | 居中卡片“苗圃寄养”、副标题、账号 / 密码框、通栏“登录”；错密码与未登录提示框在表单上方，与原型一致 | `evidence/LF/proto-login-error.png`、`evidence/LF/app-login-error.png`、`evidence/LF/app-login-required.png`、`evidence/LF/m390-login.png` |
| LF-002 | 达标 | 左“苗圃寄养”+“寄养单”，右角色标签（前台绿、主管橙，可区分）、“姓名（账号）”、“退出”；390 下顶栏换行完整显示 | `evidence/LF/app-qt-orders.png`、`evidence/LF/app-zg-orders.png`、`evidence/LF/m390-qt-orders.png` |
| LF-003 | 达标 | 标题、六个带数量的状态标签（代管、待处置数量红色突出）、苗圃下拉 / 单号框 / 查找、右侧排序说明、表格列顺序同 FR-020、表下分页 | `evidence/LF/proto-qt-orders.png`、`evidence/LF/app-qt-orders.png`、`evidence/AC5/1-all.png` |
| LF-004 | 达标 | 五种状态徽标底色各不相同，列表与详情一致 | `evidence/AC5/1-all.png`、`evidence/LF/app-qt-order-custody.png` |
| LF-005 | 达标 | 详情页头左单号 + 徽标、下方进度；右“登记出园”主按钮与“办理续寄”；已结束时两按钮不可用样式、旁有说明，另有“查看结算明细” | `evidence/LF/proto-qt-order-JY27QS0015.png`、`evidence/LF/app-qt-order-custody.png`、`evidence/LF/app-qt-order-closed.png`、`evidence/AC13/4-orig-detail.png` |
| LF-006 | 达标 | 横向五段进度条，已经过 / 当前 / 未到样式可区分，段下写日期或“未经过” | `evidence/LF/app-qt-order-custody.png`、`evidence/AC13/4-orig-detail.png` |
| LF-007 | 达标 | “寄养信息”“盆栽”左右并排；42 厘米旁“大盆 ×1.5”标签 | `evidence/LF/app-qt-order-custody.png` |
| LF-008 | 达标 | 标题旁“条件未满足 / 可转”；三条 ✓ ✗ – 行首、灰色说明；底部按钮（前台不可用 + 说明）；被卡住时卡片顶部红框列出还差的条件 | `evidence/LF/proto-zg-transfer-blocked-JY27QS0011.png`、`evidence/LF/app-zg-transfer-blocked.png`、`evidence/AC11/multi-blocked.png`、`evidence/AC12/1-front-detail.png` |
| LF-009 | 达标 | “取回通知（n 次）”表格列通知日期 / 是否计入 / 记录人，“不计入”红色与“计入”灰色可区分；下方日期框 +“记录”，错误在表单下方 | `evidence/LF/app-qt-order-custody.png`、`evidence/LF/app-qt-note-error.png`、`evidence/AC-105/2-dup-0705.png` |
| LF-010 | 达标 | 出园日框 +“重新计算”，出错标红并在下方写原因；逐盆明细（表尾逐盆金额相加）、右侧大字“预计合计”、区间表加价行底色突出、可折叠每日明细；右下“取消”“确认出园并结算”。每日明细用按钮展开（已申报） | `evidence/LF/proto-qt-checkout-JY27QS0015.png`、`evidence/LF/app-qt-checkout.png`、`evidence/LF/app-qt-checkout-error.png` |
| LF-011 | 达标 | “出园结算 · 单号”+“已结束”，右上“返回单子详情”，“合计 x 元”，无确认按钮；保底补足在区间表与每日明细单列、浅蓝底可区分 | `evidence/LF/proto-qt-settlement-JY27QS0010.png`、`evidence/LF/app-qt-settlement.png`、`evidence/AC1-AC3/AC3a-4-settlement-daily.png` |
| LF-012 | 达标 | 上方原单预览摘要（养护日、加价天数、加粗合计）+ 可展开明细；“新单”卡片左栏三项可填、右栏苗圃 / 下单日期 / 盆栽只读；错误在对应字段下；右下“取消”“确认续寄” | `evidence/LF/proto-qt-renew-JY27QS0008-error.png`、`evidence/LF/app-qt-renew-error.png`、`evidence/LF/m390-qt-renew-error.png` |
| LF-013 | 达标 | 单独卡片“把 {单号} 转为待处置？”、当前状态与代管第几天、三条说明、底部“取消”“确认转为待处置”（另列“当前条件”，已申报）；成功后详情顶部成功提示条 | `evidence/LF/proto-zg-transfer-confirm-JY27QS0008.png`、`evidence/LF/app-zg-transfer.png`、`evidence/AC10/3-detail-after.png` |
| LF-014 | 达标 | 列表中新单号旁灰色标签“续自 原单号” | `evidence/LF/app-qt-orders.png`、`evidence/LF/m390-qt-orders.png` |

## 未申报的自定事项

没有发现。看到的额外行为（成功提示条、空列表说明与“查看全部寄养单”、详情页“结算”“待处置”卡片、转待处置确认页“当前条件”、每日明细按钮、续寄页原单明细默认收起、手机宽度适配、登录失败清空密码框等）都在输入 `implementation.selfDecided` 中；未列出的查询参数一律 400 已由人的决定 DC-HT-DLV-20261228-9066B8F16CA6-0002 接受。与已批准原型相比没有发现规格与自定事项都没写理由的偏离。

## 观察（不判达标与否）

1. 重复确认的第 2 个标签页在被拒后页头徽标仍显示旧状态——已作为 AC6 不达标的现象记录，不在此重复。
2. 日期输入框在核验所用 Chromium 中显示为 `07/09/2027`（月/日/年，随浏览器区域设置），页面其他地方日期为 `YYYY-MM-DD`；规格没有规定输入框的显示口径，不判定。
3. 手机 390 下续寄页只读的“盆栽（沿用原单，不能修改）”框内容比框宽（3 盆时末尾“… 6.00 元”被截在框内），可在框内横向滑动看到全部；同一信息在原单展开明细与详情页中完整可见。证据：`evidence/LF/m390-qt-renew-error.png`。
4. 同一天进出园时结算说明写作“养护日 0 个（2027-03-03 进园当天不计，2027-03-03 出园当天计）”，两句并列略显矛盾，但数字正确（0 个 + 保底 3 个）。
5. 续寄页“取消”“确认续寄”在原型中位于“新单”卡片内右下，实现中在卡片下方右下；字段说明（如“= 原单出园日 = 新单进园日”“按现有做法手工填写”）在原型写在标签里，实现写在字段下方说明里。元素顺序与含义不变，属样式差异。
6. 已结束单详情的“结算”卡片左侧留白较大（只有右侧一行摘要与链接），样式问题。

## 未覆盖或依赖条件

- EX-1（运维脚本登记）不是本轮判定条目：核验够不到服务容器内的运维脚本（编码计划 8.3）。核验经造数入口（与运维脚本同一个登记函数）建的单在列表中显示为“在养”、出园日“—”（例：`evidence/LF/app-qt-orders.png` 中续寄新单之外的在养单、`evidence/AC5/1-all.png`）。
- AC-101、AC-102 的“15 分钟”“12 小时”借登录时钟验证（编码计划 7.2、8.3），未真实等待。
- AC-111 以测试苗圃代替 LS（编码计划 7.4）。

## 冒烟的挑选与确认

- 候选（取本次端到端用例中单独运行用时短的主路径，文件名取自编码计划 8.2）：
  - 出园结算主流程（AC1、AC3、AC-103、AC-104）：`npm ci && npx playwright test e2e/checkout.spec.mjs`
  - 转待处置主流程（AC10–AC12、AC-107）：`npm ci && npx playwright test e2e/transfer.spec.mjs`
- 冒烟用例更新：输入 `implementation.smokeUpdates` 为空，没有需要确认的更新，也没有要去掉的用例。

## 汇总

- 共判定 45 项：意图 AC1–AC16（16 项）、规格新增 AC-101～AC-115（15 项）、观感检查点 LF-001～LF-014（14 项）。
- 达标 43 项；不达标 1 项：AC6（产品缺陷 · 数据与状态不一致：重复确认出园被拒后的页面仍显示旧状态徽标“代管”）；无法验证 1 项：AC-115（测试缺口：代码部分需读代码，日志部分已查无泄露）。
- 计费、状态、加价、保底、续寄、转待处置条件与权限、登录锁定与会话、列表条件校验都按预先算好的数值逐项比对一致。
- 测试数据已用 `DELETE /api/test/nurseries/{code}` 清理（9 个测试苗圃，共 71 张单）；一次性账号 `test-verify-lock-*`、`test-verify-idle-*` 按编码计划 7.4 留在测试库。
