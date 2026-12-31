# 测试报告：交接凭条重打（008）· 第 1 轮独立核验

- 测试环境：`AIDH_SERVICE_WEB_URL`（候选提交 4e5a38e，服务 web，健康检查 200）；苗圃时区 Asia/Shanghai（`AIDH_CONFIG_NURSERY_TIME_ZONE`）。
- 范围：`recheck` 第 1 轮、`items` 与 `basis` 都为空、`verificationScope` 为 full，验全部条目。
- 依据：意图第 2 版 AC1～AC10；规格 `spec.md` 的细化与 AC-101～AC-109、观感检查点 LF-001～LF-010；已批准原型第 2 轮；人的决定 GR-381e8ddc…:1（批准原型）、GR-08a78963…:1（退回规格，标记文字为“第 N 次打印”）、DC-HT-DLV-20261231-EC1F262D281F-0001。接口与造数按 `plan.md` 第 5、7 节与系统现状“可测性约定”。
- 做法：仓库外的临时 Playwright 脚本驱动 Chromium（`zh-CN`、Asia/Shanghai），以测试身份登录（前台、主管、没有所属苗圃的前台与主管、财务，所属苗圃 TVQS）；造数只用 `POST /api/test/orders` 与测试时钟 `X-Test-Now`，其他状态经正式接口（生成、重打、出园、作废、转苗圃、记通知、转待处置）得到。截图都打开看过。
- 证据目录：`evidence/`（截图 `*.png`、接口与页面数据 `*.json`、操作步骤 `steps-*.md`）。

## 要判定的条目

意图验收标准 AC1～AC10（规格中有细化的，原句与细化都要满足）；规格新增验收标准 AC-101～AC-109；观感检查点 LF-001～LF-010。

| 编号 | 考什么 | 风险 |
| --- | --- | --- |
| AC1 | 前台、主管对在养／待取／代管／待处置且生成过凭条的本苗圃单子能重打，看到、打印、下载重打的凭条 | 高（核心流程） |
| AC2 | 交接时点沿用最近一次生成的时刻，两联印“第 N 次打印”，每次不同；并发也不同 | 高 |
| AC3 | 打印、下载任意多次不增加记录与次数 | 高 |
| AC4 | 已结束、已作废不能重打，原因两行；直接打开凭条页、下载拿不到 | 高（不该看到的信息） |
| AC5 | 没生成过不能重打并提示 | 中 |
| AC6 | 财务、没有所属苗圃、别的苗圃不能重打，原因同“生成凭条” | 高（权限） |
| AC7 | 记录表：重打记录在最上，时刻到分钟、操作人、类别；最多 3 条 | 高 |
| AC8 | 第 4 次重打标第 4 次，交接时点仍为那次生成时刻 | 高 |
| AC9 | “生成凭条”行为不变；补打提示指向“重打凭条” | 中 |
| AC10 | 重打不改寄养单其他数据 | 高 |
| AC-101～AC-109 | 见规格 | 高／中 |
| LF-001～LF-010 | 见规格第 9 节 | 界面 |

## 结果

操作步骤见 `evidence/steps.md`；下文“S1-…”等都是 `evidence/` 下的文件。

### AC1 前台、主管能重打并打印、下载 — 达标
- 预期：生成过凭条、本苗圃、在养／待取／代管／待处置的单子，详情页“重打凭条”可点；点后看到重打的凭条，“打印”调起打印，“下载留底”得到 `{单号}_hx.html`。
- 看到：在养 0002（前台、主管各重打过）、待取 0003、代管 0004、待处置 0005（主管）按钮都可点，点后同一标签页打开凭条页，凭条带“第 1 次打印”。“打印”调用浏览器打印 3 次；打印介质下只印凭条，PDF 1 页 75.9×101.6 毫米；下载 3 次文件名都是 `JY27TVQS0002_hx.html`，内容相同、无脚本，浏览器打开就是带标记的凭条，标题“〔寄养〕盆栽交接凭条 · JY27TVQS0002”。
- 证据：`S1-04-detail-can-reprint-1440.png`、`S1-05-receipt-reprint1-1440.png`、`S1-07-receipt-reprint1-print-media.png`、`S1-08-receipt-reprint1-print.pdf`、`S1-10-download-file-opened.png`、`S1-download-1-JY27TVQS0002_hx.html`、`S2-reprint-JY27TVQS0003-待取.png`、`S2-reprint-JY27TVQS0004-代管.png`、`S2-reprint-JY27TVQS0005-待处置.png`、`S1-result.json`、`S2-result.json`。

