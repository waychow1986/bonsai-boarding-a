# 编码计划：参展暂停、正式寄养单号、作废与转苗圃

依据：意图第 3 版（已确认）；规格 `spec.md`（已接受，下文 FR/BR/ER/SEC/AC/LF/A 编号均指规格，AC-01～AC-31 指意图）；已批准原型 `prototype/`（提交 `0c14316`）及原型批准时人的答案 R1–R12；系统现状 `.ai-delivery/system-current.md`（下称“现状”，只写本次改什么，现状中的做法沿用）；团队口径 plant-boarding-rules；项目宪章（`AGENTS.md`）；组织说明（查询参数 400、编码计划写回退方式、前端用 `Intl.DateTimeFormat` 显示日期）。

本版是第 3 版。第 3 版根据第二轮计划审查意见（推后回园日与待处置两支实际不会触发“状态退回”）修订第 4.2、7.1、8.2 节与 D-15，其余不变，处理方式见第 15 节。第 2 版根据计划审查意见（5 条）和产品负责人的决定 `DC-HT-DLV-20261229-E4F04189F92F-0001` 修订。所有意见都已采纳，每条怎么处理见第 15 节。第 2 版主要改动：状态不能退回（第 4.2 节）、作废的判断顺序（第 5.1、5.2、5.3 节）、没有暂停时结算不带暂停字段（第 4.3、5.4 节）、清理入口（第 7.2 节）、回退说明（第 10 节）。

## 1. 总体做法

- 沿用现有结构：规则写成 `src/domain/` 下的纯函数（新增 `pauses.mjs`、`numbering.mjs`），库访问与事务集中在 `src/db/repo.mjs`（改动单子的事务先 `SELECT … FOR UPDATE` 锁单子再判断），路由按 `{ method, path, auth, query, handler }` 声明，页面骨架不含数据、页面脚本只用 `textContent` 建元素。
- 数据：`orders` 加单号来源与作废三项；新增 `order_pauses`（暂停）、`order_moves`（转苗圃记录与曾用单号）、`order_serials`（苗圃 + 年份的流水）三张表；四个指向 `orders(id)` 的外键改为 `ON UPDATE CASCADE`，转苗圃换号时直接改 `orders.id`，盆栽、通知、暂停、转苗圃记录随之更新。全部改动可重复执行、只加不删（沿用 `schema.sql` 启动时执行的做法）。
- 状态与计费：`orderStatus`、`timeline`、`transferConditions`、`settle` 都多读一个参数来源 `order.pauses`（有效暂停，缺省空数组），没有暂停时结果与现在逐字相同（IMP-1～IMP-3），现有单元测试不改。
- 给号：一个函数 `allocateOrderId(client, nursery, orderedOn)`，运维登记、续寄、转苗圃、测试造数共用；在 `order_serials` 行锁下取下一个号，跳过已被占用的号，编到 9999 不再给号。
- 页面：改列表、详情、登记出园、续寄、结算明细、转待处置页；新增登记暂停、修改回园日、撤销暂停、作废、转苗圃五个页面。

## 2. 改哪些文件与顺序

每一步结束时 `npm test`、`npm run check`、`npm run build` 通过；编码会话按验收标准逐条本地提交。

### 第 1 步：领域纯函数与单元测试（AC-05～AC-10、AC-12 的日期规则、AC-14、AC-15/16 的格式）

| 文件 | 改什么 |
| --- | --- |
| `src/domain/pauses.mjs`（新） | 暂停日判断、跳过暂停数天、暂停状态、登记与修改的校验（含“状态不能退回”`statusRegression`）、出园日/续寄日是否落在暂停中（第 4.1、4.2 节） |
| `src/domain/numbering.mjs`（新） | 单号格式 `formatOrderId`、年份取法、流水上限 `MAX_SERIAL = 9999`（第 4.4 节） |
| `src/domain/status.mjs` | 代管开始日、代管第几天按暂停顺延；新增状态 `voided`；进度条写明顺延天数、作废时都不高亮（第 4.2 节） |
| `src/domain/transfer.mjs` | “代管满 30 个养护日”与最早可转日期按暂停顺延（第 4.2 节） |
| `src/domain/billing.mjs` | 暂停日不计养护日、不计费、不加价；保底按扣除后天数；明细加暂停段与暂停天数（第 4.3 节） |
| `src/domain/rules.mjs` | 出园日、续寄日加“落在暂停中”；续寄不再收单号；作废原因、转入苗圃的校验（第 4.5 节） |
| `src/domain/listing.mjs` | 状态取值加 `voided`；排序把作废单放最后、按作废日期从近到远（第 4.6 节） |
| `src/orders.mjs` | 只做拆分：把除单号外的字段校验另以 `validateOrderFields` 导出，`check`（`validateOrderInput`）先查单号再调用它，内存版行为与消息不变 |
| `tests/pauses.test.mjs`、`tests/numbering.test.mjs`（新）；`tests/status.test.mjs`、`tests/transfer.test.mjs`、`tests/billing.test.mjs`、`tests/listing.test.mjs`、`tests/rules.test.mjs`（加用例） | 见第 8.2 节；`tests/rules.test.mjs` 中续寄单号的旧用例按第 8.4 节修改 |

### 第 2 步：数据库与持久化（BR-1～BR-6、FR-032、FR-036、ER-3、ER-4）

| 文件 | 改什么 |
| --- | --- |
| `src/db/schema.sql` | 第 3 节全部改动（加列、建表、外键改 `ON UPDATE CASCADE`） |
| `src/db/repo.mjs` | 读出暂停、作废、单号来源、转苗圃记录；`allocateOrderId`；`createOrder` 改为系统给号、拒绝传入单号；新增只给测试造数用的 `createLegacyOrder`；`renewOrder` 改为系统给号；新增 `addPause`、`changePauseReturn`、`revokePause`、`voidOrder`、`moveOrder`、`resolveRetiredId`、`setSerial`（测试造数）；已有事务加“已作废”拒绝；`listOrderRows` 支持按曾用单号查找；`deleteNurseryOrders` 在一个事务里连同续寄关系一起删，并清掉该测试苗圃的流水（第 7.2 节） |
| `scripts/orders.mjs` | 不再接受 `id`；成功输出系统给出的单号；流水编满时提示（第 5.6 节） |
| `tests-integration/repo.test.mjs`、`tests-integration/orders-script.test.mjs`（改）；`tests-integration/numbering.test.mjs`、`tests-integration/migrate.test.mjs`（新） | 见第 8.2、8.4 节 |

### 第 3 步：接口（第 5 节）

| 文件 | 改什么 |
| --- | --- |
| `src/server/views.mjs` | 详情多出暂停、作废、单号来源、转苗圃记录、参展中、可转入苗圃与各项权限；列表行多出单号来源、参展中、按曾用单号找到 |
| `src/server/routes/orders.mjs` | 列表 `status=voided`、按曾用单号查找；详情对停用单号给出当前单号；出园、续寄预览加“作废”与“落在暂停中” |
| `src/server/routes/actions.mjs` | 新增暂停登记/修改/撤销、作废、转苗圃接口；记通知、出园、续寄、转待处置加“已作废”；续寄不再收单号、流水编满 |
| `src/server/routes/test-hooks.mjs` | `POST /api/test/orders` 不带 `id` 时系统给号、带 `id` 时建“上线前旧单”；新增 `PUT /api/test/serials/:nursery/:year`；`DELETE /api/test/nurseries/:code` 遇到非测试苗圃的单子时返回 409 `cleanup_blocked`（第 7.2 节） |
| `tests-integration/api.test.mjs`（改）；`tests-integration/pauses.test.mjs`、`tests-integration/void-move.test.mjs`（新）；`tests-integration/logs.test.mjs`（加用例） | 见第 8.2、8.4 节 |

### 第 4 步：页面（LF-001～LF-016）

| 文件 | 改什么 |
| --- | --- |
| `src/server/routes/pages.mjs` | 新增页面路由 `/orders/:id/pauses/new`、`/orders/:id/pauses/:seq/edit`、`/orders/:id/pauses/:seq/revoke`、`/orders/:id/void`、`/orders/:id/move` |
| `src/web/pause-new.html`、`pause-edit.html`、`pause-revoke.html`、`void.html`、`move.html`（新）与同名 `src/web/js/*.mjs`（新） | 第 6 节 |
| `src/web/js/orders.mjs` | “已作废”标签、作废行样式与进度列、旧单号、参展中、按原单号找到 |
| `src/web/js/order.mjs`、`order-parts.mjs`、`progress.mjs` | 按钮区四个按钮与原因、参展中提示、参展暂停卡片、作废说明区、转苗圃记录、系统给号/旧单号、作废时进度条不高亮、顺延天数；按停用单号打开时的说明 |
| `src/web/js/checkout.mjs`、`renew.mjs`、`settlement-view.mjs`、`settlement.mjs`、`transfer.mjs`、`messages.mjs`、`format.mjs` | 落在暂停中的提示与按钮禁用；续寄页去掉单号输入框、写给号规则、流水编满提示；结算明细的暂停列、暂停段、暂停日；转待处置页对作废单的说明；新的提示文字；日期格式沿用 `Intl.DateTimeFormat('zh-CN')` |
| `src/web/style.css` | 作废行淡化、暂停段底色、已撤销划线、标签样式 |

### 第 5 步：测试入口封装、端到端用例、文档与部署文件

| 文件 | 改什么 |
| --- | --- |
| `e2e/support.mjs` | 加 `createSystemOrder`、`setSerial`（第 7.2 节） |
| `e2e/pause.spec.mjs`、`e2e/numbering.spec.mjs`、`e2e/void.spec.mjs`、`e2e/move.spec.mjs`（新）；`e2e/renew.spec.mjs`（改） | 第 8.2、8.4 节 |
| `docs/api.md` | 按第 5 节更新接口契约 |
| `README.md` | 运维登记示例去掉 `id`、写明系统给号与编满提示；新增页面 |
| `docs/deployment.json` | 只更新服务 `description` 的文字（第 9.2 节） |
| `.ai-delivery/features/002-v1/runtime/deployment.json` | 开发者命令（本步骤已写出，第 8.1 节） |
| `package.json` | 版本 `0.4.0` → `0.5.0`，其余不变 |

## 3. 数据模型（PostgreSQL，`src/db/schema.sql`）

全部用 `ADD COLUMN IF NOT EXISTS`、`CREATE TABLE IF NOT EXISTS`、`CREATE INDEX IF NOT EXISTS` 与带条件的 `DO` 块，在现有 advisory lock 下随启动执行，可重复执行，不删任何列、表或数据。日期列为 `date`，按现有连接池设置原样读出 `YYYY-MM-DD`。

### 3.1 `orders` 加列

| 列 | 类型与约束 | 含义 | 来源 |
| --- | --- | --- | --- |
| `id_source` | `text NOT NULL DEFAULT 'legacy' CHECK (id_source IN ('legacy','system'))` | 单号来源。加列时已有的行全部得到 `legacy`（本次上线前的单子，A-6 按建立时间认定）；本次之后系统给号的单子插入时显式写 `system` | FR-031、FR-038、FR-055、A-6 |
| `voided_on` | `date NULL` | 作废日期（今天）；非空即已作废 | BR-4 |
| `voided_by_login`、`voided_by_name` | `text NULL` | 作废的主管 | BR-4 |
| `void_reason` | `text NULL CHECK (void_reason IS NULL OR char_length(void_reason) BETWEEN 1 AND 200)` | 作废原因（去掉首尾空白后保存） | FR-044、BR-4 |
| （约束）`orders_void_complete` | `CHECK ((voided_on IS NULL) = (void_reason IS NULL))` | 作废三项同有同无 | BR-4 |

