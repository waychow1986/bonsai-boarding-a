# 编码计划：计费和代管按公司新口径调整

依据：意图第 2 版（已接受）；规格 `spec.md`（已接受，下称“规格”，条目编号沿用 BR / FR / AC / LF / IMP / A）；已批准原型 `prototype/`；产品负责人批准原型时对 R1～R6 的回答；系统现状 `.ai-delivery/system-current.md`（下称“现状”）；团队口径 plant-boarding-rules 第 2 版。

本计划只写本次改什么。现状中的模块划分、代码约定（领域纯函数、BigInt 金额、`{ ok | error }` 返回、页面只用 `textContent`）、接口共同约定、测试三层与可测性约定全部沿用，不在这里重写。

## 1. 总体做法

1. **两版口径做成一张只读的版本表，按日期选用，不存库、不设开关。** 新增领域模块 `src/domain/rule-versions.mjs`：第 1 版（大盆 40 厘米、第 8 个养护日起代管）、第 2 版（大盆 35 厘米、第 6 个养护日起代管），生效日 `2027-03-01`。`rulesOn(date)` 按日期返回其中一版（BR-1、BR-2、BR-5、FR-020）。
2. **谁拿什么日期去选版本（BR-5）：**
   - 结算（出园预览、确认出园、续寄预览、确认续寄）：出园日 / 续寄日；
   - 未结束的单子（状态、进度、进度条、转待处置条件、暂停“状态不能退回”、大盆标记）：今天；
   - 已结束的单子：它的出园日。
   于是“按哪一版”永远是日期的函数，同一张单在同一天得到的版本处处一致（列表、详情、筛选计数、确认页、确认接口）。
3. **现有的代管开始日、最早可转日期、大盆倍率三处常量改为从选定版本读。** 计费、状态、条件、暂停四个领域函数的其余逻辑（暂停跳过、保底、加价、取整、通知条件）不动（BR-4）。
4. **已保存的结算不重算、不改库（FR-003、AC3）。** 结算表 `settlements.detail` 的内容与写法不变，本次不在其中加字段；结算明细上显示的口径版本在读取时按出园日推出（已结束的单子按出园日判断，就是它结算时用的版本，见第 4.4 节），所以上线前保存的结算与上线后保存的结算走同一条显示路径。
5. **接口只加字段、不改已有字段的含义**：结算对象加 `rules`；详情加 `order.rules`、`order.custodyStartChange`；列表加顶层 `rules`；待取状态加 `daysToCustody`；待取的单子也返回 `transfer`（FR-008）。页面按这些字段显示口径说明（FR-012～FR-019），版本名称只在服务端版本表中写一次。
6. 不新增页面、操作、表、列、接口、依赖、配置项与测试端点（规格 G-3、S-1）。

## 2. 改哪些文件与顺序

按下面四步实现，每一步结束时 `npm run check`、`npm run build`、`npm test` 通过再进入下一步。

### 第 1 步：领域纯函数与单元测试（BR-1～BR-5、FR-001～FR-011、FR-017 的判断）

| 文件 | 改什么 |
| --- | --- |
| `src/domain/rule-versions.mjs`（新） | 版本表、`RULES_V2_FROM`、`rulesOn(date)`、`rulesForOrder(order, today)`、`rulesView(rules)`、`CUSTODY_DAYS_BEFORE_TRANSFER = 30`，见第 4.1 节 |
| `src/domain/status.mjs` | 删去常量 `CUSTODY_START_OFFSET`；`custodyStart(order, rules, pauses)` 按 `rules.custodyFromDay` 数；`orderStatus`、`timeline` 内部用 `rulesForOrder(order, today)`；待取状态加 `daysToCustody`；新增 `custodyStartChange(order, today)`（FR-016），见第 4.2 节 |
| `src/domain/transfer.mjs` | 删去常量 `TRANSFER_MIN_OFFSET`；`earliestTransferOn(order, rules, pauses)` 数到第 `custodyFromDay + 30` 个；`transferConditions` 对待取的单子也算（FR-008），见第 4.3 节 |
| `src/domain/pauses.mjs` | `statusRegression` 用 `rulesOn(today)` 求代管开始日与最早可转日期（FR-010），其余不动 |
| `src/domain/billing.mjs` | 删去常量 `LARGE_POT_CM`；`settle` 用 `rulesOn(checkOut)` 的大盆界线与代管开始日；新增 `settlementRules(order, checkOut)`，见第 4.4 节 |
| `tests/rule-versions.test.mjs`（新） | 版本选择的边界与本次全部算例，见第 8.2 节 |
| `tests/billing.test.mjs`、`tests/status.test.mjs`、`tests/transfer.test.mjs`、`tests/pauses.test.mjs` | 按第 8.4 节改：原有按老口径写的场景整体挪到 2026 年，期望值不变；例外是第 8.4 节列为“改期望”的几条（待取状态多出 `daysToCustody`，FR-005；待取的单子返回转待处置条件，FR-008） |

### 第 2 步：接口（第 5 节）

| 文件 | 改什么 |
| --- | --- |
| `src/server/views.mjs` | `potView(pot, rules)`；`orderDetailView` 加 `order.rules`、`order.custodyStartChange`，`transfer` 对待取的单子也给出；新增 `listRulesView(today)` |
| `src/server/routes/orders.mjs` | 列表响应加 `rules`；两个预览的 `settlement` 加 `rules`；`GET …/settlement` 读出单子后给已保存的结算加 `rules`（不改库） |
| `src/db/repo.mjs` | `checkoutOrder`、`renewOrder` 照旧把 `settle` 的结果原样存入 `detail`；返回给接口的 `settlement` 另加 `rules`（不写库） |
| `docs/api.md` | 第 3.1、3.2、3.4、3.6、3.7 节与第 4 节 `Settlement` 按第 5 节补字段 |
| `tests-integration/rules-version.test.mjs`（新）；`tests-integration/api.test.mjs`、`tests-integration/pauses.test.mjs`、`tests-integration/repo.test.mjs` | 新用例见第 8.2 节；已有用例按第 8.4 节改 |

### 第 3 步：页面（FR-012～FR-019、LF-001～LF-009）

| 文件 | 改什么 |
| --- | --- |
| `src/web/js/rules-text.mjs`（新，不依赖浏览器） | 口径相关的全部文字：版本简写标签文字、状态判断说明、结算顶部说明、分界说明、大盆说明、代管起算对比，见第 6 节 |
| `src/web/js/settlement-view.mjs` | 结算明细顶部加口径说明条（区域“口径版本”），合计旁加版本简写标签；新增选项 `basis`（`checkOut` / `renewOn`）与 `rulesNote`（续寄页把说明条放在折叠明细之外时关掉） |
| `src/web/js/checkout.mjs` | “出园日”输入框下加分界说明（FR-014） |
| `src/web/js/renew.mjs` | “续寄日”输入框下加分界说明；“原单结算预览”标题下加口径说明条；摘要行合计旁加版本简写；“新单”区加一句“新单日后出园时按它自己的出园日判断口径”（FR-021、LF-003） |
| `src/web/js/settlement.mjs` | 续寄结算（`kind: renewal`）按续寄日写说明 |
| `src/web/js/orders.mjs` | 状态标签页上方加一行判断口径（FR-015、LF-004） |
| `src/web/js/order.mjs` | 状态进度下方加判断口径一行与代管起算对比一行（FR-015、FR-016）；盆栽区下方加大盆说明（FR-017）；结算摘要加版本（FR-018）；待取时也显示“转待处置条件”区（FR-008） |
| `src/web/js/order-parts.mjs` | 条件区待取时的说明、不显示操作按钮；`custody_days` 的说明文字按原型改为写出完整日期（第 6 节） |
| `src/web/js/progress.mjs` | “n 天后转代管”改用 `status.daysToCustody`，不再写死 8 |
| `src/web/js/transfer.mjs` | “代管第 n 个养护日”后注明版本与代管起算日（FR-019） |
| `src/web/style.css` | 版本标签 `.ver.v1` / `.ver.v2`（两种样式可区分，LF-008）、说明条 `.rules-note` |
| `tests/rules-text.test.mjs`（新） | 文字函数单元测试，见第 8.2 节 |
| `tests/pause-text.test.mjs` | `progressText` 的待取断言按第 8.4 节改 |