### AC2 交接时点不变、重打标记、每次不同（含细化）— 达标
- 预期（按规格算例）：06-20 14:32 生成，之后第 1 次重打两联印“第 1 次打印”、交接时点“2027年6月20日 14:32”，第 2～4 次依次为第 2～4 次、交接时点不变；不印重打时刻；生成的凭条不印；同时提交的两次 N 不同。
- 看到：第 1～4 次重打的凭条页、打印 PDF、下载文件都是上述内容；凭条里没有 06-21 09:05 等重打时刻；生成的凭条（S1-03、S1-17）没有标记。并发两轮各两次同时提交，得 N=1、2 和 3、4，都是 201，交接时点相同。
- 证据：`S1-06-receipt-reprint1-card.png`、`S1-14-receipt-reprint4-card.png`、`S1-17-receipt-regenerated-card.png`、`S1-download-reprint4-JY27TVQS0002_hx.html`、`S1-08-receipt-reprint1-print.pdf`、`S1-result.json`、`S2-result.json`（`concurrent`）。

### AC3 打印、下载不增加记录与次数 — 达标
- 预期：重打 1 次后打印、下载、刷新多次，记录仍 2 条、累计 1 次、凭条仍“第 1 次打印”。
- 看到：打印 3 次、下载 3 次、刷新 1 次后接口 reprintCount=1、记录 2 条；刷新后的凭条仍为“第 1 次打印”，提示为“这是这张单最近一次重打的凭条…”。
- 证据：`S1-result.json`（`printed`、`downloads`、`afterPrintCount`、`afterReload`）、`S1-09-receipt-reprint1-reopened-1440.png`、`S1-11-detail-after-reprint1-1440.png`。

### AC4 已结束／已续寄／已作废不能重打（含细化）— 达标
- 预期：按钮禁用；原因区“生成凭条：…”下面一行“重打凭条：…”（只把“生成”换成“重打”）；凭条页标题“不能生成或重打凭条”，没有寄养信息；读、下载接口拿不到凭条，不下载文件。
- 看到：已结束 0009、已续寄 0010 原因“这张单已结束（2027年7月5日出园结算），不能重打凭条。”，已作废 0012“这张单已作废，不能重打凭条。”，均在对应“生成凭条：”行之下；凭条页标题与原因“…不能生成或重打凭条。”、“没有生成或重打凭条，也没有生成下载文件，没有留下记录。”，页面 HTML 里没有单号以外的寄养信息；下载接口 409 JSON、没有 Content-Disposition；重打接口 409，次数与记录不变。以前的记录与“这张单已结束，不能再生成或重打凭条；以前的记录照常显示。”照常显示。
- 证据：`S3-closed-front-detail.png`、`S3-closed-front-receipt.png`、`S3-renewed-front-detail.png`、`S3-voided-front-detail.png`、`S3-voided-front-receipt.png`、`S3-voided-receipt-390.png`、`S3-result.json`。

### AC5 从没生成过不能重打（含细化）— 达标
- 预期：按钮禁用，原因区“重打凭条：这张单还没有生成过凭条。第一次给客户凭条请点“生成凭条”。”；直接开凭条页显示“这张单还没有生成过凭条”。
- 看到：与预期逐字相同；记录区只写“还没有生成过凭条。”。
- 证据：`S1-01-detail-not-generated-1440.png`、`S1-02-receipt-not-generated-1440.png`、`S1-result.json`（`notGen`、`notGenReceipt`）。

### AC6 财务、没有所属苗圃、别的苗圃不能重打（含细化）— 达标
- 预期：财务只有一句“…生成凭条、重打凭条。”；其他账号“重打凭条：…”原因与“生成凭条：…”相同；接口拒绝。
- 看到：财务说明逐字相同，按钮禁用，凭条页“财务账号只能查看，不能生成或重打凭条。”，重打接口 403 `finance_read_only`。没有所属苗圃的前台、主管两行原因“…不能生成凭条。请联系运维…”／“…不能重打凭条。请联系运维…”，接口 403 `no_nursery`。TVQS 前台看 TVLS 新单（没生成过）与转到 TVLS 的单，都写“这张单在苗圃 TVLS，你的账号所属苗圃是 TVQS，只能为本苗圃的寄养单重打凭条。”（别的苗圃先于“没生成过”），接口 403。用转苗圃停用的旧号重打得 409 `number_retired`（假设 S-2）。各单次数与记录不变。
- 证据：`S3-finance-detail.png`、`S3-finance-receipt.png`、`S3-front-no-nursery-detail.png`、`S3-sup-no-nursery-detail.png`、`S3-other-nursery-fresh-detail.png`、`S3-other-nursery-moved-detail.png`、`S3-other-nursery-moved-receipt.png`、`S3-result.json`。

