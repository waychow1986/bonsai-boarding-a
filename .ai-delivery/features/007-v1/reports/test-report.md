# 测试报告：寄养交接凭条（苗圃前台）· 第 9 步独立核验（第 2 轮重验）

## 第 2 轮重验（本轮）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 web，候选提交 bf3d0fbee639…，镜像 sha256:6077e948…）。
- 范围：`recheck` 第 2 轮，`basis: failed`，`items` 只有 LF-002，本轮只重验 LF-002。其余条目沿用第 1 轮结论（下文第 1 轮各节原样保留，不是本轮重做的）。
- 依据：规格 LF-002（原型 `order.js`“凭条生成记录”；人的决定 GR-b6a84889395242f3b488eed04a002ca9:1 R6、R7、R8）；本步骤规则：常用视口（手机竖屏 390）下不能横向滚动，内容不能被截在视口外。自定事项第 9 条（“操作人”一列在窄屏下可换行，“生成时刻”不拆行，不出现横向滚动）。

### 进度（第 2 轮）

- 已验：LF-002（达标）。
- 剩余：无。
- 下一步：无；本轮测试数据已清理（`evidence/r2-LF002-steps.md` 第 4 步）。

### LF-002 详情页“凭条生成记录”一块（第 2 轮重验）

- 预期：块独立，位于“盆栽”下方；表格两列“生成时刻”“操作人”，最近的一行在最上；表下一行小字“只保留最近 3 次生成记录，更早的不再显示。”；没有记录时只有“还没有生成过凭条。”。手机竖屏 390 宽下，有生成记录的详情页不出现横向滚动，卡片与内容不伸出视口。生成 4 次（14:32、15:05、16:18、16:40）后，显示顺序应为 16:40、16:18、15:05，14:32 那条不再显示。
- 实际：
  - 390 宽，4 种账号（同苗圃前台、别的苗圃前台、财务、没有所属苗圃的主管）× 4 张单（3 条记录、1 条记录、没有记录、已结束且有 1 条记录），共 16 个页面：`scrollWidth` 都是 390，与视口宽相同；没有元素伸出视口；`scrollTo(1000,0)` 后 `scrollX` 仍为 0。记录块左 12、右 378 像素，表格宽 336 像素；所用操作人“核验长名字前台账号用于窄屏（test-e2e-v007-r2long）”比第 1 轮那条更长，在“操作人”格内换成 3 行，“生成时刻”格每行一行。块在“盆栽（2 盆）”下方。
  - 内容：表头“生成时刻”“操作人”；0001 依次显示 16:40、16:18、15:05，14:32 那条不再显示；表下小字相符；0003 只显示“还没有生成过凭条。”；已结束的 0004 照常显示以前那条，下面多一行“这张单已结束，不能再生成凭条；以前的生成记录照常显示。”（这一行在自定事项里）。财务、别的苗圃账号、没有所属苗圃的账号看到的内容相同，块内没有按钮或链接。
  - 1440 宽：16 个页面 `scrollWidth` 都是 1440；记录块在右栏“盆栽”下方，表格宽 516 像素，每格一行，内容与上一条相同。
- 结论：**达标**（第 1 轮看到的 390 宽横向滚动这次没有出现）。
- 证据：`evidence/r2-LF002-steps.md`、`evidence/r2-LF002-log.txt`、`evidence/r2-LF002-390-test-e2e-v007-r2long-JY27TVRQ0001-full.png`、`evidence/r2-LF002-390-test-e2e-v007-r2long-JY27TVRQ0001-block.png`、`evidence/r2-LF002-390-test-e2e-v007-r2long-JY27TVRQ0003-block.png`、`evidence/r2-LF002-390-test-e2e-v007-r2long-JY27TVRQ0004-block.png`、`evidence/r2-LF002-1440-test-e2e-v007-r2long-JY27TVRQ0001-full.png`

### 第 2 轮：未申报的自定事项与观察

- 未申报的自定事项：无。本轮看到的“操作人”在窄屏下换行、已结束单的说明行、右栏排法都在 `implementation.selfDecided` 中。
- 观察：本轮只看了 LF-002 涉及的详情页；第 1 轮观察 3 中长单号（24 位，少见输入）下的伸出视口不在本轮范围，没有重看。

### 第 2 轮：冒烟

- 输入 `smokeUpdates` 为空，没有要确认的更新或要去掉的用例；候选沿用第 1 轮的挑选（见文末“冒烟的挑选与确认”）。

---