### 第 4 步：端到端用例、文档与开发者命令

| 文件 | 改什么 |
| --- | --- |
| `e2e/rules-version.spec.mjs`（新） | 本次验收标准的端到端用例，见第 8.2 节 |
| 第 8.4 节列出的已有端到端用例 | 按第 8.4 节改 |
| `README.md` | “已有功能”补一句两版口径按日期选用；不改命令 |
| `.ai-delivery/features/003-v1/runtime/deployment.json`（新，随本计划已写出） | 开发者命令，见第 8.1 节 |
| `docs/deployment.json`（随本计划已改） | 只改 `services[0].description`，见第 9.2 节 |

`docs/dependencies.json`、`Dockerfile`、`src/db/schema.sql`、`scripts/` 不改。

## 3. 数据模型

不改。`src/db/schema.sql` 没有任何增改，不建表、不加列、不改约束、不写数据脚本。

- 口径版本不存库：按第 1 节第 2 条，版本由日期唯一决定（结算按出园日，已结束的单子按出园日，未结束的按今天），读取时现算即可，不需要也不应该另存一份可能与日期不一致的版本号。
- `settlements.detail`（确认时的完整 `Settlement`）写入的内容与上线前同一形状：`settle()` 的结果原样保存，不含本次新增的 `rules`。读出时 `rules` 由第 4.4 节的 `settlementRules` 按出园日与该单的有效暂停现算。已结束的单子不能再登记、修改或撤销暂停（现状第 31、33、34 条），所以现算的代管起算日与结算当时一致。
- 已保存结算的倍率、每盆金额与合计只从 `detail` 读出，不重算（FR-003）。

## 4. 规则的实现口径

### 4.1 版本表 `src/domain/rule-versions.mjs`（BR-1、BR-2、BR-5、FR-012、FR-020）

```js
export const RULES_V2_FROM = '2027-03-01';
export const CUSTODY_DAYS_BEFORE_TRANSFER = 30;        // “代管满 30 个养护日”，两版相同（BR-3）
const V1 = { version: 1, name: '老口径（第 1 版）', shortName: '第 1 版', largePotCm: 40, custodyFromDay: 8 };
const V2 = { version: 2, name: '新口径（第 2 版，2027 年 3 月 1 日起）', shortName: '第 2 版', largePotCm: 35, custodyFromDay: 6 };
export function rulesOn(date)            // date ≥ '2027-03-01'（按 YYYY-MM-DD 字符串比较）→ V2，否则 V1
export function rulesForOrder(order, today) // rulesOn(order.checkOut ?? today)
export function rulesView(rules)         // { version, name, shortName, effectiveFrom: '2027-03-01', largePotCm, custodyFromDay }
```

- 两个对象 `Object.freeze`，没有任何读环境变量、配置或请求参数的入口（FR-020、AC10）。
- `custodyFromDay` 的含义：从约定取回日次日起数（跳过有效暂停的日子），第 `custodyFromDay` 个养护日起为代管；第 1～`custodyFromDay − 1` 个为待取。
- 已作废的单子没有出园日，按今天选版本（只影响其详情盆栽区的大盆标记与说明行；作废单的状态、进度条不受版本影响，现状第 5 条）。

### 4.2 状态与进度 `src/domain/status.mjs`（BR-2、FR-005、FR-006、FR-009、FR-011、FR-016）

| 函数 | 本次口径 |
| --- | --- |
| `custodyStart(order, rules, pauses = order.pauses ?? [])` | `nthCountedDayAfter(order.pickupDate, rules.custodyFromDay, pauses)`。没有暂停时第 1 版为约定取回日 + 8，第 2 版为 + 6 |
| `orderStatus(order, today)` | 判断顺序不变（作废 → 结束 → 待处置 → 代管 → 待取 → 在养）。代管开始日用 `custodyStart(order, rulesForOrder(order, today))`。待取状态在现有 `overdueDays`、`postponedDays` 之外加 `daysToCustody = 代管开始日 − 今天`（天数，≥ 1）；`postponedDays = 代管开始日 − (约定取回日 + custodyFromDay)`，大于 0 时才给（与现在相同） |
| `timeline(order, today)` | 代管项的 `since` / `expectedOn` / `postponedDays` 用同一个版本的代管开始日；已结束的单子按出园日的版本，未结束的按今天 |
| `custodyStartChange(order, today)`（新） | 同时满足：未作废、未结束、未转待处置、`today ≥ 2027-03-01`、`order.pickupDate < 2027-03-01` 时，返回 `{ current: 第 2 版代管开始日, previous: 第 1 版代管开始日 }`（都按有效暂停顺延），否则 `null`（FR-016、A-2） |

- 列表的筛选、计数、排序都用 `orderStatus` 的结果（现状做法不变），所以与显示的状态一致（FR-006、AC4、AC-101）。
- 版本从第 1 版换到第 2 版时，同一张单的代管开始日只会提前（6 < 8），状态只会往后走，不会出现退回；已转待处置、已结束、已作废的单子判断在代管之前，不受影响（FR-009、AC-105）。
- 2027-03-01 以前所有计算都取第 1 版，结果与上线前逐字相同（IMP-4）；没有任何“3 月 1 日起改按新口径”的提前提示（FR-011）。

算例（单元测试逐条断言，第 8.2 节）：

| 场景 | 今天 | 版本 | 代管开始日 | 显示 |
| --- | --- | --- | --- | --- |
| AC4：约定取回日 06-01，无暂停 | 2027-06-06 | 2 | 06-07 | 待取，`daysToCustody` 1，进度条代管项 `expectedOn` 06-07 |
| 同上 | 2027-06-07 | 2 | 06-07 | 代管第 1 个养护日 |
| AC5：06-03～06-05 暂停 | 2027-06-09 / 06-10 | 2 | 06-10 | 待取（`postponedDays` 3）/ 代管第 1 个 |
| AC12：约定取回日 02-10 | 2027-02-17 | 1 | 02-18 | 待取，`daysToCustody` 1 |
| 同上 | 2027-02-18 / 02-28 | 1 | 02-18 | 代管第 1 / 第 11 个养护日 |
| 同上 | 2027-03-01 | 2 | 02-16 | 代管第 14 个养护日；`custodyStartChange` = { 02-16, 02-18 } |
| AC-101：约定取回日 02-22 | 2027-02-28 | 1 | 03-02 | 待取，`expectedOn` 03-02 |
| 同上 | 2027-03-01 | 2 | 02-28 | 代管第 2 个养护日；`custodyStartChange` = { 02-28, 03-02 } |

### 4.3 转待处置条件 `src/domain/transfer.mjs`（BR-3、FR-007、FR-008、AC7、AC12）

- `earliestTransferOn(order, rules, pauses = order.pauses ?? [])` = `nthCountedDayAfter(order.pickupDate, rules.custodyFromDay + 30, pauses)`。没有暂停时第 1 版为约定取回日 + 38，第 2 版为 + 36。
- `transferConditions(order, notices, today)`：
  - 用 `rulesForOrder(order, today)`；
  - 状态为代管时与现在相同（三条，`custody_days` 带 `custodyDay`，未满足时带 `earliestOn`）；
  - 状态为待取时也返回三条（FR-008）：`custody_days` 为 `{ result: 'unmet', custodyDay: 0, earliestOn }`，另两条照常判断，`allMet` 恒为 `false`；
  - 其他状态返回 `null`（在养不显示，AC-104）。
