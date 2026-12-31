# 实现报告：重打凭条逐次留底（009-v1）

依据：已批准的编码计划 `plan.md`（下称“计划”），条目号沿用计划与规格。

## 进度

- 已完成：计划第 1～5 步全部完成。
  - 第 1 步 领域与文字：`reprintCopyFileName`、`parseReprintNo`、“下载”版原因句、6.3 全部文字；删除 `RECEIPT_KEEP`、`RECORDS_NOTE`；`FINANCE_NOTE` 末尾加“下载凭条”。
  - 第 2 步 库：`schema.sql` 的“009”一段（两列、约束 `receipt_records_copy_shape`、单行表 `receipt_copy_launch`）；生成、重打不再删除记录；重打在同一条 `INSERT` 里写当时单号与留底；`findReprintRecord`、`readReprintCopy`、`receiptCopiesSince`、`seedLegacyReceiptRecords`。
  - 第 3 步 接口：`GET /api/v1/orders/{id}/receipt-reprints/{n}/file`；重打响应加 `copyFileName`；详情 `receipt.copiesSince` 与 `records[].idAt/copy/copyFileName`；页面路由 `/orders/{id}/receipt-reprints/{n}`；测试入口 `POST /api/test/orders/{id}/legacy-receipt-records`；`app.mjs` 路径解码失败时先写路由的固定响应头。
  - 第 4 步 页面：详情页“凭条生成记录”（共 N 条、留底列、当时单号、超过 8 条区域内滚动且表头固定、表下各行）；新下载页 `receipt-copy.html` 与 `receipt-copy.mjs`；凭条页 `#receipt-copy-note` 与带留底文件名的提示；样式。
  - 第 5 步 测试、文档：单元 U-C1～U-C5；集成 I-C1～I-C16；端到端 E-C1～E-C15；计划 8.5 列出的已有测试改动；`docs/api.md`、`README.md`。`docs/deployment.json` 的服务描述在计划阶段已写好，本步骤没有改。
- 正在做：无。
- 剩余：无。全量端到端与冒烟由平台在准备测试环境时执行。
- 关键决定：见“偏离计划的说明”。没有向人提出新的问题。
- 下一步：交给测试环境部署（第 8 步）。

## 改了什么

| 文件 | 改动目的 |
| --- | --- |
| `src/db/schema.sql` | 009 迁移：`order_id_at`、`copy_html` 两列，约束，上线时刻表（计划第 3 节） |
| `src/db/repo.mjs` | 不再删除记录；重打存留底；按第 N 次查记录、读留底、上线日；补上线前记录（只供测试入口） |
| `src/domain/receipt.mjs` | 留底文件名；转出 `parseReprintNo`；删除 `RECEIPT_KEEP` |
| `src/web/js/receipt-doc.mjs` | 6.3 的全部文字、`parseReprintNo`（浏览器与服务端共用） |
| `src/web/js/pause-text.mjs` | `FINANCE_NOTE` 加“下载凭条” |
| `src/server/routes/receipts.mjs` | 按记录下载接口；重打时生成留底并返回 `copyFileName` |
| `src/server/routes/orders.mjs`、`src/server/views.mjs` | 详情多 `copiesSince` 与记录三项，记录不截断 |
| `src/server/routes/pages.mjs` | 下载页路由 |
| `src/server/routes/test-hooks.mjs` | 补上线前记录的测试入口（技术负责人决定 DC-HT-DLV-20261231-EC05077B7041-0001 的四项限定） |
| `src/server/app.mjs` | 路径段编码不合法时先写固定响应头，再返回通用 404（D-15） |
| `src/web/js/order.mjs` | “凭条生成记录”改写，点下载在本页取文件，没下载到时转下载页 |
| `src/web/receipt-copy.html`、`src/web/js/receipt-copy.mjs` | 新下载页 |
| `src/web/js/receipt.mjs` | 凭条页说明一行、重试成功提示带留底文件名 |
| `src/web/style.css` | 留底列、当时单号、区域内滚动、手机竖屏 |

## 验收标准与证明

| 验收标准 | 测试（文件 › 用例） |
| --- | --- |
| AC1 | `tests-integration/receipt-copy.test.mjs` › I-C1、I-C16；`e2e/receipt-copy.spec.mjs` › E-C1、E-C13 |
| AC2 | I-C2；E-C2 |
| AC3 | I-C3；E-C3 |
| AC4 | E-C1、E-C14 |
| AC5 | I-C5；E-C4 |
| AC6 | I-C3、I-C5；E-C5 |
| AC7 | I-C9；E-C2 |
| AC8 | I-C4；`tests-integration/receipt.test.mjs` › I-2；`tests-integration/receipt-reprint.test.mjs` › I-R2；E-C6 |
| AC9 | I-C7、I-C12；E-C7 |
| AC-101 | I-C10；E-C11 |
| AC-102 | I-C11；E-C10 |
| AC-103 | E-C8 |
| AC-105、AC-109 | I-C6；E-C9；`tests/receipt-copy.test.mjs` › U-C1 |
| AC-107、AC-108、AC-111 | I-C8；E-C12 |
| AC-110 | I-C13 |
| 测试入口（7.6） | I-C14 |
| 上线日（A-1） | I-C15；U-C4 |
| 观感检查点 LF-001～LF-010 | E-C1、E-C3～E-C9、E-C15，另见截图清单 |