# 第 1 轮报告（原样保留）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 web，候选提交 cffa5de1e6b6…，镜像 sha256:3250364c…），Chromium（Playwright）桌面 1440×900、手机竖屏 390×844。
- 范围：`verificationScope: full`，`recheck` 第 1 轮、未指定条目，全部条目都验。
- 依据：意图第 2 版 AC1～AC16；规格 `spec.md` 第 7 节细化与新增 AC-101～AC-117；观感检查点 LF-001～LF-009；批准原型 `prototype/`（a9bae94）与人的决定 GR-b6a84889395242f3b488eed04a002ca9:1（R1～R14）。接口契约与可测性约定取自 `plan.md` 第 5、7 节与系统现状。
- 造数：只经造数入口 `POST /api/test/orders`、`POST /api/test/accounts` 与正式接口（出园、作废、记通知、转待处置、转苗圃），测试时钟 `X-Test-Now`。测试苗圃 `TVQS`（核验账号所属苗圃）、`TVLS`（别的苗圃）、`TV7LONGNURSERY01`（16 位代码，长单号）。测试身份：`test-verify-qiantai`（前台，TVQS）、`test-verify-qiantai-wu`（前台，无所属苗圃）、`test-verify-zhuguan`（主管，TVQS）、`test-verify-zhuguan-wu`（主管，无）、`test-verify-caiwu`（财务），另经造数入口建的一次性 `test-e2e-v007-*` 账号。口令只从环境变量读入，未写进任何证据。
- 驱动脚本放在仓库外（`/tmp/verify`），用完即弃；每一步的操作与看到的结果写在 `evidence/` 的 `*-log.txt` / `*.json` 中，截图与打印 PDF 均已打开查看。

## 进度

- 已验：AC1～AC16、AC-101～AC-117、LF-001～LF-009 全部（42 条）。
- 剩余：无。
- 下一步：无；测试数据已清理（`README-steps.md` 第 4 条）。

## 要判定的条目

意图验收标准 AC1～AC16（规格有细化的按原句 + 细化判）；规格新增 AC-101～AC-117；观感检查点 LF-001～LF-009。操作步骤总览见 `evidence/README-steps.md`。

## 汇总

| 结论 | 条目 |
| --- | --- |
| 达标（34） | AC1～AC12、AC14～AC16、AC-101、AC-102、AC-104～AC-108、AC-112、AC-113、AC-115、AC-117、LF-001、LF-003～LF-009 |
| 不达标（1） | LF-002（产品缺陷 · 界面：手机 390 宽下，有生成记录的详情页出现横向滚动） |
| 无法验证 · 测试缺口（7） | AC13、AC-103、AC-109、AC-110、AC-111、AC-114、AC-116（各条中能在测试环境上看到的部分都已亲手验过且相符，只剩运维脚本、数据库或代码才能证明的部分，见各条） |

## 逐条结果

### AC1 前台生成、出现凭条、能调出打印（原句 + 细化）

- 预期：已登记 TVQS 的前台打开本苗圃在养／待取／代管／待处置单，按钮行最后是可用的“生成凭条”；点击后同一标签页到 `/orders/{id}/receipt`，不自动弹出打印；点“打印”调出打印；打印预览只有凭条。
- 实际：在养 JY27TVQS0002 按钮行为“登记出园、办理续寄、转苗圃、作废、生成凭条”（最后）；点击后同一标签页到 `/orders/JY27TVQS0002/receipt`，新开页 0，`window.print` 调用 0；点“打印”后调用 1。待取 0005、代管 0006、待处置 0008 同样生成成功。打印 PDF 与打印媒体截图只有凭条，没有顶栏、按钮与说明。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`、`evidence/AC1-01-detail-before.png`、`evidence/AC1-02-receipt-page.png`、`evidence/AC1-AC11-states-log.txt`、`evidence/AC1-daiqu-receipt.png`、`evidence/AC1-daiguan-receipt.png`、`evidence/AC1-daichuzhi-receipt.png`、`evidence/AC8-print-media-screen.png`、`evidence/AC8-receipt-page-print-render-1.png`

### AC2 下载文件名与内容一致（原句 + 细化）

- 预期：凭条页“下载留底（JY27TVQS0002_hx.html）”下载得到 `JY27TVQS0002_hx.html`；文件标题“〔寄养〕盆栽交接凭条 · JY27TVQS0002”；浏览器打开后只有凭条、内容与凭条页相同；下载后记录条数不变（仍 1）。
- 实际：文件名 `JY27TVQS0002_hx.html`，页面提示“已下载 JY27TVQS0002_hx.html。”；在未登录、拦截全部网络请求的新上下文中打开，标题相符，`.rc` 文字与凭条页逐字相同，没有按钮、脚本、链接、图片；下载后详情记录仍 1 条（再经接口下载一次也仍 1 条）。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`（step4、step6、step7）、`evidence/JY27TVQS0002_hx.html`、`evidence/AC2-01-after-download.png`、`evidence/AC2-02-download-file-opened.png`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（G 段）

### AC3 已结束、已作废不能生成（原句 + 细化）