### AC7 记录表（含细化）— 达标
- 预期：每次重打最上面多一条“重打 · 第 N 次打印”，时刻到分钟、操作人“姓名（账号）”；生成写“生成”；表头“时刻、类别、操作人”；最多 3 条；说明“只保留最近 3 条记录（生成和重打合计），更早的不再显示…”。
- 看到：重打 1 次后两行（“2027年6月21日 09:05 · 重打 · 第 1 次打印 · 核验前台（test-verify-qiantai）”在上，生成在下）；第 2 次显示主管“核验主管（test-verify-zhuguan）”；第 3 次后生成那条已不在表中，第 4 次后第 1 次也不在，始终 3 行；说明逐字。
- 证据：`S1-11-detail-after-reprint1-1440.png`、`S1-12-detail-after-reprint3-1440.png`、`S1-15-detail-after-reprint4-1440.png`、`S1-detail-api-after-reprint4.json`、`S1-result.json`。

### AC8 第 4 次重打（含细化）— 达标
- 预期：生成记录已不在表中时，第 4 次凭条两联“第 4 次打印”、交接时点 2027年6月20日 14:32；表最上面与“最近一次给出的凭条”都写“重打 · 第 4 次打印”。
- 看到：与预期一致，累计 4 次。
- 证据：`S1-13-receipt-reprint4-1440.png`、`S1-14-receipt-reprint4-card.png`、`S1-15-detail-after-reprint4-1440.png`、`S1-result.json`（`reprint4`、`detailAfter4`）。

### AC9 “生成凭条”不变、补打提示指向重打（含细化）— 达标
- 预期：重打过的单子点“生成凭条”得交接时点为点击时刻、没有标记的凭条，记“生成”；详情页提示写补一张请点“重打凭条”；凭条页提示不再出现“请回详情页再点“生成凭条””。
- 看到：06-25 15:45 生成的凭条交接时点“2027年6月25日 15:45”、无标记，成功提示与原有写法相同；详情页提示逐字为计划 6.3 的 `REPRINT_HINT`；凭条页再次打开的提示两种写法都指向“重打凭条”，没有旧句。
- 证据：`S1-16-receipt-regenerated-1440.png`、`S1-18-detail-after-regenerate-1440.png`、`S1-04-detail-can-reprint-1440.png`、`S1-09-receipt-reprint1-reopened-1440.png`、`S1-result.json`（`regen`、`regenReopen`）。

### AC10 重打不改寄养单其他数据 — 达标
- 看到：带客户、通知、暂停的待取单 0008 重打前后，详情接口 `order`、`permissions`、列表行、出园预览四项逐字节相同；页面前后相同（只有凭条记录区变化）。
- 证据：`S2-ac10-before.json`、`S2-ac10-after.json`、`S2-ac10-detail-before.png`、`S2-ac10-detail-after.png`、`S2-result.json`（`ac10.identical: true`）。

### AC-101 “最近一次给出的凭条”一行 — 达标
- 看到：生成后“生成的凭条，没有“第 N 次打印”标记，交接时点 2027年6月20日 14:32。这张单累计重打 0 次。”；每次重打变为“重打 · 第 N 次打印”且累计加 1；再生成后变回“生成的凭条…交接时点 2027年6月25日 15:45。这张单累计重打 4 次。”；从没生成过不显示。
- 证据：`S1-04-detail-can-reprint-1440.png`、`S1-11-detail-after-reprint1-1440.png`、`S1-18-detail-after-regenerate-1440.png`、`S1-01-detail-not-generated-1440.png`、`S1-result.json`。

### AC-102 点了不确认 — 达标
- 看到：全程 dialog 事件 0 次，点后直接到凭条页。证据：`S1-result.json`（`dialogs: 0`）、`S1-05-receipt-reprint1-1440.png`。