`char_length` 按字符计，与第 4.5 节“200 字”的计法一致。

### 3.2 `order_pauses` 参展暂停（新）

| 列 | 类型与约束 | 含义 |
| --- | --- | --- |
| `order_id` | `text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE` | 所属寄养单 |
| `seq` | `integer NOT NULL`；主键 `(order_id, seq)` | 本单第几次登记（从 1 起，撤销的也占号，不复用） |
| `starts_on` | `date NOT NULL` | 开始日（盆栽离园当天） |
| `returns_on` | `date NOT NULL CHECK (returns_on >= starts_on AND returns_on - starts_on <= 13)` | 回园日（盆栽回园当天）；首尾共不超过 14 天 |
| `registered_on` | `date NOT NULL` | 登记日期（业务“今天”） |
| `registered_at` | `timestamptz NOT NULL` | 登记时刻（业务时钟） |
| `registered_by_login`、`registered_by_name` | `text NOT NULL` | 登记人 |
| `modified_on`、`modified_by_login`、`modified_by_name` | `date NULL`、`text NULL` | 最近一次修改回园日的日期与修改人 |
| `revoked_on`、`revoked_by_login`、`revoked_by_name` | `date NULL`、`text NULL` | 撤销日期与撤销人；`revoked_on` 非空即已撤销 |

“有效暂停”= `revoked_on IS NULL` 的行（BR-1）。“同一年最多 2 次”“不重叠”在事务内锁住单子后由第 4.1 节的函数判断，不用库约束（撤销的不计，约束写不出来）。

### 3.3 `order_moves` 转苗圃记录（新）

| 列 | 类型与约束 | 含义 |
| --- | --- | --- |
| `order_id` | `text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE` | 所属寄养单（随单号变化自动更新为当前单号） |
| `seq` | `integer NOT NULL`；主键 `(order_id, seq)` | 第几次转苗圃 |
| `moved_on` | `date NOT NULL` | 转入日期（今天） |
| `moved_at` | `timestamptz NOT NULL` | 转入时刻（业务时钟） |
| `moved_by_login`、`moved_by_name` | `text NOT NULL` | 操作人 |
| `from_nursery`、`to_nursery` | `text NOT NULL`，`CHECK (from_nursery <> to_nursery)` | 转出、转入苗圃 |
| `former_id` | `text NULL UNIQUE` | 换号前的单号（停用）；旧单不换号时为空 |
| `new_id` | `text NULL`，`CHECK ((former_id IS NULL) = (new_id IS NULL))` | 这次换出的新单号（记当时的值，之后再转也不改） |

索引：`former_id` 已有唯一索引，供“按曾用单号查找”和“停用的号不再给”使用。

### 3.4 `order_serials` 流水（新）

| 列 | 类型与约束 | 含义 |
| --- | --- | --- |
| `nursery` | `text NOT NULL` | 苗圃代码（原样，不另做处理，FR-031） |
| `year` | `integer NOT NULL CHECK (year BETWEEN 1 AND 9999)` | 下单日期所在年份（四位，单号里只取后两位） |
| `last_serial` | `integer NOT NULL CHECK (last_serial BETWEEN 0 AND 9999)` | 已用到的最大流水；主键 `(nursery, year)` |

只增不减（BR-6）：作废、停用都不改它；唯一的例外是只在测试环境开放、只能碰测试苗圃的造数入口（第 7.2 节）。

### 3.5 外键改为 `ON UPDATE CASCADE`

转苗圃换号时执行 `UPDATE orders SET id = 新号, nursery = 转入苗圃 WHERE id = 原号`。现有四个外键 `order_pots.order_id`、`pickup_notices.order_id`、`settlements.order_id`、`orders.renewed_from` 在 `DO` 块里检查：在当前模式中（按 `conrelid = '<表>'::regclass`、`contype = 'f'`、`confrelid = 'orders'::regclass` 找，不依赖约束名）其 `confupdtype` 不是 `c` 时，删掉后按原来的删除行为（前三个 `ON DELETE CASCADE`，`renewed_from` 不级联删除）加 `ON UPDATE CASCADE` 重建；已经是 `c` 时不动，所以重复启动不再重建。只有可转苗圃的单子（在养、待取、代管，未结束）会换号，这类单子没有结算、也没有被别的单 `renewed_from` 引用，实际随之更新的只有盆栽、通知、暂停与转苗圃记录；另两条外键一并改是为了约束一致，A-7（续寄关系显示当前单号）因此自然成立。

### 3.6 已有数据

- 已有寄养单：`id_source = 'legacy'`，单号不变，没有暂停、作废、转苗圃记录，状态与结算算法对它们的结果与上线前相同（IMP-9）。
- 已保存的结算 `settlements.detail` 不改；老结算没有 `pauseDays` 等新字段，页面与摘要按 0 处理（第 5.4 节）。
- `order_serials` 初始为空；上线后第一次给号时某个已用的号已被旧单占用（例如旧单号恰为 `JY27LS0001`），给号时跳过（A-5，第 4.4 节）。

## 4. 规则的实现口径

日期一律 `YYYY-MM-DD` 字符串、按现有 `dates.mjs` 的 UTC 纪元日计算；“今天”取现有业务时钟。下文 `pauses` 指一张单的有效暂停 `[{ startsOn, returnsOn }]`（已撤销的不在内）。

### 4.1 参展暂停 `src/domain/pauses.mjs`（FR-001～FR-010、FR-018、BR-1）

- `isPauseDay(date, pauses)`：存在 `startsOn ≤ date ≤ returnsOn`（首尾都算，FR-014）。
- `nthCountedDayAfter(base, n, pauses)`：从 `base` 的次日起逐日数，跳过暂停日，返回第 n 个不是暂停日的日期。暂停有限，循环必然结束。
- `countCountedDays(fromExclusive, toInclusive, pauses)`：区间 `(from, to]` 中不是暂停日的天数。
- `pauseDays(pause)` = `returnsOn − startsOn + 1`。
- `pauseState(pause, today)`：已撤销 → `revoked`（已撤销）；`today < startsOn` → `upcoming`（未开始）；`startsOn ≤ today ≤ returnsOn` → `active`（参展中）；否则 `returned`（已回园）。
- `activePause(pauses, today)`：今天落在其中的有效暂停（有效暂停互不重叠，至多一个），没有时 `null`（FR-010）。
- `blockingPause(date, pauses)`：存在 `startsOn < date < returnsOn` 的有效暂停时返回它，否则 `null`（FR-018；开始日、回园日当天可以，A-10）。
- `validatePause({ startsOn, returnsOn, checkIn, others })`（登记，FR-003 第 2、4、5 项与第 3 项）返回 `[{ field, code, args }]`，几项同时不合要求时全部列出，顺序如下（`others` 为本单其他有效暂停）：

| 顺序 | `field` | `code` | 条件 | `args` |
| --- | --- | --- | --- | --- |
| 1 | `startsOn` | `invalid_date` | 开始日不是有效日期（此时不再查依赖开始日的 3、4、5、6） | — |
| 2 | `returnsOn` | `invalid_date` | 回园日不是有效日期（此时不再查 4、5、6） | — |
| 3 | `startsOn` | `before_check_in` | 开始日早于进园日 | `{ checkIn }` |
| 4 | `returnsOn` | `before_start` | 回园日早于开始日 | — |
| 5 | `returnsOn` | `too_long` | 首尾共超过 14 天（`returnsOn − startsOn + 1 > 14`） | `{ days }` |
| 6 | `startsOn` | `overlap` | 与某次有效暂停有任一天重叠（区间按首尾都算比较；回园日早于开始日时按 `[startsOn, startsOn]` 比较）；每次重叠各一条 | `{ startsOn, returnsOn }`（已登记的那次） |
| 7 | `startsOn` | `year_limit` | `others` 中开始日与本次开始日同一年份的已有 2 次 | `{ year }` |
| 8 | `startsOn` | `status_regress` | 只在 1～6 都没有问题时才查：加上这次暂停后，单子的状态会退回（第 4.2 节 `statusRegression`） | 见第 4.2 节 |

- `validateReturnChange({ pause, newReturnsOn, others, order, today })`（修改回园日，FR-005）：依次查 `invalid_date`、`before_start`、`too_long`、`overlap`，口径同上，`field` 都是 `returnsOn`；前面几项都没有问题时再查 `status_regress`（`field` 为 `returnsOn`）。开始日不改，所以不查进园日，也不查年份次数。
- `validatePause` 的入参另加 `order`（`pickupDate`、`transferredOn`、状态）和 `today`，供第 8 项使用。
- 可否修改或撤销 `pauseEditDenied(pause, orderStatusCode, today)`（FR-007、FR-009、A-3）：按顺序返回第一个原因，都不满足时 `null`：`voided`（单子已作废）→ `closed`（单子已结束）→ `revoked`（已撤销）→ `returned`（`today ≥ returnsOn`，回园日当天及以后）。
- 可否登记 `pauseAddDenied(orderStatusCode)`：`voided` → `voided`；`pending_disposal`、`closed` → `status`；在养、待取、代管 → `null`（FR-003 第 1 项）。
- 年份次数 `pauseCountsByYear(pauses)`：`{ 年份: 有效暂停次数 }`，按开始日所在年份（FR-001、FR-003 第 3 项）。

### 4.2 状态、进度条与转待处置条件（FR-011～FR-013、BR-2、A-1、A-2）

- `custodyStart(order)` = `nthCountedDayAfter(pickupDate, 8, pauses)`；没有暂停时等于现在的 `pickupDate + 8`。
- `orderStatus(order, today)` 按顺序：
  1. `voidedOn` 非空 → `{ code: 'voided', label: '已作废', voidedOn, voidedByName }`（BR-2，优先于其他状态）；
  2. 已出园 → 已结束（不变）；
  3. 已转待处置 → 待处置（不变）；
  4. `today ≥ custodyStart` → 代管，`custodyDay = countCountedDays(custodyStart − 1, today, pauses)`（今天是暂停日时 n 不增加，A-2）；
  5. `today ≥ pickupDate` → 待取，`overdueDays` 仍为 `today − pickupDate`（日历天，现有显示“已过约定取回日 n 天”的含义不变；规格只要求代管计数不含暂停，见第 12 节 D-9）；
  6. 其余在养（不变）。约定取回日不因暂停改变（FR-011）。