- 预期：已作废单详情页“生成凭条”禁用、原因“生成凭条：这张单已作废，不能生成凭条。”；已结束为“生成凭条：这张单已结束（2027年6月20日出园结算），不能生成凭条。”；直接打开凭条页显示“不能生成凭条”、同一句（无前缀）、“返回寄养单详情”，无寄养信息；三个接口都拿不到凭条与文件；以前生成过的单子也如此，记录条数不变（各 1）。
- 实际：两张单都先生成过 1 次再作废／出园；前台（C4、C5）与主管（C11）看到的按钮、原因、凭条页与预期逐字相同；`GET …/receipt`、`GET …/receipt/file`、`POST …/receipts` 均为 409 `receipt_not_allowed`，不含凭条；记录 1 → 1。
- 结论：**达标**。
- 证据：`evidence/deny-matrix.json`（C4、C5、C11）、`evidence/deny-C4-front-voided-detail.png`、`evidence/deny-C4-front-voided-receipt-page.png`、`evidence/deny-C5-front-closed-detail.png`、`evidence/deny-C5-front-closed-receipt-page.png`、`evidence/deny-C11-supervisor-closed-receipt-page.png`

### AC4 留存联：单号、盆数、每盆盆径与详情一致（原句 + 细化）

- 预期：JY27TVQS0002 详情为 2 盆（40、25 厘米）→ 凭条“寄养单号 JY27TVQS0002”“2 盆”“第 1 盆 40 厘米”“第 2 盆 25 厘米”，两列排、不标大盆；13 盆单 JY27TVQS0007 全部 13 盆按序列出；留存联不印苗圃、操作人、客户。
- 实际：与预期一致；13 盆两列排 7 行，盆序与盆径和造数相同（40、25、35、30、50、20、45、33、60、28、36、22、41），无“大盆”字样；凭条 HTML 中没有苗圃代码取值、操作人、客户姓名与电话。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-paper.png`、`evidence/AC4-receipt-rc.html.txt`、`evidence/AC1-01-detail-before.png`、`evidence/AC11-supervisor-13pots-receipt.png`、`evidence/AC1-AC11-states-log.txt`

### AC5 交接联只印后四位与约定取回日（原句 + 细化）

- 预期：交接联只有“单号后四位 0002”与“约定取回日 2027年7月20日”（详情 2027-07-20）。
- 实际：交接联为“交接联 · 客户保留／单号后四位 0002／约定取回日 2027年7月20日”，无其他寄养信息；待取单约定取回日 2027-06-15 印“2027年6月15日”。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-paper.png`、`evidence/AC1-AC2-flow-log.txt`、`evidence/AC1-AC11-states-log.txt`

### AC6 标题、PZ 编号、交接时点、撕线、页脚（原句 + 细化）

- 预期：标题“盆栽交接凭条”；留存联顶部右侧“PZ-JY27TVQS0002”；标题下“交接时点 2027年6月20日 14:32”（点击时 X-Test-Now 14:32:10 +08:00）；“沿此撕开”虚线；页脚“凭此联取回盆栽，遗失请到前台补打”。
- 实际：全部相符（截图与 PDF 渲染可见虚线中间“沿此撕开”、页脚上方实线）。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-paper.png`、`evidence/AC8-receipt-page-print-render-1.png`、`evidence/AC1-AC2-flow-log.txt`

### AC7 没有金额

- 预期：凭条页、打印、下载文件都没有金额（单价 6.35 等不出现、没有“元”）。
- 实际：凭条文字与下载文件正文都没有“元”“¥”与单价数字。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-rc.html.txt`、`evidence/AC-115-file-response-body.html.txt`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（G 段）

### AC8 打印预览 76 毫米纸宽、5 毫米页边距

- 预期：打印出的页面宽 76 毫米（约 215.4 pt），内容左边距 5 毫米，内容宽 66 毫米。
- 实际：凭条页与下载文件打印 PDF 均 1 页，页面 215.04 × 236.88 pt（75.86 × 83.57 毫米）；300 dpi 渲染测得墨迹左边 5.00 毫米、右边 4.91 毫米、墨迹宽 65.96 毫米、上边 5.59 毫米（首行文字上沿）。13 盆（110.4 毫米长）、长单号 13 盆（119.6 毫米长）同样 1 页、左边 5.00、宽 65.96。
- 结论：**达标**（页面宽比 76 毫米少 0.14 毫米，为 Chromium 生成 PDF 时的取整，见观察 1）。
- 证据：`evidence/AC8-receipt-page-print.pdf`、`evidence/AC8-download-file-print.pdf`、`evidence/AC8-receipt-page-print-render-1.png`、`evidence/AC11-supervisor-13pots-print.pdf`、`evidence/LF005-long-id-13pots-print.pdf`

### AC9 补打：交接时点为再次点击的时刻，其余相同（原句 + 细化）