- 状态里的 `transferable` 仍只在代管时给出；`POST …/transfer` 的判断顺序不变，待取的单子仍是 409 `not_in_custody`，转入仍只对代管、只对主管（FR-008）。确认转入时按当天与当天的版本重新校验（FR-007，现有做法）。
- 算例：AC7 约定取回日 06-01 → 最早可转 2027-07-07，07-06 确认得 409 `transfer_conditions_unmet`、单子保持代管；AC12 02-17 → 2027-03-20（第 1 版），03-01 → 2027-03-18（第 2 版）。

### 4.4 计费 `src/domain/billing.mjs`（BR-1、BR-4、BR-5、FR-001～FR-004、FR-013）

- `settle(order, checkOut, kind)`：`rules = rulesOn(checkOut)`；`isLarge = 盆径 ≥ rules.largePotCm`（仍用 `decimalAtLeast`，35 整算大盆，34.9 不算）；代管加价日从 `custodyStart(order, rules)` 起。养护日、暂停、保底、待处置加价、BigInt 累加、只取整一次的代码不动（BR-4）。输出形状与上线前相同（不含 `rules`）。
- `settlementRules(order, checkOut)`（新）：返回 `{ ...rulesView(rulesOn(checkOut)), custodyStart: custodyStart(order, rulesOn(checkOut)) }`。接口在预览、确认的响应与读取已保存的结算时，把它作为 `settlement.rules` 附上（第 5 节）；不写入 `detail`。
- 预览与确认用同一个 `settle`，出园日相同则结果相同；续寄时原单的 `checkOut` 就是续寄日（现状第 29 条），所以“续寄按续寄日判断”不需要另写逻辑（AC8）。确认的日期与“哪天点确认”无关（FR-002、AC11）。
- 算例（单元测试逐条断言）：

| 验收标准 | 单子 | 出园日 | 期望 |
| --- | --- | --- | --- |
| AC1 | 35 厘米 4.00 元、34.9 厘米，7 个普通养护日 | 2027-03-10 | 35 厘米 `multiplier` "1.5"、`amount` "42.00"；34.9 厘米 "1" |
| AC2 | 03-03 进园，甲 40 / 6.35，乙 25 / 3.15 | 2027-03-10 | `potsSum` "88.725"，`total` "88.7" |
| AC6 | 02-10 进园、约定取回 02-20，30 厘米 2.00 | 2027-03-02 | `careDays` 20，普通 15、代管加价 5（`ranges` 第二段 02-26～03-02），`total` "50.0"；`rules.version` 2、`custodyStart` 2027-02-26 |
| AC11 | 36 厘米盆 | 2027-02-28 / 2027-03-01 | 倍率 "1"、代管从约定取回日后第 8 个养护日 / 倍率 "1.5" |
| IMP-1 | 出园日早于 03-01、盆径都 < 35 或都 ≥ 40 | < 2027-03-01 | 与上线前 `settle` 的输出逐字段相同（用现有用例挪到 2026 年证明，第 8.4 节） |

### 4.5 参展暂停“状态不能退回” `src/domain/pauses.mjs`（FR-010、AC-106）

`statusRegression({ order, before, after, today })` 中的代管开始日与最早可转日期用 `rulesOn(today)`（该单今天适用的版本）计算，判断逻辑与错误消息不变。待处置的单子也按今天的版本判断，不按转入日期所在的版本另设分支（规格 FR-010、BR-5 原文；产品负责人决定不回退规格，见第 11.1 节 RISK-7）。算例 AC-106：约定取回日 06-01，2027-06-08 为代管第 2 个养护日，补登 06-03～06-05 的暂停 → 代管开始日顺延到 06-10，晚于今天，422 `status_regress`（`args.custodyStart` 2027-06-10），提示“状态不能退回，不受理。”，暂停不保存。

## 5. 接口契约

契约文档仍是 `docs/api.md`，实现时按本节补。共同约定、错误体、错误码、查询参数的校验（未知、重复、空值一律 400 `invalid_query` 并列出参数名）都不变；本次**不新增路径、查询参数、请求字段与错误码**，只在响应中加字段。已有字段的名称、类型与含义不变（只是取值按选定版本算出）。

### 5.1 共用的形状

```text
RulesView = {
  version: 1 | 2,
  name: "老口径（第 1 版）" | "新口径（第 2 版，2027 年 3 月 1 日起）",
  shortName: "第 1 版" | "第 2 版",
  effectiveFrom: "2027-03-01",          // 第 2 版的生效日，两版都给
  largePotCm: 40 | 35,                  // 整数，盆径 ≥ 它为大盆
  custodyFromDay: 8 | 6                 // 约定取回日之后第几个养护日起代管
}
SettlementRules = RulesView + { custodyStart: "YYYY-MM-DD" }   // 本单在该版下的代管开始日（含暂停顺延）
OrderRules     = RulesView + { basis: "today" | "checkOut", custodyStart: "YYYY-MM-DD" }
```

### 5.2 读接口的增改

| 接口 | 新增或改变的字段 |
| --- | --- |
| `GET /api/v1/orders` | 顶层加 `rules: RulesView`（按今天选定，FR-015）。`items[].status`、`counts`、筛选、排序按今天的版本算出（FR-005、FR-006）。查询参数不变 |
| `GET /api/v1/orders/{id}` | `order.rules: OrderRules`：已结束的单子 `basis: "checkOut"`、按出园日选版本；其余 `basis: "today"`（FR-015、FR-017、FR-018、FR-019）。`order.custodyStartChange: { current, previous } \| null`（第 4.2 节，FR-016）。`order.pots[].isLarge` 按 `order.rules.largePotCm` 判断（FR-017）。`order.transfer` 在待取时也给出（第 4.3 节，FR-008），在养、待处置、已结束、已作废仍为 `null`。`order.status` 待取时加 `daysToCustody`（整数 ≥ 1）。`order.timeline` 代管项的日期按同一版本。`settlementSummary` 不变（版本看 `order.rules`） |
| `GET /api/v1/orders/{id}/checkout-preview` | `settlement.rules: SettlementRules`，按查询参数 `checkOut`（缺省今天）选版本；其余字段按该版算出（FR-001、FR-013）。参数校验与 400 的写法不变（E-1） |
| `GET /api/v1/orders/{id}/renewal-preview` | `settlement.rules: SettlementRules`，按 `renewOn` 选版本；`newOrderDefaults` 不变 |
| `GET /api/v1/orders/{id}/settlement` | `settlement` 为库中保存的 `detail` 原样，另加 `rules: SettlementRules`（按 `detail.checkOut` 与该单有效暂停现算，不写库）。倍率、金额、合计只来自 `detail`（FR-003、AC3） |

### 5.3 写接口的增改

| 接口 | 新增或改变的字段 |
| --- | --- |
| `POST /api/v1/orders/{id}/checkout` | 201 的 `settlement` 加 `rules: SettlementRules`；写入 `settlements.detail` 的仍是不含 `rules` 的 `Settlement` |
| `POST /api/v1/orders/{id}/renewal` | 同上（原单按续寄日） |
| `POST /api/v1/orders/{id}/transfer` | 不变；409 `transfer_conditions_unmet` 的 `transfer.items` 中 `earliestOn` 按当天版本 |
| `POST /api/v1/orders/{id}/pauses`、`PATCH …/pauses/{seq}` | 不变；422 `status_regress` 的 `args.custodyStart` / `args.earliestOn` 按今天版本 |

### 5.4 `TransferItem` 在待取时的取值

`{ key: "custody_days", result: "unmet", custodyDay: 0, earliestOn: "YYYY-MM-DD" }`；`notice_count`、`notice_span` 与代管时同样判断。页面按 `order.status.code` 区分待取与代管的说明文字。

### 5.5 页面路由

不变，不新增页面（G-3）。

## 6. 页面

