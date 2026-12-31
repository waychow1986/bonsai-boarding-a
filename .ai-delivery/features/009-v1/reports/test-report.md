# 测试报告：重打凭条逐次留底（009-v1）· 第 9 步独立核验

- 测试环境：`AIDH_SERVICE_WEB_URL`（候选提交 92da5194cb15），服务 `web` 健康。
- 范围：`recheck` 第 1 轮，`items`、`basis` 都为空，`verificationScope` 为 `full`：全部条目。
- 做法：Playwright 驱动 Chromium（脚本在仓库外 `/tmp/vt`，用完即弃），测试身份为部署声明的五个核验账号；造数用 `/api/test/` 入口（建单、补上线前记录）与正式接口；业务时刻用 `X-Test-Now`。
- 上线日：详情接口 `receipt.copiesSince` 为 `2027-01-01`（页面应写“2027 年 1 月 1 日”）。

## 要判定的条目

- 意图验收标准：AC1～AC9（含规格 6.1 的细化）。
- 规格新增验收标准：AC-101～AC-111。
- 观感检查点：LF-001～LF-010。

## 进度

- 已验：AC1～AC9、AC-101～AC-111、LF-001～LF-010（全部）
- 剩余：无
- 下一步：无（已提交结果信封；测试苗圃 TVQS、TVLS 的造数已经 `DELETE /api/test/nurseries/{code}` 清理）

## 结果


### AC1 生成后连续重打 2 次，各条下载到各自那一次的凭条（含 6.1 细化）

- 风险：高（核心流程）。
- 预期：R1 文件名 `{单号}_hx_R1.html`，印两处“第 1 次打印”；R2 为 `_R2`、两处“第 2 次打印”；内容与当次重打后凭条页“下载留底”得到的文件逐字节相同（即交接时点、单号、盆数、盆径、约定取回日、版式都与当次相同）；文件只含凭条，可脱离系统打开。
- 操作：单 JY26TVQS0003（TVQS，2 盆 30/42 厘米，约定取回 2027-01-20），前台在详情页点“生成凭条”，再两次“重打凭条”，每次在凭条页点“下载留底”存当次文件；回详情页分别点 R1、R2 的“下载”链接。下载文件在断网的新页面打开。
- 看到：R1 下载 `JY26TVQS0003_hx_R1.html`，sha256 与第 1 次重打后的“下载留底”相同（297ccf83…）；R2 下载 `_R2`，与第 2 次重打后的相同（082ac181…）。断网打开：R1 两处“第 1 次打印”、R2 两处“第 2 次打印”，交接时点 2027年1月1日 05:22（沿用生成时点）、单号 JY26TVQS0003、2 盆、30/42 厘米、约定取回日 2027年1月20日；上半“留存联 · 苗圃留存”、下半“交接联 · 客户保留”、撕线“沿此撕开”；没有脚本、按钮，没有发出请求。
- 结论：**达标（met）**
- 证据：`evidence/A-steps.txt`、`evidence/A-opened-files.txt`、`evidence/A-02-reprint1-receipt-page.png`、`evidence/A-03-reprint2-receipt-page.png`、`evidence/A-05-records-card.png`、`evidence/A-record-download-JY26TVQS0003_hx_R1-opened.png`、`evidence/A-record-download-JY26TVQS0003_hx_R2-opened.png`、`evidence/A-record-download-JY26TVQS0003_hx_R1.html`、`evidence/A-after-reprint1-JY26TVQS0003_hx.html`

### AC2 后来的重打、生成不改变第 1 次重打的下载内容

- 风险：高。
- 预期：第 3 次重打并再“生成凭条”后再下载 R1，sha256 与之前相同。
- 操作：续用 JY26TVQS0003，详情页点“重打凭条”（第 3 次），再点“生成凭条”，回详情页点 R1“下载”。
- 看到：R1 再下载 sha256 仍为 297ccf83…，与第一次完全相同；R3 印“第 3 次打印”。
- 结论：**达标（met）**
- 证据：`evidence/B-steps.txt`、`evidence/B-record-download-again-JY26TVQS0003_hx_R1.html`、`evidence/B-02-records-after-reprint3-and-generate.png`