计划 8.4 列出的测试缺口（真实库的保存与读取出错、日志、改盆径或约定取回日、真实的上线前数据）由开发者测试 I-C2、I-C10～I-C13 证明，公开入口验证不了，需在验收时由人确认。

## 运行结果（本会话，最后一轮）

- `node scripts/check.mjs`：通过。`node scripts/build-check.mjs`：通过。
- `node --test tests/`：254 个测试，254 个通过，约 1.7 秒。
- `node --test --test-concurrency=1 tests-integration/`：173 个测试，173 个通过，约 35 秒。
- 端到端（对着本机 `localhost:8080`，连 dev 库）：`e2e/receipt-copy.spec.mjs`、`e2e/receipt.spec.mjs`、`e2e/receipt-reprint.spec.mjs`、`e2e/finance.spec.mjs` 共 40 个测试。
  - 第一轮：39 个通过，1 个失败（`receipt-reprint.spec.mjs` › E-R9，用 4 个 worker 并行时）。这一轮没有留下错误详情。
  - 之后 E-R9 单独跑一次通过，整组再跑两次 40/40 通过，每次约 16 秒。原因没有查明；E-R9 比较的是重打前后详情页与列表行的文字，与本次改动的记录区无关。
- 没有运行：全量端到端，以及其他已有的 e2e 文件（按本步骤规则，平台准备测试环境时执行）。没有在测试环境验证过。

## 偏离计划的说明（非实质）

1. `parseReprintNo` 定义在 `src/web/js/receipt-doc.mjs`，由 `src/domain/receipt.mjs` 转出。原因：下载页脚本也要用它，而浏览器只能加载 `/assets/js/` 下的模块。
2. `receiptCopiesSince(q, timeZone)` 多一个时区参数；`seedLegacyReceiptRecords(pool, id, items, { allowNursery, timeZone })`：请求体形状由路由校验，单子与时刻规则由事务校验。
3. 单元测试 U-C1～U-C5 放在新文件 `tests/receipt-copy.test.mjs`，计划写的是放进 `tests/receipt.test.mjs` 与 `tests/receipt-doc.test.mjs`。两个已有文件只做了计划 8.5 列出的改动。
4. 样式：“留底”格允许折行，文件名在“下载”下方另起一行，必要时在单元格内断行。原型 CSS 写的是 `nowrap`，但右栏较窄时文件名会被截掉，与 LF-002“文件名完整可见”不符；改后与原型画面一致。手机宽（≤640px）时时刻与类别标签可以折行，四列都在卡片内，不用左右滑动。固定的表头用与普通表头相同的灰底。

## 改了哪个用例与理由

- 计划 8.5 列出的已有测试，按列出的内容改动：`tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs`、`tests-integration/receipt.test.mjs`、`tests-integration/receipt-reprint.test.mjs`、`e2e/receipt.spec.mjs`、`e2e/receipt-reprint.spec.mjs`、`e2e/finance.spec.mjs`、`e2e/support.mjs`。
- 计划外多改一处：`e2e/receipt-reprint.spec.mjs` › E-R4 第 337 行。它把已结束单子记录区的说明写成字面量“这张单已结束，不能再生成或重打凭条；以前的记录照常显示。”。计划 8.5 认为这些说明都经导入的常量比较，漏了这一处。规格 FR-014 改了这句话，所以改为 `endedRecordsNote('closed')`。用例守护的内容（已结束的单子记录照常显示，并有这句说明）不变。

## 截图清单（`reports/screenshots/`，本机 localhost）

| 文件 | 页面与视口 | 检查点 |
| --- | --- | --- |
| `LF-001.png` | 详情页“凭条生成记录”，生成 1 次、重打 2 次，桌面 1366×900 | LF-001（共 N 条、四列）、LF-006（表下说明） |
| `LF-002.png` | 详情页，上线前的生成与 2 次重打，加上线后 1 次重打，桌面 | LF-002（三种留底格） |
| `LF-003.png` | 详情页，重打后转苗圃再转回，手机 390×844 | LF-003（当时单号）、手机竖屏 |
| `LF-004.png` | 详情页，财务账号，桌面 | LF-004（灰掉的“下载”与“下载凭条：”一行） |
| `LF-005.png` | 详情页，15 条记录，区域内滚到底，桌面 | LF-005 |
| `LF-007.png` | 按记录下载的文件，用浏览器打开 | LF-007 |
| `LF-008.png` | 下载页“这次重打没有留底”，桌面 | LF-008（LF-009 的标题由 E-C9 断言） |
| `LF-010.png` | 凭条页重打成功提示与新说明，桌面 | LF-010 |

## 重大决策与例外（照计划 12.1 转述，供第 12 步更新系统现状）

- X-1 例外：凭条记录全部保留，不再遵守项目决策“每张寄养单只保留最近 3 次生成凭条的记录”。依据是意图范围 3（人的答案 Q1 选 A）。
- X-2 系统开始存凭条本身：每次重打存一份留底（下载文件全文）。
- X-3 新增只在测试环境开放的造数入口 `POST /api/test/orders/{id}/legacy-receipt-records`（DC-HT-DLV-20261231-EC05077B7041-0001）。系统现状中“凭条没有专门的造数入口”一句需改写。
- 收窄 D-15：路径段编码不合法时返回通用 404 并带版本头（DC-HT-DLV-20261231-EC05077B7041-0003）。
- 收窄 D-16：“没有这条重打记录”和下载页的“没有这张寄养单”都不回显地址原文（DC-HT-DLV-20261231-EC05077B7041-0002）。

## 修复说明

本次不是修复，没有内容。