文字按已批准原型与人的答案 R1～R6；措辞以外的配色、样式按 FR-022 由编码自定并在实现报告中列为自定事项。所有口径文字只由 `src/web/js/rules-text.mjs` 中的函数按接口字段拼出（版本全称、简写都取接口的 `name` / `shortName`，不在页面里再写一遍），日期一律 `YYYY-MM-DD`（与原型一致）。下表 `{name}`、`{n}` 等取自接口字段。

| 位置 | 内容（判定用的固定文字） | 规格 |
| --- | --- | --- |
| 版本简写标签 | `span.ver.v1` / `span.ver.v2`，文字 `{shortName}`（“第 1 版”“第 2 版”）；两种样式不同（LF-008） | FR-012 |
| 列表：状态标签页（`tablist`“状态筛选”）上方一行 `p#status-rules` | `状态按 {name} 判断：约定取回日之后第 1～{n−1} 个养护日待取，第 {n} 个起代管。`（`n = rules.custodyFromDay`） | FR-015、AC-102、LF-004 |
| 详情：状态进度（`list`“状态进度”）正下方 `p#status-rules` | 未结束：同列表一行；已结束：`这张单已结算，按 {name} 计算（按出园日判断）。` | FR-015、AC-103、LF-005 |
| 详情：`custodyStartChange` 不为 `null` 时再下一行 `p#custody-change` | `按新口径，代管从 {current} 起算（老口径下为 {previous}）。` | FR-016、AC12、AC-101 |
| 详情：页头进度 | 待取：`过约定取回日第 {overdueDays} 天，{daysToCustody} 天后转代管`（约定取回日当天仍为“今天是约定取回日”）；代管：`代管第 {custodyDay} 个养护日`（不变） | FR-005、AC12 细化“1 天后转代管” |
| 详情：“盆栽”区表格下方 `p#pots-rules` | `按 {name}：盆径 {largePotCm} 厘米及以上为大盆。` 加 `（未结束的单按今天适用的口径）` 或 `（已结束的单按结算时的口径）`；“大盆 ×1.5”标记按 `pots[].isLarge` | FR-017、AC-103、LF-006 |
| 详情：“结算”区（已结束） | 合计旁加版本简写标签，下方一行 `按 {name} 计算。` | FR-018 |
| 详情：“转待处置”区 | 待取、代管时显示（`order.transfer` 不为 `null`）。待取时标题下一行 `现在是待取，转为代管后才能转入待处置。下面的日期按 {name} 推算。`，不显示“转为待处置”按钮；代管时与现在相同（按钮、主管限制不变） | FR-008、AC-104、LF-007 |
| 条件说明 `custody_days`（详情、确认页、被拒提示共用） | 代管：`现在代管第 {custodyDay} 个养护日`，未满足时加 ` · 最早可转日期 {earliestOn}`；待取：`还没有进入代管 · 最早可转日期 {earliestOn}` | FR-007、AC7、AC12 |
| 转待处置确认页 | `当前状态 代管，代管第 {custodyDay} 个养护日（按 {name}，代管从 {rules.custodyStart} 起算）` | FR-019、AC7 细化 |
| 结算明细顶部说明条（区域 `region`“口径版本”） | 左侧版本简写标签；右侧：第一句 `这张单按 {name} 计算：{出园日|续寄日} {checkOut} 早于 2027-03-01，按老口径计算。` 或 `这张单按 {name} 计算：{出园日|续寄日} {checkOut} 在 2027-03-01 及以后，整张单（包括 3 月 1 日以前的养护日）都按新口径计算。`；第二句 `大盆：盆径 {largePotCm} 厘米及以上 ×1.5；约定取回日之后第 1～{n−1} 个养护日待取，第 {n} 个起代管。本单代管从 {custodyStart} 起算（约定取回日 {pickupDate} 之后第 {n} 个养护日）。` | FR-013、AC6 细化、AC9、LF-001、LF-002 |
| 结算明细合计 | `合计 {total} 元` / `预计合计 {total} 元` 右侧紧跟版本简写标签 | FR-013 |
| 登记出园：“出园日”输入框下 `p#checkout-boundary` | `出园日在 2027-03-01 及以后的单子按新口径（第 2 版）计算，早于此日按老口径（第 1 版）；与哪天点“确认出园并结算”无关。下面的预览随出园日变化。` | FR-014、LF-001 |
| 办理续寄：“续寄日”输入框下 `p#renew-boundary` | `续寄日（即原单出园日）在 2027-03-01 及以后，原单按新口径（第 2 版）计算，早于此日按老口径（第 1 版）；与哪天点“确认续寄”无关。` | FR-014、LF-003 |
| 办理续寄：“原单结算预览”区 | 标题下是口径说明条（`basis: renewOn`，在“展开原单结算明细”之外，不展开也能看到）；摘要行合计旁加版本简写标签；展开的明细里不再重复说明条（`rulesNote: false`），合计旁仍有简写 | FR-013、AC8、AC9、LF-003 |
| 办理续寄：“新单”区 | 加一句 `新单是一张独立的单子，日后出园时按它自己的出园日判断口径。` | FR-021、LF-003 |
| 出园结算页 | `kind` 为 `renewal` 时说明条写“续寄日”，其余写“出园日” | FR-013 |

- 预览随日期变化：登记出园页“出园日”改变即重新取预览（现有 `change` 事件），续寄页同样；版本与说明条随之变化（FR-014、AC11）。
- 任何页面都不出现选择口径的控件（FR-020、LF-009）；2027-03-01 以前不出现任何“3 月 1 日起改按新口径”的提示（FR-011）。
- 2027-03-01 以前已结束的单子、上线前保存的结算，页面结构只多出上面的说明行与标签（IMP-2）。

## 7. 可测性约定

现状“可测性约定”“只供测试的入口与开关”中的做法全部沿用：契约位置 `docs/api.md`；测试时钟 `X-Test-Now`；开关 `AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`）；测试苗圃 `^T[0-9A-Z]{3,15}$`；`test-` / `test-e2e-` 账号；清理入口 `DELETE /api/test/nurseries/{code}`。**本次不新增、不修改任何造数入口、开关或令牌**；本次所有场景都能用现有入口加测试时钟造出（第 7.4 节）。守护造数入口数据保护的测试不改。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 今天适用的版本 | 列表 `rules`；详情 `order.rules`（`basis: today`）；页面 `#status-rules` 与版本简写标签 | `version` 1 / 2；`custodyFromDay` 8 / 6；`largePotCm` 40 / 35 |
| 结算所用的版本 | 预览、确认响应与 `GET …/settlement` 的 `settlement.rules`；已结束单子详情 `order.rules`（`basis: checkOut`）；页面说明条区域“口径版本”、合计旁标签 | 同上，另有 `custodyStart` |
| 大盆倍率 | `settlement.pots[].multiplier`、`isLarge`；详情 `order.pots[].isLarge`；页面“逐盆明细”倍率列、“大盆 ×1.5”标签、`#pots-rules` | `"1"` / `"1.5"` |
| 代管开始与天数 | `order.timeline` 代管项 `since` / `expectedOn` / `postponedDays`；`status.custodyDay`、`status.daysToCustody`；`order.custodyStartChange`；页面页头进度、`#custody-change` | 日期 / 整数 |
| 最早可转日期 | `order.transfer.items[key=custody_days].earliestOn`（待取、代管时）；转待处置 409 的 `transfer.items` | 日期 |
| 状态与筛选计数 | 列表 `items[].status.code`、`counts`；标签 `tab`“待取 n”“代管 n”“待处置 n” | 现状的六种状态 |

### 7.2 关键控件的无障碍角色与可见名称（本次新增；其余沿用现状）