### AC7 按记录下载不改记录条数与重打次数；凭条页与“下载留底”仍是最近一次给出的凭条

- 风险：高（数据不应变化）。
- 预期：下载前后 `records` 条数、`reprintCount`、`latest` 都不变；凭条页与 `{单号}_hx.html` 为最近一次给出的凭条（此时是再次生成的凭条，无“第 N 次打印”，交接时点 05:23）。
- 操作：AC1 中下载 R1、R2 前后读详情接口；AC2 之后在页面下载 R1、R3 并经接口下载 R1 三次，前后读详情接口，再取 `/receipt/file` 与凭条页。
- 看到：AC1 中 3 条/重打 2 次 → 3 条/2 次；AC2 后 5 条/3 次 → 5 条/3 次，`latest` 不变（generate）；`/receipt/file` 与下载前的“下载留底”逐字节相同，凭条页显示生成的凭条（交接时点 05:23，无“第 N 次打印”）。
- 结论：**达标（met）**
- 证据：`evidence/A-steps.txt`、`evidence/B-steps.txt`、`evidence/B-detail-api-before-after.json`、`evidence/B-03-receipt-page-after-downloads.png`、`evidence/B-latest-JY26TVQS0003_hx.html`

### AC3 转苗圃改号后，转入苗圃的前台下载此前那条重打记录，印重打当时的单号（含 6.1 细化）

- 风险：高。
- 预期：按计划 7.4 的路线（TVQS 建单 甲 → 生成、重打 → 转 TVLS 得 乙 → 转回 TVQS 得 丙），TVQS 前台在 丙 详情看到 R1 类别下“当时单号 甲”，链接为“下载 甲_hx_R1.html”，下载文件名与文件内单号都是 甲，与转苗圃前的 R1 完全相同。
- 操作与看到：甲=JY26TVQS0004，乙=JY26TVLS0002，丙=JY26TVQS0005。丙 详情 R1 行“当时单号 JY26TVQS0004”，表下有“‘当时单号’：重打后转过苗圃……”；点链接下载 `JY26TVQS0004_hx_R1.html`，文件只含 甲、不含 乙/丙，`<title>`“〔寄养〕盆栽交接凭条 · JY26TVQS0004”，与转苗圃前下载的 R1 逐字节相同。另：按停用单号 甲 请求下载得 404 并给出当前单号（与假设 A-4 一致）。
- 结论：**达标（met）**
- 证据：`evidence/C-steps.txt`、`evidence/C-03-bing-records-then-id.png`、`evidence/C-bing-record-download-JY26TVQS0004_hx_R1.html`、`evidence/C-jia-R1-before-move.html`、`evidence/C-bing-detail-receipt.json`

### AC5 出园结算、作废后不能下载（含 6.1 细化）

- 风险：高（状态迁移）。
- 预期：已结束、已作废的单，详情页“重打凭条”不可用，每条重打记录的“下载”按钮灰掉、悬停（title）为“这张单已结束（2027年1月1日出园结算），不能下载凭条。”/“这张单已作废，不能下载凭条。”；表下“下载凭条：{原因}”；记录区“……也不能下载以前的凭条；以前的记录照常显示。”；直接打开下载地址显示“不能下载凭条”与同一原因及“没有下载到文件；凭条记录与重打次数不变。”；现有“下载留底”也下载不到；记录照常列出。
- 操作：两张单各生成、重打 2 次（结束前下载 R1 得 200），主管分别出园结算（2027-01-01）、作废；前台打开详情、直接打开 `/receipt-reprints/1`、`/2`、凭条页，并调接口。
- 看到：与预期逐句一致；3 条记录照常列出；接口 409 `receipt_not_allowed`（`closed`/`voided`），带 `X-Receipt-Ver: 1`；`/receipt/file` 同为 409；凭条页显示“不能生成或重打凭条”，没有“下载留底”按钮；记录 3 条、重打 2 次不变。
- 结论：**达标（met）**
- 证据：`evidence/E-steps.txt`、`evidence/E-closed-records.png`、`evidence/E-voided-records.png`、`evidence/E-closed-detail.png`、`evidence/E-voided-detail.png`、`evidence/E-closed-direct.png`、`evidence/E-voided-direct.png`、`evidence/E-closed-receipt-page.png`、`evidence/E-voided-receipt-page.png`