### AC-103 保存出错 — 达标（页面部分）；真实回滚见说明
- 看到：浏览器端让重打请求得到 500 后，凭条页只有红色提示“凭条没有重打。保存重打记录时出错，这次没有记下，重打次数不变，也没有凭条可打印或下载。请重试。”、“重试”“返回寄养单详情”，没有凭条、“打印”“下载留底”；详情页仍为累计 2 次、3 条记录；点“重试”后凭条为“第 3 次打印”（出错前 2 + 1）。
- 说明：按计划 7.5 第 6 条，出错是在浏览器端模拟的（服务没有收到请求）；服务端真实保存失败时的回滚公开入口造不出来，属于计划 8.4 列出的开发者测试范围，这里不另判。
- 证据：`S4-save-error-1440.png`、`S4-save-error-390.png`、`S4-save-error-detail-unchanged.png`、`S4-save-error-retry-success.png`、`S4-result.json`。

### AC-104 重打后又生成再重打 — 达标
- 看到：再生成的凭条无标记、交接时点 06-25 15:45；之后重打为“第 5 次打印”，交接时点 06-25 15:45。证据：`S1-17-receipt-regenerated-card.png`、`S1-19-receipt-reprint5-1440.png`、`S1-detail-api-after-reprint5.json`。

### AC-105 标记位置 — 达标
- 看到：留存联“第 N 次打印”紧接标题“盆栽交接凭条”之下；交接联依次为“交接联 · 客户保留”、“第 N 次打印”、单号后四位、约定取回日（页面、PDF、下载文件同）。证据：`S1-06-receipt-reprint1-card.png`、`S1-08-receipt-reprint1-print.pdf`、`S1-reprint1-receipt-html.html`。

### AC-106 页面打开后单子变化再点重打 — 达标
- 看到：出园、作废后在原页面点“重打凭条”，接口 409，凭条页为“不能生成或重打凭条”与对应原因；转苗圃不换号的旧单号单（TVQS-LEGACY-01）显示“这张单在苗圃 TVLS…生成或重打凭条。”；系统给号的单转苗圃后原号停用，按假设 S-2 显示“单号已停用”与当前单号。各单记录与次数不变。
- 证据：`S4-stale-checkout.png`、`S4-stale-void.png`、`S4-stale-move-legacy.png`、`S4-stale-move.png`、`S4-result.json`、`S5-result.json`。
- 依赖假设：S-2（停用单号的处理）。

### AC-107 查询参数 — 达标
- 看到：5 种带参数的请求都 400 `invalid_query`，`params` 给出参数名与原因，消息与错误体不含参数值；前后次数 0、记录 1 条不变。证据：`S2-result.json`（`query`）。

### AC-108 凭条与下载文件不带客户等信息 — 达标
- 看到：带客户资料的 0008 的读凭条接口只有编号、单号、后四位、交接时点、取回日、盆径、文件名、reprintNo；下载文件中没有客户姓名、电话、苗圃、操作人、金额、条码（无 svg/img/canvas）。证据：`S2-ac10-receipt-file.html`、`S2-result.json`（`receiptApi`、`file`）。

### AC-109 详情页其他内容不变 — 达标
- 同 AC10；交接时点仍为最近一次生成时刻（S1 第 1～4 次）。证据：`S2-ac10-before.json`、`S2-ac10-after.json`、`S1-result.json`。

