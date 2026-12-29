# 实现报告：计费和代管按公司新口径调整

依据：编码计划 `plan.md`（已批准）、规格 `spec.md`、已批准原型 `prototype/`、产品负责人对 R1～R6 的回答与决定 DC-HT-DLV-20261229-39A812193A87-0001。

## 进度

- 已完成：
  - 第 1 步 领域纯函数：`src/domain/rule-versions.mjs`（版本表）；`status.mjs`、`transfer.mjs`、`pauses.mjs`、`billing.mjs` 改为按选定版本计算；`tests/rule-versions.test.mjs`；已有单元测试按计划 8.4 挪年 / 改期望。
  - 第 2 步 接口：`views.mjs`、`routes/orders.mjs`、`db/repo.mjs` 加 `rules`、`custodyStartChange`、待取时的 `transfer` 与 `daysToCustody`；`docs/api.md` 补字段；`tests-integration/rules-version.test.mjs`；已有集成测试按计划 8.4 修改。
  - 第 3 步 页面：`src/web/js/rules-text.mjs`（口径文字）；列表、详情、登记出园、办理续寄、出园结算、转待处置确认页按计划第 6 节加口径说明；`tests/rules-text.test.mjs`；截图 LF-001～LF-008。
  - 第 4 步 端到端：`e2e/rules-version.spec.mjs`（新，13 个用例）；计划 8.4 列出的已有端到端用例；README。
- 正在做：无。
- 剩余：无。
- 关键决定：见“偏离计划的说明”与“自定的显示做法”。
- 下一步：交测试环境部署与核验。

## 改了什么

| 模块 | 改动目的 |
| --- | --- |
| `src/domain/rule-versions.mjs`（新） | 两版口径冻结版本表（大盆 40/35 厘米、第 8/6 个养护日起代管），`rulesOn(date)` 以 2027-03-01 为界；`rulesForOrder`（已结束看出园日，其余看今天）；`rulesView` |
| `src/domain/status.mjs` | 代管开始日按版本的 `custodyFromDay` 数；待取状态加 `daysToCustody`；新增 `custodyStartChange`（FR-016） |
| `src/domain/transfer.mjs` | 最早可转日期 = 第 `custodyFromDay + 30` 个养护日；待取的单子也返回三条条件（FR-008） |
| `src/domain/pauses.mjs` | “状态不能退回”按今天的版本判断（FR-010，待处置的单子同样，按产品负责人决定不另设分支） |
| `src/domain/billing.mjs` | `settle` 按出园日的版本取大盆界线与代管开始日；新增 `settlementRules`；保存形状不变 |
| `src/server/views.mjs`、`routes/orders.mjs`、`db/repo.mjs` | 列表 `rules`；详情 `order.rules`、`order.custodyStartChange`、盆 `isLarge` 跟随版本；预览、确认、读取结算的响应加 `settlement.rules`（不写库） |
| `docs/api.md` | 新增第 3.0 节口径版本，补各接口字段 |
| `src/web/js/rules-text.mjs`（新）、`dom.mjs`（`parts()`） | 全部口径文字，按接口字段拼出 |
| `settlement-view.mjs`、`checkout.mjs`、`renew.mjs`、`settlement.mjs` | 结算明细顶部口径说明条（区域“口径版本”）、合计旁版本简写、出园日/续寄日分界说明、新单说明 |
| `orders.mjs`、`order.mjs`、`order-parts.mjs`、`progress.mjs`、`transfer.mjs` | 列表/详情状态判断口径一行、代管起算对比、盆栽区大盆说明、结算区版本、待取时的转待处置区、“n 天后转代管”用 `daysToCustody`、条件说明写完整日期、确认页注明版本与代管起算日 |
| `src/web/style.css` | `.ver.v1` / `.ver.v2`、`.rules-note`、`.rules-line`、`.boundary`，窄屏下说明条纵向排列 |
| `README.md` | “已有功能”补一句两版口径按日期选用 |

数据结构、依赖声明、部署声明、Dockerfile、`scripts/` 未改。

## 验收标准与证明

单元测试 `tests/`：132 通过、0 失败；集成测试 `tests-integration/`：75 通过、0 失败；本次新写与改动的端到端用例（对本机 `localhost:8080`）：45 通过、0 失败。