### AC6 财务、别的苗圃、没有所属苗圃的账号下载不到（含 6.1 细化）

- 风险：高（权限）。
- 预期：财务 → “财务账号只能查看，不能下载凭条。”；无所属苗圃的前台、主管 → “你的账号没有登记所属苗圃，不能下载凭条。请联系运维为账号登记所属苗圃。”；别的苗圃的前台、主管 → “这张单在苗圃 TVLS，你的账号所属苗圃是 TVQS，只能为本苗圃的寄养单下载凭条。”；原因种类（`reason`）与现有下载留底相同；详情页按钮灰掉、表下“下载凭条：…”；财务的不可用说明含“下载凭条”；直接打开下载地址为“不能下载凭条”。
- 操作：在养单 JY26TVQS0006（生成、重打 1 次）：财务、`test-verify-qiantai-wu`、`test-verify-zhuguan-wu` 打开详情、直接打开下载地址、调接口；别的苗圃：JY26TVQS0007 转 TVLS 得 JY26TVLS0003，`test-verify-zhuguan` 同样操作；AC3 中 乙（JY26TVLS0002）由 `test-verify-qiantai` 同样操作。
- 看到：五种账号情形与预期逐字一致；按钮均 disabled，没有下载链接；接口 403 `receipt_not_allowed`，`reason` 与 `/receipt/file` 相同（finance/no_nursery/other_nursery），带 `X-Receipt-Ver: 1`，错误体不含盆径与日期；财务 `#action-notes` 为“……生成凭条、重打凭条、下载凭条。”；被拒前后记录 2 条、重打 1 次不变。
- 结论：**达标（met）**
- 证据：`evidence/D-steps.txt`、`evidence/C-steps.txt`、`evidence/D-test-verify-caiwu-detail.png`、`evidence/D-test-verify-caiwu-records.png`、`evidence/D-test-verify-qiantai-wu-records.png`、`evidence/D-test-verify-zhuguan-wu-records.png`、`evidence/D-test-verify-zhuguan-records.png`、`evidence/D-test-verify-caiwu-direct.png`、`evidence/C-01-other-nursery-records.png`、`evidence/C-02-other-nursery-direct-page.png`

### AC4 本苗圃前台、主管在未结束未作废的单子上每条上线后的重打记录都能下载

- 风险：高。
- 预期：在养、待取、代管、待处置四种单子，前台 `test-verify-qiantai` 与主管 `test-verify-zhuguan` 在详情页都看到 R1 下载链接，点击得到 `{单号}_hx_R1.html`，印“第 1 次打印”。
- 操作：建在养（约定取回 2027-01-20）、待取（2026-12-30）、代管（2026-12-15）、待处置（2026-10-01，记通知 10-02、10-10 后主管转待处置，200）四张单，各生成、重打 1 次；两个账号逐张在详情页点下载链接。
- 看到：8 次全部得到文件（JY26TVQS0010～0013 `_hx_R1.html`），都含“第 1 次打印”；状态读回依次为在养、待取、代管、待处置。另 AC1、AC8 中前台下载了全部上线后重打记录。
- 结论：**达标（met）**
- 证据：`evidence/F-steps.txt`、`evidence/F-zhuguan-disposal-records.png`、`evidence/F-qiantai-custody-records.png`、`evidence/F-test-verify-zhuguan-awaiting-detail.png`

### AC8 生成后重打 4 次，5 条全部列出，最近的在前（含 6.1 细化）