- AC-06 核对：约定取回日 6 月 1 日、暂停 6 月 3–5 日，6 月 2、6、7、8、9、10、11 日为第 1～7 个，`custodyStart` = 6 月 12 日，当天 `custodyDay = 1`；没有暂停时 6 月 9 日。
- `timeline(order, today)`：代管一项的 `since` 用 `custodyStart`，另带 `postponedDays = custodyStart − (pickupDate + 8)`（大于 0 时页面写“因参展暂停顺延 n 天”，原型第 1 轮说明）；`passed` 的判断用同一个 `custodyStart`。作废的单子五项一律 `{ state: 'inactive', since: null }`（LF-010“都不高亮”）。其余不变。
- `transferConditions(order, notices, today)`：`earliestOn = nthCountedDayAfter(pickupDate, 38, pauses)`（第 31 个不含暂停的代管养护日，现状第 20 条的 38 沿用），`today ≥ earliestOn` 为满足；`custodyDay` 取状态中的值。通知两条不变（FR-013、FR-021）。AC-07 核对：暂停 6 月 3–5 日时 `earliestOn` = 7 月 12 日；没有暂停 7 月 9 日。
- 状态每次都按当时的有效暂停重新计算（A-1 的前半句照做）。已转待处置、已结束、已作废的单子由库里记下的日期决定。
- **状态不能退回**（产品负责人的决定 `DC-HT-DLV-20261229-E4F04189F92F-0001`，按手册 D2-1，取代规格 A-1 中“同一天看到的状态可以从代管变回待取”的写法）：补登过去日期的暂停时，如果会让已进入代管或待处置的单子退回待取或代管，就不受理并说明原因。登记暂停和修改回园日都经同一个判断（实际会触发的情形见本节后面“实际会触发的只有一种情形”）。规则写成纯函数 `statusRegression({ order, before, after, today })`：`before` 是现在的有效暂停，`after` 是办成之后的有效暂停；不会退回时返回 `null`。
  | 现在的状态（按 `before` 算） | 判定为退回的条件（按 `after` 算） | 返回 |
  | --- | --- | --- |
  | 代管 `custody` | `custodyStart(after) > today`，也就是今天会变成待取 | `{ code: 'status_regress', args: { from: 'custody', to: 'awaiting_pickup', custodyStart } }`；消息：“按这次暂停，代管开始日将顺延到 {custodyStart}，晚于今天，单子会从“代管”退回“待取”。状态不能退回，不受理。” |
  | 待处置 `pending_disposal` | `before` 下最早可转日期不晚于 `transferredOn`，而 `after` 下最早可转日期（`nthCountedDayAfter(pickupDate, 38, after)`）晚于 `transferredOn`，也就是按更正后的记录，转入待处置那天还没有代管满 30 个养护日 | `{ code: 'status_regress', args: { from: 'pending_disposal', to: 'custody', earliestOn, transferredOn } }`；消息：“按这次暂停，代管满 30 个养护日的最早日期将顺延到 {earliestOn}，晚于转待处置的日期 {transferredOn}，单子会从“待处置”退回“代管”。状态不能退回，不受理。” |
  | 其他状态（在养、待取） | 不会退回：暂停不改变约定取回日，所以待取不会退回在养 | `null` |
- 哪些操作要查：登记暂停（第 4.1 节第 8 项）和修改回园日（`validateReturnChange`）都调用 `statusRegression`。提前回园日、撤销暂停都只会让暂停的日子变少，代管开始日和最早可转日期只会提前，状态不可能退回，所以撤销不查。单元测试会证明这一点：撤销后 `statusRegression` 恒为 `null`。
- **实际会触发的只有一种情形：给代管中的单子补登过去日期的暂停。** 下面两支按本计划自己的规则不会出现，函数仍照写、照查（作为防线，规则写在一处），由单元测试直接构造 `before`/`after` 输入证明它们的判断；集成测试和端到端用例不去造这两种情形，编码时不得为了造出它们绕开回园日锁定（`pause_locked`）、放开待处置单登记暂停，或直接改库：
  - 推后回园日：只有今天 T 早于原回园日 R 时才能修改（第 4.1 节 `pauseEditDenied`，否则 409 `pause_locked`），推后新加的日子都在 (R, R′] 内，都晚于 T。单子是代管时，`custodyStart` ≤ T；`nthCountedDayAfter` 的结果只取决于不晚于结果日期的那些天是不是暂停日，所以 `custodyStart` 不变，不会退回待取。
  - 待处置：转入那天的最早可转日期不晚于 `transferredOn` ≤ T；待处置的单子不能新登记暂停（`pauseAddDenied` 返回 `status`），能改的只有已登记、今天早于回园日的暂停，推后新加的日子都晚于 T，同理最早可转日期不变。所以待处置一支也不会触发。
  - 因此代管中的单子推后回园日照常受理（状态仍为代管，代管第 n 个养护日不变）。
- 状态不退回时，代管天数和最早可转日期照样按更正后的记录重新算。例如单子仍是代管，但“代管第 n 个养护日”的 n 变小，这不算退回，受理（FR-012、FR-013）。
- 举例（约定取回日 6 月 1 日，登记 6 月 3 日至 6 月 5 日的暂停，加上这次暂停后代管开始日为 6 月 12 日）：6 月 8 日及以前登记，单子还是待取，受理；6 月 9、10、11 日登记，单子已经是代管，暂停后代管开始日 6 月 12 日晚于今天，不受理；6 月 12 日及以后登记，代管开始日不晚于今天，仍是代管，受理。所以 AC-06、AC-07、AC-10 的测试都在 6 月 8 日及以前登记暂停（第 7.5 节）。

### 4.3 计费 `settle(order, checkOut, kind)`（FR-014～FR-017、FR-019、A-9）

- 逐日遍历 `(checkIn, checkOut]`：暂停日 → 类型 `pause`；否则 `transferredOn` 当天及以后 → `disposal_surcharge`；否则 `date ≥ custodyStart(order)` → `custody_surcharge`；否则 `normal`。
- `careDays` = 不是暂停日的天数（养护日）；`pauseDays` = 暂停日天数（只数落在 `(checkIn, checkOut]` 内的，A-9）；`minimumFillDays = max(0, 3 − careDays)`（FR-015）。暂停日金额 0，不进 `potsSum`，不计 `surchargeDays`。
- 输出在现有 `Settlement` 上只加不改，而且**只在 `(checkIn, checkOut]` 内有暂停日（`pauseDays > 0`）时才带新字段**：顶层 `pauseDays`；每盆 `pause: { days }`；`ranges` 中连续的暂停日合成一段 `type: 'pause'`；`daily` 中暂停日为 `type: 'pause'`，每盆金额为 0，按本单精度格式化（如 `"0.00"`）。没有暂停日时不带 `pauseDays`、`pots[].pause`，也不会出现 `pause` 类型，输出与现在逐字相同，和已保存的老结算一样；页面与摘要把缺少的字段当作 0。
- AC-08、AC-09、AC-10 核对：养护日 4 个、合计 50.7；养护日 2 个补 1 个、38.025 记 38.0；养护日 40 个（加价 6 月 12、13 日）、132.3。金额沿用 BigInt 定点，只在合计取整一次（FR-017）。

### 4.4 给号（FR-031～FR-036、BR-6、A-5、A-11）

- `src/domain/numbering.mjs`：`orderYear(date)` = 日期前 4 位的整数；`formatOrderId(nursery, year, serial)` = `JY` + `String(year % 100).padStart(2, '0')` + `nursery`（原样，FR-031）+ `String(serial).padStart(4, '0')`；`MAX_SERIAL = 9999`。
- `repo.allocateOrderId(client, nursery, date)`（必须在调用方的事务内）：
  1. `INSERT INTO order_serials (nursery, year, last_serial) VALUES ($1, $2, 0) ON CONFLICT DO NOTHING`，再 `SELECT last_serial … FOR UPDATE` 锁住这一行（同一苗圃同一年的并发给号依次进行，事务回滚时流水也回滚，不留空号也无妨）；
  2. 从 `last_serial + 1` 起逐个试：号已存在于 `orders.id` 或 `order_moves.former_id` 时跳过（A-5，停用的号不再给，FR-032）；超过 9999 仍没有可用的号 → 返回 `{ error: 'serial_exhausted', serial: { nursery, year, lastId: formatOrderId(nursery, year, 9999) } }`，不改任何数据；
  3. 找到后 `UPDATE order_serials SET last_serial = 该流水`，返回单号。
- 年份：运维登记与测试造数取下单日期，续寄取续寄日（新单下单日期），转苗圃取这张单的下单日期（A-11、FR-054）。
- 作废、转苗圃停用都不回退 `last_serial`（AC-25、AC-28）。

### 4.5 输入校验 `src/domain/rules.mjs`（FR-018、FR-034、FR-035、FR-044、FR-052）

- 出园日 `checkOutDateErrors(date, checkIn, today, pauses)`：现有三项之后加 `in_pause`（`blockingPause` 不为空），几项同时不合要求时全部返回；`validateCheckOut` 的 `in_pause` 消息：“盆栽还在参展暂停中（{开始日} 外出，{回园日} 回园），{开始日+1} 至 {回园日−1} 不能作为出园日。请在 {回园日} 回园当天或以后登记出园。”，字段另带 `args: { startsOn, returnsOn }`。
- 续寄 `validateRenewal({ renewOn, checkIn, today, pauses, newOrderIdGiven, newPickupDate })`：续寄日同出园日（消息把“出园日”换成“续寄日”“办理续寄”）；请求体带了 `newOrderId`（键存在，不论取值）→ `{ field: 'newOrderId', code: 'not_allowed', message: '新寄养单号由系统给出，不能填写。' }`（FR-035）；新约定取回日两项不变；原来的 `required`、`exists` 两项去掉。
- 作废原因 `validateVoidReason(reason)`：不是字符串或去掉首尾空白后为空 → `required`“请填写作废原因。”；去掉首尾空白后超过 200 个字符（按 Unicode 字符计，`[...s].length`）→ `too_long`“作废原因最多 200 字，现在 {n} 字。”（FR-044、AC-22 细化）。保存去掉首尾空白后的文字。
- 转入苗圃 `validateMoveTarget(toNursery, current, nurseries)`：缺少或不是非空字符串 → `required`“请选择转入苗圃。”；等于当前苗圃 → `same_nursery`“转入苗圃不能是当前苗圃。”；不在现有苗圃代码中 → `not_allowed`“只能选择系统中已有的苗圃。”（FR-052、A-8、AC-108）。

### 4.6 列表 `src/domain/listing.mjs`（FR-047、FR-061、FR-062）

- `LIST_STATUSES` 加 `voided`；不在取值中的 `status` 照现有做法 400 `not_allowed`（AC-114）。
- 排序：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；作废之间按 `voidedOn` 从近到远，再按单号升序（R10、AC-110）。其他不变。
- `counts` 多一项 `voided`；`all` 含作废单（AC-21 细化）。

## 5. 接口契约

契约说明写在 `docs/api.md`（沿用现有位置），以下为本次的增改。共同约定（JSON、`application/json`、64 KB、错误体 `{ error: { code, message, … } }`、未登录 401、查询参数未知/重复/空值 400 `invalid_query`）全部沿用现状。新接口都没有查询参数（`query: []`），带任何查询参数即 400 `invalid_query`，与同一服务现有写接口一致。字段级错误沿用 `fields: [{ name, code, message }]`，本次新增的字段错误另带 `args`（页面用它按 `Intl.DateTimeFormat('zh-CN')` 组织文字；`message` 中的日期为 `YYYY-MM-DD`）。

### 5.1 新增与修改的错误码