- 预期：JY27TVQS0001 已在 14:32 生成 1 次；14:40:05、15:05:59、16:18:30 各点一次 → 凭条交接时点依次 14:40、15:05、16:18，其余内容相同；每次记录多一条（超过 3 条只留 3 条）；17:00 刷新与重新打开凭条页仍为 16:18，记录不增加。
- 实际：完全相符；17:00 刷新与重新打开凭条页交接时点仍 16:18，提示“这是这张单最近一次生成的凭条（交接时点 2027年6月20日 16:18）…”；详情记录为 16:18、15:05、14:40 三条。
- 结论：**达标**。
- 证据：`evidence/AC9-AC16-regenerate-log.txt`、`evidence/AC9-gen2.png`、`evidence/AC9-gen3.png`、`evidence/AC9-gen4.png`、`evidence/AC-101-reopen-after-4.png`

### AC10 新增页面标题以“〔寄养〕”开头（原句 + 细化）

- 预期：凭条页标签页标题“〔寄养〕盆栽交接凭条 · {单号}”；不能生成、没生成过、生成失败、停用单号时也以“〔寄养〕”开头；下载文件标题同。
- 实际：正常凭条页“〔寄养〕盆栽交接凭条 · JY27TVQS0002”；不能生成（11 种）、没生成过、生成失败、停用单号 JY27TVLS0003 的标题都是“〔寄养〕盆栽交接凭条 · {单号}”；下载文件 `<title>` 相同。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`、`evidence/deny-matrix.json`、`evidence/AC-102-103-107-108-115-AC16-log.txt`、`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`、`evidence/JY27TVQS0002_hx.html`

### AC11 主管生成、打印、下载

- 预期：主管 test-verify-zhuguan（TVQS）为本苗圃 13 盆单 JY27TVQS0007 生成、打印、下载，文件名 `JY27TVQS0007_hx.html`，记录操作人“核验主管（test-verify-zhuguan）”。
- 实际：相符；“打印”调用 1 次，下载提示“已下载 JY27TVQS0007_hx.html。”，凭条内无溢出元素，打印 PDF 1 页。
- 结论：**达标**。
- 证据：`evidence/AC1-AC11-states-log.txt`、`evidence/AC11-supervisor-13pots-detail.png`、`evidence/AC11-supervisor-13pots-receipt.png`、`evidence/AC11-supervisor-13pots-JY27TVQS0007_hx.html`、`evidence/AC11-supervisor-13pots-print-render-1.png`

### AC12 别的苗圃不能生成（原句 + 细化）

- 预期：TVQS 的前台、主管打开 TVLS 的在养单 JY27TVLS0001：按钮禁用，原因“生成凭条：这张单在苗圃 TVLS，你的账号所属苗圃是 TVQS，只能为本苗圃的寄养单生成凭条。”；凭条页“不能生成凭条”+同一句；三个接口拿不到凭条；不留记录（0）。
- 实际：前台（C6）、主管（C7）均相符；接口 403 `receipt_not_allowed`/`other_nursery`；记录 0 → 0。
- 结论：**达标**。
- 证据：`evidence/deny-matrix.json`（C6、C7）、`evidence/deny-C6-front-other-nursery-detail.png`、`evidence/deny-C6-front-other-nursery-receipt-page.png`、`evidence/deny-C7-supervisor-other-nursery-detail.png`

### AC13 没有所属苗圃不能生成；运维登记后能生成（原句 + 细化）

- 预期：未登记的前台、主管打开任何单：按钮禁用，原因“生成凭条：你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。”；登记所属苗圃后能为该苗圃生成。
- 实际：test-verify-qiantai-wu、test-verify-zhuguan-wu（C2、C3、C9）原因逐字相符，接口 403 `no_nursery`，记录不变。一次性前台 test-e2e-v007-reg 先无所属苗圃（禁用、同一原因），经造数入口登记 TVQS 后刷新详情页，按钮可用，生成凭条 JY27TVQS0013 成功。
- 结论：**无法验证 · 测试缺口**。原句中“运维用账号脚本登记”一环：核验会话不能执行容器内的 `scripts/accounts.mjs`，只能用造数入口模拟登记（计划 7.3、8.3 已列为测试缺口，由 I-12、U-8 证明）；其余部分（不能生成与原因、登记后能生成）都已亲手验过且相符。
- 证据：`evidence/deny-matrix.json`（C2、C3、C9）、`evidence/deny-C2-front-no-nursery-detail.png`、`evidence/deny-C3-supervisor-no-nursery-receipt-page.png`、`evidence/AC13-before-registration.png`、`evidence/AC13-after-registration-generated.png`、`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`

### AC14 财务不能生成（原句 + 细化）

- 预期：财务详情页说明整句“财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条。”，按钮禁用；凭条页“不能生成凭条”+“财务账号只能查看，不能生成凭条。”；接口拿不到凭条。
- 实际：C1（在养单）、C10（作废单，财务优先于已作废）逐字相符；读接口 403 `receipt_not_allowed`/`finance`，生成接口 403 `forbidden`/`finance_read_only`；记录不变。
- 结论：**达标**。
- 证据：`evidence/deny-matrix.json`（C1、C10）、`evidence/deny-C1-finance-own-boarding-detail.png`、`evidence/deny-C1-finance-own-boarding-receipt-page.png`、`evidence/deny-C10-finance-voided-receipt-page.png`

### AC15 没有条码

- 预期：凭条页与下载文件中没有条码（无 svg、canvas、img，无条码图形）。
- 实际：凭条内 svg/canvas/img 0 个；下载文件中 button/script/a/img/svg/canvas 0 个；截图与 PDF 渲染中无条码。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`、`evidence/AC4-receipt-paper.png`、`evidence/AC2-02-download-file-opened.png`