| 页面 | 控件 |
| --- | --- |
| 列表 | 段落 `#status-rules`（在 `tablist`“状态筛选”之前），内含版本简写标签 `.ver` |
| 详情 | 段落 `#status-rules`、`#custody-change`（在 `list`“状态进度”之后）；段落 `#pots-rules`（在区域“盆栽”内）；区域“转待处置”待取时也出现，其中无“转为待处置”按钮；区域“结算”中的版本简写标签 `.ver` |
| 登记出园 | 段落 `#checkout-boundary`（紧跟日期框“出园日” `#checkout-date` 所在表单）；结算预览中区域 `region`“口径版本” |
| 办理续寄 | 段落 `#renew-boundary`（“续寄日” `#renew-on` 之下）；区域“原单结算预览”中的区域“口径版本” |
| 出园结算 | 区域“口径版本”；“合计”旁版本简写标签 `.ver` |
| 转待处置确认 | 当前状态段落中“按 {name}，代管从 {日期} 起算” |

### 7.3 测试身份（核验与冒烟用）

沿用部署声明的两个测试身份，不新增，由 `node scripts/test-env-setup.mjs` 建立或更新（不变）。验收标准涉及前台与主管两种身份：

| 身份 | 固定登录名 | `testIdentities` 机密名 | 本次用途 |
| --- | --- | --- | --- |
| 前台 | `test-verify-qiantai`（姓名“核验前台”） | `VERIFY_FRONT_PASSWORD` | 列表、详情、登记出园、续寄、结算页、登记暂停（AC1～AC6、AC8～AC12、AC-101～AC-104、AC-106～AC-108） |
| 主管 | `test-verify-zhuguan`（姓名“核验主管”） | `VERIFY_SUPERVISOR_PASSWORD` | 转待处置（AC7、AC-105），以及上面全部 |

### 7.4 核验怎么造数（核验会话只经页面与公开接口）

- 建单：`POST /api/test/orders`（不带 `id`，系统给号；苗圃用自己生成的测试苗圃），盆径、日单价、进园日、约定取回日按验收标准填写。规格算例中的 `LS`、`QS`、`HQ` 苗圃用测试苗圃代替，单号不影响本次任何判断。
- “今天”：浏览器上下文与接口请求都带 `X-Test-Now`（只写日期即可）。同一张单可以先后用 2027-02-17、02-18、02-28、03-01 打开，看版本切换（AC12、AC-101、AC-102、AC-103）。
- “2027-03-01 以前已出园结算”的单子（AC3、AC-103、AC-105 相关）：以 `X-Test-Now` 为出园日或之后、早于 2027-03-01 的某天，经页面或 `POST …/checkout` 确认出园；随后把 `X-Test-Now` 换成 2027-03-01 以后打开结算页与详情。本次结算的保存方式与上线前相同、版本由出园日推出（第 3 节），这样确认的结算与“上线前已保存”的结算走同一条显示路径；“由上一版代码保存的结算原样显示”另由集成测试证明（第 8.3 节）。
- 补登出园日（AC11）：`X-Test-Now: 2027-03-02` 打开登记出园页，出园日填 2027-02-28 / 2027-03-01。
- 续寄（AC8、AC-107）：续寄日 ≥ 2027-03-01 / = 2027-02-25，用相应的 `X-Test-Now`；AC-107 的新单再在 2027-03-10 登记出园。
- 转待处置（AC7、AC-105）：经 `POST …/notices` 记两次通知（日期满足“至少 2 次、相差 ≥ 5 天”），主管在相应日期确认转入。AC-105 的单子要在 2027-02-25 已代管满 30 个养护日（第 1 版：约定取回日不晚于 2027-01-18），用 `X-Test-Now: 2027-02-25` 转入。
- 参展暂停（AC5、AC-106）：`POST …/pauses`。AC5 的暂停要在代管开始前登记（`X-Test-Now` ≤ 2027-06-06），否则会因“状态不能退回”被拒；AC-106 用 2027-06-08 登记，就是要看到这个拒绝。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`，不变），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。
- 新用例文件 `e2e/rules-version.spec.mjs` 与其他文件一样用夹具 `test` 的 `nursery()` 自取测试苗圃、`createAccount` 建 `test-e2e-` 账号，结束时清理；用 `loggedIn` / `setToday` 切换业务日期。可重复、可并行。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装依赖 | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法、JSON 声明、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 模块可导入、页面引用的静态文件与脚本导入（含新的 `rules-text.mjs`）都存在 | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试，不连库 | 约 10 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`，每个文件独立临时模式，进程内启动服务 | 约 100 秒 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境 | 约 8 分钟 |

### 8.2 用例与验收标准对应

单元测试（`tests/rule-versions.test.mjs`，新）：

- 版本选择边界：`rulesOn('2027-02-28')` 为第 1 版、`rulesOn('2027-03-01')` 为第 2 版；`rulesForOrder` 已结束看出园日、未结束看今天；版本对象冻结、不可改（AC10、FR-020）。
- 第 4.2、4.3、4.4、4.5 节算例表逐行断言：AC1、AC2、AC4、AC5、AC6、AC7、AC11、AC12（02-17 / 02-18 / 02-28 / 03-01）、AC-101、AC-106；`custodyStartChange` 的边界（今天 02-28 → `null`；约定取回日 03-01 → `null`；已转待处置、已结束、已作废 → `null`）；待处置单子跨过 03-01 状态与转入日期不变（AC-105）；待取的单子 `transferConditions` 返回三条且 `allMet` 为 `false`、在养返回 `null`（AC-104）。

单元测试（`tests/rules-text.test.mjs`，新）：第 6 节每段固定文字按两版各断言一次（AC9、FR-012～FR-019）；页面模块中的生效日常量与 `RULES_V2_FROM` 相同；`progressText` 用 `daysToCustody` 得出“1 天后转代管”（AC12 细化）。

集成测试（`tests-integration/rules-version.test.mjs`，新；进程内启动服务、测试时钟）：

| 验收标准 | 断言 |
| --- | --- |
| AC1、AC2、AC6、AC9 | 出园预览与确认：倍率、金额、合计、`ranges`；`settlement.rules`（版本、`custodyStart`）；库中 `detail` 不含 `rules` |
| AC3、AC-103（已结束）、IMP-2 | 直接写入一条**上一版形状**的结算（`detail` 为上一版 `settle` 的输出，含 38 厘米盆、倍率 "1"，出园日 2027-02-25），以 2027-03-10 读取：`GET …/settlement` 的 `detail` 各字段与写入的逐字段相同，`rules.version` 为 1；详情 `order.rules` 为 `{ version: 1, basis: 'checkOut' }`、38 厘米盆 `isLarge` 为 `false` |
| AC4、AC5、AC-101、AC-102 | 列表 `rules`、`items[].status`、`counts.awaiting_pickup` / `counts.custody`、按 `status=custody` / `awaiting_pickup` 筛选的结果，在 06-06 / 06-07、06-09 / 06-10、02-28 / 03-01 各取一次 |
| AC7 | 主管 2027-07-06 转待处置：409 `transfer_conditions_unmet`，`custody_days` 为 `{ unmet, custodyDay: 30, earliestOn: '2027-07-07' }`，单子仍为代管；07-07 转入成功 |
| AC8、AC-107 | 续寄预览与确认按续寄日选版本；新单在 2027-03-10 出园按第 2 版；续寄日 2027-02-25 的原单为第 1 版 |
| AC10、AC-108 | 出园日 2027-02-28 / 2027-03-01 的预览只能分别得出第 1 / 2 版；预览接口对未列出的查询参数（如 `rules=1`、`version=1`）照旧 400 `invalid_query`（`unknown`），不能借参数改版本 |
| AC11 | `X-Test-Now: 2027-03-02`，出园日 2027-02-28 确认：36 厘米倍率 "1"、`rules.custodyFromDay` 8；同单另一份在 2027-03-01 的预览：倍率 "1.5"、版本 2 |
| AC12 | 详情在 02-17 / 02-18 / 02-28 / 03-01：`status`、`daysToCustody`、`timeline` 代管项、`transfer.items[custody_days].earliestOn`（03-20 / 03-20 / 03-20 / 03-18）、`custodyStartChange` |
| AC-104 | 在养的单子 `transfer` 为 `null`，待取、代管不为 `null` |
| AC-105 | 2027-02-25 由主管转入待处置的单子，2027-03-01、03-10 仍为 `pending_disposal`、`transferredOn` 不变、在 `status=pending_disposal` 筛选中 |
| AC-106 | 2027-06-08 登记 06-03～06-05 暂停：422 `status_regress`，`args.custodyStart` 2027-06-10，暂停没有保存 |