| 状态 | `code` | 场合 |
| --- | --- | --- |
| 409 | `order_voided` | 单子已作废：记通知、出园与续寄（含两个预览）、转待处置、登记/修改/撤销暂停、作废、转苗圃一律如此；消息“这张单子已作废，不能再办理任何业务。”（FR-046、AC-26） |
| 409 | `number_retired` | 对已停用的单号办理写操作；错误体带 `currentId`；消息“单号 {原号} 已于 {日期} 转苗圃改为 {当前单号}，请按新单号办理。”（ER-4） |
| 409 | `pause_not_allowed` | 待处置、已结束的单子登记暂停；带 `status`（状态代码）；消息“单子当前为“{状态}”，不能申请参展暂停（只有在养、待取、代管的单子可以申请）。”（AC-04） |
| 404 | `pause_not_found` | 本单没有这一序号的暂停 |
| 409 | `pause_revoked` | 修改或撤销已撤销的暂停 |
| 409 | `pause_locked` | 今天不早于回园日时修改或撤销；消息“回园日当天及以后不能再修改或撤销。”（FR-007） |
| 409 | `void_not_allowed` | 已续成新单或已结束的单子作废。先判断是否已续成新单，再判断是否已结束：续寄会在同一个事务里给原单写入出园日（现状第 25 条），已续成新单的原单一定也是已结束，所以必须先判断续成新单。带 `reason`：`renewed`（另带 `renewedTo`；消息“这张单已续成新单 {新单号}，不能作废。”）或 `closed`（消息“已出园结算的单子不能作废。”）。两条消息与已批准原型 `zg-order-JY27HQ0003.html`、`zg-order-JY27LS0001.html` 一致（AC-23、LF-006） |
| 403 | `forbidden` | 前台作废；消息“只有主管可以作废单子。”（AC-24）。转待处置的 403 不变 |
| 409 | `move_not_allowed` | 待处置、已结束的单子转苗圃；带 `status`；消息“单子当前为“{状态}”，不能转苗圃（只有在养、待取、代管的单子可以转）。”（AC-31） |
| 409 | `serial_exhausted` | 续寄、转苗圃给号时该苗圃该年流水已编到 9999；带 `serial: { nursery, year, lastId }`；消息“苗圃 {苗圃} {年份} 年的流水已编到 {lastId}，不能再给新单号，{续寄/转苗圃}没有办理。请联系运维处理。”（FR-036、ER-3） |
| 422 | `validation_failed` | 字段错误，新增字段代码见第 4.1、4.5 节；状态会退回时字段代码为 `status_regress`，带 `args`（第 4.2 节） |

已结束单子的 409 `order_closed` 照旧。同一请求有多个拒绝理由时按各接口写的判断顺序返回第一个。

### 5.2 读接口的增改

#### `GET /api/v1/orders` 列表

- `status` 允许的取值加 `voided`；其余参数、缺省、400 的做法不变（组织约定：不合要求时 400 并指明参数名、不回显原值）。
- `id`：与当前单号或任一曾用单号（`order_moves.former_id`）完全相同即匹配（FR-061）。
- `counts` 多 `voided`；`items` 的 `OrderRow` 多出：
  - `idSource`：`"system"` | `"legacy"`；
  - `activePause`：`{ startsOn, returnsOn }` | `null`（只在未结束、未作废的单子上，A-4）；
  - `foundBy`：按曾用单号找到时 `{ formerId, movedOn, currentId }`，否则 `null`；
  - `status`：作废时 `{ code: 'voided', label: '已作废', voidedOn, voidedByName }`；代管、`custodyDay`、`transferable` 按第 4.2 节。

#### `GET /api/v1/orders/{id}` 详情

- 单号不存在但是曾用单号：404 `not_found`，错误体另带 `currentId`（页面据此显示“该单号已于 {日期} 转苗圃改为 {当前单号}”并给出链接）；都不是时照旧 404。
- `order` 多出：
  - `idSource`；
  - `formerIds`：`[{ id, movedOn }]`，按转苗圃先后；
  - `moves`：`[{ seq, on, byName, fromNursery, toNursery, formerId, newId }]`，按先后（FR-056、FR-057）；
  - `pauses`：`[{ seq, startsOn, returnsOn, days, state, registeredOn, registeredByName, modifiedOn, modifiedByName, revokedOn, revokedByName, editDeniedReason }]`，按开始日、序号排序，含已撤销（FR-001、R2）；`editDeniedReason` 取第 4.1 节 `pauseEditDenied`，为 `null` 时可修改、可撤销；
  - `pauseCounts`：`{ "2027": 1, … }`（有效暂停按开始年份计）；
  - `activePause`：同列表；
  - `voidInfo`：`{ on, byName, reason }` | `null`；
  - `moveTargets`：可选的转入苗圃（现有寄养单中出现过的苗圃代码，去掉当前苗圃，升序）；
  - `timeline` 各项可带 `postponedDays`，作废时为 `inactive`（第 4.2 节）。
- `permissions` 改为：

| 字段 | 取值 |
| --- | --- |
| `canCheckout`、`canRenew`、`canNote` | 未结束且未作废 |
| `canTransfer`、`transferDeniedReason` | 不变（作废时状态不是代管，原因为 `status`） |
| `canPause`、`pauseDeniedReason` | 第 4.1 节 `pauseAddDenied`：`null` / `status` / `voided` |
| `canVoid`、`voidDeniedReason` | 按顺序：`voided`（已作废）→ `renewed`（已续成新单，另带 `voidRenewedTo` 新单号）→ `closed`（已结束）→ `role`（不是主管）→ 都不是时可作废（FR-041、FR-042）。作废页、详情按钮区与 `POST …/void`（第 5.3 节）用同一个顺序，由同一个函数 `voidDenied(order, role)`（`src/domain/rules.mjs`）给出 |
| `canMove`、`moveDeniedReason` | `voided` → `status`（待处置、已结束）→ `no_target`（没有其他苗圃可选）→ 可转 |
| `actionsDeniedReason` | 作废时 `voided`，已结束时 `closed`，否则 `null`（页面在按钮区下方写原因，LF-006） |

#### `GET /api/v1/orders/{id}/checkout-preview`、`/renewal-preview`

- 判断顺序：404（曾用单号同样带 `currentId`）→ 409 `order_voided` → 409 `order_closed` → 查询参数。
- 日期参数多一个原因 `in_pause`：400 `invalid_query`，`params: [{ name, reason: 'in_pause' }]`，`context: { checkIn, today, pause: { startsOn, returnsOn } }`（ER-2、FR-018）；消息同第 4.5 节。
- 续寄预览的 `newOrderDefaults` 多一项 `numberRule: { nursery, year }`（页面据此写给号规则，确认前不显示具体单号，R8）。

#### `GET /api/v1/orders/{id}/settlement`

不变；`Settlement` 的新增字段见第 5.4 节。

### 5.3 写接口的增改

都要求登录（`auth: 'api'`）、`Content-Type: application/json`；操作人取当前账号（P-6）；“今天”取业务时钟；事务内先锁单子再判断（ER-4）。

| 方法与路径 | 请求体 | 判断顺序 | 成功 |
| --- | --- | --- | --- |
| `POST /api/v1/orders/{id}/notices`（改） | 不变 | 404 → 409 `number_retired` → 409 `order_voided` → 原有 | 不变 |
| `POST /api/v1/orders/{id}/checkout`（改） | 不变 | 404 → `number_retired` → `order_voided` → `order_closed` → 422（`checkOut` 多 `in_pause`） | 不变（结算含第 5.4 节新字段） |
| `POST /api/v1/orders/{id}/renewal`（改） | `{ renewOn, newPickupDate }`；带 `newOrderId` 即 422 `not_allowed` | 404 → `number_retired` → `order_voided` → `order_closed` → 422（全部列出）→ 给号 409 `serial_exhausted`（整个事务回滚，原单不结算不结束，ER-3） | 201 `{ settlement, newOrder: { id } }`，新单 `id_source = 'system'`，苗圃沿用原单，下单日期与进园日取续寄日 |
| `POST /api/v1/orders/{id}/transfer`（改） | 忽略 | 415 → 404 → 403 → `number_retired` → `order_voided` → 原有 | 不变 |
| `POST /api/v1/orders/{id}/pauses`（新） | `{ startsOn, returnsOn }` | 404 → `number_retired` → `order_voided` → `pause_not_allowed` → 422 `validation_failed`（第 4.1 节表，全部列出，含 `status_regress`） | 201 `{ pause: Pause }` |
| `PATCH /api/v1/orders/{id}/pauses/{seq}`（新） | `{ returnsOn }`（其他字段忽略，开始日不能改） | 404 → `number_retired` → 404 `pause_not_found`（`seq` 不是正整数也如此）→ `order_voided` → `order_closed` → `pause_revoked` → `pause_locked` → 422（含 `status_regress`） | 200 `{ pause: Pause }`，记修改人与修改日期 |
| `POST /api/v1/orders/{id}/pauses/{seq}/revoke`（新） | 忽略 | 同上（没有 422） | 200 `{ pause: Pause }`（`state: 'revoked'`） |
| `POST /api/v1/orders/{id}/void`（新） | `{ reason }` | 415 → 404 → `number_retired` → 409 `order_voided` → 409 `void_not_allowed`（先 `renewed` 后 `closed`）→ 403 `forbidden` → 422（`reason`：`required`、`too_long`）；顺序与详情的 `voidDeniedReason` 相同（第 5.2 节） | 200 `{ order: { id, status, voidInfo } }` |
| `POST /api/v1/orders/{id}/move`（新） | `{ toNursery }` | 404 → `number_retired` → `order_voided` → `move_not_allowed` → 422（`toNursery`：`required`、`same_nursery`、`not_allowed`）→ 给号 409 `serial_exhausted` | 200 `{ order: { id, nursery, formerId } }`；正式单号换号（`formerId` 为原号），旧单不换号（`formerId: null`） |

- `Pause` = 详情 `pauses` 中的一项。
- `PUT`、`DELETE` `/api/v1/orders/{id}/pauses/{seq}` 与 `/api/v1/orders/{id}/void`、`/move` 的其他方法：按现有路由匹配规则 405。
- 作废、转苗圃、暂停的权限与状态都在服务端判断（SEC-1）；作废原因不写进任何日志（SEC-2，第 9.3 节）。

### 5.4 `Settlement` 新增字段（FR-019）

在现状的 `Settlement` 上只加不改。下面的字段**只在 `(checkIn, checkOut]` 内有暂停日时才出现**；没有暂停日时完全不带，输出与现在逐字相同：

| 字段 | 出现条件 | 含义 |
| --- | --- | --- |
| `pauseDays` | `pauseDays > 0` 时才带 | `(checkIn, checkOut]` 中的暂停日数，正整数 |
| `pots[].pause` | 同上 | `{ days }`，与 `pauseDays` 相同 |
| `ranges[].type` 的取值 `pause` | 同上 | 连续的暂停日合成一段 |
| `daily[].type` 的取值 `pause` | 同上 | `amounts` 各盆为 0 |

- 读的一方（页面 `settlement-view.mjs`、`settlementSummary`、端到端用例）一律把缺少的 `pauseDays`、`pots[].pause` 当作 0。已保存的老结算也没有这些字段，按同样的方式处理。
- `settlementSummary` 同样只在 `pauseDays > 0` 时多一项 `pauseDays`（从 `detail->>'pauseDays'` 取）。没有暂停的单子，摘要与现在逐字相同，所以 `tests-integration/api.test.mjs` 第 43、44、47 行的整体相等断言不用改。
- `docs/api.md` 把这几项写成“可选，只在有暂停日时出现”。

### 5.5 页面路由（GET，HTML 骨架，未登录跳登录页，同现有）

新增：`/orders/{id}/pauses/new`（登记参展暂停）、`/orders/{id}/pauses/{seq}/edit`（修改回园日）、`/orders/{id}/pauses/{seq}/revoke`（撤销确认）、`/orders/{id}/void`（作废）、`/orders/{id}/move`（转苗圃）。

