# 编码计划：代管时点按公司最新口径调整（第 3 版口径，2027-09-01 起）

依据：已确认意图第 2 版（AC1～AC12）、已接受规格 `spec.md`（FR-001～FR-022、BR-1～BR-3、ER-1～ER-2、AC-101～AC-110）、系统现状 `.ai-delivery/system-current.md`（下称“现状”，Vn 指产品层“计费与代管的口径版本”，“第 n 条”指产品层业务规则）。本次没有原型。

本计划只写本次改什么；现状中的模块划分、代码约定、测试三层、造数与清理入口、测试时钟、测试身份、日志与部署方式全部沿用，不再复述。

与团队口径的差异（技能 plant-boarding-rules“状态”第 3 项写“第 1～5 个待取，第 6 个起代管”）：本计划按 Q1 的回答与规格 G-4，2027-09-01 起第 1～3 个养护日待取、第 4 个起代管。团队口径中其余条款（大盆 35 厘米、倍率 1.5、加价翻倍、保底 3 天、满 30 个代管养护日、通知条件、整单取整到角）照旧。

## 1. 总体做法

1. 在 `src/domain/rule-versions.mjs` 增加第 3 版（生效日 2027-09-01，`custodyFromDay: 4`，其余与第 2 版相同），`rulesOn(date)` 按日期在三版中选。计费、状态、转待处置条件、暂停“不能退回”的判断、列表筛选与计数、导出筛选、对账单断号行的当前状态都已经从 `rulesOn` / `rulesForOrder` 取版本（现状“代码约定”第 4 条），因此只要版本表正确，这些地方从 2027-09-01 起自动按第 3 版算（FR-002～FR-008、FR-011～FR-018）。
2. 状态不退回（FR-015、AC9）不需要新机制：第 3 版的代管开始日不晚于第 2 版（`custodyFromDay` 4 < 6），最早可转日期也不晚于第 2 版（34 < 36），所以按“今天所在版本”算出的状态在 2027-08-31 → 2027-09-01 只会前进不会后退；已转待处置的单子状态不看口径（`status.mjs` 先判断 `transferredOn`）。第 4.5 节给出逐项论证与守护测试。
3. **已保存结算的口径版本改为记在库里**（新列 `settlements.rules_version`）。原因：现在结算页显示的版本是读取时按保存的出园日现算的（现状 V3）。如果本次在 2027-09-01 以后才上线，上线前按第 2 版保存、出园日不早于 2027-09-01 的结算，上线后会被现算成“第 3 版”，违反 FR-009、AC7、AC-107。新列只在确认出园、一起结账、续寄时写入；上线前已有的行该列为空，读取时按上一版代码的规则（出园日不早于 2027-03-01 为第 2 版，否则第 1 版）认定，与上一版代码当时的计算完全一致。
4. 页面文字只在 `src/web/js/rules-text.mjs` 增补（现状“代码约定”：口径文字集中在这里），样式加 `v3` 两条（FR-019～FR-021）。
5. 不新增接口、页面、错误码、查询参数、配置项、环境变量或依赖（FR-022、BR-1、ER-1）。

## 2. 改哪些文件与顺序

按下面顺序做，每一步完成后 `node --test tests/` 应全绿（第 3 步起另跑集成测试）。

### 第 1 步：口径版本与领域纯函数（FR-001～FR-004、FR-011、FR-015～FR-017、FR-021）

| 文件 | 改动 |
| --- | --- |
| `src/domain/rule-versions.mjs` | 加 `RULES_V3_FROM = '2027-09-01'` 与冻结对象 `V3`；`RULE_VERSIONS` 变为 `[V1, V2, V3]`；`rulesOn` 三段选择；新增 `rulesByVersion(n)`（1/2/3 → 版本对象，其他 → `null`）；文件头第 2 行注释“版本只由日期决定：不存库……”改为“选用版本只由日期决定；已结算单子所用版本存于 `settlements.rules_version`（计划 006 D-1，技术负责人已接受此约定变更）”；`legacySavedRules(checkOut)`（上线前保存的结算所用版本：`checkOut >= '2027-03-01' ? V2 : V1`）、`savedRules(version, checkOut)`（`rulesByVersion(version) ?? legacySavedRules(checkOut)`）；`rulesForOrder(order, today)` 改为：已结束的单子取 `savedRules(order.settledRulesVersion, order.checkOut)`，其余仍 `rulesOn(today)`。细节见 4.1。 |
| `src/domain/status.mjs` | `custodyStartChange(order, today)` 通用化为“今天所在版本与它的上一版”之间的对比（见 4.3）；返回形状 `{ current, previous }` 不变。 |
| `src/domain/billing.mjs` | `settle()` 不改（已按 `rulesOn(checkOut)`）；`settlementRules(order, checkOut, savedVersion)` 增加可选第三参：给了（含 `null`）时按 `savedRules(savedVersion, checkOut)`，没给时按 `rulesOn(checkOut)`（预览、刚确认的响应）。见 4.2。 |
| `src/domain/transfer.mjs`、`src/domain/pauses.mjs` | 不改代码（已按 `rulesForOrder` / `rulesOn(today)`）；只更新文件头注释中的“两版”说法。 |

### 第 2 步：页面文字与样式（FR-019～FR-021、AC8）

| 文件 | 改动 |
| --- | --- |
| `src/web/js/rules-text.mjs` | 加 `RULES_V3_FROM`；`settlementNoteParts` 增第 3 版的说明句；`CHECKOUT_BOUNDARY`、`RENEW_BOUNDARY` 加 2027-09-01 分界；`custodyChangeParts(change, rules)` 按 `rules.version` 选措辞（第 2 版沿用原句）。逐字写法见第 6 节。 |
| `src/web/js/order.mjs` | 调用 `custodyChangeParts(order.custodyStartChange, order.rules)`（多传一个参数，其他不变）。 |
| `src/web/style.css` | 加 `.ver.v3`、`.rules-note.v3` 两条颜色规则（与 `v1`、`v2` 并列，区别于两者）。 |

`settlement-view.mjs`、`orders.mjs`、`checkout.mjs`、`renew.mjs`、`transfer.mjs`、`progress.mjs` 不改：版本标签与样式类都按 `rules.version` / `rules.name` / `rules.shortName` 生成（现状“代码约定”），第 3 版自动显示为 `ver v3`、“第 3 版”。

### 第 3 步：库与接口（FR-005、FR-007、FR-009、FR-010、FR-020）

| 文件 | 改动 |
| --- | --- |
| `src/db/schema.sql` | 末尾追加 `ALTER TABLE settlements ADD COLUMN IF NOT EXISTS rules_version smallint NULL;` 与约束 `settlements_rules_version_known`（`CHECK (rules_version IS NULL OR rules_version IN (1, 2, 3))`，照现有写法先查 `pg_constraint` 再加）。见第 3 节。 |
| `src/db/repo.mjs` | `saveSettlement` 多写一列 `rules_version = rulesOn(settlement.checkOut).version`（单张出园、一起结账、续寄三处都经它，不改调用处）；`ORDER_COLUMNS` 加 `(SELECT s.rules_version FROM settlements s WHERE s.order_id = o.id) AS settled_rules_version`，`toOrder` 映射为 `settledRulesVersion`（没有结算时 `null`）；`getSettlement` 改为返回 `{ detail, rulesVersion }`（内部函数，唯一调用者是结算明细路由）。 |
| `src/server/routes/orders.mjs` | `GET /api/v1/orders/{id}/settlement`：`rules` 改为 `settlementRules(order ?? detail, detail.checkOut, rulesVersion)`；响应形状不变。 |
| `src/server/views.mjs` | 不改代码：`orderRulesView`、`potView`、`orderDetailView` 都经 `rulesForOrder`，已结束单子自动按保存的版本。 |
| `src/domain/statement.mjs` | 不改：对账单金额与拆分只读保存的结算（FR-010），断号行的当前状态经 `orderStatus`（FR-018）。 |