### AC16 生成记录：时刻与操作人、只显示最近 3 次、没有时不显示（原句 + 细化）

- 预期：记录块在盆栽下方，最近的在前，“2027年6月20日 16:18 | 核验前台（test-verify-qiantai）”式写法，下方“只保留最近 3 次生成记录，更早的不再显示。”；第 4 次后 14:32 那条不再显示；没生成过只写“还没有生成过凭条。”；已结束、已作废照常显示；财务、未登记账号能看、只读。
- 实际：均相符；4 次后显示 16:18、15:05、14:40；接口 `records` 同样 3 条；作废单 0004、结束单 0003 显示以前那 1 条；财务、test-verify-qiantai-wu、test-verify-zhuguan-wu 看到同样 3 行，块内无按钮或链接。
- 结论：**达标**（手机宽下的布局问题记在 LF-002）。
- 证据：`evidence/AC9-AC16-regenerate-log.txt`、`evidence/AC16-records-after-4.png`、`evidence/AC16-detail-after-4.png`、`evidence/AC16-no-records-block.png`、`evidence/AC16-records-seen-by-test-verify-caiwu.png`、`evidence/AC16-records-seen-by-test-verify-qiantai-wu.png`、`evidence/deny-C4-front-voided-detail.png`、`evidence/AC-102-103-107-108-115-AC16-log.txt`

### AC-101 刷新或重新打开不算再次生成

- 预期：刷新、从地址重新打开凭条页，交接时点不变，记录条数不变。
- 实际：JY27TVQS0002 刷新后凭条逐字相同、提示为“这是这张单最近一次生成的凭条（交接时点 2027年6月20日 14:32）…”，记录仍 1；JY27TVQS0001 在 17:00 刷新与重新打开仍为 16:18，记录仍 3。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`（step5、step6）、`evidence/AC-101-reload.png`、`evidence/AC-101-reopen-after-4.png`、`evidence/AC9-AC16-regenerate-log.txt`

### AC-102 能生成但从没生成过

- 预期：打开 JY27TVQS0009 的凭条页：“这张单还没有生成过凭条”，无凭条、无“打印”“下载”；接口 404 `receipt_not_generated`。
- 实际：相符；下载接口同样 404 且带 `X-Receipt-Ver: 1`；记录 0。
- 结论：**达标**。
- 证据：`evidence/AC-102-never-generated.png`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（A 段）

### AC-103 保存生成记录失败

- 预期：提示“凭条没有生成。保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。”，有“重试”“返回寄养单详情”，没有凭条，记录不增加；重试成功后出凭条并记一条。
- 实际：在浏览器端拦截第一次 `POST …/receipts` 并返回 500（请求未到服务）：页面为上述提示（`role="alert"`）、“重试”（主按钮）与“返回寄养单详情”，无凭条，记录 0；点“重试”后出现凭条，提示“已生成凭条，交接时点 2027年6月20日 16:00…”，记录 1。
- 结论：**无法验证 · 测试缺口**。页面部分已验证且相符；“服务端真的保存失败时整体回滚、不出凭条、不留记录”无法在测试环境让数据库出错，只能由开发者集成测试 I-8 证明（计划 8.3）。
- 证据：`evidence/AC-103-failure.png`、`evidence/AC-103-after-retry.png`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（B 段）

### AC-104 多个原因只写第一个

- 预期：财务+已作废 → 财务句；没有所属苗圃+已作废+别的苗圃 → 没有所属苗圃句；已作废+别的苗圃 → 已作废句；详情页与凭条页一致。
- 实际：C10、C9、C8 分别相符，接口 `reason` 同样为 `finance`、`no_nursery`、`voided`。
- 结论：**达标**。
- 证据：`evidence/deny-matrix.json`（C8、C9、C10）、`evidence/deny-C8-front-voided+other-detail.png`、`evidence/deny-C9-front-no-nursery+voided+other-receipt-page.png`、`evidence/deny-C10-finance-voided-detail.png`

### AC-105 凭条上没有客户、苗圃、操作人

- 预期：凭条页、打印、下载文件中没有“王小明”“13812345678”、苗圃代码 TVQS（作为取值）、操作人。
- 实际：凭条文字只有单号中含 TVQS（单号本身），没有苗圃一项；下载文件正文不含客户姓名、电话、操作人姓名或账号。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-rc.html.txt`、`evidence/AC-115-file-response-body.html.txt`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（G 段）