端到端用例（`e2e/rules-version.spec.mjs`，新；只经页面断言，造数用造数入口）：

| 验收标准 | 页面上断言什么 |
| --- | --- |
| AC1、AC9 | 登记出园页（2027-03-10）：区域“口径版本”含“新口径（第 2 版，2027 年 3 月 1 日起）”，“逐盆明细”中 35 厘米行倍率“×1.5（大盆）”、金额 42.00，34.9 厘米行“×1”；合计旁“第 2 版”；`#checkout-boundary` 分界说明 |
| AC2 | 同上页面合计 88.7 |
| AC3、AC-103 | 02-25 确认出园（含 38 厘米盆），03-10 打开出园结算页：倍率“×1”、金额与合计与确认时相同，说明条“老口径（第 1 版）”；详情 `#status-rules` 为“这张单已结算，按 老口径（第 1 版） 计算（按出园日判断）。”、38 厘米盆无“大盆 ×1.5” |
| AC4、AC-102 | 列表 06-06 / 06-07：行状态、“待取”“代管”标签筛选与计数、`#status-rules`；详情“代管第 1 个养护日”、进度条“预计 2027-06-07” |
| AC5 | 06-09 待取、进度条“预计 2027-06-10”“（因参展暂停顺延 3 天）”；06-10 代管 |
| AC6 | 出园预览（03-02）：说明条“本单代管从 2027-02-26 起算”，分段表“2027-02-26 至 2027-03-02 5 天 代管加价 ×2”，合计 50.0、“第 2 版” |
| AC7 | 主管 07-06：详情与确认页“代管第 30 个养护日”，确认页“按 新口径（第 2 版，2027 年 3 月 1 日起），代管从 2027-06-07 起算”；确认后提示“没有转为待处置，单子保持“代管”。”与“最早可转日期 2027-07-07” |
| AC8 | 续寄页（续寄日 03-05）：`#renew-boundary`；“原单结算预览”中说明条“第 2 版”；确认后原单出园结算页同样标明 |
| AC10、AC-108、LF-009 | 登记出园、续寄、出园结算、详情、列表页上没有名称含“口径”的 `combobox`、`radio`、`checkbox`、`switch` |
| AC11 | 03-02 打开登记出园页：出园日填 02-28 → 36 厘米“×1”、说明条“老口径（第 1 版）”；改填 03-01 → “×1.5（大盆）”、“第 2 版”；以 02-28 确认后结算页为老口径 |
| AC12、AC-101、AC-104 | 详情 02-17：页头“1 天后转代管”、进度条“预计 2027-02-18”、`#status-rules` 老口径第 8 个、区域“转待处置”待取说明与“最早可转日期 2027-03-20”；02-28：“代管第 11 个养护日”、无提前提示；03-01：“代管第 14 个养护日”、`#custody-change`“按新口径，代管从 2027-02-16 起算（老口径下为 2027-02-18）”、“最早可转日期 2027-03-18”；在养的单子没有区域“转待处置” |
| AC-105 | 02-25 主管转入，03-01 列表“待处置”筛选中仍有它，详情“2027-02-25 由主管 … 转入待处置。” |
| AC-106 | 06-08 登记暂停页提交 06-03～06-05：`#pause-error` 含“状态不能退回，不受理。” |
| AC-107 | 02-25 续寄，原单结算页“老口径（第 1 版）”；新单 03-10 登记出园后结算页“新口径（第 2 版，2027 年 3 月 1 日起）” |

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

| 验收标准 | 缺口 | 由什么证明 |
| --- | --- | --- |
| AC3、IMP-2 中“上线前（由上一版代码）保存的结算” | 测试环境只能产生本版本保存的结算；核验用 2027-03-01 以前确认的结算代替（同一保存方式、同一显示路径，第 3 节） | `tests-integration/rules-version.test.mjs` 直接写入上一版形状的 `detail` 后读取，逐字段相同 |
| AC10 / FR-020 中“没有可切换口径的配置项” | 页面与接口能证明“没有选择控件、不能借参数改版本”；“服务没有读任何口径配置”只能看代码 | `tests/rule-versions.test.mjs`（版本对象冻结、只由日期决定）；依赖声明没有新增配置项（第 9.1 节） |

### 8.4 要修改的已有测试（`testChanges`）

这些测试的场景日期在 2027-03-01 以后，期望值却按老口径写，本次规则改变后必然失败（单元测试由第 13 节的实验确认，集成与端到端由逐条核算断言得出）。改法只有两种：**挪年**（场景所有日期整体减 1 年，2026 与 2027 都是平年，日期算术不变，期望值不改，继续证明老口径）或**改期望**（日期不动，期望值改为新口径的结果）。断言单号年份（`JY27…`）或“2027 年”的用例不能挪年，只能改期望。除下表所列的用例外，这些文件中的其他用例不动。