### 第 4 步：测试、文档与声明

| 文件 | 改动 |
| --- | --- |
| `tests/rules-v3.test.mjs`（新） | 第 8.2 节列出的单元用例。 |
| `tests-integration/rules-v3.test.mjs`（新） | 第 8.2 节列出的集成用例（含迁移、保存版本、上线前结算原样）。 |
| `e2e/rules-v3.spec.mjs`（新） | 第 8.2 节列出的端到端用例。 |
| `tests/rule-versions.test.mjs`、`tests/rules-text.test.mjs`、`e2e/rules-version.spec.mjs` | 按第 8.4 节修改已有断言（`testChanges`）。 |
| `docs/api.md` | 3.0 节“口径版本”改为三版（第 5 节的内容）；结算明细接口说明 `rules` 按保存的版本。 |
| `README.md` | 说明口径版本的一句（`README.md:11`）改为三版。 |
| `docs/deployment.json` | 只改 `services[0].description` 中“第 1／2 版”为“第 1～3 版”（第 9.2 节）。 |
| `.ai-delivery/features/006-v1/runtime/deployment.json`（新） | 开发者命令，与上一交付相同（第 8.1 节）。本步骤已写出。 |

不改：`docs/dependencies.json`、`Dockerfile`、`.github/**`、`scripts/**`、造数与清理入口、`package.json`（不新增依赖，版本号由实现按惯例决定是否升）。

## 3. 数据模型

只改一张表，加一列；不建新表，不改已有列与已有行的取值。

| 表 | 新列 | 类型与约束 | 写入时机与取值 | 读取 |
| --- | --- | --- | --- | --- |
| `settlements` | `rules_version` | `smallint NULL`；约束 `settlements_rules_version_known`：`rules_version IS NULL OR rules_version IN (1, 2, 3)` | 本次上线后的每次确认出园、一起结账（每张单）、续寄（原单）在同一事务内与结算一起写入，取值为 `rulesOn(结算日期).version`，即算这份结算时实际用的版本（结算日期为出园日或续寄日） | 详情（`loadOrder` 经子查询读出为 `order.settledRulesVersion`）、结算明细接口（`getSettlement`） |

- 上线前已有的行：该列为 `NULL`，不回填、不重算（FR-009）。读取时 `NULL` 一律按上一版代码的规则认定：`check_out >= 2027-03-01` 为第 2 版，否则第 1 版（`legacySavedRules`）。这与上一版代码保存这些行时实际用的版本相同，所以上线前保存的结算所示版本与上线前逐字相同，包括“上线晚于 2027-09-01、出园日不早于 2027-09-01、按第 2 版保存”的行（AC7、AC-107）。
- 不回填的理由：回填要在每次启动时执行一条 `UPDATE`，且与“空值按旧规则认定”效果相同；空值认定还覆盖滚动部署期间旧版本实例写入的行（旧代码不写这一列，算的也正是第 1／2 版）。
- `detail`（`jsonb`）仍只存 `settle()` 的结果，不写版本（现状 V3、003 计划 D-3 的做法不变），因此 `detail` 与上线前逐字相同。
- 迁移：`schema.sql` 末尾追加，启动时照现有方式在 advisory lock 下执行，可重复执行（`ADD COLUMN IF NOT EXISTS`；约束先查 `pg_constraint` 再加）。只加可空列，PostgreSQL 不重写表，已有行与已有约束不受影响。
- 对账单（`listStatementRows` 等）不读这一列，应收与拆分照旧来自 `total` 与 `detail`（FR-010、AC-106）。

## 4. 规则的实现口径

### 4.1 版本表与选择（`src/domain/rule-versions.mjs`；FR-001～FR-004、FR-022）

| 版本 | 适用日期 | `name` | `shortName` | `largePotCm` | `custodyFromDay` | 待取的养护日 | 最早可转待处置（无暂停） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 早于 2027-03-01 | 老口径（第 1 版）（不变） | 第 1 版（不变） | 40 | 8 | 第 1～7 个 | 约定取回日 + 38 天 |
| 2 | 2027-03-01～2027-08-31 | 新口径（第 2 版，2027 年 3 月 1 日起）（不变） | 第 2 版（不变） | 35 | 6 | 第 1～5 个 | + 36 天 |
| 3 | 2027-09-01 及以后 | 第 3 版口径（2027 年 9 月 1 日起） | 第 3 版 | 35 | 4 | 第 1～3 个 | + 34 天 |

- `rulesOn(date)`：`date >= '2027-09-01'` → V3；`date >= '2027-03-01'` → V2；否则 V1。日期为苗圃时区的日历日字符串（BR-3，沿用 `dates.mjs`）。
- 版本对象照旧 `Object.freeze`；没有配置、环境变量、请求参数能改变选择（FR-022、AC-109）。
- 代管开始日 = `nthCountedDayAfter(pickupDate, custodyFromDay, 有效暂停)`，第 3 版即约定取回日次日起第 4 个不是暂停日的日子（FR-002）；最早可转日期 = 第 `custodyFromDay + 30` = 34 个（FR-004）。两者都是现有函数，按版本参数计算，不改。
- `CUSTODY_DAYS_BEFORE_TRANSFER` 仍为 30（三版相同）。
- `rulesForOrder(order, today)`：
  - 未结束（含已作废）：`rulesOn(today)`（FR-011，不变）；
  - 已结束且 `order.settledRulesVersion` 有这个键（从库读出的单子，值为 1/2/3 或 `null`）：`savedRules(order.settledRulesVersion, order.checkOut)`；
  - 已结束但没有这个键（纯函数测试里的对象）：`rulesOn(order.checkOut)`，与现在相同。
- `rulesView(rules)` 形状不变，`effectiveFrom` 照旧固定为 `'2027-03-01'`（见第 12 节 D-3）。

### 4.2 结算选哪一版（`billing.mjs`、`repo.mjs`；FR-005～FR-009、AC3～AC7、AC-101）

- 计算：`settle(order, checkOut)` 不变，整单按 `rulesOn(checkOut)`；出园预览、确认出园、一起结账每张单、续寄预览与确认（原单按续寄日）都走它，所以选哪一版只看所填日期、与哪天点确认无关（FR-006），预览与确认同一结果（FR-008），一起结账每张单与单独出园相同（FR-007）。
- 写入：`saveSettlement` 写 `rules_version = rulesOn(settlement.checkOut).version`。
- 响应中的 `rules`：
  - 预览、刚确认的出园／续寄响应：`settlementRules(order, date)`（按日期，与计算一致）；
  - 结算明细接口：`settlementRules(order, checkOut, rulesVersion)`，按保存的版本；`custodyStart` 按该版与该单有效暂停现算（已结束单子的暂停不能再改，结果稳定）。