### AC-106 转苗圃改号

- 预期：TVLS 前台在 12:34 为 JY27TVLS0003 生成一次，转到 TVQS 后新单号 JY27TVQS0014：重新打开凭条页印新单号、后四位 0014、PZ-JY27TVQS0014，交接时点 12:34；再生成仍是新单号；详情记录包括改号前那条；原单号凭条地址显示“单号已停用”与“查看 JY27TVQS0014”，不显示凭条。
- 实际：全部相符；记录为“13:30 核验前台”“12:34 核验ls”；原单号页面“单号 JY27TVLS0003 已于 6 月 20 日转苗圃改为 JY27TVQS0014。”与链接“查看 JY27TVQS0014”；接口原单号读 404 带 `currentId`，生成 409 `number_retired`。
- 结论：**达标**。
- 证据：`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`、`evidence/AC-106-reopen-new-id.png`、`evidence/AC-106-detail-records.png`、`evidence/AC-106-old-id-receipt.png`

### AC-107 未登录

- 预期：打开凭条页跳登录页；三个接口 401，拿不到凭条。
- 实际：跳到 `/login?reason=required&next=%2Forders%2FJY27TVQS0002%2Freceipt`；三个接口 401 `unauthenticated`“请先登录。登录后才能查看寄养单。”。
- 结论：**达标**。
- 证据：`evidence/AC-107-unauth-redirect.png`、`evidence/AC-102-103-107-108-115-AC16-log.txt`（C 段）

### AC-108 带查询参数返回 400

- 预期：三个接口带 `?x=…`、`?a=1&a=2`、`?a=`、`?download=1` 都 400，指明参数名与原因，不回显原值，不返回凭条，不留记录。
- 实际：12 次请求均 400 `invalid_query`，`params` 为 `{name, reason: "unknown"}`，消息不含原值 SECRETVAL，无凭条；记录 1 → 1。
- 结论：**达标**（这些接口不接受任何参数，重复与空值都先按未识别参数名拒绝，见观察 4）。
- 证据：`evidence/AC-102-103-107-108-115-AC16-log.txt`（D 段）

### AC-109 运维脚本给前台登记所属苗圃的输出

- 结论：**无法验证 · 测试缺口**。核验只能通过浏览器与公开接口操作，执行不了服务容器内的 `scripts/accounts.mjs`，看不到它的输出与退出码（计划 8.3，由 I-12、U-8 证明）。经造数入口登记前台所属苗圃的效果已在 AC13 中看到。
- 证据：`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`

### AC-110 财务带 --nursery 的提示与退出码

- 结论：**无法验证 · 测试缺口**。理由同 AC-109（脚本输出与退出码只能由 I-12 证明）。
- 证据：`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`

### AC-111 改角色时所属苗圃的处理

- 实际（经造数入口改角色，不带所属苗圃键）：前台（TVQS）→ 主管：`nursery` 仍 TVQS、能生成；→ 前台：仍 TVQS、能生成；→ 财务：`deniedReason: finance`、所属苗圃 null；→ 前台：`no_nursery`。与预期的保留与清除行为一致。
- 结论：**无法验证 · 测试缺口**。脚本的输出文字（“，所属苗圃 {代码}”“没有登记所属苗圃”）只能由 I-12 证明；数据上的保留与清除已看到且相符。
- 证据：`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`

### AC-112 前台登记所属苗圃后现有权限不变

- 预期：登记 TVQS 的前台与未登记前台：对账单页“不能查看对账单”、接口 403 `role`；查看别的苗圃列表与详情、按钮可用与否、记通知都相同。
- 实际：两者对账单页与接口相同；JY27TVLS0001 详情按钮“登记出园(可用)、办理续寄(可用)、转苗圃(可用)、作废(禁用)、生成凭条(禁用)”相同，其他原因句相同；列表 TVLS 计数相同；记通知都 201。
- 结论：**达标**。
- 证据：`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`、`evidence/AC-112-statements-test-verify-qiantai.png`、`evidence/AC-112-other-nursery-detail-test-verify-qiantai.png`、`evidence/AC-112-other-nursery-detail-test-verify-qiantai-wu.png`

### AC-113 生成凭条不改单子

- 预期：生成前后详情 `order`（状态、日期、盆栽、客户、通知、暂停、结算概要等全部字段）与 `permissions` 相同，列表计数相同。
- 实际：JY27TVQS0012 生成前后 `order`、`permissions` 逐字相同；TVQS 列表计数前后均 `{all:12, boarding:7, awaiting_pickup:1, custody:1, pending_disposal:1, closed:1, voided:1}`；只有记录 0 → 1。
- 结论：**达标**。
- 证据：`evidence/AC-113-detail-before.json`、`evidence/AC-113-detail-after.json`、`evidence/AC-106-AC-111-AC-112-AC-113-AC13-log.txt`

