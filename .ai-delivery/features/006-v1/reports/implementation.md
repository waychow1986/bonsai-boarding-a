# 实现报告：代管时点按公司最新口径调整（第 3 版口径，2027-09-01 起）

依据：已批准的编码计划 `plan.md`、已接受规格 `spec.md`、已确认意图第 2 版（AC1～AC12），以及人的决定 DC-HT-DLV-20261229-4F070A2285A4-0001（结算所用口径版本存库，技术负责人“按你的推荐”）。本次没有原型；按意图第“界面”一节，本次不算有界面。

与团队口径的差异：技能 plant-boarding-rules 写“第 1～5 个待取，第 6 个起代管”。本次按 Q1 的回答与规格，2027-09-01 起改为第 1～3 个养护日待取、第 4 个起代管；其余条款不变。

## 进度

- 已完成：
  - 第 1 步（领域）：`src/domain/rule-versions.mjs` 加第 3 版（2027-09-01 起，`custodyFromDay: 4`，其余与第 2 版相同）；`rulesOn` 在三版中选；新增 `rulesByVersion`、`legacySavedRules`、`savedRules`、`previousRules`、`effectiveFromOf`；`rulesForOrder` 对已结束的单子按保存的版本；文件头注释按 D-1 改写。`status.mjs` 的 `custodyStartChange` 改为比较今天的版本与它的上一版。`billing.mjs` 的 `settlementRules` 加可选第三参（保存的版本）。`transfer.mjs` 只改注释。
  - 第 2 步（页面文字与样式）：`src/web/js/rules-text.mjs`（`RULES_V3_FROM`、第 3 版的结算说明句、两处分界说明、对比提示按版本选措辞）；`order.mjs` 把 `order.rules` 传给 `custodyChangeParts`；`style.css` 加 `.ver.v3`、`.rules-note.v3`（绿色系）。
  - 第 3 步（库与接口）：`schema.sql` 末尾加 `settlements.rules_version smallint NULL` 与约束 `settlements_rules_version_known`；`repo.mjs` 的 `saveSettlement` 写入 `rulesOn(结算日期).version`，单子读出时带 `settledRulesVersion`；新增 `getSavedSettlement`；结算明细接口的 `rules` 改按保存的版本。
  - 第 4 步（测试、文档）：单元 `tests/rules-v3.test.mjs`（U-1～U-14）与金标准 `tests/fixtures/rules-v3-gold.json`；集成 `tests-integration/rules-v3.test.mjs`（I-1～I-10）；端到端 `e2e/rules-v3.spec.mjs`（E-1～E-12）；按计划 8.4 修改三个已有测试文件；`docs/api.md`（3.0、3.2、3.6、第 4 节）与 `README.md` 改为三版。`docs/deployment.json` 在编码计划步骤已写好，本次没有改；`runtime/deployment.json` 的命令与上一交付相同。
- 正在做：无。
- 剩余：无。测试环境部署与独立核验在后续步骤进行。
- 关键决定：见“偏离计划的说明”。需求之外自定的事项写在结果信封里。
- 下一步：平台重新准备测试环境（已修正 `e2e/finance.spec.mjs` 的断言，见“修复说明”）。

## 验收标准与证据

| 验收标准 | 单元测试 | 集成测试 | 端到端（已在本机 localhost 运行） |
| --- | --- | --- | --- |
| AC1 第 3 版状态 | U-2 | — | E-1 |
| AC2 暂停不计入 | U-3 | — | E-2 |
| AC3 金额 104.0 | U-4 | I-2 | E-3 |
| AC4 按出园日整单选版本 | U-5 | I-3 | E-4 |
| AC5 续寄、一起结账 | — | I-4 | E-5 |
| AC6 早于 2027-09-01 的结果不变 | U-6（金标准） | I-3 | E-4（08-31 部分） |
| AC7 / AC-107 已结算的单不变 | U-13 | I-5、I-1 | — （测试缺口，见计划 8.3） |
| AC8 结算明细写明第 3 版 | U-4、U-14 | I-2 | E-3 |
| AC9 状态不退回 | U-7（逐日扫描） | I-6（待处置单） | E-6 |
| AC10 最早可转 10-14 | U-8 | I-7 | E-7 |
| AC11 标签、计数、导出一致 | — | I-6 | E-8 |
| AC12 没有切换入口 | U-1 | I-9 | E-9 |
| AC-102、AC-103 | U-9 | — | — |
| AC-104 | U-10 | — | E-10 |
| AC-105 | U-11 | I-8 | E-11 |
| AC-106 | — | I-5（对账单部分） | — |
| AC-108 | — | I-6 | E-8 |
| AC-109 | U-1 | I-9 | E-9 |
| AC-110 | — | I-10 | 已有 `finance.spec.mjs` |
| FR-021 对比提示 | U-12、U-14 | — | E-12 |

本次会话的运行结果：

- 静态检查 `node scripts/check.mjs` 通过，约 3 秒；构建检查 `node scripts/build-check.mjs` 通过，不到 1 秒。
- 单元测试 `node --test tests/`：225 个通过、0 个失败，约 2 秒。改动前的基线是 211 个，新增 14 个。
- 集成测试 `node --test --test-concurrency=1 tests-integration/`：127 个通过、0 个失败，约 22 秒，连接 dev 库。新增 10 个。
- 端到端（本机 localhost，dev 库）：新写的 `e2e/rules-v3.spec.mjs` 12 个通过，连跑两次。连同相关的已有用例（rules-version、checkout、renew、group-checkout、transfer、statement、finance、status、pause）一起运行，共 60 个通过、0 个失败，约 19 秒。
- 没有运行全量端到端，由平台在准备测试环境时执行。也没有在测试环境中验证过。