| 文件 | 要改的用例 | 改法与理由 |
| --- | --- | --- |
| `tests/billing.test.mjs` | AC2（40 / 39 厘米）、AC7、AC8 细化、AC13、AC14、AC-10 | 挪年：都在 2027 年 6～7 月、按老口径期望；39 厘米在新口径下也变为大盆 |
| `tests/status.test.mjs` | AC4、AC4 细化、待处置的进度条、AC-06、A-2、进度条顺延、AC-06 进度条 | 挪年：代管开始日按第 8 个养护日写期望 |
| `tests/status.test.mjs` | 上面挪年的用例中对待取状态做整体相等（`deepEqual`）断言的三处：第 9、10 行（“AC4：5/31 在养，6/1–6/8 待取，6/9 代管”）、第 71 行（“AC-06：……6/11 仍待取……”） | 挪年之外再**改期望**，依据 FR-005（待取状态给出“n 天后转代管”的天数，第 4.2 节 `daysToCustody`）：第 9 行 `orderStatus(ac4, '2026-06-01')` 期望补 `daysToCustody: 8`；第 10 行 `'2026-06-08'` 补 `daysToCustody: 1`；第 71 行 `orderStatus(paused, '2026-06-11')` 补 `daysToCustody: 1`（暂停 06-03～06-05 后代管开始日 2026-06-12）。其余字段（`code`、`label`、`overdueDays`、`postponedDays`）不变 |
| `tests/transfer.test.mjs` | AC10、AC11(a)、几个条件同时不满足、AC-07 | 挪年：最早可转日期按约定取回日 + 38 写期望；另外调用签名随第 4.3 节改为传入版本 |
| `tests/transfer.test.mjs` | “不是代管的单子不计算条件”第 57 行 | 随共用的 `order` 挪年，并**改期望**，依据 FR-008（待取的单子也显示转待处置条件，第 4.3 节）：`transferConditions(order, [], '2026-06-05')`（约定取回日 2026-06-01，当天待取）由 `null` 改为 `{ allMet: false, items: [{ key: 'custody_days', result: 'unmet', custodyDay: 0, earliestOn: '2026-07-09' }, { key: 'notice_count', result: 'unmet', validCount: 0, ignoredDates: [] }, { key: 'notice_span', result: 'undetermined', validCount: 0 }], unmet: ['custody_days', 'notice_count'] }`。用例名改为“待取的单子也计算条件，待处置、已结束的不计算”；第 58、59 行（待处置、已结束仍为 `null`）只挪年，期望不变 |
| `tests/pauses.test.mjs` | 状态不能退回（代管单补登、待处置一支） | 挪年：代管开始日按第 8 个养护日写期望 |
| `tests/pause-text.test.mjs` | `progressText` 的四条待取断言 | 改期望：进度改用 `daysToCustody`、“明天转代管”改为“1 天后转代管”（RISK-1、D-5）；其余用例不动 |
| `tests-integration/api.test.mjs` | AC4（06-08 变为代管、进度条 06-07）；AC8（332.0 → 340.0、分段 17 / 32 / 2）；AC10～AC12、AC-107（转待处置被拒日改为 07-06、成功日 07-07）；AC13～AC15（续寄 92.0 → 100.0、新单 124.0 → 132.0）；对详情、列表、预览响应做整体相等断言处补 `rules`、`daysToCustody`、`custodyStartChange`、待取时的 `transfer` | 改期望：这些用例断言 `JY27` 单号与 2027 年，不能挪年 |
| `tests-integration/pauses.test.mjs` | AC-05～AC-07；状态不能退回（06-10 登记被拒） | 挪年：与年份无关，期望不变 |
| `tests-integration/pauses.test.mjs` | AC-08～AC-11（`late` 单 06-13 续寄 132.3 → 138.6，加价 2 → 4 天） | 改期望：同一用例的 3 月部分只有 40 厘米盆、不涉及代管，不受影响 |
| `tests-integration/repo.test.mjs` | 出园（52.0 → 60.0，加价 2 → 4 天）；续寄（92.0 → 100.0）；转待处置（被拒日 07-08 → 07-06、成功日 07-09 → 07-07，出园合计 332.0 → 340.0） | 改期望：续寄用例依赖 `JY27QS0001` 撞号，不能挪年 |
| `e2e/status.spec.mjs` | AC4 | 挪年（整文件）；另把“明天转代管”改为“1 天后转代管”（D-5） |
| `e2e/checkout.spec.mjs` | AC2（39 厘米）；AC7 与细化；AC8 与细化 | AC2 把场景移到 2027 年 2 月（进园 02-20、出园 02-27，仍 7 天）；AC7、AC8 挪年 |
| `e2e/list.spec.mjs` | 造数中的 C 单（约定取回日 07-02 → 07-04） | 让 C 在 07-09 两版下都仍为待取，AC-109、AC5 的计数与筛选断言不变 |
| `e2e/transfer.spec.mjs` | AC10 与细化；AC11(a)；AC11 几个条件同时不满足 | 挪年；条件说明文字按 D-7 改为“现在代管第 n 个养护日 · 最早可转日期 YYYY-MM-DD” |
| `e2e/pause.spec.mjs` | AC-05～AC-07；状态不能退回（06-10 补登） | 挪年；“明天转代管”改为“1 天后转代管”，“最早 7 月 12 日 可转”改为“最早可转日期 2026-07-12”（D-5、D-7） |
| `e2e/renew.spec.mjs` | AC13、AC14、AC-17 与细化 | 改期望（加价 2 → 4 天、92.0 → 100.0、分段 06-07 起、新单 124.0 → 132.0）：文件断言 `JY27` 单号与“2027 年”，不能挪年 |

守护造数入口数据保护的测试（`tests-integration/auth.test.mjs` 中非测试苗圃、非 `test-` 账号被拒的用例）不改。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

沿用，不改：仍只有外部依赖 `db`（PostgreSQL，推荐 `container`，dev 与 test 都要真实实例，探测脚本 `scripts/probes/db.sh` 不变）；应用值沿用 `NURSERY_TIME_ZONE`（配置）与 `TEST_HOOK_TOKEN`（机密，`testOnly: true`）。本次不新增依赖、表、配置项或机密；口径版本与生效日写在代码里，不做成配置（FR-020，“不能切换”）。

### 9.2 部署声明 `docs/deployment.json`

- 服务不变：一个服务 `web`，`Dockerfile` 构建，端口 8080，`healthPath` `/healthz`，对外。只把 `services[0].description` 改为“苗圃寄养网页与接口：登录、寄养单列表与详情、取回通知、参展暂停、转待处置、出园结算（按出园日选用第 1／2 版口径）、续寄、作废、转苗圃（Node.js，同一进程提供页面与 /api/v1 接口）”。
- `testEnvironmentSetupCommands`（`node scripts/test-env-setup.mjs`）、`testIdentities`（`VERIFY_FRONT_PASSWORD`、`VERIFY_SUPERVISOR_PASSWORD`）不变；不新增测试身份。
- 不写 `fullEndToEndCommands`（沿用现状；端到端由 `functionalTests` 执行）。
- 没有数据库迁移，没有单独的部署步骤。

### 9.3 日志写法与 `operations.errorLogRules`

不新增日志事件，也不新增会写出错误级别日志的路径：口径选择是纯函数，没有失败分支；未处理异常仍记 `level: "error"` 的 `http.unhandled_error`。现有规则（`structured`，`level` 为 `error`、`fatal`，`messageField: "event"`）照常适用，不改。

## 10. 回退方式

本次只改代码：不改数据结构、配置与外部资源，`settlements.detail` 的写法也不变（第 3 节）。回退即**回退本交付的合并提交并重新部署上一版镜像**，不需要任何数据操作。

回退后会留下、需要人知道的：

- 在本版本运行期间、出园日在 2027-03-01 及以后确认的结算，已按新口径保存（倍率、加价日、金额）。上一版不重算已保存的结算，所以这些单子的金额保持新口径的结果，这是已发生的业务事实，回退不改也不应改；上一版的结算页只是不再显示口径版本说明。需要清单时，运维可以导出：`SELECT order_id, check_out, total FROM settlements WHERE check_out >= DATE '2027-03-01' ORDER BY check_out`。
- 回退期间（上一版运行时）确认的结算会按老口径计算；如果回退跨过了 2027-03-01，这些单子在重新上线修复版后也不会被重算（FR-003），需要业务按上面的导出另行核对。
- 未结束单子的状态不存库，回退后立即按老口径显示（第 8 个养护日起代管），重新上线后又按今天的版本显示，没有遗留。

撤不回的：已经确认的出园与续寄结算（同上）。本次没有对外发送的通知或外部资源。

## 11. 风险

### 11.1 规格本身的问题

没有发现与意图矛盾、缺少必须规则或做不到的地方。逐条核算了规格与意图中的全部算例（AC1、AC2、AC4～AC7、AC11、AC12 及细化、AC-101、AC-105、AC-106），按 BR-1～BR-5 都能得出规格写的结果（第 4 节算例表；实验见第 13 节）。计划审查指出的一处边角情况（RISK-7）产品负责人已决定不回退规格。下面几点不需要退回规格，批准时请技术负责人知悉：

- RISK-1（措辞，已按规格做）：规格 AC12 细化要求 2027-02-17 页头显示“1 天后转代管”，原型也这样写；现有代码在只差 1 天时写“明天转代管”（`src/web/js/progress.mjs:152`）。本计划按规格把这一特殊写法去掉，一律写“{n} 天后转代管”（第 6 节、D-5）。这是规格明文的显示要求，不是计划自行改动；受影响的已有端到端断言见第 8.4 节。
- RISK-7（规格边角情况，产品负责人已决定不回退规格，按现规格做）：规格 FR-010、BR-5 规定未结束的单子一律按“今天”的版本判断，待处置的单子也在其中，而且仍可修改尚未回园的暂停的回园日（现状第 33 条）。对 2027-03-01 以前按老口径转入待处置的单子，3 月 1 日以后修改回园日时，“状态不能退回”中“最早可转日期是否晚于转入日期”按新口径算，比老口径早 2 天；因此有一种推后回园日的修改，按转入当时的老口径会被拒绝（“状态不能退回，不受理。”），按新口径能受理，受理后转入日期不满足转入当时口径下的“代管满 30 个养护日”。同样，这类单子状态进度条上代管项的开始日在 3 月 1 日向前挪 2 天。所有验收标准都能达标；影响只限于 3 月 1 日前转入待处置、又在 3 月 1 日后修改暂停回园日的少数单子。处理：按产品负责人的决定（DC-HT-DLV-20261229-39A812193A87-0001，2026-12-29：“手册没有规定，按你的推荐”，即不回退规格），本计划照第 4.5 节实现，待处置的单子同样按今天的版本判断，不按转入日期另设分支；单子的状态与转入日期不因此改变（AC-105）。**验收（G4）时请产品负责人知悉这一边角情况。**
- RISK-2（可测性）：AC3 / IMP-2 说的“上线前已保存的结算”只有上一版代码能产生，测试环境里核验只能用本版本在 2027-03-01 以前确认的结算代替。因为本次不改结算的保存方式、版本由出园日推出（第 3 节），两者走同一条显示路径；“由上一版代码保存的 `detail` 原样显示、倍率与金额不变”由集成测试直接写入上一版形状的结算来证明，核验记为测试缺口（第 8.3 节）。