### AC-114 第 4 次后最早一条已不再保存

- 实际：页面与详情接口都只有 3 条（AC16）。
- 结论：**无法验证 · 测试缺口**。公开接口只返回最近 3 条，是否已从库中删除只能由 I-2 直接查库证明（计划 8.3）。
- 证据：`evidence/AC9-AC16-regenerate-log.txt`

### AC-115 凭条文件接口带 X-Receipt-Ver: 1

- 实际：下载接口 200 响应头 `X-Receipt-Ver: 1`、`Content-Disposition: attachment; filename="JY27TVQS0002_hx.html"…`；拒绝（403、409）与没生成过（404）的响应也带该头。
- 结论：**达标**（经公开接口直接看到响应头）。
- 证据：`evidence/AC-102-103-107-108-115-AC16-log.txt`（A、G 段）、`evidence/deny-matrix.json`

### AC-116 字体栈与日期库

- 实际：凭条页与下载文件中 `.rc` 的计算字体为 `"Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif`；日期写作“2027年6月20日 14:32”“2027年7月20日”。
- 结论：**无法验证 · 测试缺口**。字体栈部分已验证且相符；“没有为此新增日期库”要读 `package.json` 与代码（计划 8.3）。
- 证据：`evidence/AC1-AC2-flow-log.txt`（step2、step7）

### AC-117 下载文件脱离系统打开与打印