- 风险：高（数据保留）。
- 预期：标题旁“共 5 条”；5 行按时刻倒序（重打 4、3、2、1、生成）；4 条重打各下载到各自 N；生成行“留底”为“—”；表下为 FR-012 原文（上线日 2027 年 1 月 1 日）；整页不出现“只保留最近 3 条”。
- 操作：JY26TVQS0014，经接口生成 1 次、重打 4 次（`X-Test-Now` 08:00～08:04），前台打开详情页逐条点下载。
- 看到：与预期一致；R1～R4 文件各印“第 1～4 次打印”；页面源码中没有“只保留最近 3 条”。
- 结论：**达标（met）**
- 证据：`evidence/G-steps.txt`、`evidence/G-AC8-records-5.png`、`evidence/G-AC8-detail-1440.png`

### AC9 上线前已有的重打记录照常列出、不能下载，上线后的可以下载（含 6.1 细化）

- 风险：中。
- 预期：用测试入口（技术负责人决定 DC-HT-DLV-20261231-EC05077B7041-0001 同意的造数入口）给新单补上线前的生成 1 条、重打 2 条（时刻早于上线日 2027-01-01），再在页面重打 1 次：第 1、2 次重打的“留底”格为“上线前的重打没有留底”，没有链接与按钮；第 3 次有下载链接并能下载；直接打开 `/receipt-reprints/1` 显示“这次重打没有留底”与“第 1 次重打在 2027 年 1 月 1 日以前（本功能上线前），当时没有留底，不能下载。”，没有下载。
- 看到：与预期一致（JY26TVQS0017）；下载事件 0 次；接口 404 `receipt_copy_not_kept`，带 `X-Receipt-Ver: 1`。
- 结论：**达标（met）**
- 证据：`evidence/H-steps.txt`、`evidence/H-AC9-records.png`、`evidence/H-AC9-direct-legacy.png`、`evidence/H-detail-receipt.json`

### AC-103 15 条记录在一页内全部列出，区域内滚动、表头固定；8 条及以下不滚动

- 风险：中。
- 预期：15 条全部列出，最近的在前，没有分页或“显示全部”；表格区域可上下滚动，滚到底表头仍在区域顶部；8 条的单不出现区域内滚动。
- 操作：JY26TVQS0015（生成 1、重打 14）、JY26TVQS0016（生成 1、重打 7）。
- 看到：15 条单：“共 15 条”，15 行，首行第 14 次重打、末行生成；外层 `scrollHeight 1300 > clientHeight 420`；滚到底后表头上沿 240.44 = 区域上沿 240.44；没有分页/折叠控件。8 条单：`scrollHeight = clientHeight = 711`，没有区域内滚动。
- 结论：**达标（met）**
- 证据：`evidence/G-steps.txt`、`evidence/G-15-records-top.png`、`evidence/G-15-records-scrolled-mid.png`、`evidence/G-15-records-scrolled-bottom.png`、`evidence/G-8-records-top.png`

### AC-101 重打时记录或留底任一样没存上，这次重打不算

- 风险：高（数据一致性）。
- 预期：凭条页显示“凭条没有重打。保存重打记录和留底时出错，这次没有记下，也没有留底，重打次数不变，没有凭条可打印或下载。请重试。”与“重试”；详情页条数与次数不变；“重试”成功后多一条可下载的重打记录。
- 页面部分（看到）：JY26TVQS0018 上用浏览器端拦截让第一次重打请求得 500：凭条页 `#receipt-error` 逐字为上句，有“重试”“返回寄养单详情”；详情 2 条/1 次不变；点“重试”后提示“已重打凭条（第 2 次打印）……并留了一份底（JY26TVQS0018_hx_R2.html）……”，详情 3 条，R2 有下载链接。
- 无法验证的部分：服务端真实的保存失败（记录与留底一起回滚）无法从公开入口制造，拦截的 500 不是真实失败；规格 AC-101 自注“需要读代码证明”，计划 8.4 列为测试缺口，由开发者测试 I-C10 证明。
- 结论：**无法验证（unverifiable，test-gap）**
- 证据：`evidence/I-steps.txt`、`evidence/I-AC101-reprint-failed.png`、`evidence/I-AC101-retry-ok.png`