- 详情中已结束单子的 `order.rules`、盆栽 `isLarge`、`timeline` 的代管项、结算摘要旁的版本：都经 `rulesForOrder` → 保存的版本。

### 4.3 新旧对比提示 `custodyStartChange`（`status.mjs`；FR-021、规格 7.4）

通用化为：
- `current = rulesOn(today)`；`current` 为第 1 版时返回 `null`；
- `previous` = `current` 的上一版（第 2 版的上一版是第 1 版，第 3 版的上一版是第 2 版）；
- 单子已作废、已结束或已转待处置，或约定取回日不早于 `current` 的生效日（第 2 版 2027-03-01、第 3 版 2027-09-01）时返回 `null`；
- 否则返回 `{ current: 代管开始日(current), previous: 代管开始日(previous) }`，都按有效暂停顺延。

结果：
- 2027-03-01～2027-08-31 与现在逐字相同；
- 2027-09-01 起，约定取回日早于 2027-09-01 的未结束单子显示第 3、2 版之间的对比；约定取回日早于 2027-03-01 仍未结束的单子也只比第 3 版与第 2 版（上一版），不再显示第 1 版的日期。
- 只作辅助显示，不影响状态与金额。

### 4.4 未结束单子的状态与条件（FR-011～FR-018；不改代码）

以下都已按 `rulesForOrder(order, today)` / `rulesOn(today)` 计算，第 3 版加入后自动生效，本次只加测试守护：
- 状态、`overdueDays`、`daysToCustody`、`postponedDays`、`custodyDay`（`status.mjs`）；
- 状态进度条代管项的 `since` / `expectedOn`（`timeline`）；
- 转待处置三条条件中 `custody_days` 的 `earliestOn`，及确认转入时事务内按当天重算（`transfer.mjs`、`repo.transferOrder`；FR-013、AC10）；
- 列表每行状态、各标签计数、状态筛选、按状态排序，导出的状态筛选（`routes/orders.mjs` 先算状态再筛；FR-012、FR-014、AC11）；
- 对账单断号行“尚未结算（附当前状态）”（FR-018）；
- 登记暂停、修改回园日的 `status_regress` 判断按 `rulesOn(today)`（FR-016、AC-105）；
- 2027-09-01 以前仍按第 2 版（FR-017、AC-104），因为 `rulesOn` 对 2027-08-31 返回第 2 版。

### 4.5 状态不退回的论证（FR-015、AC9）

对同一张未结束、未转待处置的单子，记 S₂、S₃ 为第 2、3 版的代管开始日（同一组有效暂停）。`nthCountedDayAfter` 对 n 单调不减，n=4 < 6，所以 S₃ ≤ S₂：
- 2027-08-31 及以前：状态按 S₂；2027-09-01 及以后：按 S₃。设某天 t₁ ≤ 2027-08-31 已是代管（t₁ ≥ S₂），则任何 t ≥ 2027-09-01 都有 t > t₁ ≥ S₂ ≥ S₃，仍是代管；之后每一天 t 都 ≥ S₃，不会回到待取。
- 待取／在养的判断只看约定取回日，与版本无关。
- 已转待处置：`orderStatus` 先判断 `transferredOn`，与版本无关，9 月 1 日前后都是待处置（AC9 后半句）。
- 暂停改变 S₃ 只经登记暂停／修改回园日，而这两处的 `status_regress` 已按今天的版本（第 3 版）拦住会退回的情形（FR-016）；撤销暂停只会让开始日提前。

单元测试按日逐日扫描 2027-08-20～2027-10-31 验证“出现过代管后不再出现待取”（第 8.2 节 U-7）。

### 4.6 金额

不变：BigInt 定点十进制、逐盆不取整、整单取整到角（现状第 13 条、BR-2）。第 3 版只改变代管加价日从哪天开始。

## 5. 接口契约

契约位置不变：`docs/api.md`。本次**不新增、不删除**任何路径、查询参数、请求字段、错误码；未识别查询参数的处理（400 `invalid_query`，`unknown`）照旧。变化只在下面几个取值。

### 5.1 口径版本的形状（`docs/api.md` 3.0 节改写为）

```text
RulesView = {
  "version": 1 | 2 | 3,
  "name": "老口径（第 1 版）" | "新口径（第 2 版，2027 年 3 月 1 日起）" | "第 3 版口径（2027 年 9 月 1 日起）",
  "shortName": "第 1 版" | "第 2 版" | "第 3 版",
  "effectiveFrom": "2027-03-01",   // 第 2 版的生效日，三版都给，取值不变（保持旧结算的响应逐字不变）
  "largePotCm": 40 | 35 | 35,
  "custodyFromDay": 8 | 6 | 4      // 约定取回日之后第几个养护日起代管（不含参展暂停的日子）
}
SettlementRules = RulesView + { "custodyStart": "YYYY-MM-DD" }
OrderRules      = RulesView + { "basis": "today" | "checkOut", "custodyStart": "YYYY-MM-DD" }
```

选版本：日期早于 `2027-03-01` 为第 1 版；`2027-03-01`～`2027-08-31` 为第 2 版；`2027-09-01` 及以后为第 3 版。

### 5.2 各接口中 `rules` 的取法

| 接口 | 字段 | 取法 |
| --- | --- | --- |
| `GET /api/v1/orders`、`GET /api/v1/exports/orders` 的状态 | 顶层 `rules`；`items[].status` | 按今天（不变） |
| `GET /api/v1/orders/{id}` | `order.rules`、`order.pots[].isLarge`、`order.timeline`、`order.transfer` | 未结束按今天；已结束按**保存的版本**（`rules_version`，为空时按 4.1 的旧规则）。`basis` 仍为 `checkOut` |
| 同上 | `order.custodyStartChange` | 形状 `{ current, previous } \| null` 不变；取值规则见 4.3 |
| `GET /api/v1/orders/{id}/settlement` | `settlement.rules` | 按**保存的版本**；`settlement` 其余字段原样（不变） |
| `GET /api/v1/orders/{id}/checkout-preview?checkOut=`、`…/renewal-preview?renewOn=` | `settlement.rules` | 按所填日期（不变；2027-09-01 起为第 3 版） |
| `POST /api/v1/orders/{id}/checkout`、`…/renewal` | 响应 `settlement.rules` | 按所填日期（不变） |
| `POST /api/v1/checkout-groups`、`GET /api/v1/checkout-groups/{id}` | — | 不带 `rules`（不变）；每张单保存 `rules_version` |
| `GET /api/v1/statements` | — | 不变（只读保存的 `total`、`detail`） |

`TransferItem` 中 `custody_days.earliestOn`、`StatusView` 中 `daysToCustody` 等字段名不变，取值按适用版本。

### 5.3 不变的错误

- 转待处置条件不满足：409 `transfer_conditions_unmet`，`transfer.items` 中 `custody_days` 带按第 3 版算的 `earliestOn`（ER-1）。
- 登记暂停／修改回园日会退回：422 `status_regress`，`args` 中 `custodyStart` / `earliestOn` 按今天的版本（ER-1）。
- 一起结账任一张不能出园：409 `group_checkout_rejected`（ER-2）。

## 6. 页面文字（`src/web/js/rules-text.mjs`）