### 5.6 运维脚本 `node scripts/orders.mjs create < order.json`（FR-033、FR-034、FR-036、AC-18、AC-112、AC-111）

- 输入：`{ nursery, orderedOn, checkIn, pickupDate, pots: [{ diameterCm, dailyPrice }] }`；其余校验与消息照现状第 32 条（`validateOrderFields` 与日历日、十进制检查）。
- 输入对象中有 `id` 键（不论取值）：不登记，标准错误输出“单号由系统给出，不能传入单号（请去掉 id）。”，退出码 1。
- 流水编满：不登记，标准错误输出“苗圃 {苗圃} {年份} 年的流水已编到 {lastId}，不能再给号。请联系运维处理。”，退出码 1。失败消息与现有其他登记错误一样只输出消息本身，不加前缀（原型 `ops-create.html` 写明命令与输出为示意）。
- 成功：标准输出 `已登记 {系统给出的单号}`（沿用现有格式），退出码 0。标准输入不是 JSON 对象时退出码 2（不变）。

## 6. 页面

以已批准原型为准（LF-001～LF-016）。日期显示一律经 `src/web/js/format.mjs` 的 `Intl.DateTimeFormat('zh-CN')`；文字只用 `textContent`。本节只写结构与行为，样式照原型。

| 页面 | 内容与行为 |
| --- | --- |
| 列表 `/orders` | 标签依次“全部、在养、待取、代管、待处置、已结束、已作废”带数量（LF-001）；作废行加淡化样式，状态列“已作废”，进度列“{M 月 D 日} 作废”（LF-002）；单号下方按需显示“旧单号”（`idSource = legacy`）、“续自 {原单号}”、“参展中 · {M 月 D 日}回园”（LF-003、LF-004）、“按原单号找到：{曾用单号} 已于 {M 月 D 日} 转苗圃改为 {当前单号}”（LF-005）；`status=voided` 时只列作废单 |
| 详情 `/orders/{id}` | 页头：单号、状态；转过苗圃时页头下方“原单号 {原号}，{日期} 转苗圃后改为 {新号}”（每次一行）；参展中提示条（LF-004）；作废说明区（作废日期、操作的主管、原因、“作废不可恢复”，LF-010）；按钮区依次“登记出园”“办理续寄”“转苗圃”“作废”，不能用的为禁用按钮，下方逐条写原因（LF-006）；寄养信息中单号旁“系统给号”或“旧单号”，转过苗圃的有“转苗圃”一项列出曾用单号（标“已停用”）与每次记录（LF-009）；“参展暂停”卡片（标题旁“{今年} 年已登记 n / 2 次”，记录表格列：开始日、回园日、共几天（首尾都算）、登记人、状态、操作；已撤销行灰色划线并写撤销人与撤销日期；每行“修改回园日”“撤销”链接，不能用时为禁用并写原因；卡片下方“登记参展暂停”及受理规则说明，LF-007、LF-008）；进度条代管一项写“因参展暂停顺延 n 天”，作废时五项都不高亮；取回通知表单在作废时不显示并写原因。按停用单号打开时显示“该单号已于 {日期} 转苗圃改为 {当前单号}”与链接 |
| 登记参展暂停 `/orders/{id}/pauses/new` | 日期框“开始日期”“回园日期”，随填随算“首尾都算，共 n 天”；登记人（当前账号）、按开始日年份的“{年} 年已登记 n / 2 次”、已登记的有效暂停、规则说明（LF-011）；“登记”后回详情并显示成功提示；不受理时页面上方错误框逐条列出全部原因，对应日期框标错误样式，已填日期保留（ER-1）。`status_regress` 也作为错误框中的一条，文字取第 4.2 节的消息，日期按 `Intl.DateTimeFormat('zh-CN')` 显示；原型错误框的样式不变，只多一种原因文字。单子不能登记时只显示原因 |
| 修改回园日 `/orders/{id}/pauses/{seq}/edit` | 显示开始日（只读）、原回园日；日期框“新的回园日期”，随填随算天数；没有原因输入框（AC-104）；“保存”后回详情；不受理时列出原因（含 `status_regress`）；不能修改时只显示原因 |
| 撤销确认 `/orders/{id}/pauses/{seq}/revoke` | 说明这次暂停的起止、撤销后不计次数、不再扣养护日；没有原因输入框；“确认撤销”“取消”（取消回详情，暂停不变，AC-104） |
| 作废 `/orders/{id}/void`（主管） | 不能作废时，原因按第 5.2 节 `voidDeniedReason` 的顺序取第一条。已续成新单的原单写“这张单已续成新单 {新单号}，不能作废。”，已结束的写“已出园结算的单子不能作废。”，与详情按钮区下方的写法相同。可以作废时：醒目警示“作废后不可恢复。”及“不产生结算、不能再办理任何业务、单号不再使用”；操作的主管（当前账号）与作废日期（今天）；多行输入框“作废原因”（显示已输入字数 / 200）；“确认作废”“取消”（LF-014）；不受理时错误框写原因；前台或不能作废的单子只显示原因、没有确认按钮 |
| 转苗圃 `/orders/{id}/move` | 当前苗圃与当前单号；下拉框“转入苗圃”（首项“请选择”，选项为 `moveTargets`，没有文本输入框，AC-108）；正式单号写换号规则“年份仍取这张单的下单日期（{年} 年），接着转入苗圃该年的流水编，形如 JY{yy}{苗圃}○○○○；原单号停用”，旧单号写“旧单号转苗圃后单号不变”；“转过去仍是同一张单”说明；操作人与日期；没有原因输入框；“确认转苗圃”“取消”（LF-015）；成功后转到新单号的详情并显示“已转到苗圃 {苗圃}，单号改为 {新号}”或“已转到苗圃 {苗圃}，单号不变”（R8）；流水编满时错误框写原因，单子不变 |
| 登记出园 `/orders/{id}/checkout` | 出园日落在暂停中（预览返回 `in_pause`）：上方错误框“不能按这个出园日登记出园。盆栽不在园，不能出园。”，出园日框错误样式，下方写外出与回园日期、不能选的日期与可以办理的日子，“确认出园并结算”禁用（LF-016、ER-2）；作废单只显示原因 |
| 续寄 `/orders/{id}/renew` | 去掉“新寄养单号”输入框，“新寄养单”区写“确认续寄后由系统自动给号”及格式说明（取 `numberRule`，LF-013、AC-17）；续寄日落在暂停中同出园页；确认后 409 `serial_exhausted` 时上方错误框写原因；成功后照旧转到新单详情（页头显示系统给出的单号） |
| 结算明细（出园预览、结算页、续寄预览共用 `settlement-view.mjs`） | 逐盆明细多一列“参展暂停（不计费）”；分段表标题“养护日、加价日与参展暂停”，暂停段“参展暂停 · 不计费”并有区别底色；每日明细暂停日标“参展暂停 · 不计费”、金额 0.00；合计说明“{进园日} 进园当天不计，{出园日} 出园当天计，共 n 天；其中参展暂停 m 天不计，养护日 k 个。”（没有暂停时说明照旧）（LF-012、FR-019） |
| 转待处置 `/orders/{id}/transfer` | 作废单显示“单子已作废，不能转待处置。”；其余不变（最早可转日期来自接口，已含顺延） |

## 7. 可测性约定

现状“可测性约定”“只供测试的入口与开关”中的做法全部沿用（契约位置 `docs/api.md`、测试时钟 `X-Test-Now`、开关 `AIDH_SECRET_TEST_HOOK_TOKEN`、测试苗圃 `^T[0-9A-Z]{3,15}$`、测试账号 `test-` / `test-e2e-` 前缀、清理入口），下面只写本次增改。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 单子状态 | 详情 `order.status.code`、列表 `items[].status.code`；页面状态标签 | 原五种 + `voided`（“已作废”） |
| 代管开始与天数 | 详情 `order.timeline`（代管项 `since`、`postponedDays`）、`status.custodyDay`；转待处置条件 `transfer.items[custody_days].earliestOn` | 日期 / 整数 |
| 参展暂停 | 详情 `order.pauses[]`（`state`：`upcoming`、`active`、`returned`、`revoked`；`editDeniedReason`：`null`、`voided`、`closed`、`revoked`、`returned`）、`pauseCounts`、`activePause`；列表 `items[].activePause`；页面“参展暂停”卡片、“参展中 · …回园”标签 | 见第 5.2 节 |
| 结算中的暂停 | 预览与结算 `Settlement.pauseDays`、`pots[].pause`、`ranges[type=pause]`、`daily[type=pause]`；页面三张明细表 | 见第 5.4 节 |
| 单号来源 | 详情、列表 `idSource`；页面“系统给号”“旧单号” | `system`、`legacy` |
| 作废 | 详情 `order.voidInfo`、`permissions.canVoid` / `voidDeniedReason`；列表 `counts.voided` | 见第 5.2 节 |
| 转苗圃 | 详情 `order.moves`、`formerIds`、`moveTargets`、`permissions.canMove` / `moveDeniedReason`；列表 `items[].foundBy` | 见第 5.2 节 |
| 给号失败 | 续寄、转苗圃 409 `serial_exhausted` 的 `serial` | `{ nursery, year, lastId }` |
| 各项拒绝 | 写接口的错误码（第 5.1 节）、各页 `role="alert"` 错误框 | — |
| 状态不能退回 | 登记暂停、修改回园日的 422 `fields[].code = 'status_regress'` 与 `args`；页面错误框 `#pause-error` 中的那一条 | 经公开入口能观察到的只有 `args.from = custody`、`args.to = awaiting_pickup`（给代管单补登过去日期的暂停）；`pending_disposal` → `custody` 是函数中的防线，按第 4.2 节不会出现，核验不必造它 |
| 不能作废的原因 | 详情 `permissions.voidDeniedReason`（`voided`、`renewed`、`closed`、`role`）与 `voidRenewedTo`；作废接口 409 `void_not_allowed` 的 `reason`、`renewedTo` | 见第 5.2 节 |

### 7.2 只在测试环境开放的造数入口（增改）

