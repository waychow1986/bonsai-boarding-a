# 实现报告：月度对账（财务和苗圃主管）

依据：已批准的编码计划 `plan.md`（第 2 版）、规格 `spec.md`、已批准原型 `prototype/`（第 2 轮）与人的决定（R1～R16、DC-HT-DLV-20261229-472CCB49A93A-0001）。

## 进度

- 已完成：
  - 第 1 步：数据结构（`src/db/schema.sql` 末尾：角色约束、`accounts.nursery`、`checkout_groups`、`settlements.group_id` 与两个索引）；领域纯函数 `src/domain/accounts.mjs`、`checkout-group.mjs`、`statement.mjs`，`decimal.mjs` 的带符号十进制函数；单元测试。
  - 第 2 步：`repo.mjs`（会话读所属苗圃、`upsertAccount` 的所属苗圃、`saveSettlement` 的 `groupId`、`checkoutTogether`、`getCheckoutGroup`、`groupOfOrder`、`listStatementRows`、`lookUpGapNumbers`、`firstSettlementDate`、清理入口连带删除一起结账标识）；接口 `GET /api/v1/statements`、`GET /api/v1/orders/{id}/checkout-companions`、`POST /api/v1/checkout-groups`、`GET /api/v1/checkout-groups/{id}`，结算明细与详情的 `group`／`checkoutGroup`，写操作拒绝财务，造数入口的 `finance` 与 `nursery`；账号脚本 `--role finance`、`--nursery`；集成测试。
  - 第 3 步：对账单页 `/statements`、直接导出 `/statements/export`、`.xlsx` 写法扩展（标题行、单元格样式、十进制文字数值）、出园页一起结账、结果页 `/checkout-groups/{id}`、结算明细与详情的一起结账说明条、财务只读（列表说明、详情、各办理页）、顶栏“对账单”与“财务”标签；截图检查与一轮修改。
  - 第 4 步：端到端用例 `e2e/statement.spec.mjs`、`e2e/group-checkout.spec.mjs`、`e2e/finance.spec.mjs`，`e2e/support.mjs` 的 `createAccount(…, { nursery })` 与 `readXlsxCells`；`scripts/test-env-setup.mjs` 建四个核验账号并给核验主管设定所属苗圃 `TVQS`；`README.md`、`docs/api.md`（第 7 节）。`docs/deployment.json` 已在编码计划步骤写出，本次未改；`runtime/deployment.json` 的命令与上一交付相同。
- 正在做：无。
- 剩余：无（测试环境部署、独立核验由后续步骤进行）。
- 关键决定：见“偏离计划的说明”；需求之外自定的事项交在结果信封中。
- 下一步：平台准备测试环境（`node scripts/test-env-setup.mjs` 需要新增的机密 `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD`、`VERIFY_FINANCE_PASSWORD`）。

## 验收标准与证据

| 验收标准 | 单元测试 | 集成测试 | 端到端（本机 localhost 已运行） |
| --- | --- | --- | --- |
| AC1 合计 = 各行相加 | `tests/statement.test.mjs` | `tests-integration/statement.test.mjs` | `statement.spec.mjs` 第 1 例 |
| AC2 行应收 = 结算页合计 | — | 同上（逐行比 `…/settlement`） | 同上（点单号打开结算页） |
| AC3 归月、补登、续寄原单、未结算与作废不计入 | 同上 | 同上 | 同上 |
| AC4 拆分三个算例、五项之和 = 应收 | 同上（含 200 张随机单） | 同上 | 同上 |
| AC5 分段与顺序 | 同上 | 同上 | 同上 |
| AC6 断号五种原因 | 同上 | 同上 | 同上 |
| AC7 一起结账 | `tests/checkout-group.test.mjs`、`tests/group-text.test.mjs` | `tests-integration/checkout-group.test.mjs`（`detail` 与单独出园逐字比较） | `group-checkout.spec.mjs`（前台、主管各一次） |
| AC8 不能一起结的情形 | 同上 | 同上 | 同上（暂停中、没有客户资料、不同苗圃） |
| AC9 导出 | `tests/statement-text.test.mjs`、`tests/xlsx-statement.test.mjs` | — | `statement.spec.mjs`（逐行与屏幕比较） |
| AC10 财务只读 | — | `tests-integration/finance.test.mjs` | `finance.spec.mjs` |
| AC11、AC12 主管本苗圃、前台看不到 | `tests/statement.test.mjs` | `tests-integration/statement.test.mjs` | `statement.spec.mjs` 第 4 例 |
| AC13 查看、导出不改结算 | — | 同上（结算响应与表行逐字比较） | 同上 |