- 实际：新上下文不登录、拦截全部 http(s) 请求，打开下载文件显示完整凭条，未发出任何网络请求；打印 PDF 76 毫米宽、左边 5 毫米、1 页（同 AC8）。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-flow-log.txt`（step7）、`evidence/AC2-02-download-file-opened.png`、`evidence/AC8-download-file-print.pdf`

### LF-001 详情页“生成凭条”按钮

- 实际：桌面与 390 宽下“生成凭条”都在按钮行最后；不能生成时为禁用样式，原因在按钮行下方列表中、以“生成凭条：”开头（财务为整句末尾）。
- 结论：**达标**（原型为主按钮样式、实现为普通按钮，属样式差异，见观察 2）。
- 证据：`evidence/AC1-01-detail-before.png`、`evidence/deny-C6-front-other-nursery-detail.png`、`evidence/mobile390-detail-denied-other.png`

### LF-002 详情页“凭条生成记录”一块

- 预期：独立一块，在“盆栽”下方；表格两列“生成时刻”“操作人”，最近在上；表下小字；没有记录只有一句。各页在手机竖屏 390 宽下内容不应伸出视口、不应出现横向滚动（本步骤规则：常用视口下横向滚动属影响使用的问题）。
- 实际：桌面 1440 下全部相符。**390 宽下，只要这张单有生成记录，详情页就出现横向滚动**：`scrollWidth` 408（视口 390），“寄养信息”“盆栽”“凭条生成记录”等卡片右边伸出视口 14～18 像素，卡片右边框与右侧内容被截在视口外；同一页面没有记录时（JY27TVQS0009）`scrollWidth` 390、不滚动。记录表格宽 362～366 像素（操作人如“核验前台（test-verify-qiantai）”“核验reg（test-e2e-v007-reg）”），本苗圃 4 张有记录的单都如此。
- 结论：**不达标** · 产品缺陷 · 界面。
- 证据：`evidence/mobile390-detail-records.png`、`evidence/mobile390-overflow-elements.txt`、`evidence/mobile390-records-table-widths.txt`、`evidence/mobile390-log.txt`、`evidence/AC16-records-after-4.png`

### LF-003 凭条页（可以打印时）

- 实际：上方操作区“打印”“下载留底（{单号}_hx.html）”“返回寄养单详情”，其下说明“打印与下载都不算再次生成…可脱离系统用浏览器打开并打印。”，下方 76 毫米宽凭条；390 宽下按钮纵排、无横向滚动。
- 结论：**达标**。
- 证据：`evidence/AC1-02-receipt-page.png`、`evidence/mobile390-receipt.png`

### LF-004 凭条版面

- 实际：自上而下依次为首行“留存联 · 苗圃留存”+右侧加粗 PZ 编号、居中标题、交接时点／寄养单号／盆数三行、每盆盆径两列、带“沿此撕开”的虚线、“交接联 · 客户保留”、单号后四位（全凭条最大字）与约定取回日、实线下页脚；凭条页、打印、下载文件一致。24 位长单号时 PZ 编号在首行下方右对齐另起一行（已列入自定事项）。
- 结论：**达标**。
- 证据：`evidence/AC4-receipt-paper.png`、`evidence/AC8-receipt-page-print-render-1.png`、`evidence/AC2-02-download-file-opened.png`、`evidence/LF005-long-id-13pots-print-render-1.png`

### LF-005 打印预览

- 实际：只有凭条；纸宽约 76 毫米、左边 5 毫米、内容宽 66 毫米；13 盆凭条纸长 110.4 毫米、长单号 13 盆 119.6 毫米，均 1 页不截断，凭条内无溢出元素。
- 结论：**达标**。
- 证据：`evidence/AC8-print-media-screen.png`、`evidence/AC11-supervisor-13pots-print-render-1.png`、`evidence/LF005-long-id-13pots-print-render-1.png`、`evidence/AC1-AC11-states-log.txt`

### LF-006 不能生成时的凭条页

- 实际：卡片标题“不能生成凭条”、原因一句、“没有生成凭条，也没有生成下载文件，没有留下生成记录。”、按钮“返回寄养单详情”，无凭条与寄养信息（面包屑只有单号）。
- 结论：**达标**。
- 证据：`evidence/deny-C5-front-closed-receipt-page.png`、`evidence/mobile390-receipt-denied.png`

### LF-007 从没生成过的凭条页

- 实际：卡片标题“这张单还没有生成过凭条”、“请在寄养单详情页点“生成凭条”。”、“返回寄养单详情”。
- 结论：**达标**。
- 证据：`evidence/AC-102-never-generated.png`、`evidence/mobile390-receipt-never.png`

### LF-008 保存生成记录失败的画面

- 实际：红色提示条，以加粗“凭条没有生成。”开头，接原因与“请重试。”；其下主按钮“重试”与“返回寄养单详情”；无凭条（画面由浏览器端拦截造出）。
- 结论：**达标**。
- 证据：`evidence/AC-103-failure.png`、`evidence/mobile390-receipt-failure.png`

### LF-009 下载文件用浏览器打开

- 实际：白底上只有一张凭条，版面同 LF-004，无按钮与说明。
- 结论：**达标**。
- 证据：`evidence/AC2-02-download-file-opened.png`

## 原型对照

- 详情页：原型的“生成凭条”位置、禁用与原因写法、“凭条生成记录”在盆栽下方，与实现相符。原型表格多一列“#／最近”、财务多一行“财务可以查看生成记录，不能生成。”，实现没有做，已在 `selfDecided` 写明理由（规格 LF-002 为两列、财务已有整句说明）。原型详情页其余卡片的排法属演示，规格 A-6 写明“详情页其他部分保持现状”，实现保持现有排法。
- 凭条页、不能生成、没生成过、生成失败、下载文件：内容、先后与原型 `receipt.js`、`app.js` 的 `receiptInner`、样例 `JY27QS0008_hx.html` 一致；原型的演示条、“待定 Rn”、页边距参考线勾选框没有做（规格 A-6）。
- 原型没有画窄屏样子，窄屏只按本步骤规则看影响使用的问题（见 LF-002）。

## 未申报的自定事项

无。看到的辅助显示（按钮“正在生成…”、面包屑、提示条、下载提示、作废／结束单记录块下的一行说明、长单号排法、详情页右栏排法）都在输入 `implementation.selfDecided` 中。

## 观察（不判达标与否）

1. Chromium 打印成 PDF 的页面宽为 215.04 pt（75.86 毫米），比 76 毫米少 0.14 毫米；内容左边距 5.00 毫米、宽 65.96 毫米。
2. 原型中“生成凭条”为主按钮（深绿）样式，实现为普通按钮样式；属样式差异。
3. 长单号（24 位，16 位苗圃代码，少见输入）时：390 宽凭条页的“下载留底（JY27TV7LONGNURSERY010001_hx.html）”按钮右边伸出视口约 20 像素（`scrollWidth` 410，按钮可点）；详情页“寄养信息”卡也因长单号伸出视口（`scrollWidth` 460）。证据：`evidence/mobile390-receipt-long-13pots.png`、`evidence/mobile390-overflow-elements.txt`。
4. 三个凭条接口不认任何参数名，`?a=1&a=2`、`?a=` 返回的 `reason` 都是 `unknown`（不是 `duplicated`、`empty`）；参数名与原因都已指明，符合 AC-108。
5. 服务日志（状态 ok）中凭条路由只记路由模板与状态码，264 行凭条相关日志中未出现测试客户姓名、电话或查询参数原值。证据：`evidence/service-logs-receipt-check.txt`。

## 冒烟的挑选与确认

- 挑选：本次端到端文件 `e2e/receipt.spec.mjs`（计划 7.5 估计约 60 秒，覆盖生成、打印、下载、补打与不能生成）作为候选，命令 `npm ci && npx playwright test e2e/receipt.spec.mjs`。没有读测试代码，不知道单条用例的标题，因此按文件挑选。
- 冒烟用例更新：输入 `smokeUpdates` 为空，无需确认；没有要去掉的用例。