只改下列四处，其余函数（`statusRulesParts`、`closedRulesParts`、`potsRulesParts`、`settlementSummaryParts`、`transferAwaitingParts`、`custodyDaysDetail`、`transferConfirmText`）按 `rules` 参数生成，第 3 版自动得到正确文字，例如列表 `#status-rules`：“状态按 第 3 版口径（2027 年 9 月 1 日起） 判断：约定取回日之后第 1～3 个养护日待取，第 4 个起代管。”（FR-021）。

| 位置（元素） | 第 3 版／新写法（逐字） | 第 1、2 版 |
| --- | --- | --- |
| 结算明细“口径版本”区第一句（出园页、续寄页、结算页；`settlementNoteParts`） | “这张单按 **第 3 版口径（2027 年 9 月 1 日起）** 计算：{出园日／续寄日} {日期} 在 2027-09-01 及以后，整张单（包括 9 月 1 日以前的养护日）都按第 3 版计算。” | 原句不变 |
| 同上第二句 | 现有模板，自动为“大盆：盆径 35 厘米及以上 ×1.5；约定取回日之后第 1～3 个养护日待取，第 4 个起代管。本单代管从 {日期} 起算（约定取回日 {日期} 之后第 4 个养护日）。”（AC8） | 不变 |
| 合计旁版本简写 | “第 3 版”（`shortName`，样式 `ver v3`） | 不变 |
| `#checkout-boundary`（`CHECKOUT_BOUNDARY`） | “出园日在 2027-09-01 及以后的单子按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。” | — |
| `#renew-boundary`（`RENEW_BOUNDARY`） | “续寄日（即原单出园日）在 2027-09-01 及以后，原单按第 3 版计算，2027-03-01 至 2027-08-31 按新口径（第 2 版），早于 2027-03-01 按老口径（第 1 版）；与哪天点“确认续寄”无关。” | — |
| 详情 `#custody-change`（`custodyChangeParts(change, rules)`） | `rules.version === 3`：“按第 3 版口径，代管从 **{current}** 起算（第 2 版口径下为 {previous}）。” | 第 2 版：“按新口径，代管从 **{current}** 起算（老口径下为 {previous}）。”（不变） |

样式：`.ver.v3`、`.rules-note.v3` 用与 `v1`（橄榄）、`v2`（蓝）可区分的绿色系（例如背景 `#e9f6ee`、文字 `#1f5e3a`、边框 `#a8d5b8`），对比度不低于现有两条。页面结构、控件、角色与名称都不变（本次不算有界面，规格第 10 节）。

## 7. 可测性约定

沿用现状“可测性约定”“只供测试的入口与开关”的全部做法，不新增造数入口、令牌、开关或测试身份：
- 接口契约位置：`docs/api.md`；
- 测试时钟：请求头 `X-Test-Now`（业务日期）决定“今天”，从而决定未结束单子用哪一版；出园日、续寄日在请求里填写，决定结算用哪一版。口径版本本身没有测试开关（FR-022）；
- 开关：`AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`，不变）；
- 造数：`POST /api/test/orders`（测试苗圃 `^T[0-9A-Z]{3,15}$`，可指定进园日、约定取回日、盆栽、客户资料）；暂停、通知、出园、续寄、一起结账、转待处置都经正式接口并配合测试时钟造出；
- 清理：`DELETE /api/test/nurseries/{code}`、`DELETE /api/test/accounts/{login}`（不变）。造数入口的数据保护（只碰 `test-` 账号与 `T` 开头的苗圃）不变，守护它的测试不改。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 今天适用的版本 | 页面：列表 `#status-rules`、详情 `#status-rules`；接口：`GET /api/v1/orders` 顶层 `rules.version`，详情 `order.rules`（`basis: "today"`） | 1 / 2 / 3；名称见 5.1 |
| 结算所用版本 | 页面：结算明细“口径版本”区（`role="region"`，名称“口径版本”，样式类 `rules-note v3`）、合计旁简写；详情 `#status-rules`（已结束：“这张单已结算，按 … 计算（按出园日判断）。”）；接口：`…/settlement` 的 `settlement.rules.version`，预览的 `settlement.rules.version` | 1 / 2 / 3 |
| 代管开始日 | 详情状态进度条代管项（“预计 {日期}”或开始日期）；接口 `order.rules.custodyStart`、`timeline[2].since` / `expectedOn` | 日期 |
| 状态 | 列表“状态”列、标签计数、详情状态；接口 `status.code` | `boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` |
| 最早可转待处置日期 | 详情“转待处置”区“代管满 30 个养护日”一项；接口 `order.transfer.items[key=custody_days].earliestOn` | 日期；满足时没有该字段 |
| 第 2、3 版对比 | 详情 `#custody-change`；接口 `order.custodyStartChange` | `{ current, previous }` 或 `null` |

### 7.2 关键控件

不新增、不改名。核验用到的现有控件（角色与名称，出自现状）：列表标签页组“状态筛选”中的标签“待取”“代管”“待处置”（`role="tab"`，带计数）；表格“寄养单列表”；详情区域“状态进度”“转待处置”“结算”，按钮“转为待处置”；转待处置确认页按钮“确认转为待处置”与 `#transfer-status`；登记出园页日期框“出园日”、按钮“重新计算”“确认出园并结算”、`#checkout-boundary`；续寄页日期框“续寄日”“新约定取回日”、按钮“确认续寄”、`#renew-boundary`；结算明细区域“口径版本”、表格“逐盆明细”“养护日、加价日与参展暂停”；登记参展暂停页日期框“开始日期”“回园日期”、按钮“登记”、错误区 `#pause-error`；列表页按钮“导出 Excel”。

### 7.3 测试身份（核验与冒烟用，不变）

由 `testEnvironmentSetupCommands` 中的 `node scripts/test-env-setup.mjs` 建立或更新，固定登录名：

| 身份 | 登录名 | `testIdentities` 机密名 | 本次用途 |
| --- | --- | --- | --- |
| 前台 | `test-verify-qiantai` | `VERIFY_FRONT_PASSWORD` | 出园、续寄、一起结账、登记暂停、看列表与详情（AC1～AC9、AC12） |
| 主管（所属苗圃 `TVQS`） | `test-verify-zhuguan` | `VERIFY_SUPERVISOR_PASSWORD` | 转待处置（AC10）、导出寄养单（AC11、AC-108）、确认没有切换入口（AC12） |
| 主管（没有所属苗圃） | `test-verify-zhuguan-wu` | `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD` | 本次不需要 |
| 财务 | `test-verify-caiwu` | `VERIFY_FINANCE_PASSWORD` | 财务仍只读（AC-110）、对账单（AC-106 中能经公开入口核的部分） |

### 7.4 核验怎么造数（只经页面与公开接口）