| 验收标准 | 单元（`tests/rule-versions.test.mjs` / `rules-text.test.mjs`） | 集成（`tests-integration/rules-version.test.mjs`） | 端到端（`e2e/rules-version.spec.mjs`） |
| --- | --- | --- | --- |
| AC1 | “AC1：出园日 2027-03-10，35 厘米…” | “AC1、AC2、AC9：…” | “AC1、AC2、AC9：…” |
| AC2 | “AC2：新口径整单合计 88.7…” | 同上 | 同上 |
| AC3 | — | “AC3、AC-103、IMP-2：上一版代码保存的结算原样返回…”（写入由改动前代码生成的 detail，逐字段相同） | “AC3、AC-103：…”（以 02-25 确认的结算代替，计划 8.3 测试缺口） |
| AC4 | “AC4：新口径 06-06 待取…” | “AC4、AC-102：…” | “AC4、AC-102：…” |
| AC5 | “AC5：06-03～06-05 暂停后…” | “AC5：…” | “AC5：…” |
| AC6 | “AC6：跨 3 月 1 日的单子…” | “AC6：…” | “AC6：…” |
| AC7 | “AC7：新口径最早可转 2027-07-07…” | “AC7：主管 07-06 转待处置被拒…” | “AC7：主管 07-06 …” |
| AC8 | — | “AC8、AC-107：续寄按续寄日选口径…” | “AC8、AC9：续寄日 03-05 …” |
| AC9 | `rules-text.test.mjs` “FR-013、AC6、AC9…”“FR-014、FR-021…” | “AC1、AC2、AC9” | “AC1、AC2、AC9”“AC8、AC9”“AC11” |
| AC10 | “AC10、FR-020：版本对象冻结…” | “AC10、AC-108：…不能借查询参数改版本” | “AC10、AC-108、LF-009：…没有选择口径的控件” |
| AC11 | “AC11：同一张单出园日 02-28 …” | “AC11：03-02 补登出园日…” | “AC11：03-02 补登出园日…” |
| AC12 | “AC12：约定取回日 02-10 …”；`rules-text` “AC12 细化…” | “AC12、AC-104：…” | “AC12、AC-101、AC-104：…” |
| AC-101 | “AC-101：约定取回日 02-22 …” | “AC-101：…” | 同 AC12 |
| AC-104 / AC-105 / AC-106 | 对应同名用例 | 对应同名用例 | 对应同名用例 |
| AC-107 | — | “AC8、AC-107” | “AC-107：…” |

只能由人确认的（计划 8.3）：AC3 / IMP-2 中“由上一版代码在上线前保存的结算”在测试环境造不出来，集成测试以改动前代码生成的 detail 直接写库证明；“服务没有读任何口径配置”只能看代码（`rule-versions.mjs` 只有冻结常量，依赖声明未新增配置）。

## 偏离计划的说明（非实质）

- 单元测试挪年时，除计划 8.4 列出的用例外，另有两个共用同一夹具的用例一并挪到 2026 年、期望不变：`tests/status.test.mjs`“AC-05：暂停不改变状态…”（共用 `ac4`）、`tests/transfer.test.mjs`“AC11(d)：5/30 的通知不计入”（共用 `order`）。`tests/pauses.test.mjs` 的两个用例在用例内用 2026 年的局部 `order` 挪年，没有改动文件里其他用例共用的夹具。
- `tests-integration/pauses.test.mjs` 挪年的两个用例用 2026 年的造数参数 `Y2026`，其余用例不动。
- `e2e/transfer.spec.mjs` 的 `custodyOrder` 改为按第一个通知日期取年份，以便只挪计划列出的三个用例。
- 列表与详情的判断口径一行中，版本名称按原型放在版本标签（`span.ver`）里显示全称（计划 7.2 写“版本简写标签”，原型写全称；文字内容与计划第 6 节一致）。
- 接口在 `repo.checkoutOrder` / `renewOrder` 的返回值上附 `rules`（与计划第 2 步一致）；`GET …/settlement` 读出单子后现算 `rules`。
- 条件“代管满 30 个养护日”的说明中最早可转日期加粗显示（原型写法）。

## 截图清单（`reports/screenshots/`，均为 2026-12-29 本机最终版本）

| 文件 | 页面与业务日期 | 检查点 / 验收标准 |
| --- | --- | --- |
| `LF-001.png` | 登记出园（03-10，35 / 34.9 厘米），桌面 1366 | LF-001；AC1、AC9 |
| `LF-002.png` | 出园结算页（02-25 出园，03-10 打开），桌面 | LF-002；AC3 |
| `LF-003.png` | 办理续寄（续寄日 03-05），桌面 | LF-003；AC8 |
| `LF-004.png` | 列表“代管”筛选（03-01），手机宽 390 | LF-004；AC-102 |
| `LF-005.png` | 详情（约定取回日 02-10，03-01），桌面 | LF-005；AC12、FR-016 |
| `LF-006.png` | 详情盆栽区（02-17，36 厘米不是大盆），桌面 | LF-006；FR-017 |
| `LF-007.png` | 详情转待处置区（02-17 待取），桌面 | LF-007；AC12、AC-104 |
| `LF-008.png` | 已结束单子详情（老口径标签；与 LF-001 的新口径标签对照） | LF-008；AC-103 |

LF-009（没有选择口径的控件）为“没有某物”，由端到端用例断言，不另截图。与原型逐屏对照后修改一轮（最早可转日期加粗），结束前重截全部截图。

## 改了哪个用例与理由

全部按计划 8.4（挪年或改期望），另见上面“偏离计划的说明”中多挪的三处。端到端：`status.spec.mjs` 整文件挪年并把“明天转代管”改为“1 天后转代管”；`checkout.spec.mjs` AC2 移到 2027 年 2 月、AC7/AC8 挪年；`list.spec.mjs` C 单约定取回日改为 07-04；`transfer.spec.mjs` AC10、AC11(a)、AC11 多条挪年并改条件说明文字；`pause.spec.mjs` 两个用例挪年并改文字；`renew.spec.mjs` 改期望（100.0、132.0、加价段）。冒烟集 SMK-001、SMK-002 的命令不变，断言含义不变（仍证明出园结算与转待处置主流程）。

## 需要产品负责人在验收时知悉

RISK-7（产品负责人已决定不回退规格）：2027-03-01 以前转入待处置的单子，3 月 1 日以后修改暂停回园日时，“状态不能退回”按新口径判断；这类单子状态进度条上代管项的开始日在 3 月 1 日向前挪 2 天。单元测试“FR-010：待处置的单子按今天的版本判断”记录了这一行为。