### AC-102 按记录下载时读取留底出错

- 风险：中。
- 页面部分（看到）：拦截第一次 `…/receipt-reprints/1/file` 得 500：同一标签页转到 `/orders/JY26TVQS0018/receipt-reprints/1`，卡片标题“没有下载到凭条”，说明“读取这一次的留底时出错，请稍后再试。凭条记录与重打次数不变。”与“返回寄养单详情”，没有下载事件（与原型 file.html 出错画面一致）；点返回回到详情，3 条/2 次不变；再点下载成功。
- 无法验证的部分：服务端真实的读取留底出错无法从外部制造（规格自注“需要读代码证明”，计划 8.4 测试缺口，开发者测试 I-C11）。
- 结论：**无法验证（unverifiable，test-gap）**
- 证据：`evidence/I-steps.txt`、`evidence/I-AC102-read-failed.png`、`evidence/P-file-err.png`

### AC-104 点“下载”直接得到文件，不打开预览页、不弹确认

- 风险：中。
- 看到：AC1 中点 R1、R2 链接：浏览器直接得到下载，页面地址不变、标签页数不变、确认框 0 次，表下出现“已下载 JY26TVQS0003_hx_R1.html。”。
- 结论：**达标（met）**
- 证据：`evidence/A-steps.txt`、`evidence/A-06-records-after-download.png`

### AC-105 直接打开不存在的重打序号

- 风险：中。
- 预期：JY26TVQS0018（重打 2 次）打开 `/receipt-reprints/5`：“没有这条重打记录”与“寄养单 JY26TVQS0018 没有第 5 次重打的记录。”，没有文件。
- 看到：与预期一致，下载事件 0；接口 404 `receipt_reprint_not_found`。另：`n` 为 0、abc、01、1234567890、中文时为“……没有这一次重打的记录（第几次须为正整数）。”且不回显地址原文（按人的决定 DC-HT-DLV-20261231-EC05077B7041-0002）；`%E0` 为通用 404“找不到该资源。”带版本头（DC-HT-DLV-20261231-EC05077B7041-0003）。
- 结论：**达标（met）**
- 证据：`evidence/J-steps.txt`、`evidence/J-AC105-T-5.png`、`evidence/J-n-abc.png`

### AC-106 凭条页提示文字

- 看到：重打成功提示为“已重打凭条（第 1 次打印）。交接时点仍为 2027年1月1日 05:22，已记入这张单的凭条生成记录，并留了一份底（JY26TVQS0003_hx_R1.html），以后可在记录里再下载这一次的凭条。请打印后交给客户。”；“下载留底”卡片中有“这里下载的是最近一次给出的凭条。以前某一次重打的凭条，请在详情页“凭条生成记录”里下载那一条。”（规格中嵌套单引号，页面用双引号，计划 6.3 沿用 D-5，不改变意思）。
- 结论：**达标（met）**
- 证据：`evidence/A-steps.txt`、`evidence/A-02-reprint1-receipt-page.png`、`evidence/B-03-receipt-page-after-downloads.png`

### AC-107 按记录下载的所有响应带 `X-Receipt-Ver: 1`

- 看到：200、400（查询参数）、401、403（finance/no_nursery/other_nursery）、404（没有记录、非正整数、上线前没有留底、单号不存在、编码不合法）、409（closed/voided）全部带 `X-Receipt-Ver: 1`。500 为真实读取出错，无法从外部制造（见 AC-102）；本条按可制造的各种响应判定。
- 结论：**达标（met）**
- 证据：`evidence/J-steps.txt`、`evidence/D-steps.txt`、`evidence/E-steps.txt`、`evidence/H-steps.txt`

### AC-108 带未列出的查询参数返回 400

- 预期：本接口不接受查询参数（计划 5.4，第几次在路径中），带任何参数 400 `invalid_query`，指明参数名与原因，不回显原值，不返回留底。
- 看到：`?x=1`、`?n=`、`?n=2&n=2`、`?n=abc` 都是 400，`params:[{name, reason:"unknown"}]`，消息“查询条件不合要求：x不认识。”，不含取值；与现有 `/receipt/file?x=1` 相同。
- 结论：**达标（met）**
- 证据：`evidence/J-steps.txt`