1. `POST /api/test/orders`（带 `X-Test-Token`）在测试苗圃 `TVQS` 或自取的 `T` 开头苗圃建单：例如 AC3 的单 `{ nursery, checkIn: "2027-09-01", pickupDate: "2027-09-10", pots: [{ diameterCm: 25, dailyPrice: "4.00" }] }`；AC4、AC5 的单 `checkIn: "2027-08-01", pickupDate: "2027-08-25"`；AC1 / AC10 `pickupDate: "2027-09-10"`；AC9 `pickupDate: "2027-08-27"`；AC-104 `pickupDate: "2027-08-29"`。一起结账的两张单带同一 `customerPhone`。
2. 页面请求带 `X-Test-Now` 设“今天”（核验浏览器可为上下文设额外请求头，接口调用同样带它）。
3. 暂停：今天设为暂停开始日之前，在“登记参展暂停”页或 `POST /api/v1/orders/{id}/pauses` 登记（AC2：2027-09-11～2027-09-13）。
4. 通知：按日期设今天后 `POST /api/v1/orders/{id}/notices`（AC10 需要 2 次有效通知且相差 ≥ 5 天，例如 2027-09-10 与 2027-09-20）。
5. **AC9 后半句的“已转入待处置”单子**（按第 2 版在 2027-08-25 转入）：
   - 建单 `{ nursery, checkIn: "2027-07-01", pickupDate: "2027-07-20", pots: [{ diameterCm: 25, dailyPrice: "4.00" }] }`；
   - 今天设 2027-07-20 记通知 `{ date: "2027-07-20" }`，今天设 2027-07-25 记通知 `{ date: "2027-07-25" }`（2 次有效、相差 5 天）；
   - 今天设 2027-08-25，主管 `POST /api/v1/orders/{id}/transfer`（或详情“转为待处置”→“确认转为待处置”）：按第 2 版最早可转日为约定取回日 + 36 天 = 2027-08-25，应受理；
   - 再以今天 2027-08-31、2027-09-01、2027-09-14 读列表与详情，都应为“待处置”。
   - 约定取回日也可取更早（最早可转日 = 约定取回日 + 36 天，须不晚于转入当天且早于 2027-09-01），两次通知须在约定取回日及以后、相差不少于 5 天、不晚于转入当天。
6. **AC11 的一组单子**（同一个测试苗圃 `L`，今天 2027-09-14 时各状态都有，且含“按第 2 版仍待取、按第 3 版已代管”的单子）：

   | 单 | 建单参数（盆栽同上） | 另需的操作 | 2027-09-14 应为 | 说明 |
   | --- | --- | --- | --- | --- |
   | A | `checkIn 2027-09-01`、`pickupDate 2027-09-20` | — | 在养 | 未到约定取回日 |
   | B | `checkIn 2027-09-01`、`pickupDate 2027-09-12` | — | 待取 | 第 3 版代管从 09-16 起 |
   | C | `checkIn 2027-09-01`、`pickupDate 2027-09-10` | — | 代管 | 第 3 版代管从 09-14 起（第 2 版为 09-16） |
   | D | `checkIn 2027-09-01`、`pickupDate 2027-09-09` | — | 代管 | 第 3 版代管从 09-13 起；按第 2 版此日仍是待取（第 2 版 09-15 起），用来查“不漏列” |
   | E | 同第 5 项 | 第 5 项的通知与 2027-08-25 转待处置 | 待处置 | |
   | F | `checkIn 2027-09-01`、`pickupDate 2027-09-10` | 今天设 2027-09-05，`POST …/checkout { checkOut: "2027-09-05" }` | 已结束 | |

   核验时今天设 2027-09-14，`GET /api/v1/orders?nursery={L}`：`counts` 中在养 1、待取 1、代管 2、待处置 1、已结束 1；`status=custody` 为 {C, D}，`status=pending_disposal` 为 {E}，`status=awaiting_pickup` 为 {B}；页面点“代管”“待处置”“待取”标签结果相同。主管 `GET /api/v1/exports/orders?nursery={L}&status=custody`（或列表页按“代管”筛选后点“导出 Excel”）的单号集合为 {C, D}。主管账号 `test-verify-zhuguan` 的所属苗圃 `TVQS` 只影响对账单，不影响转待处置与导出；若用 `TVQS` 而不是自取苗圃，须先确认其中没有别的单子影响计数。
7. 结束后 `DELETE /api/test/nurseries/{code}` 清理自取的苗圃。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`，不变），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。
- 新文件 `e2e/rules-v3.spec.mjs` 沿用 `e2e/support.mjs` 的夹具：`nursery()` 自取测试苗圃、`createAccount` 建 `test-e2e-` 账号、`createSystemOrder` 建单、`loggedIn` / `setToday` 设测试时钟，结束时自动清理；用例互不依赖、可重复、可与其他文件并行。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装依赖（不新增包） | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法、JSON 声明、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 模块可导入，页面引用的静态文件与脚本导入都存在 | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试，不连库（现有 211 个，本会话实测约 2 秒；加上新用例约 5 秒） | 约 5 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`，每个文件独立临时模式，进程内启动服务 | 约 3 分钟 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境 | 约 15 分钟 |

### 8.2 用例与验收标准对应

金标准做法（AC6、IF-1）：实现前先用**改动前的代码**对一组出园日早于 2027-09-01 的输入（第 1 版、第 2 版、跨 2027-03-01、带暂停、待处置加价、保底、大盆界线 34.9/35/40 厘米、多盆取整）运行 `settle()` 与 `settlementRules()`，把输出逐字写进 `tests/rules-v3.test.mjs` 作为常量；改动后断言逐字相同。

单元测试 `tests/rules-v3.test.mjs`（新）：

| 编号 | 内容 | 覆盖 |
| --- | --- | --- |
| U-1 | `rulesOn`：2027-02-28→1、2027-03-01→2、2027-08-31→2、2027-09-01→3、2030-01-01→3；`rulesView(V3)` 逐字等于 5.1；三版都冻结；`RULE_VERSIONS.length === 3` | FR-001、FR-022 |
| U-2 | 约定取回日 09-10 无暂停：09-10～09-13 待取（09-13 `daysToCustody: 1`）、09-14 代管第 1 个；`timeline` 代管项 09-13 为 `expectedOn: 2027-09-14` | AC1、FR-002 |
| U-3 | 09-11～09-13 暂停：09-16 待取（`postponedDays: 3`）、09-17 代管第 1 个 | AC2 |
| U-4 | AC3 那张单 `settle(…, '2027-09-20')`：19 个养护日、普通 12、代管加价 7（09-14～09-20）、合计 `104.0`；`settlementRules` 为第 3 版、`custodyStart: 2027-09-14` | AC3、AC8 |
| U-5 | AC4 那张单：出园日 09-01 合计 `140.0`、代管加价 08-29～09-01 共 4 天、第 3 版；出园日 08-31 合计 `124.0`、代管加价 1 天、第 2 版 | AC4、FR-005、FR-006 |
| U-6 | 金标准：出园日早于 2027-09-01 的各组输入，`settle` 与 `settlementRules` 输出与改动前逐字相同 | AC6、IF-1 |
| U-7 | 约定取回日 08-27：08-31 待取、09-01 代管第 2 个；逐日扫描 2027-08-20～2027-10-31（无暂停、带暂停两组），出现代管后不再出现待取；08-25 转入待处置的单子 08-31、09-01、09-30 都是待处置 | AC9、FR-015 |
| U-8 | `earliestTransferOn`：约定取回日 09-10 无暂停 10-14；09-11～09-13 暂停 10-17；`transferConditions` 10-13 `custody_days` 未满足带 `earliestOn: 2027-10-14`，10-14 在通知 09-10、09-20 时 `allMet` | AC10、FR-004、FR-013 |
| U-9 | 35 厘米 `156.0`、34 厘米 `104.0`、09-01 进 09-02 出保底 `12.0`；09-03 进 09-10 出两盆 `88.7`（`potsSum 88.725`） | AC-102、AC-103、FR-003 |
| U-10 | 约定取回日 08-29：08-31 待取、`expectedOn 2027-09-04`；09-01 待取、`expectedOn 2027-09-02`；09-02 代管 | AC-104、FR-017 |
| U-11 | 进园 09-01、约定取回日 09-10，今天 09-15 `validatePause(09-12～09-14)` 得 `status_regress`，`custodyStart 2027-09-17` | AC-105、FR-016 |
| U-12 | `custodyStartChange`：今天 2027-03-01～08-31 的结果与改动前相同（沿用现有用例的输入）；今天 09-01、约定取回日 08-27 → `{ current: 2027-08-31, previous: 2027-09-02 }`；约定取回日 09-01 → `null`；约定取回日 2027-02-10 仍未结束、今天 09-05 → 第 3、2 版日期；已转待处置、已结束、已作废 → `null` | FR-021 |
| U-13 | `rulesForOrder` / `savedRules`：已结束、`settledRulesVersion: null`、出园日 2027-09-05 → 第 2 版；`3` → 第 3 版；`null`、出园日 2027-02-25 → 第 1 版；没有该键 → 按出园日（与现在相同）；`settlementRules(order, '2027-09-05', null)` 为第 2 版且 `custodyStart` 按第 2 版 | FR-009、AC7、AC-107 |
| U-14 | `rules-text`：`RULES_V3_FROM` 与领域常量相同；`settlementNoteParts` 第 3 版两句逐字（第 6 节）；第 1、2 版两句与改动前逐字相同；`custodyChangeParts(change, V3)` 与 `(change, V2)`、`(change)` 的文字；`statusRulesParts(V3)` 为“…第 1～3 个养护日待取，第 4 个起代管。”；`shortVer(V3)` 为“第 3 版” | AC8、FR-019～FR-021 |

