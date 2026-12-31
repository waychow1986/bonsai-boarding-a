# 实现报告：交接凭条重打（008）

依据：编码计划 `plan.md`（已批准）、规格 `spec.md`、意图第 2 版、已批准原型 `prototype/`（第 2 轮）。条目编号沿用计划（U-R、I-R、E-R、D-、X-）与规格（AC、FR、LF）。

## 进度

- 已完成：
  - 第 1 步 领域纯函数与凭条文字：`reprintDenied`；`receiptView` 按记录类别取交接时点、带 `reprintNo`；`receiptDenyText` 三种动词；计划 6.3 全部文字；凭条两处“第 N 次打印”；`RECEIPT_LAYOUT_MM.mark = 13.5`；`receipt.css` 标记样式；`FINANCE_NOTE` 加“重打凭条”。
  - 第 2 步 库：`schema.sql` 008 段（三列、形状约束、`receipt_counters`）；`repo.reprintReceipt` 事务、`receiptReprintCount`。
  - 第 3 步 接口：`POST /api/v1/orders/{id}/receipt-reprints`；详情 `receipt` 新字段；`Receipt.reprintNo`；`docs/api.md`、`README.md`。
  - 第 4 步 页面：详情页按钮、提示、原因行、记录块；凭条页各画面；`style.css`。截图 LF-001～LF-010，与原型对照改了一轮。
  - 第 5 步 测试：单元 U-R1～U-R7、集成 I-R1～I-R14、端到端 E-R1～E-R12；按计划 8.5 改写已有断言。
- 正在做：无。
- 剩余：无（全量端到端与冒烟由平台在测试环境执行）。
- 关键决定：见“偏离计划的说明”与“重大决策（X-1）”。
- 下一步：交平台准备测试环境。

## 改了什么

| 文件 | 目的 |
| --- | --- |
| `src/domain/receipt.mjs` | 能否重打（生成的五个原因之后再看“没生成过”）；凭条内容按最新记录类别取交接时点与 N |
| `src/web/js/receipt-doc.mjs` | 原因句动词（生成／重打／生成或重打）；重打相关全部页面文字；凭条两处标记；纸长加 13.5 毫米 |
| `src/web/receipt.css` | `.rc-mark` 黑色实线框，竖向尺寸与 `RECEIPT_LAYOUT_MM.mark` 对应 |
| `src/web/js/pause-text.mjs` | 财务说明加“重打凭条” |
| `src/db/schema.sql` | `receipt_records` 加 `kind`、`reprint_no`、`handover_at` 与形状约束；新表 `receipt_counters`（可重复执行） |
| `src/db/repo.mjs` | 重打事务（锁单 → 判断 → 次数加 1 → 记重打记录 → 只留 3 条）；读记录带类别；累计次数 |
| `src/server/routes/receipts.mjs` | 重打接口；“重打”版拒绝消息；没生成过 409 |
| `src/server/views.mjs`、`routes/orders.mjs` | 详情 `receipt` 加 `canReprint`、`reprintDeniedReason`、`reprintCount`、`latest`、记录 `kind`/`reprintNo` |
| `src/web/js/order.mjs` | “重打凭条”按钮（不确认）、能重打时提示、原因区“重打凭条：…”、记录块（最近一次给出的凭条、类别列、说明） |
| `src/web/js/receipt.mjs` | 标题标签、成功／再次打开提示、说明、“不能生成或重打凭条”、没生成过、重打保存出错与“重试” |
| `src/web/style.css` | 类别标签、最近一次给出的凭条底色块、提示 |
| `docs/api.md`、`README.md` | 接口契约 8.6 节与各处改动；功能列表 |
| 测试 | `tests/receipt*.test.mjs`、`tests-integration/receipt-reprint.test.mjs`（新）、`tests-integration/receipt.test.mjs`、`e2e/receipt-reprint.spec.mjs`（新）、`e2e/receipt.spec.mjs`、`e2e/finance.spec.mjs`、`e2e/support.mjs`（加 `reprintAt`） |

`docs/deployment.json` 的服务描述在计划阶段已改好，本次未动；`runtime/deployment.json` 不用改（`functionalTests` 为全量命令，已包含新文件）。

## 怎么证明（验收标准 → 用例）

| 验收标准 | 用例 |
| --- | --- |
| AC1 | I-R1、E-R1、E-R12 |
| AC2 | U-R2、U-R4、I-R1、I-R2、I-R7、E-R1、E-R2、E-R10 |
| AC3 | I-R3、E-R2 |
| AC4 | U-R1、U-R3、I-R5、I-R6、E-R4 |
| AC5 | U-R1、I-R5、E-R5 |
| AC6 | U-R1、I-R5、I-R6、E-R4 |
| AC7 | I-R1、I-R2（查库确认已删）、E-R2 |
| AC8 | I-R2、I-R4、E-R2 |
| AC9 | I-R4、E-R6；已有 E-1、E-4（生成行为不变） |
| AC10 | I-R12、E-R9 |
| 规格细化项 | AC-101：I-R4、E-R2；AC-103：I-R8（真实回滚）、E-R7（页面）；AC-104：I-R4、E-R6；AC-105：U-R4～U-R6、E-R3；AC-106：I-R9、I-R11、E-R8；AC-107：I-R10、E-R11；AC-108：E-R11；AC-109：I-R12、E-R9；S-1：I-R13；FR-027：I-R14 |