### AC-109 A 单请求第 3 次取不到 B 单的留底

- 看到：A=JY26TVQS0006（重打 1 次）、B=JY26TVQS0003（重打 3 次）：接口 404“寄养单 JY26TVQS0006 没有第 3 次重打的记录。”，正文不含 B；页面“没有这条重打记录”，没有下载。
- 结论：**达标（met）**
- 证据：`evidence/J-steps.txt`、`evidence/J-AC109-A-3.png`

### AC-110 服务日志不含凭条内容与客户信息

- 看到：平台读取的服务日志（status ok，覆盖到 21:27:53Z）中，按记录下载的 200/400/401/403/404/409 请求只记 `http.request` 一行（路由模板 `/api/v1/orders/:id/receipt-reprints/:n/file`、状态、耗时），全部日志中没有盆径、约定取回日、凭条正文、客户姓名电话或单号（3 条命中只是路由名 `customer-backfills`）。
- 无法验证的部分：真实的“读取出错”无法从外部制造，出错时的日志看不到；规格自注“需要读代码证明”，计划 8.4 测试缺口（I-C13）。
- 结论：**无法验证（unverifiable，test-gap）**
- 证据：`evidence/K-AC110-service-logs-scan.txt`

### AC-111 未登录取不到留底

- 看到：未登录调接口 401 `unauthenticated`（带版本头）；未登录打开下载页 302 到 `/login?reason=required&next=%2Forders%2FJY26TVQS0018%2Freceipt-reprints%2F1`；在登录页登录后回到下载页并得到 `JY26TVQS0018_hx_R1.html`。
- 结论：**达标（met）**
- 证据：`evidence/J-steps.txt`、`evidence/J-AC111-login-redirect.png`、`evidence/J-AC111-after-login-downloaded.png`

## 观感检查点

原型对照：已批准原型逐屏截图 `evidence/P-*.png`（详情页 0021、0018、LS0031、0009、财务 0026、0033；下载页上线前、出错、kind=rec；凭条页）。

| 编号 | 考什么 | 结论 | 看到 | 证据 |
| --- | --- | --- | --- | --- |
| LF-001 | 标题旁“共 N 条”，四列“时刻”“类别”“操作人”“留底” | 达标 | 与原型 0018/0021 同；“共 2/3/4/5/15 条” | `evidence/A-05-records-card.png`、`evidence/P-order-0018.png` |
| LF-002 | 留底列三种显示，文件名完整可见 | 达标 | 上线后“下载 {文件名}”（文件名在“下载”下另起一行，自定事项已申报）；上线前灰色小字“上线前的重打没有留底”；生成灰色“—”；1440、390 下文件名都完整 | `evidence/H-AC9-records.png`、`evidence/L-390-detail-legacy-mix-records.png`、`evidence/P-order-0018.png` |
| LF-003 | 改过单号的记录类别下小字“当时单号 {单号}” | 达标 | 生成、重打两行标签下“当时单号 JY26TVQS0004”，与原型 LS0031 同 | `evidence/C-03-bing-records-then-id.png`、`evidence/L-390-detail-then-id-records.png`、`evidence/P-order-LS0031.png` |
| LF-004 | 不能下载时灰色“下载”按钮与表下“下载凭条：”一行 | 达标 | 已结束、已作废、财务、无所属苗圃、别的苗圃都如此，与原型 0009、财务同 | `evidence/E-closed-records.png`、`evidence/D-test-verify-caiwu-records.png`、`evidence/P-order-0009-closed.png` |
| LF-005 | 超过 8 条固定高度区域内滚动，表头保持在顶部 | 达标 | 15 条 420px 区域滚动，滚到底表头上沿=区域上沿 | `evidence/G-15-records-scrolled-bottom.png`、`evidence/G-steps.txt` |
| LF-006 | 表下为 FR-012 文字，任何地方没有“只保留最近 3 条记录” | 达标 | 逐字一致（上线日 2027 年 1 月 1 日），页面源码无旧句 | `evidence/G-steps.txt`、`evidence/G-AC8-records-5.png` |
| LF-007 | 下载文件打开后只有一张凭条，两联、撕线、两处“第 N 次打印”、当时单号 | 达标 | 断网打开无按钮、无说明、无脚本、无请求；样子与凭条页的凭条相同 | `evidence/A-record-download-JY26TVQS0003_hx_R1-opened.png`、`evidence/A-opened-files.txt`、`evidence/C-steps.txt` |
| LF-008 | 没下载到文件的页面：卡片、标题、说明、“返回寄养单详情”，不显示凭条与寄养信息 | 达标 | 四种标题都看到，与原型 file.html 同 | `evidence/J-AC105-T-5.png`、`evidence/C-02-other-nursery-direct-page.png`、`evidence/H-AC9-direct-legacy.png`、`evidence/I-AC102-read-failed.png` |
| LF-009 | 该页标签标题以“〔寄养〕”开头 | 达标 | “〔寄养〕下载凭条留底 · …” | `evidence/J-steps.txt` |
| LF-010 | 凭条页重打成功提示首句加粗含文件名；“下载留底”卡片多一行说明 | 达标 | 首句“已重打凭条（第 1 次打印）。”加粗 | `evidence/A-02-reprint1-receipt-page.png`、`evidence/L-390-receipt-page.png` |