集成测试 `tests-integration/rules-v3.test.mjs`（新，连库、进程内启动服务、测试时钟）：

| 编号 | 内容 | 覆盖 |
| --- | --- | --- |
| I-1 | 迁移：先按上线前的 `schema.sql` 建表并插入一条结算，再执行新的 `migrate` 两次：`rules_version` 列存在、可空，旧行为 `NULL`，约束存在且拒绝 `4` | 第 3 节 |
| I-2 | AC3 单 09-20 预览与确认：合计都是 `104.0`，`rules.version 3`；库中 `rules_version = 3`，`detail` 不含 `rules`；结算明细接口 `rules.version 3` | AC3、AC8、FR-008 |
| I-3 | AC4 单：09-01 确认 `140.0`、库中 3；另一张同样的单 08-31 确认 `124.0`、库中 2；今天 09-02 时 08-31 出园的预览与确认仍为 `124.0`、第 2 版 | AC4、AC6、AC-101 |
| I-4 | 续寄日 09-01：原单 `140.0`、第 3 版、库中 3；续寄日 08-31：`124.0`、第 2 版；同一电话两张 AC4 单 09-01 一起结账：各 `140.0`、各库中 3、组 `total 280.0`，与单独出园相同 | AC5、FR-007 |
| I-5 | 上线前的结算：直接插入出园日 2027-09-05、`rules_version` 为空、`detail` 为第 2 版算出的结算（取自改动前代码的输出），今天 09-10：结算明细 `settlement` 逐字等于插入的 `detail`、`rules.version 2`；详情 `order.rules.version 2`、`settlementSummary` 不变；对账单该行应收与拆分不变 | AC7、AC-106、AC-107、FR-009、FR-010 |
| I-6 | 今天 09-14，同一测试苗圃中按 7.4 第 6 项建 A～F 六张单（在养、待取、代管两张（含按第 2 版仍待取的 D）、2027-08-25 转入的待处置、已结束）：`counts`、`status=custody` / `pending_disposal` / `awaiting_pickup` 筛选的单号集合、`sort=status` 的顺序与逐张详情状态一致；主管导出同条件的单号集合与列表相同，`customerPhoneMasked` 为 `前3****后4` | AC11、FR-012、FR-014、AC-108 |
| I-7 | 主管 10-13 转待处置：409 `transfer_conditions_unmet`、`earliestOn 2027-10-14`、单子仍代管；10-14：200 | AC10、FR-013 |
| I-8 | 今天 09-15 登记 09-12～09-14 暂停：422 `status_regress`，没有保存，仍代管 | AC-105、ER-1 |
| I-9 | 带 `rules=2` 等未列出的查询参数请求列表、预览：400 `invalid_query`（`unknown`），版本不变 | AC-109、FR-022 |
| I-10 | 今天 09-05 财务账号办理出园、续寄、一起结账、转待处置：403 `finance_read_only` | AC-110 |

端到端 `e2e/rules-v3.spec.mjs`（新，只经页面断言，造数用造数入口与测试时钟）：

| 编号 | 内容 | 覆盖 |
| --- | --- | --- |
| E-1 | 约定取回日 09-10：今天 09-13 列表行与详情为“待取”，列表 `#status-rules` 为第 3 版那句；09-14 为“代管” | AC1、FR-021 |
| E-2 | 09-11～09-13 暂停（经“登记参展暂停”页登记）：09-16 待取、进度条“因参展暂停顺延 3 天”；09-17 代管 | AC2 |
| E-3 | AC3 单登记出园：`#checkout-boundary` 为新句；预览合计 104.0、“第 3 版”；确认后结算明细“口径版本”区两句逐字（第 6 节）、合计旁“第 3 版”；详情“这张单已结算，按 第 3 版口径（2027 年 9 月 1 日起） 计算（按出园日判断）。” | AC3、AC8 |
| E-4 | AC4 单：出园日 09-01 预览 140.0 第 3 版；改为 08-31 点“重新计算”为 124.0 第 2 版；按 08-31 确认后结算页为第 2 版 | AC4、AC-101 |
| E-5 | 续寄日 09-01：`#renew-boundary` 新句，原单预览与确认后结算 140.0、第 3 版；两张同电话单 09-01 一起结账：各 140.0、组总额 280.0 | AC5 |
| E-6 | 约定取回日 08-27：08-31 待取、09-01 代管、09-15 代管；按 7.4 第 5 项造出的 08-25 转入待处置的单在 08-31、09-01 都在“待处置”标签中 | AC9 |
| E-7 | 主管：约定取回日 09-10，10-13 详情“代管满 30 个养护日”显示最早可转日期 2027-10-14，确认页确认被拒、仍代管；10-14 确认成功 | AC10 |
| E-8 | 今天 09-14，按 7.4 第 6 项建 A～F：点“代管”“待处置”“待取”标签，列出的单号与标签计数和逐张状态一致；主管“导出 Excel”（状态=代管）下载文件中的单号与列表相同，电话为脱敏形式 | AC11、AC-108 |
| E-9 | 前台、主管打开列表、详情、登记出园、续寄、结算明细：没有名称含“口径”或“版本”的下拉框、单选框、复选框、按钮或链接 | AC12 |
| E-10 | 约定取回日 08-29：08-31 进度条“预计 9 月 4 日”，09-01“预计 9 月 2 日”，09-02 代管 | AC-104 |
| E-11 | 今天 09-15 登记 09-12～09-14 暂停：`#pause-error` 含“状态不能退回，不受理。”，详情仍“代管” | AC-105 |
| E-12 | 今天 09-05，约定取回日 08-27 的单详情 `#custody-change` 为“按第 3 版口径，代管从 2027-08-31 起算（第 2 版口径下为 2027-09-02）。” | FR-021 |