### 观感检查点
- LF-001 达标：“重打凭条”在“生成凭条”之后、按钮行最后（不算按钮行之外的“登记参展暂停”）；可点时为绿色主要按钮，不能时灰色禁用。`S1-04-detail-can-reprint-1440.png`、`S3-closed-front-detail.png`。
- LF-002 达标：按钮行下方蓝色信息提示框，与原型位置相同。`S1-04-detail-can-reprint-1440.png`、`P-proto-order-can-reprint-1440.png`。
- LF-003 达标：“生成凭条：…”下一行“重打凭条：…”。`S3-closed-front-detail.png`、`S3-front-no-nursery-detail.png`。
- LF-004 达标：底色块“最近一次给出的凭条”＋小字对照说明，三列表格，“生成”绿色、“重打 · 第 N 次打印”橙色标签，表下小字说明；与原型一致（原型新行底色已由编码自定事项申报）。`S1-15-detail-after-reprint4-1440.png`、`P-proto-order-after-rr-1440.png`、`S5-detail-records-390.png`、`P-proto-order-after-rr-390.png`。
- LF-005 达标：两处标记黑色实线框，留存联居中在标题下，交接联在联名下、后四位上；PDF 黑白清晰。`S1-06-receipt-reprint1-card.png`、`S1-08-receipt-reprint1-print.pdf`。
- LF-006 达标：生成的凭条两联没有框，版式同原来。`S1-17-receipt-regenerated-card.png`、`S1-03-receipt-generated-1440.png`。
- LF-007 达标：标题旁“第 N 次打印”标签；刚重打绿色成功提示、再次打开蓝色信息提示；下面依次“打印”“下载留底（…_hx.html）”“返回寄养单详情”与说明，再下面凭条。`S1-05-receipt-reprint1-1440.png`、`S1-09-receipt-reprint1-reopened-1440.png`、`P-proto-receipt-reprint-1440.png`、`S5-receipt-390.png`。
- LF-008 达标：打印与下载文件中的凭条与页面相同、带标记、没有按钮说明。`S1-07-receipt-reprint1-print-media.png`、`S1-10-download-file-opened.png`、`S1-08-receipt-reprint1-print.pdf`。
- LF-009 达标：只有一张卡片，标题、原因、说明、“返回寄养单详情”，无凭条与寄养信息。`S3-voided-front-receipt.png`、`S3-voided-receipt-390.png`。
- LF-010 达标：红色出错提示，“重试”主要按钮与“返回寄养单详情”，无凭条。`S4-save-error-1440.png`、`S4-save-error-390.png`、`P-proto-receipt-fail-1440.png`。

### 各页与手机宽
桌面 1440：列表、详情（各状态）、凭条页（生成／重打／不能／没生成过／出错）都看过；手机 390：列表（外壳）、详情、凭条页、不能重打页、出错页都看过，页面宽度都等于视口宽，没有横向滚动，按钮都能点到，内容完整。`S5-list-1440.png`、`S5-list-390.png`、`S5-detail-390.png`、`S5-receipt-390.png`、`S5-detail-closed-390.png`、`S5-result.json`。

## 未申报的自定事项

无。三项差异（新行不加底色、类别标签不换行、成功提示首句加粗）都在输入 `implementation.selfDecided` 中申报过。

## 观察（不判定）

- 手机宽 390 下记录表“操作人”一列被挤成 4～5 行（如“核验前 / 台 / （test- / verify- / qiantai / ）”），内容完整可读；这是申报过的“类别标签不换行”的副作用，原型在该宽度下是标签换行、操作人两行。`S5-detail-records-390.png`、`P-proto-order-after-rr-390.png`。
- 凭条页工具区说明原型写“…凭条上的重打次数也不变”，实现按规格 FR-015／计划 6.3 写“…重打次数不变”；用词差异。
- 重打接口对 `?a=1&a=2`、`?a=` 报的原因是 `unknown`（该接口不认任何参数），不是 `duplicated`／`empty`；与现有三个凭条接口一致，参数名与原因都给出。
- 查过测试环境服务日志（`QA_SERVICE_LOGS_DIR`，status ok）中没有出现测试客户姓名与电话。

## 冒烟的挑选与确认

- 候选：`npm ci && npx playwright test e2e/receipt-reprint.spec.mjs`（本次新增的重打端到端，12 个用例，实现报告记录约 11 秒，覆盖重打主路径）。
- 确认更新 SMK-012：命令不变。本次规格有意改了它断言的文字（按钮行末尾、不能生成页标题与原因、记录表列头与说明、再次打开的提示），本次核验在测试环境上看到的正是这些新文字（`S1-04`、`S1-09`、`S3-closed-front-receipt.png`），确认更新。
- 去掉：无。

## 汇总

| 结论 | 条目 |
| --- | --- |
| 达标 | AC1～AC10、AC-101～AC-109、LF-001～LF-010（共 29 条） |
| 不达标 | 无 |
| 无法验证 | 无 |

依赖假设：AC-106（S-2）。测试数据已用 `DELETE /api/test/nurseries/{TVQS,TVLS}` 清理。

## 进度

- 已验：全部 29 条。
- 剩余：无。
- 下一步：提交结果信封。