页面巡检：桌面 1440 看过详情页、凭条页、下载页（成功与各失败）、寄养单列表；手机 390 看过详情页（混合记录、当时单号、15 条、已结束）、凭条页、下载页、列表，均无横向滚动（`scrollWidth = clientWidth = 390`），记录表在卡片内，按钮可点。证据：`evidence/L-steps.txt`、`evidence/L-390-*.png`、`evidence/L-1440-*.png`。

## 未申报的自定事项

无。看到的与原型/规格的差别都在输入 `implementation.selfDecided` 中已列出（表下不加“共 N 条，全部列出……”一行、留底格折行、手机宽折行、下载中/已下载提示、测试造数入口与其校验消息），或有规格出处（直接打开下载地址成功时的“已下载凭条留底”卡片与“再下载一次”属 FR-030 的惯例辅助显示；“单号已停用”属假设 A-4）。

## 观察（不判定）

- 下载页对不存在的单号：说明句不回显地址（符合 DC-HT-DLV-20261231-EC05077B7041-0002），但面包屑与浏览器标题仍按计划 6.2 写出地址中的单号原文（例：打开 `/orders/请致电13800001111/receipt-reprints/1`，面包屑与标题显示“请致电13800001111”，按纯文本显示）。规格与决定没有对面包屑、标题作要求，只记观察，供验收时参考。证据：`evidence/L-1440-copy-page-arbitrary-id.png`、`evidence/L-steps.txt`。
- “当时单号”在改过单号的生成记录下也会注明（FR-011 写的是“某条记录”，原型 LS0031 同样如此）。

## 冒烟的挑选与确认

- 候选：不挑。本次新增的端到端用例在 `e2e/receipt-copy.spec.mjs` 一个文件中，按计划 8.1 整个文件约 90 秒，不属于“单独运行用时短”；核验不读开发者测试，无法确认按用例名单独执行的过滤写法。
- 更新确认：SMK-012、SMK-013 两条都确认。本次需求有意改变了它们守护的老行为——凭条记录不再只留最近 3 条（意图范围 3、FR-005）、记录表加“留底”列（FR-010）、表下说明改写（FR-012、FR-014）、重打成功提示含留底文件名（FR-028）；命令不变。
- 去掉：无。

## 汇总

- 达标（met）：AC1～AC9、AC-103～AC-109、AC-111、LF-001～LF-010。
- 无法验证（test-gap）：AC-101、AC-102、AC-110——页面部分与可观察的日志都符合预期；真实的保存失败、读取失败无法从公开入口制造（规格自注需读代码证明，计划 8.4 列为测试缺口）。
- 不达标：无。