运行结果（本会话，本机 `localhost` 服务、dev 库）：

- 静态检查 `node scripts/check.mjs` 通过（约 4 秒）；构建检查 `node scripts/build-check.mjs` 通过（不到 1 秒）。
- 单元 `node --test tests/`：250 个通过，0 失败（约 2 秒）。
- 集成 `node --test --test-concurrency=1 tests-integration/`：157 个通过，0 失败（约 30 秒），其中新文件 15 个。另做了变异检查：把重打的交接时点改成重打时刻，I-R 有 4 个失败，已还原。
- 端到端（本机服务）：`e2e/receipt-reprint.spec.mjs` 12 个通过，连续两遍（各约 11 秒）；改过的 `receipt.spec.mjs`、`finance.spec.mjs`，加冒烟中的 `void.spec.mjs`、`move.spec.mjs`，共 21 个通过（约 12 秒）。
- 没有运行：全量端到端（平台准备测试环境时执行）；测试环境上的任何验证。

只能由开发者测试或人确认的（计划 8.4 测试缺口）：AC-103 真实保存失败的回滚（I-R8）、AC7“不再保存”（I-R2 查库）、S-1 迁移前数据（I-R13）、AC10“没写别的表”（I-R12 与代码评审）、FR-027 日志（I-R14）。

## 偏离计划的说明（非实质）

- 文字函数另加了 `generateFlash`（生成成功提示，文字与现有逐字相同）与 `latestReceiptLine`（“最近一次给出的凭条”一行拆成三段，中间段加粗），页面与测试共用。
- 凭条页刚重打的成功提示，首句“已重打凭条（第 N 次打印）。”照原型加粗；文字不变。
- 能重打时的提示框放在按钮行正下方、原因区上方（与原型一致），外框加类 `reprint-hint`。
- 生成与重打的保存出错画面合成一个函数，按类别取文字；生成出错的文字与行为不变。
- `repo.reprintReceipt` 新记录的 `seq` 取“最新一条记录的 `seq` + 1”，等于“已有最大值 + 1”。

## 改了哪个已有用例与理由

按计划 8.5 改了 `tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs`、`tests-integration/receipt.test.mjs`、`e2e/receipt.spec.mjs`、`e2e/finance.spec.mjs` 中列出的断言。另外：

- `tests-integration/receipt.test.mjs` I-4 中第一张凭条的字面量比较（计划漏列）加 `reprintNo: null`。理由：`Receipt` 按契约 5.2 新增 `reprintNo`，生成的凭条为 `null`；其余字段与改动前相同，仍守护“读凭条不写库、内容与生成时一致”。
- `e2e/receipt.spec.mjs` 的 `expectDenied` 中，“重打凭条：…”一行的期望由“生成”版原因句把“生成”换成“重打”得出（每个原因句只有一处“生成”）。

冒烟集 SMK-012（`e2e/receipt.spec.mjs`）的断言文字随规格改写（不能生成页标题、记录表列头与说明、再次打开的提示、按钮行最后一个按钮），命令不变，在结果信封中作为冒烟用例更新提出。

## 截图清单（`reports/screenshots/`）

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| `LF-001.png` | 详情页顶部（桌面 1366×900），能重打 | LF-001 |
| `LF-002.png` | 详情页顶部（手机宽 390） | LF-002 |
| `LF-003.png` | 已结束单的详情页，原因区两行 | LF-003 |
| `LF-004.png` | 详情页“凭条生成记录”（重打 2 次后） | LF-004、AC7 |
| `LF-005.png` | 重打的凭条本身（2 倍像素） | LF-005 |
| `LF-006.png` | 重打后又生成的凭条（没有标记） | LF-006、AC9 |
| `LF-007.png` | 凭条页，刚重打 | LF-007 |
| `LF-008.png` | 下载文件用浏览器打开 | LF-008 |
| `LF-009.png` | 不能重打时的凭条页（手机宽 390） | LF-009、AC4 |
| `LF-010.png` | 重打保存出错画面 | LF-010 |

与原型对照后改的一轮：成功提示首句加粗；标题旁标签改回原型字号；手机宽下类别标签不换行。本机打印的 PDF 也量过：重打的 3 盆凭条为单页、76 × 101.6 毫米，与 `receiptPageHeightMm(3, false, true) = 101.5` 相符。

## 重大决策（转述计划 12.1 X-1）

**例外：交接联另印“第 N 次打印”。** 项目说明 AGENTS.md 领域“交接联”写“只印寄养单号后四位和约定取回日”。本交付重打的凭条在交接联另印“第 N 次打印”，位置在联名下、单号后四位上；生成的凭条交接联与原来逐字相同。依据：产品负责人对原型 R1 的回答与退回规格的意见；技术负责人的回答 DC-HT-DLV-20261231-EC1F262D281F-0001。后续：领域定义改为“交接联印单号后四位和约定取回日，重打的凭条在交接联另印‘第 N 次打印’”，由技术负责人在交付外经项目知识的修改去改，本交付不改 AGENTS.md；供第 12 步更新系统现状时把“交接联”写成新内容。