开关、令牌与 404 行为不变（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`，不新增开关）；仍只能碰 `T` 开头的测试苗圃，守护它的现有测试（`tests-integration/auth.test.mjs` 中造数入口的拒绝用例）不改。

| 入口 | 改什么 | 为什么要（无法经公开接口得到的状态） |
| --- | --- | --- |
| `POST /api/test/orders` | 不带 `id` 时与运维脚本走同一个 `repo.createOrder`，系统给号（`id_source = 'system'`），成功 201 `{ order: { id } }`，流水编满 409 `serial_exhausted`；带 `id` 时走 `repo.createLegacyOrder`，按现有规则建 `id_source = 'legacy'` 的单（模拟“本次上线前已有的单子”）。`nursery` 仍须是测试苗圃 | 网页没有新建页面（新单只由运维脚本与续寄产生，运维脚本核验跑不了）；上线后无法再产生“上线前的旧单” |
| `PUT /api/test/serials/:nursery/:year`（新） | 请求 `{ last }`，`last` 为 0～9999 的整数、`year` 为 1～9999 的整数、`nursery` 须是测试苗圃，否则 422；把该测试苗圃该年的 `order_serials.last_serial` 设为 `last`（没有时新建），200 `{ nursery, year, last }` | 流水编到 9999（AC-111）、“流水已编到 0012 / 0009”（AC-27、AC-109）这类要建上千张单才能到的状态 |
| `DELETE /api/test/nurseries/:code` | 改为在一个事务里删，见下面的清理顺序 | 自清 |

清理顺序（`repo.deleteNurseryOrders`，一个事务）。续寄关系 `orders.renewed_from` 的外键不级联删除，这一点不改（第 3.5 节）。转苗圃以后，原单和它续成的新单可能不在同一个苗圃，所以要按续寄关系一起删：

1. 用 `WITH RECURSIVE` 从“苗圃为 `:code` 的单子”出发，沿着 `renewed_from` 往下找出续自它们的单子，一层一层找下去，得到要删的单子集合。往上（本苗圃单子续自的原单）不用管：删掉引用方不会违反外键。
2. 集合中如果有不是测试苗圃（不匹配 `^T[0-9A-Z]{3,15}$`）的单子，就整个事务不删，返回 409 `cleanup_blocked`，带 `{ blockedCount }`，不列单号。这样清理入口只碰测试苗圃，数据保护不放宽。正常情况下不会出现这种单子，因为端到端用例和核验只转到自己建的测试苗圃（第 7.5、7.6 节）。
3. 先删集合中续寄关系最深的单子，再一层层往上删。用一条 `DELETE … WHERE id = ANY($1)` 也可以：同一条语句里，`NO ACTION` 外键在语句结束时才检查。盆栽、通知、结算、暂停、转苗圃记录随单子级联删除。
4. 删掉 `order_serials` 中 `nursery = :code` 的行。
5. 成功时仍返回 200 `{ deleted: n }`，`n` 含沿续寄关系一并删掉的、在其他测试苗圃中的单子。

集成测试 `tests-integration/void-move.test.mjs` 覆盖三种情形：先清原苗圃、先清转入苗圃都成功；续成的新单被转进非测试苗圃时返回 409，什么都不删。

不新增其他测试端点；暂停、作废、转苗圃、续寄都经公开接口造数，过去和将来的日期用 `X-Test-Now`。

### 7.3 关键控件的无障碍角色与可见名称

| 页面 | 控件 |
| --- | --- |
| 列表 | 标签 `tab` “已作废 n”（在“状态筛选”标签组最后）；单号下方文字“旧单号”“参展中 · {M 月 D 日}回园”“按原单号找到：{原号} 已于 {M 月 D 日} 转苗圃改为 {新号}”（在该行内） |
| 详情 | 按钮 `button`“转苗圃”“作废”（可用时为链接 `link` 同名，禁用时为 `disabled` 的按钮）；按钮区下方原因文字区域 `#action-notes`；提示条 `role="status"` `#pause-banner`（“参展中 · {M 月 D 日}回园”）；区域 `region` “参展暂停”（含表格 `table`“参展暂停记录”，每行链接“修改回园日”“撤销”，链接名带开始日：“修改 {M 月 D 日}起暂停的回园日”“撤销 {M 月 D 日}起的暂停”）、链接“登记参展暂停”；区域“作废说明”；区域“转苗圃”；“寄养信息”中“系统给号”/“旧单号”标签 |
| 登记参展暂停 | 日期框“开始日期”（`#pause-start`）、“回园日期”（`#pause-return`）；按钮“登记”；链接“取消”；错误框 `#pause-error`（`role="alert"`，逐条 `li`） |
| 修改回园日 | 日期框“新的回园日期”（`#pause-return`）；按钮“保存”；链接“取消”；错误框 `#pause-error` |
| 撤销确认 | 按钮“确认撤销”；链接“取消” |
| 作废 | 多行输入框“作废原因”（`#void-reason`）；按钮“确认作废”；链接“取消”；错误框 `#void-error`（`role="alert"`） |
| 转苗圃 | 下拉框 `combobox`“转入苗圃”（`#move-to`）；按钮“确认转苗圃”；链接“取消”；错误框 `#move-error`（`role="alert"`） |
| 登记出园 | 沿用；落在暂停中时页面上方 `role="alert"` 提示与 `#checkout-error`，“确认出园并结算”为 `disabled` |
| 续寄 | 不再有“新寄养单号”文本框与 `#new-order-id-error`；区域“新单”中文字“确认续寄后由系统自动给号”；页面错误框 `role="alert"`（流水编满） |
| 结算明细 | 表格“逐盆明细”多列头“参展暂停（不计费）”；表格名“养护日与加价日”改为“养护日、加价日与参展暂停”（LF-012）；“每日明细”中暂停行文字“参展暂停 · 不计费” |

### 7.4 测试身份（核验与冒烟用）

沿用部署声明的两个测试身份，不新增：

| 身份 | 固定登录名 | `testIdentities` 机密名 | 用途 |
| --- | --- | --- | --- |
| 前台 | `test-verify-qiantai`（姓名“核验前台”） | `VERIFY_FRONT_PASSWORD` | 暂停登记/修改/撤销、转苗圃、出园、续寄；验证前台不能作废（AC-24） |
| 主管 | `test-verify-zhuguan`（姓名“核验主管”） | `VERIFY_SUPERVISOR_PASSWORD` | 作废、转待处置，以及上面全部操作 |

由测试环境准备命令 `node scripts/test-env-setup.mjs` 建立或更新（不变）。验收标准只涉及这两种身份。

### 7.5 核验怎么造数（核验会话只经页面与公开接口）

- 正式单号的单子：`POST /api/test/orders` 不带 `id`，苗圃用自己生成的测试苗圃（如 `TK7QM`），得到形如 `JY27TK7QM0001` 的单号。规格算例中的两位苗圃代码（`LS`、`QS`、`HQ`）不是测试苗圃，测试环境中造不出来；核验时用测试苗圃代码替换，判断“JY + 两位年份 + 苗圃代码 + 四位流水”与流水规则；两位代码的原样算例由集成测试证明（第 8.3 节）。
- 旧单：`POST /api/test/orders` 带 `id`（如 `TK7QM-0942` 或纯数字字符串）。
- “该苗圃该年流水已编到 n”：`PUT /api/test/serials/{测试苗圃}/{年}`。
- 跨日、跨年：`X-Test-Now`。
- 转苗圃：只转到自己建的测试苗圃。“转入苗圃”下拉框列出系统中所有已有的苗圃，测试环境里也可能有非测试苗圃，但不要选它们。要有可选的转入苗圃，先在另一个自建测试苗圃里建一张单。转进非测试苗圃的单子，清理入口会拒绝删除（第 7.2 节）。
- 登记暂停的时间（状态不能退回，第 4.2 节）：AC-06、AC-07、AC-10 这类“约定取回日 6 月 1 日、暂停 6 月 3 日至 6 月 5 日”的单子，登记暂停时用的 `X-Test-Now` 要在 6 月 8 日及以前。6 月 9 日至 6 月 11 日登记会因为“状态不能退回”被拒，这是本次有意的行为，可以作为它的核验场景：6 月 10 日登记被拒，错误原因写明代管开始日将顺延到 6 月 12 日。