现有用例继续守护（实现中不得为让它们通过而改断言；`e2e/rules-version.spec.mjs` 只改 8.4 所列两处分界说明文字）：
- `e2e/finance.spec.mjs`（AC-110）、`e2e/export.spec.mjs`（导出列与脱敏）、`e2e/statement.spec.mjs`（对账单）、`e2e/rules-version.spec.mjs`（第 1、2 版行为）；
- `tests-integration/rules-version.test.mjs` 全部用例，尤其第 68～88 行“上一版代码保存的结算原样返回，按出园日标为第 1 版”：它直接写入一条不带版本列的旧结算，断言结算明细 `settlement` 原样、`rules` 与详情 `order.rules` 为第 1 版。改动后这行的 `rules_version` 为空，按 `legacySavedRules` 认定为第 1 版，应原样通过，与 I-5（出园日不早于 2027-09-01 的空值行认定为第 2 版）一起证明 AC7、AC-107；这一文件不列入 `testChanges`。

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

| 验收标准 | 为什么公开入口验证不了 | 由哪些开发者测试证明 |
| --- | --- | --- |
| AC7、AC-107 | 需要“本次上线前保存的结算”；核验在上线后进行，经公开接口新造的结算都由新代码保存，造不出上线前的行 | I-5、U-13、I-1 |
| AC-106 | 同上：需要上线前已结算的单子在对账单中的金额 | I-5（对账单部分） |
| AC-109 中“没有配置项、环境变量” | 需要读代码；公开入口只能证明请求参数不能改版本（E-9、I-9 的部分可核验） | U-1（版本对象冻结、`rulesOn` 只看日期）、代码评审 |
| AC6 中“与本次改动前的结果相同” | 核验没有改动前的代码可比；核验可按第 1、2 版规则自行算出应得金额比对（AC4 的 124.0 即一例），逐字相同的比较由金标准用例证明 | U-6 |

### 8.4 要修改的已有测试（`testChanges`）

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/rule-versions.test.mjs` | 第一个用例标题加“2027-09-01 起第 3 版”，`rulesOn('2030-01-01').version` 的期望由 2 改为 3 | 2030 年落在第 3 版范围（FR-001）；其余断言（第 1、2 版对象、边界 2027-03-01）不变 |
| `tests/rules-text.test.mjs` | `CHECKOUT_BOUNDARY`、`RENEW_BOUNDARY` 两条逐字期望改为第 6 节的新句 | 分界说明要加 2027-09-01（FR-021） |
| `e2e/rules-version.spec.mjs` | 第 41 行 `#checkout-boundary`、第 168 行 `#renew-boundary` 的逐字期望改为新句 | 同上；冒烟 SMK-005 运行该文件第 41 行所在用例，改后冒烟按新句通过 |

其余已有测试不改；本会话已确认没有别的已有测试用到 2027-09-01 及以后的“今天”或出园日来断言口径相关结果。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

不变。不新增外部依赖，`db`（PostgreSQL）沿用；新列由应用启动时的迁移建立，不需要新权限（现有用户已有建表与改表权限）。`TEST_HOOK_TOKEN`（`testOnly`）、`NURSERY_TIME_ZONE` 不变。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

只改 `services[0].description`：“按出园日选用第 1／2 版口径”改为“按出园日选用第 1～3 版口径”。`build`、`port`、`healthPath`、`exposed`、`testEnvironmentSetupCommands`、`testIdentities`、`operations` 不变。

### 9.3 日志写法与 `operations.errorLogRules`

不新增日志事件；表明出错的日志仍是 `level` 为 `error` / `fatal` 的 JSON 行，现有规则 `app-error-log` 不变。迁移失败时沿用现有启动失败日志（`fatal`）。

## 10. 回退方式

本次改动代码，另在 `settlements` 上加一个可空列（第 3 节），不改已有数据、配置与外部资源。

1. **回退步骤**：回退本次合并提交并重新部署。不需要手工改库：旧代码不读也不写 `rules_version`，可空列与它的约束不影响旧代码的插入（旧代码插入时该列为空，满足约束）。
2. **回退后留下的数据**：
   - `settlements.rules_version` 列与约束 `settlements_rules_version_known` 留在库中，不删（删除不是回退所必需；若确实要删，在确认不再部署本版本后执行 `ALTER TABLE settlements DROP CONSTRAINT IF EXISTS settlements_rules_version_known; ALTER TABLE settlements DROP COLUMN IF EXISTS rules_version;`，按此顺序）。
   - 本次上线期间保存的结算（金额、`detail`）原样保留，旧代码照旧原样显示金额。
3. **撤不回的部分**：
   - 若回退发生在 2027-09-01 以后，上线期间按第 3 版保存的结算（`rules_version = 3`）金额已按第 3 版算定、已结算的单不能重新出园；回退后旧代码按出园日把它们的版本**显示**为第 2 版，金额不变但版本标注与金额算法不一致。可以用 `SELECT order_id, check_out, total FROM settlements WHERE rules_version = 3` 列出这些单交业务处理。若回退发生在 2027-09-01 以前，不可能有第 3 版结算（出园日不能晚于今天），没有这个问题。
   - 回退后再次部署本版本时：回退期间旧代码保存的行 `rules_version` 为空，按第 3 节的旧规则认定为第 1／2 版，与旧代码当时的计算一致，不需要处理。
4. **在 2027-09-01 及以后回退的业务后果**（旧代码的 `rulesOn` 对 2027-09-01 以后的日期返回第 2 版，`status.mjs` 与计费都从它取版本，见 `src/domain/rule-versions.mjs:16-18`）：
   - **未结束单子的状态会退回**：回退后状态按第 2 版判断。约定取回日之后第 4、5 个养护日的单子，按第 3 版已显示“代管”，回退后重新显示“待取”。这与 AC9、FR-015 的“状态不退回”相反，回退期间不能满足。已转入待处置的单子不受影响（状态先看 `transferredOn`）。
   - **最早可转待处置日期推后 2 天**（第 34 个 → 第 36 个不是暂停日的日子）：回退期间，主管在第 34、35 个养护日转待处置会被拒。已经转入的不撤回。
   - **回退期间新办理的出园、续寄、一起结账按第 2 版计费**：代管加价少算 2 个养护日，金额与公司口径不符；结算保存后不能重新出园，系统也不会自动更正，所以这部分撤不回。再次部署本版本后，这些行 `rules_version` 为空、出园日不早于 2027-09-01，会按第 2 版显示，与实际算法一致，但金额仍需业务处理。
   - **回退期间登记暂停、修改回园日的“不能退回”判断按第 2 版**：放行范围变宽，可能放行按第 3 版会退回状态的暂停。