### 11.2 技术风险

- RISK-3 状态显示在 2027-03-01 当天整体变化：约定取回日在 2027-02-21 ～ 02-28 之间、未结束的单子会在 3 月 1 日当天直接从待取变为代管，已代管的单子代管天数跳增 2 天、最早可转日期提前 2 天（规格 R5 已接受，FR-016 有说明行）。这是规格要的行为，不是缺陷；单元、集成、端到端测试都覆盖 2 月 28 日与 3 月 1 日两天（AC12、AC-101）。
- RISK-4 “今天”在服务端取：版本按服务端业务时钟的今天选（现状第 1 条，苗圃时区）。浏览器页面开着跨过 3 月 1 日零点时，刷新后才按新口径显示；确认出园、续寄按所填日期选版本，与页面何时打开无关。
- RISK-5 已有测试修改：现有测试的日期大多在 2027 年 3 月以后，却按老口径写期望值，必须修改。做法是把这些场景整体挪到 2026 年（同为平年，日期算术与星期以外的结果不变），期望值不改，从而继续证明老口径的行为；新口径另写新用例。例外是因接口新增字段（待取的 `daysToCustody`、待取时的转待处置条件）而必须改期望的几条，第 8.4 节逐条写明依据与改后的值。文件与理由见第 8.4 节。
- RISK-6 接口字段增加：`transfer` 在待取时由 `null` 变为对象、待取状态多 `daysToCustody`、各处多 `rules`。现有页面是这些接口唯一的调用方，随本次一起改；对接口做整体相等断言的已有测试按第 8.4 节补字段。

### 11.3 拆分建议

不拆。改动集中在四个领域函数与几处页面文字，共用同一张版本表；按第 2 节四步在一次交付中完成。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 两版口径写成代码里的冻结版本表，按日期选用；不做配置项、不读环境变量 | FR-020 / 意图约束“不保留成可以切换的选项”；最简单，也排除了误配置成老口径的可能 |
| D-2 | 口径版本不存库，读取时按日期现算；`settlements.detail` 不加字段 | BR-5 让版本成为日期的函数，存一份反而可能与日期不一致；上线前与上线后的结算走同一条显示路径，AC3 不需要特殊分支；回退只是回退代码 |
| D-3 | `rules` 只出现在接口响应里，确认时不写入 `detail` | 同 D-2；保存的结算与上线前同一形状（FR-003“原样保存”） |
| D-4 | 版本全称、简写只在 `rule-versions.mjs` 中写一次，由接口下发，页面不再写 | R1 的叫法只有一个出处，页面与接口不会写得不一致 |
| D-5 | 待取进度一律“{n} 天后转代管”，由接口给出 `daysToCustody` | AC12 细化与原型的写法；去掉页面里写死的 8（`progress.mjs:150`），两版共用一处计算 |
| D-6 | 待取的单子也返回 `transfer`，`custody_days` 用 `custodyDay: 0`、`result: unmet` | FR-008 / R4 要在待取时显示最早可转日期；沿用同一形状，页面与确认接口不需要另一套字段 |
| D-7 | 条件说明里的最早可转日期改写完整日期 `YYYY-MM-DD`（原为“M 月 D 日”） | 原型与 AC7、AC12 都写完整日期，且与结算说明条中的日期写法一致 |
| D-8 | 已作废单子按今天选版本 | 作废单没有出园日，不是“已结束”；只影响盆栽区说明与大盆标记，规格对此没有要求，取与未结束的单一样的做法最简单 |
| D-9 | FR-016 的说明行只在“约定取回日早于 2027-03-01”且今天不早于 2027-03-01 时给出，判断写在领域函数 `custodyStartChange` 里 | 照 FR-016 原文的条件；写成纯函数便于单元测试边界（02-28 / 03-01、约定取回日 02-28 / 03-01） |
| D-10 | 已有测试中按老口径写、日期却在 2027-03-01 以后的场景，整体挪到 2026 年，期望不变 | 继续证明老口径的行为（IMP-1、IMP-4 要求 3 月 1 日以前的结果不变）；只改日期，不改断言，改动最少、最容易审查 |

## 13. 待验证假设与后备做法

无待验证假设。为确定第 8.4 节要改哪些已有单元测试，在仓库外的临时目录对一份副本做了一次性实验：把版本选择按本计划的规则临时接入四个领域函数，运行 `node --test tests/`。结果：103 个用例中 19 个失败，全部在 `tests/billing.test.mjs`（6）、`tests/status.test.mjs`（7）、`tests/transfer.test.mjs`（4）、`tests/pauses.test.mjs`（2），都是“日期在 2027-03-01 以后、按老口径写期望”的用例；同一副本上 AC1、AC2、AC6 的算例得出 42.00 / 88.7 / 50.0（20 天，其中代管加价 5 天，02-26～03-02），与规格一致。实验副本已删除，没有改动仓库。这次实验只接入了版本选择，没有包含待取状态的 `daysToCustody`（FR-005）与待取时返回转待处置条件（FR-008）两处接口改动，所以当时漏了 `tests/status.test.mjs` 第 9、10、71 行与 `tests/transfer.test.mjs` 第 57 行；计划审查指出后，已逐条阅读这四处断言并按第 4.2、4.3 节核算期望值，补入第 8.4 节，并逐个检查了 `tests/` 下其余文件：只有 `status.test.mjs`、`transfer.test.mjs` 调用 `orderStatus` / `transferConditions`，没有别处受这两处改动影响。集成与端到端用例没有在本环境运行（本会话没有数据库与测试环境），要改的文件由逐个阅读断言得出（第 8.4 节）。

## 14. 需要决定的事项

无。规格没有待定的产品问题；第 12 节的技术做法不改变已确认的产品行为。

## 15. 计划审查意见与人的决定怎么处理的

本版按第一轮计划审查意见修订，两条意见都接受：

| 意见 | 处理 |
| --- | --- |
| 要修改的已有测试清单漏了 `tests/status.test.mjs` 第 9、10、71 行（待取状态整体相等断言，多了 `daysToCustody`）与 `tests/transfer.test.mjs` 第 57 行（待取的单子按 FR-008 返回三条条件） | 同意。已在第 8.4 节逐条写明“挪年并改期望”、依据（FR-005 / FR-008）与改后的期望值；第 2 节第 1 步的说明同步改；第 13 节说明了实验为什么漏掉。这几条改动不影响任何验收标准 |
| 规格边角情况：3 月 1 日以前转入待处置的单子，之后按今天的版本判断“状态不能退回” | 产品负责人决定不回退规格（DC-HT-DLV-20261229-39A812193A87-0001）。按现规格实现，写进第 4.5 节与第 11.1 节 RISK-7，验收时请产品负责人知悉 |

已有的人的决定：产品负责人批准原型时对 R1～R6 的回答，已由规格写成 FR-008、FR-011～FR-016，本计划第 6 节照做。