### 7.6 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。
- 每个用例文件自取测试苗圃与 `test-e2e-` 账号，自造自清，可重复、可并行（不变）。新用例中需要“另一个苗圃”时，同一文件再生成一个测试苗圃并在那里建一张单，使它出现在可选苗圃中；断言只看自己的苗圃（下拉选项“包含自己的转入苗圃、不含当前苗圃”）。转苗圃一律只选自己生成的测试苗圃（第 7.5 节），`e2e/support.mjs` 的清理先清原苗圃，再清转入苗圃。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与现有相同）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装依赖 | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法、JSON 声明、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 模块可导入、新旧页面引用的静态文件与脚本导入都存在 | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试，不连库 | 约 8 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`，每个文件独立临时模式，进程内启动服务 | 约 90 秒 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境 | 约 7 分钟 |

### 8.2 用例与验收标准对应

单元 = `tests/`，集成 = `tests-integration/`，端到端 = `e2e/`。

| 验收标准 | 单元 | 集成 | 端到端 |
| --- | --- | --- | --- |
| AC-01、AC-04、AC-101、AC-102、AC-105、AC-106 | `pauses.test.mjs`：校验表全部代码、全部列出 | `pauses.test.mjs`：登记成功的字段、登记人；待处置/已结束 409、作废 409；重叠与倒置同时列出；早于进园日；过去日期 | `pause.spec.mjs`：前台登记后详情显示；参展中标签 7/5、7/10 显示、7/11 不显示、撤销后不显示；错误框两条原因 |
| AC-02、AC-03 | 14/15 天；第 3 次；跨年 12/30–1/2 计 2027；撤销不计 | 同左经接口 | 15 天页面原因；第 3 次原因 |
| AC-05～AC-07 | `status.test.mjs`、`transfer.test.mjs`：6/1 待取；6/9、6/11、6/12；7/9、7/11、7/12；今天是暂停日 n 不增 | 转待处置 7/11 409 带 `earliestOn: 2027-07-12`，7/12 成功（暂停在 6/2 登记） | `pause.spec.mjs`：6/11 待取、6/12 代管第 1 个养护日；7/11 转待处置页显示 7 月 12 日（暂停在 6/8 及以前登记） |
| 状态不能退回（产品负责人的决定 `DC-HT-…-0001`，第 4.2 节） | `pauses.test.mjs`：`statusRegression` 的代管→待取（6/9、6/10、6/11 登记 6/3–6/5 被拒，6/8、6/12 受理）；待处置→代管一支直接构造 `before`/`after`（`after` 下最早可转日期晚于 `transferredOn` 时返回 `status_regress`，不晚于时 `null`），只证明函数判断，不代表经接口能造出；代管单推后回园日（今天早于原回园日、新加的日子都晚于今天）返回 `null`；仍是代管但 n 变小时受理；提前回园日、撤销恒为 `null`；只在第 1～6 项没有问题时才查 | `pauses.test.mjs`：6/10 登记 422 `status_regress`，`args` 带 `custodyStart: 2027-06-12`，暂停没有保存；6/12 登记受理；代管中的单子推后回园日照常受理（约定取回日 6/1，6/2 登记 6/20–6/25 暂停，6/22 把回园日改为 6/28：200，回园日更新，状态仍为代管、代管第 n 个养护日不变）。全部经公开接口与 `X-Test-Now`，不改库、不绕开回园日锁定 | `pause.spec.mjs`：6/10 登记页错误框显示“单子会从“代管”退回“待取””，暂停卡片没有新增记录 |
| AC-08～AC-11 | `billing.test.mjs`：50.7、38.0、132.3；`ranges`/`daily` 暂停段与金额 0；没有暂停日（含暂停全部落在 `(checkIn, checkOut]` 之外）时不带 `pauseDays`、`pots[].pause`，与原算例逐字相同 | 出园预览、确认结算、续寄预览、续寄结算在有暂停日时都带暂停字段；没有暂停的单子结算与摘要不带这些字段（现有整体相等断言原样通过）；已保存结算不随之后暂停变化（FR-020） | `pause.spec.mjs`：AC-08 单子出园预览与结算页三张表的暂停显示；续寄预览同样 |
| AC-12、AC-13、AC-103、AC-104、AC-107 | `pauseEditDenied`、`validateReturnChange` | 7/5 改 7/14 成功、7/15 422；7/10 409 `pause_locked`；改到 7/3 后锁定、结算只扣 7/1–7/3；6/30 422；撤销后次数与结算；已结束 409 | `pause.spec.mjs`：修改回园日、撤销确认页取消不变、确认后灰色“已撤销”、再登记一次 |
| AC-14 | `rules.test.mjs`：7/1、7/10 可以，7/2–7/9 不行 | 预览 400 `in_pause`、出园与续寄 422 | `pause.spec.mjs`：出园页 7/5 禁用并说明，7/10 可以 |
| AC-15、AC-16、AC-25 | `numbering.test.mjs`：格式、两位年份 | `numbering.test.mjs`：`LS` 2027 第 1、2 张，`QS`、2028 各从 0001；下单 2027-12-30 进园 2028-01-02 → `JY27LS…`；作废 0002 后下一张 0003；跳过被旧单占用的号；并发给号不重号 | `numbering.spec.mjs`：测试苗圃上同样的流水、换年、作废不回收（经造数入口） |
| AC-17、AC-113 | `rules.test.mjs`：带 `newOrderId` 422 | 续寄新单号格式、年份取续寄日、接续流水；旧单续寄得正式号 | `renew.spec.mjs`：页面没有单号输入框、确认前没有具体号、确认后新单详情 |
| AC-18、AC-112、AC-111（运维部分） | — | `orders-script.test.mjs`：成功输出系统单号；带 `id` 拒绝；编满拒绝；换年从 0001 | —（测试缺口，第 8.3 节） |
| AC-19 | — | 不存在改单号的接口（对 `PATCH /api/v1/orders/{id}` 等 405/404） | `numbering.spec.mjs`：详情、续寄、转苗圃页没有单号输入框 |
| AC-20、AC-29 | — | 旧单按原号查找、详情、记通知、出园、续寄、转苗圃不换号 | `move.spec.mjs`：旧单转苗圃后单号不变、显示新苗圃 |
| AC-21～AC-24、AC-26、AC-110、AC-22 细化 | `listing.test.mjs`：排序、计数；`rules.test.mjs`：原因空、200、201 字；`voidDenied`：续寄原单（`checkOut` 与 `renewedTo` 都有）返回 `renewed` 而不是 `closed`，只有 `checkOut` 时返回 `closed`，前台看已结束单返回 `closed`、看在养单返回 `role` | `void-move.test.mjs`：全部拒绝分支与判断顺序。续寄的原单：详情 `voidDeniedReason = 'renewed'`、`voidRenewedTo` 为新单号；直接提交 409 `void_not_allowed`，`reason: 'renewed'`、`renewedTo` 为新单号，消息含新单号，单子不变。出园结算的单子：`reason: 'closed'`。作废后各写接口 409 `order_voided` | `void.spec.mjs`：主管作废全流程、列表标签与排序；前台禁用并说明；作废后按钮全部不可用；续寄原单的按钮区下方与作废页都显示“这张单已续成新单 {新单号}，不能作废。”；出园结算的单子显示“已出园结算的单子不能作废。” |
| AC-27、AC-28、AC-30、AC-31、AC-108、AC-109 | `rules.test.mjs`：转入苗圃三种错误 | 换号、年份取下单日期（转的那天在 2028 年）、原号停用不再给、多次转苗圃、按任一曾用单号查到、各状态拒绝、停用号写操作 409 `number_retired`；清理入口三种情形（第 7.2 节） | `move.spec.mjs`：转苗圃页下拉、确认前无具体号、确认后详情与列表 |
| AC-111（续寄、转苗圃部分） | — | 编满时续寄 409 且原单不变、转入 409 且单子不变、下一年照常 | `numbering.spec.mjs`：续寄页错误提示 |
| AC-114 | `listing.test.mjs` | `status=bad` 400 指明 `status`、不回显；`status=voided` 200 | — |
| AC-115 | — | `logs.test.mjs`：作废后收集的日志行中不含原因文字 | —（测试缺口） |
| IMP-1～IMP-10 | 现有单元测试原样通过（没有暂停时结果逐字相同） | 现有集成用例（第 8.4 节所列修改之外）原样通过；迁移可重复执行、已有行为 `legacy` | 现有端到端（除 `renew.spec.mjs`）原样通过 |

`tests-integration/migrate.test.mjs`（新）：在临时模式中先按上线前的 `schema.sql` 建表并插入旧单（盆栽、通知、结算），再执行新 `migrate` 两次：旧单 `id_source = 'legacy'`、数据不变、外键 `confupdtype = 'c'`、第二次不重建外键。上线前的 `schema.sql` 以文件内常量的形式放在测试里。

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收时交产品负责人逐条确认）

| 验收标准 | 为什么核验做不了 | 由哪个开发者测试证明 |
| --- | --- | --- |
| AC-18、AC-112 与 AC-111 的运维登记部分 | 运维脚本在服务容器内执行，核验会话的工作区没有应用代码、不能进容器 | `tests-integration/orders-script.test.mjs` 真实执行脚本、连真实库 |
| AC-15、AC-16、AC-25、AC-27、AC-28、AC-109 中两位苗圃代码的原样单号（如 `JY27LS0001`、`JY27QS0013`） | 测试环境只能在 `T` 开头、4～16 位的测试苗圃造数，这条数据保护不放宽；核验可以用测试苗圃验证同样的流水、年份、换号与停用规则，单号中的苗圃部分是测试苗圃代码 | `tests-integration/numbering.test.mjs`、`void-move.test.mjs`（临时模式中可用 `LS`、`QS`、`HQ`） |
| AC-115 作废原因不进日志 | 核验看不到服务日志 | `tests-integration/logs.test.mjs` + 代码阅读（日志只经 `createLogger`，请求日志只记路由模板） |
| AC-20、AC-29、AC-113 中“本次上线前已有的单子” | 测试环境中的旧单由造数入口建出，模拟上线前的单子；真实上线前数据的迁移结果只能由迁移测试证明 | `tests-integration/migrate.test.mjs` |

### 8.4 要修改的已有测试（`testChanges`）

| 文件 | 为什么改 |
| --- | --- |
| `tests/rules.test.mjs` | `validateRenewal` 不再收新单号：删去 `newOrderId` 的 `required`、`exists` 用例，改为“带 `newOrderId` 即 `not_allowed`”（FR-035、AC-17）；其余用例保留 |
| `tests-integration/repo.test.mjs` | `repo.createOrder` 不再接受 `id`（R12）：用固定单号建单的用例改为 `repo.createLegacyOrder`；续寄用例去掉 `newOrderId`，改为断言系统给号；“续寄撞号”用例改为断言给号不重号 |
| `tests-integration/orders-script.test.mjs` | 脚本输入不再带 `id`（R12）：成功用例断言输出系统给出的单号；“单号已存在”用例改为“传入 id 被拒”；其余错误消息用例保留 |
| `tests-integration/api.test.mjs` | 续寄请求去掉 `newOrderId`、断言系统单号；“并发同号只成功一个”改为“并发续寄得到不同的号”；`newOrderDefaults`、`permissions`、`counts` 的整体相等断言加上新增字段（`numberRule`、`canPause` 等、`voided`） |
| `e2e/renew.spec.mjs` | 续寄页不再有“新寄养单号”输入框（AC-17）：去掉填写单号与“单号已存在”的步骤，改为断言没有输入框、确认后跳到系统给号的新单 |

守护造数入口数据保护的测试（`tests-integration/auth.test.mjs` 中非测试苗圃、非 `test-` 账号被拒的用例）不改。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

沿用，不改：仍只有一个外部依赖 `db`（PostgreSQL，推荐 `container`，dev 与 test 都要真实实例，探测脚本 `scripts/probes/db.sh` 不变）。新增的三张表与列都在同一个库中，由应用启动时建立，不需要新的服务、权限或配置。应用值沿用 `NURSERY_TIME_ZONE`（配置）与 `TEST_HOOK_TOKEN`（机密，`testOnly: true`，新增的造数入口 `PUT /api/test/serials/…` 也由它开放），不新增应用值。本次不需要新的依赖、凭据或云资源。

### 9.2 部署声明 `docs/deployment.json`

- 服务不变：一个服务 `web`，`Dockerfile` 构建，端口 8080，`healthPath` `/healthz`，对外。只把 `description` 改为“苗圃寄养网页与接口：登录、寄养单列表与详情、取回通知、参展暂停、转待处置、出园结算、续寄、作废、转苗圃（Node.js，同一进程提供页面与 /api/v1 接口）”。
- `testEnvironmentSetupCommands`、`testIdentities`（`VERIFY_FRONT_PASSWORD`、`VERIFY_SUPERVISOR_PASSWORD`）不变。
- 不写 `fullEndToEndCommands`（沿用现状；端到端由 `functionalTests` 执行）。
- 数据库迁移随服务启动执行（现有做法），不需要单独的部署步骤。

### 9.3 日志写法与 `operations.errorLogRules`

不新增错误日志：新接口的拒绝（4xx）照现有做法只记 `http.request`（方法、路由模板、状态码、耗时），未处理异常仍记 `level: "error"` 的 `http.unhandled_error`。所以现有规则（`structured`，`level` 为 `error`、`fatal`，`messageField: "event"`）照常适用，不改。请求日志只记路由模板（如 `/api/v1/orders/:id/void`），不记单号、请求体与作废原因（SEC-2、AC-115）。

## 10. 回退方式

本次改动涉及数据结构，按下面的顺序撤回：

1. 回退本交付的合并提交，重新部署上一版镜像。上一版代码不读新增的列与表，按原来的规则工作。
2. 数据库不删任何东西：新增的 `orders` 四列（`id_source`、作废三项及原因）、三张新表（`order_pauses`、`order_moves`、`order_serials`）与改为 `ON UPDATE CASCADE` 的外键都留着；上一版的 `schema.sql` 只建不删、不碰它们，上一版代码对改过的外键没有依赖。重新上线修复版时这些数据继续使用。
3. 回退后会留下、并且需要人知道的影响（在回退前由运维导出清单交给前台主管）：
   - 已作废的单子在上一版里显示为在养、待取、代管或待处置（作废记录仍在库中）。导出：`SELECT id, voided_on, voided_by_name FROM orders WHERE voided_on IS NOT NULL`。回退期间前台不要对这些单子办理业务。
   - 参展暂停在上一版里不扣养护日、不顺延代管；回退期间结算的单子不会扣暂停的日子。导出有效暂停：`SELECT order_id, starts_on, returns_on FROM order_pauses WHERE revoked_on IS NULL`，回退期间结算这些单子时需要手工核对。
   - 转过苗圃的单子保持新单号与新苗圃（上一版按新单号照常显示），但按原单号查不到。导出已停用单号清单：`SELECT former_id, new_id, moved_on FROM order_moves WHERE former_id IS NOT NULL ORDER BY former_id`。
   - 上一版续寄要求手工填写新单号，而上一版只查 `orders` 表（`src/db/repo.mjs:227-228`），不知道哪些单号已停用。要交代前台：回退期间续寄时，新单号不要用上面导出的已停用单号。如果填的号正好是将来系统要给的号，重新上线后给号时会跳过它（第 4.4 节），不会重号。
4. 重新上线修复版之前，运维先检查回退期间有没有新单用上了已停用的号：`SELECT o.id, o.created_at, m.new_id FROM orders o JOIN order_moves m ON m.former_id = o.id`。
   - 没有结果：直接上线。
   - 有结果：说明回退期间有新单的当前单号与另一张单的曾用单号相同，违反 FR-032“停用的号不再使用”。这样的单子是回退期间手工填号建的，`id_source = 'legacy'`。处理方法：
     - 按这个号打开详情，显示的是当前单号为它的那张单（详情先按 `orders.id` 找，找不到才查曾用单号，第 5.2 节），各项办理不受影响。
     - 按这个号在列表中查找，会出现两张单，其中曾用单号为它的那张带“按原单号找到”的说明（`foundBy`），能区分开。
     - 运维把查出的清单交给前台主管，向客户核对时以详情页为准。
     - 本次不提供改单号的手段（AC-19：单号不能手改），所以这种重合保留下来，作为回退造成的已知遗留。
5. 撤不回的：已经确认的出园与续寄结算（含按暂停扣除后的金额）是已发生的业务事实，代码回退不会也不应改它们；系统给出的单号可能已告诉客户，回退不改单号。本次没有对外发送的通知或外部资源。

## 11. 风险

### 11.1 规格本身的问题

- RISK-1（可测性，不是缺陷）：规格算例中的苗圃代码是两位大写字母，测试环境的造数保护只允许 `T` 开头 4～16 位的测试苗圃（现状“只供测试的入口与开关”）。按“不放宽数据保护”的边界，核验只能用测试苗圃验证同样的规则，两位代码的原样单号由集成测试证明，列为测试缺口（第 8.3 节）。不需要改规格，批准时请技术负责人知悉。
- RISK-2（规格假设 A-1 与团队口径“状态不能退回”不一致，已由人决定）：计划审查指出了这一点。产品负责人决定不退回规格，按手册 D2-1，状态只能往后走（`DC-HT-DLV-20261229-E4F04189F92F-0001`）：补登过去日期的暂停时，如果会让已进入代管或待处置的单子退回待取或代管，就不受理并说明原因。本计划按这个决定实现（第 4.2 节 `statusRegression`）。A-1 中“状态可以从代管变回待取”的写法不再采用；A-1 的其余内容仍然照做：状态每次按当时的有效暂停计算，没有退回时代管天数、最早可转日期按记录更正。这一处比规格做窄，已写进结果的 `narrowings`。核验时以本决定为准。
  - 影响：补登落在待取期间的暂停，必须在代管开始之前登记，或者等顺延后的代管开始日到了再登记。在这两个时间之间，前台会看到不受理的原因（含顺延后的代管开始日），可以等到那天再登记。
  - 现有 AC-01～AC-31 和规格新增的验收标准都不依赖“状态退回”，所以都不受影响；测试的登记时间按第 7.5 节安排。
  - 原型错误框只多一种原因文字，不改页面结构。
- 其他：没有发现与意图矛盾、缺少必须规则或做不到的地方。

### 11.2 技术风险

- RISK-3 改主键：转苗圃换号依赖 `ON UPDATE CASCADE`。迁移在每次启动时检查后才改外键，已改过的不再动；`migrate.test.mjs` 覆盖从上线前结构迁移与重复执行。所有改动单子的事务先锁单子，换号事务锁住单子后其他事务按旧号找不到时返回 404 或 `number_retired`（ER-4）。
- RISK-4 并发给号：同一苗圃同一年的给号在 `order_serials` 行锁下依次进行，`orders.id` 主键与 `order_moves.former_id` 唯一索引兜底；集成测试并发 10 次续寄与登记，断言单号互不相同且连续。
- RISK-5 列表计算量：列表每次读出全部匹配单子并在服务端按暂停计算状态（现有做法是同样全量读出），多一个暂停子查询；单子量与现在同一数量级，不另做优化。
- RISK-6 已有测试修改：第 8.4 节五个文件因 R12（不接受传入单号）与 FR-035（续寄不填单号）必须改，理由逐个写明。

### 11.3 拆分建议

改动覆盖意图 A～E 五块，但共用同一套状态、计费与给号函数，页面也互相引用（详情按钮区、列表标签）。建议不拆，按第 2 节五步顺序在一次交付中实现、按验收标准逐条提交。若技术负责人认为一次太大，可拆为两次交付：先“正式单号 + 作废 + 转苗圃”（C、D、E，AC-15～AC-31），再“参展暂停与计费”（A、B，AC-01～AC-14）；先做的一次已包含 `order_moves` 与外键改动，后一次只加暂停表与计费改动。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | “上线前的单子”用 `orders.id_source` 列区分，加列时已有行默认 `legacy`，新单显式写 `system` | A-6 要求按建立时间而不是单号样子认定；加列默认值一步完成且不需要数据脚本 |
| D-2 | 转苗圃换号直接改 `orders.id`，外键改为 `ON UPDATE CASCADE` | 现有全部接口、页面地址、续寄关系都以单号为键；改主键比引入代理键改动小，且“仍是同一张单”自然成立 |
| D-3 | 流水另建 `order_serials` 表记已用最大号，给号时跳过已被占用或停用的号 | 作废、停用都不回收（BR-6）；不能用 `max(id)` 推算（转出、旧单占号）；行锁保证并发不重号 |
| D-4 | 暂停单独建表，撤销只做标记不删行 | R2 要保留已撤销记录并显示撤销人和日期 |
| D-5 | 状态与计费函数多读 `order.pauses`，缺省为空 | 没有暂停时行为逐字不变，现有单元测试不改（IMP-1、IMP-2） |
| D-6 | 修改回园日用 `PATCH …/pauses/{seq}`，撤销用 `POST …/revoke` | 修改是改一个字段；撤销是一个动作，和现有 `…/transfer` 的写法一致 |
| D-7 | 续寄请求、运维登记带了单号就拒绝，不忽略 | R12 定了运维登记“传了单号就报错”；续寄接口同样处理，避免调用方以为单号生效 |
| D-8 | 停用单号上的写操作返回 409 `number_retired` 并给出当前单号，详情 404 也带 `currentId` | ER-4：页面打开后单子被别人转了苗圃时要说明原因；FR-071 允许这类辅助说明 |
| D-9 | 待取时显示的“已过约定取回日 n 天”仍按日历天 | 规格只改代管的计数口径（FR-012），这个数是对日期的说明，按暂停扣除会与约定取回日对不上 |
| D-10 | 作废原因按 Unicode 字符计 200 字，去掉首尾空白后判断与保存 | “200 字”按人看到的字数；库约束 `char_length` 同一口径 |
| D-11 | 详情返回 `moveTargets`，转苗圃页不另调接口 | 可选苗圃取法同列表苗圃筛选（A-8），少一个接口 |
| D-12 | 字段错误另带 `args`，页面按 `Intl.DateTimeFormat('zh-CN')` 组织文字 | 原型用“6 月 4 日”的写法；接口 `message` 保持 `YYYY-MM-DD`，与现有消息一致 |
| D-13 | 不新增造数开关或令牌，新造数入口沿用 `TEST_HOOK_TOKEN` | 最少的测试面；数据保护规则不变 |
| D-14 | “状态不能退回”作为 422 的一条字段错误 `status_regress`，和其他日期原因一起列出，不另设 409 | 这个原因由所填的日期决定，前台改日期就能办成；和 ER-1“列出全部原因、已填日期保留”的做法一致 |
| D-15 | 待处置的单子用“转入待处置那天是否已代管满 30 个养护日”判断会不会退回 | 待处置是库里记下的状态，显示上不会变；决定原文写的是“已进入待处置的单子退回代管”，按记录判断，就是转入那天的条件不再成立。按第 4.2 节的推理，这一支经公开入口不会触发（待处置单不能登记暂停，推后回园日新加的日子都晚于转入日期），保留它是为了规则写在一处、日后放开登记时不漏判，只由单元测试直接构造输入证明 |
| D-16 | 作废拒绝的判断顺序是：已作废 → 已续成新单 → 已结束 → 不是主管，详情、作废页和接口共用 `voidDenied` | 已续成新单的单一定也是已结束，必须先判断续成新单；原型对前台显示的也是单子状态原因（`qt-order-JY27HQ0003.html`、`qt-order-JY27LS0001.html`），所以角色放在最后。对已结束或已续成新单的单子，前台直接提交作废得到的是 409，不再是 403，仍然被拒绝，单子不变（AC-24） |
| D-17 | 没有暂停日时，结算不带暂停字段 | 和已保存的老结算一致，现有整体相等断言不用改；读的一方只需要一种处理方式：缺少就当 0 |
| D-18 | 清理入口按续寄关系一起删，遇到非测试苗圃的单子就整个不删 | 续寄外键不级联删除，这一点保留；清理入口仍然只碰测试苗圃 |

## 13. 待验证假设与后备做法

无。本计划用到的数据库能力（`ON UPDATE CASCADE`、`ADD COLUMN IF NOT EXISTS … DEFAULT`、`INSERT … ON CONFLICT`、`SELECT … FOR UPDATE`、`DO` 块）都是 PostgreSQL 16 的常规功能，现有依赖即为 `postgres:16`，没有需要实验才能确定的技术事实。

## 14. 需要决定的事项

无。规格已无待定的产品问题；第 12 节的技术做法不改变已确认的产品行为。

## 15. 计划审查意见与人的决定怎么处理的

意见全部采纳，没有不同意的。

| 来源 | 意见 | 怎么处理 |
| --- | --- | --- |
| 计划审查（要紧） | 已续成新单的原单不能作废时，原因会显示成“已结束”，与原型不符 | 判断顺序改为：已作废 → 已续成新单 → 已结束 → 不是主管。详情、作废页、接口共用 `voidDenied`。消息按原型的写法。单元、集成、端到端测试都断言续寄原单显示的是续成新单的原因和新单号（第 5.1、5.2、5.3、6、8.2 节，D-16） |
| 计划审查 | 回退期间手工填写的续寄单号可能和已停用的单号相同 | 回退前导出已停用单号清单交给前台；重新上线前检查当前单号和曾用单号有没有重合，写明有重合时怎么处理（第 10 节第 3、4 条） |
| 计划审查 | 续寄单转到另一个测试苗圃后，清理原苗圃会因外键失败 | 清理入口按续寄关系一起删，遇到非测试苗圃的单子就整个不删；端到端用例和核验只转到自己建的测试苗圃（第 7.2、7.5、7.6 节，D-18） |
| 计划审查 | 没有暂停时结算带不带暂停字段，前后写得不一致 | 写死为没有暂停日时不带，读的一方缺少就当 0（第 4.3、5.4 节，D-17） |
| 计划审查，产品负责人的决定 `DC-HT-DLV-20261229-E4F04189F92F-0001` | 规格 A-1 允许状态退回，与团队口径不一致 | 规格不退回；按决定，会让状态退回的登记、修改回园日不受理并说明原因（第 4.1、4.2 节，RISK-2，D-14、D-15） |
| 第二轮计划审查 | “推后回园日导致状态退回”和“待处置退回代管”按计划自己的规则不会出现，第 8.2 节“待处置单推后回园日 422、回园日不变”的集成测试造不出来，编码时可能为此绕开回园日锁定或改库 | 采纳，推理核对无误。第 4.2 节写明实际会触发的只有“给代管中的单子补登过去日期的暂停”，推后回园日与待处置两支不会触发、函数保留、由单元测试直接构造输入证明，并写明不得为造这两种情形绕开锁定或改库；第 8.2 节集成测试改为“代管中的单子推后回园日照常受理”；第 7.1 节观察点与 D-15 相应说明。产品负责人的决定（状态不能退回）照旧执行，没有改变产品行为 |