## 偏离计划的说明（非实质）

- **结算明细读取函数**：计划第 3 步要把 `repo.getSettlement` 的返回改为 `{ detail, rulesVersion }`，理由是“唯一调用者是结算明细路由”。实际上已有集成测试 `tests-integration/migrate.test.mjs`、`tests-integration/repo.test.mjs` 也直接调用它，并断言返回的是 `detail`。为了不改这两个测试（它们不在计划 8.4 的 `testChanges` 里），`getSettlement` 保持原样，另加 `getSavedSettlement` 返回 `{ detail, rulesVersion }`，只由结算明细路由使用。接口行为与计划第 5.2 节相同。
- **金标准的存放**：计划 8.2 写的是把改动前代码的输出“逐字写进 `tests/rules-v3.test.mjs` 作为常量”。输出约 34 KB，所以改存为 `tests/fixtures/rules-v3-gold.json`，由测试读入；集成测试 I-3、I-5 也读这份文件。它是在改代码前用提交 490f828 的 `settle()`、`settlementRules()` 生成的，共 10 组：9 组出园日早于 2027-09-01，覆盖第 1 版、第 2 版、跨 2027-03-01、带暂停、待处置加价、保底、大盆界线 34.9／35／40 厘米、多盆取整；另有 1 组是“上线前按第 2 版保存、出园日 2027-09-05”的结算，供 I-5 使用。
- **新增辅助函数**：`rule-versions.mjs` 另加了 `previousRules`、`effectiveFromOf`，供 `custodyStartChange` 使用（计划 4.3 的规则写成函数）。
- **E-10 的文字**：计划写“预计 9 月 4 日”，页面上现有的写法是“代管预计 2027-09-04”。用例按页面的现有写法断言。

## 截图清单

本次不算有界面（意图“界面”一节），规格没有观感检查点，所以 `reports/screenshots/` 下没有截图。会话中在 localhost 按 1366×900 看过一次第 3 版结算明细页（顶部“口径版本”区、合计旁的“第 3 版”标签都是绿色系，能和第 1、2 版区分），没有发现问题。

## 改了哪些已有用例与理由

按计划 8.4 改了以下三个文件，其余已有测试没有改：

- `tests/rule-versions.test.mjs`：第一个用例的标题加上“2027-09-01 起第 3 版”；`rulesOn('2030-01-01').version` 的期望由 2 改为 3，因为 2030 年落在第 3 版范围内。
- `tests/rules-text.test.mjs`：`CHECKOUT_BOUNDARY`、`RENEW_BOUNDARY` 的逐字期望改为计划第 6 节的新句，加上了 2027-09-01 这个分界。
- `e2e/rules-version.spec.mjs`：`#checkout-boundary`（冒烟 SMK-005 运行的用例）和 `#renew-boundary` 两处的逐字期望改为新句，理由同上。

`tests-integration/rules-version.test.mjs`（上线前保存的结算原样返回、按出园日标为第 1 版）没有改，原样通过。

## 回退

见计划第 10 节：回退合并提交并重新部署即可，`settlements.rules_version` 列可以留在库中。2027-09-01 以后回退的业务后果和处置建议也写在那一节。

## 修复说明：准备测试环境时 `e2e/finance.spec.mjs` AC10 失败（用例错，不是产品错）

- **现象**：平台准备测试环境时，`functionalTests[0]`（全量端到端）两次都只有这一条失败。失败在第 65 行，财务的 9 个写请求和 PATCH 都按预期返回了 403，`finance_read_only`，但前后两次读到的单子详情不完全相同。差别只在 `order.moveTargets`：第一次少了 `TTP3F6`，第二次少了 `TGX7F3`、多了 `TYMDJL`。两次检查期间，同一环境上都在并行跑冒烟（SMK-001、SMK-002），用的是同一份数据。
- **根因**：`moveTargets` 是“系统中除本单所在苗圃外的全部苗圃”（`src/server/views.mjs` 第 147 行，005 的 A-8），会随环境里别的用例新建、清理苗圃而变。原用例拿整份详情做前后比较，相当于按环境里的全量列表做比较，不符合“断言只核对自己造的数据”的要求。产品行为没有问题：单子本身的字段（状态、暂停、通知、结算等）前后都一样。
- **改法**（只改这一条用例，产品代码不改）：前后两次比较前先去掉 `order.moveTargets`；每次都另外核对 `moveTargets` 里有本用例自己造的苗圃 `L`。“直接提交被拒绝、单子不变”这一判定的含义没变。
- **可能影响的验收标准**：只有 005 的 AC10（本交付的对照表里写作 AC-110）；本交付的 AC1～AC12 不受影响。
- **修改前后的测试结果**：
  - 修改前：本机没能复现。用旧用例和 export、customers、statement 三个会建苗圃的用例并行跑，各重复 3 次，60 个都通过，约 26 秒。失败跟并发时机有关，证据是平台日志里的两份差异。
  - 修改后：同一组合各重复 3 次，60 个通过，约 20 秒。`finance`、`void`、`rules-v3` 各重复 2 次，36 个通过，约 11 秒。
- 本次会话还跑了：静态检查、构建检查都通过；单元测试 225 个通过，约 2 秒；集成测试 127 个通过，约 21 秒，连接 dev 库。全量端到端没有在会话里跑，测试环境也没有验证过。