5. **处置建议**：
   - **尽量在 2027-09-01 以前完成上线和回退判断。** 本次上线时 `rulesOn` 对今天仍返回第 2 版，页面上只多了分界说明，回退没有上述后果。建议上线后至少观察到 2027-08-31，再进入第 3 版生效期。
   - **2027-09-01 以后出问题，优先修复后重新上线，不回退。** 确实要回退时：
     1. 回退前由主管按“代管”标签导出各苗圃寄养单 Excel 留底，作为回退期间对“待取／代管”显示疑问的依据；
     2. 回退期间由业务通知前台暂停办理出园结算（登记出园、续寄、一起结账）直到重新上线。系统没有暂停出园的开关，本计划也不新增，这是运营上的安排；
     3. 实在无法暂停的，重新上线后用 `SELECT s.order_id, s.check_out, s.total, s.settled_at FROM settlements s WHERE s.rules_version IS NULL AND s.check_out >= '2027-09-01' AND s.settled_at >= {回退时刻}` 列出回退期间按第 2 版结算的单子，交业务决定是否补收。补收方式不在本次范围内（意图非目标：不重算历史账单）。

## 11. 风险

### 11.1 规格本身的问题

无。核对了规格的全部数值算例（AC1～AC5、AC9、AC10 及其细化、AC-102～AC-105），按第 3 版规则逐一算出与规格一致。

说明一处理解（不需退回规格）：BR-1“本次不新增用户可填写或可看到的数据项”——本计划新增的 `settlements.rules_version` 是内部记录，用户看到的仍是原有的版本名称，不属于新增可见数据项；它是满足 FR-009 / AC-107（上线晚于 2027-09-01 时旧结算仍显示第 2 版）所必需的。

### 11.2 技术风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| RISK-1 | 上线晚于 2027-09-01：上线前、出园日不早于 2027-09-01 的单按第 2 版结算（金额按第 2 版）。这是规格 FR-009 明确要求保留的结果，不是缺陷；但上线越晚这类单越多 | 第 3 节的保存版本保证它们显示为第 2 版、金额不变；建议在 2027-09-01 以前上线（今天 2026-12-30，时间充裕）。上线前无需在 9 月 1 日当天做任何操作，版本按日期自动切换 |
| RISK-2 | 滚动部署期间新旧实例同时运行 | 旧实例写入的行 `rules_version` 为空，按旧规则认定，与旧代码的计算一致（第 3 节）；迁移只加可空列，旧代码不受影响 |
| RISK-3 | 详情页中已结束单子改按保存的版本，若 `loadOrder` 漏读该列会退回按出园日 | U-13 区分“没有该键”与“为空”；I-5 经接口断言上线前、出园日不早于 2027-09-01 的行显示第 2 版 |
| RISK-4 | 改了分界说明文字，冒烟 SMK-005 中逐字断言 `#checkout-boundary` | 同一提交中改 `e2e/rules-version.spec.mjs` 的期望（8.4），冒烟运行的是仓库中的该文件 |
| RISK-5 | 2027-03-01 以前约定取回日、至今未结束的单子，2027-09-01 起的对比提示改为第 3、2 版，不再出现第 1 版日期 | 属于规格 7.4 交给实现自定的辅助显示；U-12 守护 |

### 11.3 拆分建议

无。改动集中在版本表、一列、一个文字模块与测试，一次交付可完成。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 结算所用版本存进 `settlements.rules_version` 新列，而不是继续按出园日现算或写进 `detail`。这改变了现有约定“口径版本不存库，每次按日期算出”（`src/domain/rule-versions.mjs` 第 2 行注释；现状数据模型一节）；**技术负责人已在计划审查时接受这一约定变更**（决定 DC-HT-DLV-20261229-4F070A2285A4-0001，2026-12-30：“按你的推荐”）。实现时同步改该注释，系统现状由后续 system-current 步骤更新 | 现算会让“上线晚于 2027-09-01 时上线前按第 2 版保存的结算”显示为第 3 版，违反 FR-009、AC-107；写进 `detail` 会改变结算明细接口返回的 `settlement` 对象（AC7 要求原样），列更明确 |
| D-2 | 空值按“出园日不早于 2027-03-01 为第 2 版，否则第 1 版”认定，不回填 | 与上一版代码保存时的计算完全一致；还覆盖滚动部署与回退后再部署期间旧代码写入的行；省去每次启动的 `UPDATE` |
| D-3 | `RulesView.effectiveFrom` 取值不变（仍为 `2027-03-01`，表示第 2 版生效日），不改为各版自己的生效日 | 页面不读该字段；保持上线前已结算单子的 `rules` 对象逐字不变，避免无需求的接口变化。第 3 版生效日只在前端 `RULES_V3_FROM` 与领域常量中，单元测试核对两处相同 |
| D-4 | 第 3 版全称“第 3 版口径（2027 年 9 月 1 日起）”，简写“第 3 版” | 规格 A-2 要求含“第 3 版”；不再叫“新口径”，以免与第 2 版的现有全称“新口径（第 2 版，…）”混淆（第 2 版名称按 AC7 不能改） |
| D-5 | 对比提示只比较今天的版本与它的上一版，第 3 版写作“按第 3 版口径，代管从 X 起算（第 2 版口径下为 Y）。” | 规格 7.4 交实现自定；沿用现有一句的结构，用版本名代替“新口径／老口径”，避免把第 2 版同时称作“新口径”和“老口径” |
| D-6 | 状态不退回不加任何“记住历史状态”的机制 | 第 3 版代管开始日与最早可转日期都不晚于第 2 版，按今天的版本算出的状态天然单调（4.5 的论证），用逐日扫描测试守护；最简单做法 |
| D-7 | 新用例放新文件（`rules-v3`），已有测试只改 8.4 所列三处 | 已有用例继续守护第 1、2 版行为（IF-1），改动面最小 |

## 13. 待验证假设

无。本计划依赖的技术事实（PostgreSQL `ADD COLUMN IF NOT EXISTS` 加可空列不重写表、`nthCountedDayAfter` 对 n 单调）都由现有代码与文档确定；本会话在仓库中运行了现有单元测试作为基线（211 个全部通过），未做其他实验。

## 14. 计划审查意见的处理

第 1 版计划的审查意见全部接受，没有不同意的：

| 意见 | 处理 |
| --- | --- |
| 结算表新增“口径版本”列改变了“版本不存库”的约定 | 技术负责人已接受（DC-HT-DLV-20261229-4F070A2285A4-0001），按原推荐执行；D-1 记下决定，第 2 节第 1 步表格加了同步改 `rule-versions.mjs` 文件头注释 |
| 回退方式没写 9 月 1 日以后回退的后果 | 第 10 节加第 4、5 项：状态退回、最早可转日推后、回退期间结算按第 2 版且撤不回、暂停校验放宽；处置建议与列出受影响结算的查询 |
| 核验造数漏了 AC9 待处置单、AC11 一组单子 | 第 7.4 节加第 5、6 项（逐张建单参数、通知与转入日期、09-14 的应得状态、计数与筛选集合）；I-6、E-6、E-8 引用同一组数据 |
| `tests-integration/rules-version.test.mjs` 未列为继续守护 | 第 8.2 节末尾列入，写明不得改断言、不列入 `testChanges` |

第 2 版计划的审查意见全部接受，没有不同意的：

| 意见 | 处理 |
| --- | --- |
| 第 4.5 节“状态不退回的论证”末尾把逐日扫描用例写成 U-6，应为 U-7 | 改为“第 8.2 节 U-7”；U-6 仍为出园日早于 2027-09-01 的金标准比对，做法不变 |