本次会话的运行结果：静态检查与构建检查通过（约 3 秒）；单元测试 `node --test tests/` 211 通过、0 失败（约 2 秒）；集成测试 `node --test --test-concurrency=1 tests-integration/` 117 通过、0 失败（约 21 秒，连 dev 库）；新写的端到端用例对着本机 localhost 运行 8 通过、0 失败（statement 4、group-checkout 3、finance 1）；页面有改动的已有用例 checkout、export、void、pause、auth、transfer 共 41 通过、0 失败。未运行全量端到端（由平台准备测试环境时执行），未在测试环境验证。

测试缺口沿用计划第 8.3 节：“用 Excel 打开”（本环境没有 Excel，只核对了文件结构、CRC、样式与单元格）、账号脚本与迁移只由集成测试证明、日志不含客户资料由集成测试与代码阅读证明、并发不撞号由集成测试证明。

## 偏离计划的说明（非实质）

- 计划第 3 步列出的 `src/web/js/checkout-group.mjs` 没有单独建：出园页一起结账这一块的渲染、勾选、逐张预览与确认写在 `src/web/js/checkout.mjs` 中（与原有单张出园共用出园日、错误框与按钮）。行为与计划第 6.4 节相同。
- 对账单的查询参数检查写在 `src/domain/statement.mjs` 的 `parseStatementQuery` 中（规则与 `readQuery` 相同：不认识、重复、空值），以便按计划第 4.6 节的顺序列出 `params`（不认识的在前，其余按 `nursery`、`month`）。
- `lateEntries` 的每项多一个只增的字段 `kind`（`checkout`／`renewal`），页面补登提示据此写“出园”或“续寄”（计划第 6.1 节第 5 项）。
- `repo.upsertAccount` 返回 `{ inserted, nursery }`（保存后的所属苗圃），账号脚本与造数入口据此输出；`src/auth/login.mjs` 在账号有所属苗圃时把它带进登录结果（没有时形状不变，已有单元测试不改）。
- 清理入口删除 `checkout_groups` 时只删不再被任何结算引用的标识（一组的单子都在同一苗圃，实际效果与计划相同）。
- 一起结账 201 响应中 `orders` 按请求顺序（计划只规定了 `GET` 时按单号排列）。
- 新增纯函数：`statement-text.mjs` 的 `addMonthsText`、`format.mjs` 的 `localMinute`（导出时间）、`group-text.mjs` 的 `fillAmount`（预览中保底补足的金额，BigInt 十进制）。
- `docs/api.md` 新增第 7 节写 005 的契约，并在第 5、6 节的表中补了新页面与造数入口的变化。

## 截图清单（`reports/screenshots/`，本机 localhost，业务日期 2027-07-05）

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| `LF-001.png` | 财务的寄养单列表（顶栏“对账单”与“财务”标签、只读说明） | LF-001、LF-014 |
| `LF-002.png` | 月度对账单 1366×900（标题、选择与导出、补登提示、五个数字卡片、图例、表头） | LF-002、LF-003、LF-004 |
| `LF-003.png` | 月度对账单 390 宽（手机） | LF-003 |
| `LF-005.png` | 对账单表格下半部（分段行、断号行与作废醒目、一起结账标识点亮、补登标记、合计行、本月一起结账） | LF-005、LF-006、LF-007 |
| `LF-008.png` | 前台直接打开 `/statements` | LF-008、AC12 |
| `LF-009.png` | 主管看本月没有单子的月份（截至今天的提示、空状态） | LF-009、AC-103、AC-107 |
| `AC-108.png` | 地址上的月份晚于本月（条件不合要求的提示、导出禁用） | AC-101、AC-108 |
| `LF-011.png` | 出园登记页勾选两张单（候选表、不同苗圃禁用、逐张预览、合计条、确认按钮） | LF-011、AC-113 |
| `LF-012.png` | 一起结账结果页 | LF-012 |
| `LF-013.png` | 一起结的单子的结算明细页说明条 | LF-013 |
| `LF-014.png` | 财务打开单子详情（办理按钮禁用、只读说明） | LF-014、AC10 |

与原型逐屏对照后改过一轮：去掉页面上误显示的“null”；图例色块改为样式类（页面的内容安全策略不允许行内样式）。LF-010（Excel 中的样子）无法在本环境截图，见测试缺口。

## 改了哪个用例与理由

没有改动已有的测试用例。本次只新增用例；`e2e/support.mjs` 的 `createAccount` 多一个可选参数，已有调用不受影响。

## 修复说明

本次不是修复核验、评审意见或缺陷。
