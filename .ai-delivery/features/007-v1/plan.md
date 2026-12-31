# 编码计划：寄养交接凭条（苗圃前台）

依据：已确认意图第 2 版（AC1～AC16、假设 1～8）、已接受规格 `spec.md`（FR-001～FR-060、BR-1～BR-4、ER-1～ER-3、SEC-1～SEC-4、AC-101～AC-117、LF-001～LF-009）、批准原型 `prototype/`（提交 a9bae94）与产品负责人批准原型时的决定 GR-b6a84889395242f3b488eed04a002ca9:1（R1～R14）、系统现状 `.ai-delivery/system-current.md`（下称“现状”）。

本版为第 3 版：第 2 版按计划审查意见修订了打印规则、长单号排法、生成接口的财务拒绝与若干用例；第 3 版补写凭条页根元素的类与端到端打印 PDF 时打开背景打印。逐条处理见第 14 节。

本计划只写本次改什么。现状中的模块划分、代码约定（路由对象、`{ ok } / { error }` 结果、页面只用 `textContent` 建元素、纯函数放 `src/domain/`、库访问集中在 `repo.mjs`、改动单子的事务先锁单子）、测试三层、造数与清理入口、测试时钟、日志与部署方式全部沿用，不再复述。

与团队口径（技能 plant-boarding-rules）的关系：本次只用到其中的“状态”（在养、待取、代管、待处置、已结束，另加系统已有的“已作废”），状态照现有 `src/domain/status.mjs` 当场算出，不改任何计费、状态、单号规则；没有与团队口径不同的地方。

## 1. 总体做法

1. **凭条不存库，只存生成记录。** 新表 `receipt_records` 每张单最多 3 行（生成时刻、操作人）。凭条内容 = 这张单**最近一条**生成记录的时刻（交接时点）+ 这张单**当前**的单号、盆数、盆径、约定取回日（规格 BR-3、FR-030）。所以“重新打开凭条页”“下载”都只是读，不写（FR-012）；“生成”是唯一的写操作。
2. **生成在一个事务里完成**：锁住单子 → 按规格 R9 的先后判断能否生成 → 插入一条记录 → 删掉这张单第 4 条及更早的记录 → 提交。插入或删除失败整个回滚，接口不返回凭条（FR-006、FR-036、R11）。
3. **能否生成只有一个判断函数** `receiptDenied(account, order, today)`（新文件 `src/domain/receipt.mjs`），详情页的按钮状态、三个凭条接口的拒绝都调用它，先后固定为 财务 → 没有登记所属苗圃 → 已作废 → 已结束 → 别的苗圃（FR-002、FR-003、AC-104、SEC-1）。
4. **凭条画面只有一份结构**：新文件 `src/web/js/receipt-doc.mjs`（纯函数，不碰 `document`）给出凭条的元素树 `receiptTree(receipt, el)`，`el` 是建元素的函数。页面传入现有的 `dom.h`（只用 `textContent`），服务端传入一个对文字与属性做 HTML 转义的字符串版 `el`，拼出下载文件。凭条页、打印、下载文件因此出自同一段代码（FR-011、AC2、R14）。日期时间文字也在这个文件里，用 `Intl.DateTimeFormat('zh-CN', { timeZone })` 生成（FR-029）。
5. **下载文件由服务端接口返回**（`GET /api/v1/orders/{id}/receipt/file`），响应头带 `X-Receipt-Ver: 1`（FR-035、组织经验“凭条文件接口的版本头”），文件名 `{寄养单号}_hx.html`（FR-033）。文件内嵌样式、不引用任何外部资源、不含脚本，可脱离系统打开打印（AC-117）。
6. **打印版式**：凭条样式单独放在 `src/web/receipt.css`（页面经 `/assets/receipt.css` 引用，服务端读同一个文件嵌进下载文件）。纸宽 76 毫米、页边距 5 毫米；纸长按盆数算出（`@page { size: 76mm {纸长}mm; margin: 5mm; }`），盆多时凭条变长、仍是一页、不截断（FR-031、LF-005）。依据见第 13 节实验：`size: 76mm auto` 是无效写法（原型用的就是它），Chromium 会退回 Letter 纸。打印时凭条页只显示凭条纸面，页面主体与纸面容器的外边距、内边距、最大宽度归零；凭条内各行都不换行，单号长时改用固定的两行排法（4.6）。
7. **账号所属苗圃扩到前台**：库约束、`upsertAccount`、运维脚本、测试造数入口一起改为“前台与主管可以有所属苗圃，财务不能有”；前台与主管之间改角色保留，改为财务清除（FR-050～FR-053）。所属苗圃只在凭条判断中读取，对账单仍按现有 `statementAccess` 先看角色，前台照旧看不到（P-2、AC-112）。
8. 新增：1 张表、3 个接口、1 个页面、2 个错误码、1 个样式文件。不新增查询参数、配置项、环境变量或外部依赖。

## 2. 改哪些文件与顺序

按下面顺序做；每一步完成后 `node --test tests/` 应全绿，第 2 步起另跑集成测试。

### 第 1 步：领域纯函数与共用的凭条文字（FR-002、FR-003、FR-020～FR-034、FR-050～FR-053）

| 文件 | 改什么 |
| --- | --- |
| `src/domain/accounts.mjs` | `NURSERY_ROLES = ['front', 'supervisor']`；`accountNurseryProblem(role, nursery)` 的问题码 `not_supervisor` 改名为 `role_not_allowed`，只有财务带所属苗圃时返回它；格式问题仍为 `invalid_code`（4.7） |
| `src/domain/receipt.mjs`（新） | `RECEIPT_KEEP = 3`；`receiptDenied(account, order, today)`（4.1）；`receiptView(order, record, timeZone)` 拼出接口返回的 `Receipt` 对象（5.2）；`receiptFileName(id)` |
| `src/web/js/receipt-doc.mjs`（新，纯函数，浏览器与服务端共用） | 日期时间文字 `handoverText(at, timeZone)`、`longDate(date)`（4.4）；不能生成的原因文字 `receiptDenyText(denied, { prefix })`（第 6.3 节）；凭条元素树 `receiptTree(receipt, el)`（4.5）；长单号判断 `isLongId(id)`、纸长 `receiptPageHeightMm(potCount, long)` 与 `receiptPageRule(receipt)`（4.6）；下载文件全文 `receiptFileHtml(receipt, css)` 与字符串版建元素函数 `htmlEl`（4.5） |
| `src/web/receipt.css`（新） | 凭条样式（字体栈以 `"Source Han Sans SC"` 开头、竖向尺寸全部用毫米固定）、`@page { margin: 5mm; }`、凭条页的打印规则（打印时只留凭条）（4.6） |
| `src/web/js/pause-text.mjs` | `FINANCE_NOTE` 句末加“、生成凭条”（FR-003） |
| `tests/accounts.test.mjs`（改，见 8.4）、`tests/receipt.test.mjs`（新）、`tests/receipt-doc.test.mjs`（新） | 第 8.2 节 U-1～U-8 |

### 第 2 步：库（FR-005、FR-006、FR-036、FR-039、BR-4）

| 文件 | 改什么 |
| --- | --- |
| `src/db/schema.sql` | 文件末尾加“007”一段：建表 `receipt_records`；把约束 `accounts_nursery_supervisor` 的定义换成“前台或主管”（同名，第 3 节） |
| `src/db/repo.mjs` | 新增 `listReceiptRecords`、`latestReceiptRecord`、`generateReceipt`（4.2）；`upsertAccount` 改为前台、主管都可保留或设定所属苗圃（4.7） |
| `tests-integration/receipt.test.mjs`（新）、`tests-integration/finance.test.mjs`（改，见 8.4） | I-1～I-15 中库与迁移部分 |

### 第 3 步：接口（FR-012～FR-014、FR-035、FR-040～FR-044、SEC-1）

| 文件 | 改什么 |
| --- | --- |
| `src/server/routes/receipts.mjs`（新） | `POST /api/v1/orders/:id/receipts`、`GET /api/v1/orders/:id/receipt`、`GET /api/v1/orders/:id/receipt/file`（第 5 节）；生成接口从 `actions.mjs` 引入现有 `denyFinance`，不另写财务判断 |
| `src/server/app.mjs` | 路由表加入 `receiptRoutes`（放在 `actionRoutes` 之后、`pageRoutes` 之前） |
| `src/server/routes/orders.mjs` | 详情接口另查生成记录，响应加顶层 `receipt`（5.1） |
| `src/server/views.mjs` | 新增 `receiptPanelView(account, order, today, records, timeZone)`（5.1）；`accountView` 不变 |
| `src/server/routes/pages.mjs` | 页面路由 `GET /orders/:id/receipt` → `receipt.html`；静态文件规则放行 `receipt.css`（`/^\/assets\/(style\.css|receipt\.css|favicon\.svg|js\/[a-z-]+\.mjs)$/`）；导出 `receiptCss()`（经现有 `webFile` 缓存读 `receipt.css`，供下载文件内嵌） |
| `src/server/routes/test-hooks.mjs` | `POST /api/test/accounts` 的所属苗圃改为前台、主管都可带（仍只能是 `T` 开头的测试苗圃），提示改为“只有前台和主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。”（7.4） |

### 第 4 步：页面（FR-001、FR-004、FR-010～FR-014、FR-037、FR-040、FR-042、FR-060、LF-001～LF-009）

| 文件 | 改什么 |
| --- | --- |
| `src/web/receipt.html`（新） | 凭条页骨架：`<body class="receipt-page">`（打印规则依赖此类，4.6；脚本显示凭条时再加 `has-receipt`，6.2），`<title>〔寄养〕盆栽交接凭条</title>`，引用 `/assets/style.css`、`/assets/receipt.css`、`/assets/js/receipt.mjs` |
| `src/web/js/receipt.mjs`（新） | 凭条页脚本（6.2） |
| `src/web/js/order.mjs` | 按钮行最后加“生成凭条”；`#action-notes` 加凭条原因；盆栽下方加“凭条生成记录”一块（6.1） |
| `src/web/style.css` | 只加详情页“凭条生成记录”一块与凭条页操作区需要的少量样式；凭条本身的样式都在 `receipt.css` |

### 第 5 步：运维脚本、测试、文档与声明

| 文件 | 改什么 |
| --- | --- |
| `scripts/accounts.mjs` | 前台可带 `--nursery`；财务带它时提示“只有前台和主管可以设定所属苗圃（--nursery）。”；前台输出与主管同样带“，所属苗圃 {代码}”或“，没有登记所属苗圃”（4.7） |
| `scripts/test-env-setup.mjs` | 核验前台 `test-verify-qiantai` 的所属苗圃设为 `TVQS`；新增核验前台 `test-verify-qiantai-wu`（没有所属苗圃）（7.3） |
| `e2e/support.mjs` | `createAccount` 的 `nursery` 选项对前台同样传出（现在代码已不区分角色，只改注释）；新增 `receiptCount(context, id)`（读详情 `receipt.records.length`）与 `generateAt(context, id, instant)`（带 `X-Test-Now` 调生成接口）两个封装；新增 `pdfFillBoxesMm(buffer, rgb)`（只用 Node.js 自带 `zlib`，7.5）；夹具 `nursery()` 加可选长度参数 `nursery(len = 6)` → `T` + `len − 1` 位随机字符（4～16，现有调用不变）。注意：默认 6 位代码的系统单号为 14 个字符，走长排法，所以其他端到端用例看到的都是长排法凭条，普通排法由 E-3 的 4 位代码单子与核验苗圃 `TVQS` 覆盖 |
| `e2e/receipt.spec.mjs`（新）、`e2e/finance.spec.mjs`（改，见 8.4） | 第 8.2 节 E-1～E-12 |
| `docs/api.md` | 新增第 8 节“交接凭条（007）”（第 5 节全文）；财务只读一处列出的写操作加上“生成凭条”；7.1 账号一节写明前台也可登记所属苗圃；第 5 节页面路由加 `/orders/{id}/receipt`；第 6 节测试入口改所属苗圃一句 |
| `README.md` | 运维脚本一节：前台也可用 `--nursery` 登记所属苗圃、财务不能，前台与主管互改保留、改为财务清除；功能列表加“交接凭条” |
| `docs/deployment.json` | 本步骤已写出（9.2） |
| `.ai-delivery/features/007-v1/runtime/deployment.json` | 本步骤已写出（8.1） |

## 3. 数据模型

`src/db/schema.sql` 末尾追加（可重复执行，只建不删；约束的替换按定义判断，见下）：

```sql
-- ---------- 007：凭条生成记录；前台也可登记所属苗圃（007 编码计划第 3 节）。可重复执行。 ----------

CREATE TABLE IF NOT EXISTS receipt_records (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  seq integer NOT NULL CHECK (seq >= 1),
  generated_at timestamptz NOT NULL,
  generated_by_login text NOT NULL,
  generated_by_name text NOT NULL,
  PRIMARY KEY (order_id, seq)
);

DO $$
BEGIN
  -- 所属苗圃从“只有主管”放宽为“前台或主管”。沿用原约束名：回退到旧代码时，旧代码按约束名判断已存在、不再重加，
  -- 不会因为已有前台账号登记了所属苗圃而启动失败（第 10 节）。已是新定义时跳过。
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_supervisor'
             AND pg_get_constraintdef(oid) NOT LIKE '%front%') THEN
    ALTER TABLE accounts DROP CONSTRAINT accounts_nursery_supervisor;
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR role IN ('front', 'supervisor'));
  END IF;
END $$;
```

| 表／列 | 字段级说明 | 来源 |
| --- | --- | --- |
| `receipt_records.order_id` | 寄养单当前单号；随单子删除（测试苗圃清理）而删除，随转苗圃改号而改号 | FR-039、A-4 |
| `receipt_records.seq` | 这张单的第几次生成，从 1 起，每次取“这张单现有最大 `seq` + 1”（在锁住单子之后取，没有并发重号）；删除旧记录后不回收，因此 `seq` 越大越新 | FR-036、FR-037（最近的在前） |
| `receipt_records.generated_at` | 生成时刻 = 请求的业务时钟 `clock.businessNow`（测试时钟 `X-Test-Now` 可覆盖，见 7.4）；存完整时刻，显示时按苗圃时区到分钟 | FR-005、假设 1 |
| `receipt_records.generated_by_login`、`generated_by_name` | 当前会话账号的登录名与姓名，不从请求读取；不设指向 `accounts` 的外键（与 `pickup_notices`、`order_pauses` 等记录操作人的做法相同，账号删除后记录仍在） | FR-005、SEC-4、FR-037（“姓名（账号）”） |
| 约束 `accounts_nursery_supervisor` | 新定义 `nursery IS NULL OR role IN ('front','supervisor')`；格式约束 `accounts_nursery_format`、角色约束 `accounts_role_allowed` 不变 | BR-4、FR-050、FR-053 |

- 每张单最多 3 行：生成事务插入新行后执行 `DELETE FROM receipt_records WHERE order_id = $1 AND seq <= $2 - 3`（`$2` 为新行的 `seq`），同一事务提交（FR-036、AC-114）。
- 不加索引：主键 `(order_id, seq)` 已覆盖按单子取最近几条（`ORDER BY seq DESC LIMIT 3`）。
- 不给 `orders` 加列，不改任何已有数据；`accounts` 只换一条约束的定义，已有行都满足新定义（原来只有主管有所属苗圃）。

## 4. 规则的实现口径

### 4.1 能否生成 `receiptDenied(account, order, today)`（`src/domain/receipt.mjs`；FR-002、FR-003、AC-104、P-1）

按顺序判断，返回第一个成立的，都不成立返回 `null`：

| 顺序 | 条件 | 返回 |
| --- | --- | --- |
| 1 | `account.role === 'finance'` | `{ reason: 'finance' }` |
| 2 | `account.role` 为 `front` 或 `supervisor`，且 `account.nursery` 为空 | `{ reason: 'no_nursery' }` |
| 3 | `orderStatus(order, today).code === 'voided'` | `{ reason: 'voided' }` |
| 4 | `orderStatus(order, today).code === 'closed'` | `{ reason: 'closed', checkOut: order.checkOut }` |
| 5 | `order.nursery !== account.nursery`（寄养单**当前**所在苗圃，区分大小写） | `{ reason: 'other_nursery', orderNursery: order.nursery, accountNursery: account.nursery }` |

- 状态用现有 `orderStatus` 按“今天”当场算出，可生成的就是 `boarding`、`awaiting_pickup`、`custody`、`pending_disposal`（BR-1）。
- 会话中的账号已带 `nursery`（`app.mjs` 的 `authenticate` 从库读出，现状“当前账号”一条），前台登记后下一次请求即生效，不需要重新登录（FR-054）。

### 4.2 生成事务 `generateReceipt(pool, id, account, ctx)`（`src/db/repo.mjs`；FR-005、FR-006、FR-036、FR-041）

`ctx = { today, now, actor: { login, name } }`（与现有写操作同一个 `ctxOf`）。在 `withTransaction` 中：

1. `lockOrder(client, id)`：不存在 → `{ error: 'not_found' }`；是停用单号 → `{ error: 'number_retired', … }`（现有函数）。
2. `receiptDenied(account, order, ctx.today)` 不为空 → `{ error: 'receipt_not_allowed', ...denied }`，不写任何东西。在锁内判断，防止同时作废或出园。
3. `SELECT coalesce(max(seq), 0) + 1 AS seq FROM receipt_records WHERE order_id = $1`。
4. `INSERT INTO receipt_records (order_id, seq, generated_at, generated_by_login, generated_by_name) VALUES ($1, $2, $3, $4, $5)`，`$3 = ctx.now`。
5. `DELETE FROM receipt_records WHERE order_id = $1 AND seq <= $2 - 3`。
6. 返回 `{ ok: true, order, record: { seq, at: ctx.now, byLogin, byName } }`。

任一语句出错：`withTransaction` 回滚并抛出，路由不捕获，按现有统一处理返回 500 `internal_error` 并记 `http.unhandled_error`（level `error`）。回滚后这次既没有记录也没有凭条（R11、AC-103）。不改 `orders` 及其他任何表（FR-007、AC-113）。

只读：`listReceiptRecords(q, orderId)` → `SELECT seq, generated_at, generated_by_login, generated_by_name … ORDER BY seq DESC LIMIT 3`；`latestReceiptRecord(q, orderId)` → 同上 `LIMIT 1`，没有时 `null`。

### 4.3 凭条内容（`receiptView(order, record, timeZone)`；BR-3、FR-023～FR-025、FR-030）

| 字段 | 取值 |
| --- | --- |
| `orderId` | `order.id`（当前单号；按停用单号请求时在路由里已被 404/409 挡住） |
| `receiptNo` | `` `PZ-${order.id}` `` |
| `last4` | `order.id.slice(-4)`（最后 4 个字符，旧单号同样，A-1） |
| `generatedAt` | `record.at` 的 ISO 8601 UTC 字符串（交接时点） |
| `timeZone` | 服务配置的苗圃时区（`config.timeZone`，即 `AIDH_CONFIG_NURSERY_TIME_ZONE`） |
| `pickupDate` | `order.pickupDate`（`YYYY-MM-DD`） |
| `potCount` | `order.pots.length` |
| `pots` | `order.pots` 按 `seq` 升序（与详情页相同，`loadOrder` 已按 `seq` 排序），每项 `{ seq, diameterCm }`，`diameterCm` 用现有 `formatDecimal(pot.diameterCm)`（与详情页 `potView` 同一写法，A-2） |
| `fileName` | `` `${order.id}_hx.html` `` |

不带客户、苗圃、操作人、日单价、金额（FR-028、AC-105、SEC-2）。

### 4.4 日期时间文字（`receipt-doc.mjs`；FR-029、R4）

- `handoverText(at, timeZone)`：`new Intl.DateTimeFormat('zh-CN', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at))`，取 year、month、day、hour、minute 拼成 `` `${y}年${m}月${d}日 ${HH}:${mm}` ``，例：`2027-06-20T06:32:59Z`、`Asia/Shanghai` → `2027年6月20日 14:32`（秒舍去，不进位）。
- `longDate('2027-07-20')`：同样用 `Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', year, month, day })`（现有 `format.mjs` 对日历日的做法）拼成 `2027年7月20日`；用于约定取回日、已结束原因中的出园日、详情页生成记录的日期部分。
- 详情页“凭条生成记录”的生成时刻用同一个 `handoverText`，时区取详情响应的 `receipt.timeZone`。
- 浏览器用浏览器自带的 `Intl.DateTimeFormat`；服务端拼下载文件时用 Node.js 自带的同一个标准接口、同一段代码，不引入任何日期库（第 12 节 D-4）。

### 4.5 凭条元素树 `receiptTree(receipt, el)`（FR-020～FR-028、LF-004）

`el(tag, attrs, ...children)` 与现有 `dom.h` 同签名。结构固定为（类名供样式与测试使用，见 7.2）：

```
article.rc（单号长于 12 个字符时为 article.rc.rc-long，见 4.6） [aria-label="盆栽交接凭条"]
  section.rc-keep [aria-label="留存联"]
    div.rc-head：span.rc-part「留存联 · 苗圃留存」 + span.rc-no「PZ-{单号}」
    h2.rc-title「盆栽交接凭条」
    dl.rc-kv：dt「交接时点」 dd.rc-time「{handoverText}」
              dt「寄养单号」 dd.rc-id「{单号}」
              dt「盆数」     dd.rc-count「{n} 盆」
    div.rc-pots-h「每盆盆径」
    ul.rc-pots：li × n（span「第 {seq} 盆」 + span「{盆径} 厘米」），两列网格，按 seq 升序
  div.rc-tear「沿此撕开」（两侧为虚线，见 receipt.css）
  section.rc-give [aria-label="交接联"]
    div.rc-part「交接联 · 客户保留」
    dl.rc-kv：dt「单号后四位」 dd.rc-last4「{后四位}」
              dt「约定取回日」 dd.rc-pickup「{longDate}」
  footer.rc-foot「凭此联取回盆栽，遗失请到前台补打」
```

- 不印金额、条码、客户、苗圃、操作人（FR-028）。
- 下载文件 `receiptFileHtml(receipt, css)`：

  ```
  <!doctype html>
  <html lang="zh-CN">
  <head><meta charset="utf-8"><title>〔寄养〕盆栽交接凭条 · {单号}</title>
  <style>{receipt.css 全文}
  {receiptPageRule(receipt)}</style></head>
  <body class="rc-file">{receiptTree(receipt, htmlEl)}</body></html>
  ```

  `htmlEl` 对文字转义 `& < > " '`，对属性值同样转义，属性名与标签名只用代码中的常量。没有 `<script>`、`<link>`、`<img>`，不引用任何地址（AC-117）。
- 凭条页：`receiptTree(receipt, h)` 挂到页面上；同时用 CSSOM 把 `receiptPageRule(receipt)` 插入 `receipt.css` 样式表（`sheet.insertRule`）。现有页面的 `Content-Security-Policy: default-src 'self'` 不拦截 CSSOM 插入，已在第 13 节实验中确认。

### 4.6 打印版式（`receipt.css`、`receiptPageHeightMm`；FR-031、FR-032、AC8、LF-005）

- 纸宽 76 毫米，四周页边距 5 毫米，可印宽度 66 毫米：`.rc { width: 66mm; }`，`@page { margin: 5mm; }` 写在 `receipt.css`；纸长由 `receiptPageRule` 给出 `@page { size: 76mm {H}mm; margin: 5mm; }`。
- 字体栈：`.rc { font-family: "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif; }`（FR-032）。
- **纸长可算**：凭条内所有竖向尺寸（行高、外边距、内边距、线宽）在 `receipt.css` 中用毫米写死；**凭条内每一行都不换行**：`.rc *` 一律 `white-space: nowrap`，每行（首行、`dt/dd` 取值行、盆径行、撕线、交接联各行、页脚）用固定的 `height` 与 `line-height`（毫米），所以一行的高度与文字长短、字体都无关。`receipt-doc.mjs` 中同一组常量 `RECEIPT_LAYOUT_MM = { fixed, potRow, longExtra, slack }` 给出 `H = 2 × 5 + fixed + ceil(n / 2) × potRow + (long ? longExtra : 0) + slack`。两处的数字由 E-3 守护；`slack` 取 4 毫米，防止取整误差多出一页。
- **长单号的排法**（审查意见 4）：苗圃代码最长 16 位，系统单号最长 24 个字符，“PZ-”编号最长 27 个字符，在 66 毫米宽的一行里与“留存联 · 苗圃留存”放不下。不换行、不截断、不省略（单号与编号是凭条要印的信息，FR-022、FR-023），按单号长度在两种固定排法中选一种：
  - `isLongId(id)` = `id.length > 12`（12 个字符即 4 位苗圃代码的系统单号，如 `JY27TVQS0001`；2 位代码的单号 10 个字符，旧单号 `QS-7`、`T001234` 都不长）。
  - 普通排法（`article.rc`）：首行左“留存联 · 苗圃留存”、右 `PZ-{单号}`；“寄养单号”的 `dt` 与 `dd` 同一行。字号：首行 2.8 毫米，取值 3.2 毫米。
  - 长排法（`article.rc.rc-long`）：首行改为固定高度的两行——第一行“留存联 · 苗圃留存”，第二行 `PZ-{单号}` 靠右（仍在凭条右上角，在标题之上）；“寄养单号”一项 `dt` 在上、`dd` 在下各占一行；这两处的单号字号为 2.4 毫米，`font-variant-numeric: tabular-nums`。按每字符最宽 0.95 em 估算，27 个字符 × 0.95 × 2.4 毫米 = 61.6 毫米 < 66 毫米，换用任何后备字体都放得下。多出的两行高度即 `longExtra`。
  - 交接联只印后四位、页脚为固定 16 个字，普通字号即放得下，不随单号长度变化。
- **凭条页打印时只印凭条纸面**（审查意见 1）：凭条页 `main` 的子元素固定为 `nav.crumb`（面包屑）、`div.receipt-tools`（操作区）、`div.paper`（纸面，内为 `.rc`），见 6.2；凭条页骨架 `receipt.html` 的 `body` 固定带类 `receipt-page`（写在静态 HTML 里，第 2 节第 4 步），显示凭条时脚本再给 `body` 加类 `has-receipt`；下面的打印规则要求两个类同时存在（`receipt-page` 把规则限定在凭条页，`has-receipt` 保证不能生成凭条、没生成过时的提示页照常打印），E-3 断言打印时面包屑等不可见，漏掉任一个类即失败。`receipt.css` 中：

  ```css
  @media print {
    html, body.receipt-page.has-receipt { margin: 0; padding: 0; background: none; }
    body.receipt-page.has-receipt > :not(main),
    body.receipt-page.has-receipt main > :not(.paper) { display: none !important; }
    body.receipt-page.has-receipt main,
    body.receipt-page.has-receipt .paper { margin: 0; padding: 0; max-width: none; width: auto; border: 0; box-shadow: none; background: none; }
    .rc { margin: 0; border: 0; box-shadow: none; }
    body.rc-file { margin: 0; padding: 0; }
  }
  ```

  这样打印时面包屑、标题、提示条、按钮、说明都不印；现有 `style.css` 给 `main` 的 `margin: 20px auto 48px; padding: 0 24px` 在打印时被归零，凭条左上角落在纸边 5 毫米处、宽 66 毫米、右边到 71 毫米为止，不被浏览器缩小（第 13 节实验 3 实测了改前与改后）。凭条本身任何时候都不带阴影、边框、参考线（A-6 中原型的“页边距参考线”不做）。
- 屏幕上凭条页按实际尺寸画出 76 毫米宽的白纸（与原型相同的观感），纸面的阴影与内边距只在屏幕样式里（`@media screen`），不进打印、不进下载文件（下载文件 `body.rc-file` 在屏幕上只留 5 毫米内边距，打印时为 0）。

### 4.7 账号所属苗圃（`accounts.mjs`、`repo.upsertAccount`、`scripts/accounts.mjs`；FR-050～FR-053、AC-109～AC-111）

| 情况 | 保存结果 | 脚本输出（stdout）／提示（stderr、退出码） |
| --- | --- | --- |
| `--role front --nursery QS` | 所属苗圃 `QS` | “已新建账号 {账号}（前台），所属苗圃 QS”或“已更新账号 …” |
| `--role front`，原为前台或主管 | 保留原值 | 有值“…（前台），所属苗圃 {代码}”，没有“…（前台），没有登记所属苗圃” |
| `--role front`，新建 | 空 | “已新建账号 {账号}（前台），没有登记所属苗圃” |
| `--role front`，原为财务 | 空（财务不可能有值） | “…（前台），没有登记所属苗圃” |
| `--role supervisor` 各情况 | 与前台完全相同（主管的现有行为不变） | 现有写法不变 |
| `--role finance` | 一律清空 | “已新建账号 {账号}（财务）”或“已更新账号 {账号}（财务）”，不带所属苗圃 |
| `--role finance --nursery …` | 不保存，账号不变 | stderr“只有前台和主管可以设定所属苗圃（--nursery）。”，退出码 2 |
| `--nursery` 格式不对（前台或主管） | 不保存 | stderr“所属苗圃须为苗圃代码（大写字母或数字，2～16 位）。”，退出码 2 |

- `upsertAccount` 的 SQL：`keep = role ∈ {front, supervisor} 且 nursery === undefined`；写入值 = 角色为前台或主管且 `nursery` 为字符串时取它，否则 `NULL`；冲突更新时 `nursery = CASE WHEN keep AND accounts.role IN ('front','supervisor') THEN accounts.nursery ELSE EXCLUDED.nursery END`。
- 测试造数入口 `POST /api/test/accounts` 用同一个 `upsertAccount`，规则相同，另外仍只接受 `T` 开头的测试苗圃（7.4）。
- 密码读法、参数不对退出码 2、保存失败退出码 1 不变（AF-2）。

## 5. 接口契约

契约写进 `docs/api.md` 新增的第 8 节（全文即本节）。共同约定（错误体、401、日志）沿用现状“HTTP 共同约定”。三个凭条接口都**不接受任何查询参数**：路由声明 `query: []`，带任何参数（未识别的名字、重复、空值）都由现有 `readQuery` 返回 400 `invalid_query`，`params: [{ name, reason }]`，不回显原值，在查库与写库之前返回，不返回凭条、不记生成记录（FR-044、AC-108；与本服务其他 `/api/v1` 接口一致）。

### 5.1 `GET /api/v1/orders/{id}` 详情（改动：加顶层 `receipt`）

响应由 `{ today, order, permissions }` 变为 `{ today, order, permissions, receipt }`；`order`、`permissions` 的已有字段一律不变（现有测试对 `permissions` 有逐字比较，所以凭条的权限不放进 `permissions`）。

```
receipt = {
  canGenerate: boolean,                 // receiptDenied(...) === null
  deniedReason: null | "finance" | "no_nursery" | "voided" | "closed" | "other_nursery",
  accountNursery: string | null,        // 当前账号的所属苗圃（财务为 null）；页面拼“别的苗圃”原因用
  timeZone: string,                     // 苗圃时区，页面显示生成时刻用
  records: [                            // 最近的在前，最多 3 条；没有生成过为 []
    { at: string /* ISO 8601 UTC */, byName: string, byLogin: string }
  ]
}
```

- 已结束原因用的出园日取 `order.checkOut`，别的苗圃原因用的单子苗圃取 `order.nursery`（都是现有字段）。
- 所有能打开详情的账号都返回 `records`（财务、别的苗圃、没有所属苗圃的账号，已结束、已作废的单子都照常返回，FR-038）。
- 停用单号、不存在的单号：现有 404 不变，不带 `receipt`。

### 5.2 `Receipt` 对象

```
Receipt = {
  orderId: "JY27QS0008",
  receiptNo: "PZ-JY27QS0008",
  last4: "0008",
  generatedAt: "2027-06-20T06:32:10.000Z",   // 交接时点（最近一次生成的时刻）
  timeZone: "Asia/Shanghai",
  pickupDate: "2027-07-20",
  potCount: 2,
  pots: [ { seq: 1, diameterCm: "40" }, { seq: 2, diameterCm: "25" } ],
  fileName: "JY27QS0008_hx.html"
}
```

### 5.3 `POST /api/v1/orders/{id}/receipts` 生成凭条

- 请求：`Content-Type: application/json`，请求体内容忽略（与转待处置、撤销暂停相同，防跨站表单提交）。
- 成功：201 `{ receipt: Receipt }`，`generatedAt` 为这次生成的时刻；同一事务已记下一条生成记录、只留最近 3 条。
- 判断顺序（同一请求有多个问题时返回第一个）：

| 顺序 | 状态 | `code` | 场合与附加字段 | `message` |
| --- | --- | --- | --- | --- |
| 1 | 401 | `unauthenticated` | 未登录（现有） | 现有 |
| 2 | 400 | `invalid_query` | 带了任何查询参数 | 现有“查询条件不合要求：…” |
| 3 | 403 | `forbidden` | 财务账号：现有 `denyFinance(account, res)`，`reason: "finance_read_only"`（审查意见 3，与其他写操作同一判断，在读请求体与查库之前） | 现有“财务账号不能办理寄养单业务。” |
| 4 | 415 | `unsupported_media_type` | 不是 `application/json` | 现有 |
| 5 | 404 | `not_found` | 单号不存在 | “寄养单不存在。” |
| 5 | 409 | `number_retired` | 停用单号，带 `currentId`（现有写操作的做法） | 现有 |
| 6 | 403 | `receipt_not_allowed` | `reason: "no_nursery"` | “你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。” |
| 6 | 409 | `receipt_not_allowed` | `reason: "voided"` | “这张单已作废，不能生成凭条。” |
| 6 | 409 | `receipt_not_allowed` | `reason: "closed"`，带 `checkOut` | “这张单已结束（{出园日，如 2027年6月2日}出园结算），不能生成凭条。” |
| 6 | 403 | `receipt_not_allowed` | `reason: "other_nursery"`，带 `orderNursery`、`accountNursery` | “这张单在苗圃 {单子苗圃}，你的账号所属苗圃是 {账号苗圃}，只能为本苗圃的寄养单生成凭条。” |
| 7 | 500 | `internal_error` | 保存生成记录出错（整个回滚，没有记录也没有凭条） | 现有“系统出错了，请稍后再试。” |

  第 6 行的先后即 4.1 去掉“财务”后的顺序（财务已在第 3 行被 `denyFinance` 拒绝，事务内的 `receiptDenied` 对财务仍返回 `finance`，只作兜底，不会走到）；`message` 与凭条页上的原因句相同（不带“生成凭条：”前缀，A-5），由 `receiptDenyText` 生成。消息中的出园日用 `longDate` 在服务端生成。
- 本接口加入 `tests-integration/finance.test.mjs` 的写操作清单 `WRITES`（8.4），与其他写操作一起证明“财务 403 `finance_read_only`、带查询参数 400、单子不变”。

### 5.4 `GET /api/v1/orders/{id}/receipt` 读最近一次生成的凭条（只读）

- 成功：200 `{ receipt: Receipt }`，`generatedAt` 为这张单最近一条生成记录的时刻；不写库（FR-012）。
- 判断顺序：401 → 400 `invalid_query` → 404 `not_found`（停用单号另带 `currentId`、`movedOn`，消息“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}。”，即现有只读接口的 `sendNotFound`）→ 403/409 `receipt_not_allowed`（4.1 的完整顺序：财务 `reason: "finance"`，消息“财务账号只能查看，不能生成凭条。”，其后同 5.3 第 6 行）→ 404 `receipt_not_generated`“这张单还没有生成过凭条。”（FR-014：能生成但从没生成过）。
- 不能生成的账号或单子拿不到任何寄养信息：拒绝在读生成记录之前返回，错误体只有上表的字段（FR-040、SEC-2）。
- 能否读取只按**当前**账号与单子**当前**状态（`receiptDenied` 现算）判断，与以前是否生成过、最近一条记录是谁生成的无关：以前生成过凭条的单子出园或作废后，读凭条与下载同样被拒绝（AC3 细化；审查意见 2，I-3、E-6 守护）。实现上先判断、后读记录，不得“先找最近一条记录再判断”。

### 5.5 `GET /api/v1/orders/{id}/receipt/file` 下载凭条文件（只读）

- 判断顺序与错误体同 5.4（错误为 JSON）。
- 成功：200，正文为 `receiptFileHtml(receipt, receipt.css)`（4.5），与 5.4 同一时刻读出的同一张凭条。响应头：

| 头 | 值 |
| --- | --- |
| `Content-Type` | `text/html; charset=utf-8` |
| `Content-Disposition` | `attachment; filename="{ASCII 文件名}"; filename*=UTF-8''{encodeURIComponent(fileName)}`；ASCII 文件名把 `fileName` 中 `[^A-Za-z0-9._-]` 换成 `_`（系统给号的单号本来就是 ASCII，两者相同） |
| `X-Receipt-Ver` | `1`（成功与失败的响应都带，组织经验“凭条文件接口的版本头”） |
| `Cache-Control` | `no-store` |
| `X-Content-Type-Options` | `nosniff` |
| `Content-Security-Policy` | `default-src 'none'; style-src 'unsafe-inline'` |

- 不写库（下载不另记生成记录，FR-012、AC2 细化）。

### 5.6 页面路由（`docs/api.md` 第 5 节加一行）

`GET /orders/{id}/receipt` → `src/web/receipt.html`（不含数据的骨架，`auth: 'page'`：未登录 302 到 `/login?reason=required&next=…`，与现有页面相同，FR-043）。页面路由不校验查询参数（现状）。

### 5.7 改动的已有接口

| 接口 | 改动 |
| --- | --- |
| `GET /api/v1/orders/{id}` | 加顶层 `receipt`（5.1） |
| `POST /api/test/accounts`（只在测试环境） | `nursery` 可与 `front` 或 `supervisor` 一起给，仍只能是 `^T[0-9A-Z]{3,15}$`；不合要求 422“只有前台和主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。”；不带这个键时前台、主管保留原值，`null` 清除；财务带非 `null` 值 422。返回的 `account` 仍为现有 `accountView`（前台不带 `nursery`） |
| `GET /api/v1/me`、登录 | 不变：`Account` 形状不变，前台不返回 `nursery`（第 12 节 D-6） |

### 5.8 错误码（`docs/api.md` 1.3 节表格加两行）

| 状态 | `code` | 场合 |
| --- | --- | --- |
| 403 / 409 | `receipt_not_allowed` | 不能生成凭条；`reason` 为 `finance`（只出现在两个读接口；生成接口对财务返回现有 403 `forbidden`／`finance_read_only`）、`no_nursery`、`other_nursery`（403）或 `voided`、`closed`（409），附加字段见 5.3、5.4 |
| 404 | `receipt_not_generated` | 读凭条或下载时，这张单还没有生成过凭条 |

## 6. 页面

### 6.1 寄养单详情页（`src/web/js/order.mjs`；FR-001～FR-004、FR-037、FR-038、LF-001、LF-002）

- **按钮**：`headActions` 最后（“作废”之后；已作废时“作废”不显示，“生成凭条”仍在最后）加：
  - 能生成：`<button type="button" class="btn">生成凭条</button>`。点击后按钮禁用、文字改为“正在生成…”，调 `POST /api/v1/orders/{id}/receipts`：
    - 201：`setFlash('已生成凭条，交接时点 {handoverText}，已记入这张单的凭条生成记录。')`，`location.assign('/orders/{id}/receipt')`（同一标签页，不调 `print`）；
    - 403/409 `receipt_not_allowed`、403 `forbidden`（`finance_read_only`，正常情况下财务的按钮是禁用的，不会发出）、404、409 `number_retired`：直接 `location.assign('/orders/{id}/receipt')`，由凭条页按当时的情况显示原因（与直接打开地址相同）；
    - 其他（500、网络出错）：在 `sessionStorage` 记 `boarding.receiptFailed = {id}`，再 `location.assign('/orders/{id}/receipt')`，凭条页显示生成失败与“重试”（FR-006）。
  - 不能生成：现有的 `disabledBtn('生成凭条', 原因句)`。
- **原因**（`#action-notes`）：财务只显示改过的 `FINANCE_NOTE`（句末“、生成凭条”）；其他账号在现有原因之后加一行 `生成凭条：{原因句}`（6.3）。几种原因同时成立时只写第一种（`deniedReason` 已按顺序给出）。
- **凭条生成记录**：`grid2` 右栏改为一个 `div`，内放现有“盆栽”一块，下面紧接新的一块：
  - `section.card#receipt-records[aria-label="凭条生成记录"]`，标题 `h2`“凭条生成记录”；
  - 有记录：表格 `table[aria-label="凭条生成记录"]`，表头“生成时刻”“操作人”，每行 `handoverText(at, receipt.timeZone)` 与“{byName}（{byLogin}）”，按接口顺序（最近的在上）；表下 `p.muted.small`“只保留最近 3 次生成记录，更早的不再显示。”；
  - 没有记录：只有 `p.muted`“还没有生成过凭条。”。
  - 财务、别的苗圃、没有所属苗圃的账号，已结束、已作废的单子一样显示，没有任何操作（只读）。

### 6.2 凭条页 `/orders/{id}/receipt`（`src/web/receipt.html`、`src/web/js/receipt.mjs`；FR-010～FR-014、FR-040、FR-042、FR-060、LF-003～LF-008）

页面载入后：读出并删除 `sessionStorage` 中的 `boarding.receiptFailed`（只认等于本单号的），再：

1. 有失败标记 → 画“生成失败”（下表第 5 行），不请求凭条。
2. 否则 `GET /api/v1/orders/{id}/receipt`，按结果画：

| 情况 | 画面（自上而下） | 标签页标题 |
| --- | --- | --- |
| 200 | `main` 的子元素依次为：`nav.crumb` 面包屑“寄养单 › {单号} › 交接凭条”；`div.receipt-tools` 中 `h1`“盆栽交接凭条 · {单号}”、提示条（有 flash 时为 flash 文字，`role="status"`；没有时为“这是这张单最近一次生成的凭条（交接时点 {handoverText}）。刷新或重新打开本页不算再次生成；要补打新的凭条，请回详情页再点“生成凭条”。”）、按钮“打印”（`#receipt-print`，调 `window.print()`）、按钮“下载留底（{fileName}）”（`#receipt-download`）、链接“返回寄养单详情”、说明 `#receipt-note`“打印与下载都不算再次生成，不另记生成记录。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。”、下载结果 `#receipt-download-status`（`role="status"`）；`div.paper` 中为 `receiptTree(receipt, h)`。`main` 中不放其他元素，`body`（骨架中已带 `receipt-page`）加类 `has-receipt`（打印规则据此只留纸面，4.6） | 〔寄养〕盆栽交接凭条 · {单号} |
| 403/409 `receipt_not_allowed` | 面包屑；`div.card`：`h1`“不能生成凭条”、`p#receipt-reason`{原因句，不带前缀}、`p.muted`“没有生成凭条，也没有生成下载文件，没有留下生成记录。”、链接“返回寄养单详情”。不显示任何寄养信息（FR-040、LF-006） | 同上 |
| 404 `receipt_not_generated` | 面包屑；`div.card`：`h1`“这张单还没有生成过凭条”、`p`“请在寄养单详情页点“生成凭条”。”、链接“返回寄养单详情”（LF-007） | 同上 |
| 404 带 `currentId` | 沿用 `sub-page.mjs` 的停用单号画法：“单号已停用”“单号 {原单号} 已于 {日期}转苗圃改为 {当前单号}。”与链接“查看 {当前单号}”（FR-042） | 〔寄养〕盆栽交接凭条 · {原单号} |
| 生成失败 | 面包屑；`div.alert.err#receipt-error[role="alert"]`：`b`“凭条没有生成。”+“保存生成记录时出错，这次没有记下，也没有凭条可打印或下载。请重试。”；按钮“重试”（主按钮，`#receipt-retry`）与链接“返回寄养单详情”；没有凭条（LF-008） | 同上 |
| 404 其他、其他错误 | 沿用 `pageError`：“没有这张寄养单”或“加载失败” | 同上 |

- **重试**：按钮禁用、文字“正在生成…”，调 `POST …/receipts`：201 → 设 flash 后 `location.replace('/orders/{id}/receipt')`；`receipt_not_allowed` 等 → 按上表重画；403 `forbidden`（`finance_read_only`）→ 按“不能生成凭条”画，原因句用 `receiptDenyText({ reason: 'finance' })`（R9 财务一句）；仍失败 → 保留失败画面，按钮恢复。每次点击成功才记一条（FR-006“点重试算重新生成一次”）。
- **下载**：`fetch('/api/v1/orders/{id}/receipt/file', { credentials: 'same-origin' })`；200 → `blob()`，用 `URL.createObjectURL` 建 `a[download="{fileName}"]` 点击下载（现有导出 Excel 的同一做法），`#receipt-download-status`“已下载 {fileName}。”；401 → 转登录页（现有 `loginUrl`）；其他 → `#receipt-download-status` 改为 `role="alert"` 写“没有下载：{错误 message}”。
- **打印**：只调 `window.print()`，不自动弹出（R1）；打印内容由 `receipt.css` 的打印规则限定为凭条（4.6）。页面打开时用 CSSOM 插入这张凭条的 `@page` 纸长（4.5）。
- 标签页标题一律以“〔寄养〕”开头（FR-013、AC10）；骨架里的初始标题为“〔寄养〕盆栽交接凭条”。
- 原型中只用于演示的内容不做（A-6）：演示条、账号切换、“待定 Rn”、绿色“新增”框、页边距参考线勾选框、顶栏“所属苗圃”字样。

### 6.3 文字（集中在 `receipt-doc.mjs`；FR-003、FR-040、A-5、R9）

| `deniedReason` | 原因句（凭条页、接口 `message`） | 详情页 `#action-notes` 中的一行 |
| --- | --- | --- |
| `finance` | 财务账号只能查看，不能生成凭条。（凭条页与两个读接口的 `message`；生成接口对财务返回现有的“财务账号不能办理寄养单业务。”，页面不显示它，改显示本句） | 不另加行；整句为“财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条。” |
| `no_nursery` | 你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。 | 生成凭条：{原因句} |
| `voided` | 这张单已作废，不能生成凭条。 | 同上 |
| `closed` | 这张单已结束（{longDate(checkOut)}出园结算），不能生成凭条。 | 同上 |
| `other_nursery` | 这张单在苗圃 {order.nursery}，你的账号所属苗圃是 {accountNursery}，只能为本苗圃的寄养单生成凭条。 | 同上 |

禁用的“生成凭条”按钮 `title` 为原因句。凭条上的固定文字（标题、两联名称、“沿此撕开”、页脚）只在 `receiptTree` 里出现一次。

## 7. 可测性约定

沿用现状“可测性约定”“只供测试的入口与开关”的全部做法：接口契约在 `docs/api.md`（本次第 8 节）；开关 `AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`，不变）；造数 `POST /api/test/orders`、`POST /api/test/accounts`；清理 `DELETE /api/test/nurseries/{code}`（生成记录随单子级联删除）、`DELETE /api/test/accounts/{login}`；测试时钟 `X-Test-Now`。不新增造数入口、开关或令牌：生成记录只经正式接口 `POST /api/v1/orders/{id}/receipts` 产生。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 能否生成与原因 | 页面：详情按钮“生成凭条”可用／禁用，`#action-notes` 中“生成凭条：…”一行（财务为整句末尾“、生成凭条”）；接口：详情 `receipt.canGenerate`、`receipt.deniedReason` | `true`／`false`；`null`、`finance`、`no_nursery`、`voided`、`closed`、`other_nursery` |
| 账号所属苗圃（前台、主管） | 接口：详情 `receipt.accountNursery` | 苗圃代码或 `null` |
| 生成记录 | 页面：详情 `#receipt-records` 表格“凭条生成记录”的行；接口：详情 `receipt.records`（`at`、`byName`、`byLogin`，最近的在前） | 0～3 条 |
| 最近一次生成的凭条 | 页面：`/orders/{id}/receipt`；接口：`GET /api/v1/orders/{id}/receipt` 的 `receipt`（`generatedAt` 即交接时点） | `Receipt`；没生成过为 404 `receipt_not_generated` |
| 下载文件 | `GET /api/v1/orders/{id}/receipt/file` 的正文与响应头（`X-Receipt-Ver`、`Content-Disposition`） | HTML 文件 |

### 7.2 关键控件（角色与可见名称）

- 详情页：按钮“生成凭条”（能生成时为 `button`，不能生成时为禁用的 `button`，`title` 为原因句）；原因区 `#action-notes`；区域“凭条生成记录”（`#receipt-records`，`section[aria-label]`）中的表格“凭条生成记录”（列“生成时刻”“操作人”）或文字“还没有生成过凭条。”。
- 凭条页：标题 `h1`“盆栽交接凭条 · {单号}”；提示条（`role="status"`）；按钮“打印”（`#receipt-print`）、按钮“下载留底（{单号}_hx.html）”（`#receipt-download`）、链接“返回寄养单详情”；下载结果 `#receipt-download-status`；凭条 `article`“盆栽交接凭条”（`.rc`），其中区域“留存联”“交接联”与类名 `.rc-no`（PZ 编号）、`.rc-title`、`.rc-time`（交接时点）、`.rc-id`、`.rc-count`、`.rc-pots li`、`.rc-tear`、`.rc-last4`、`.rc-pickup`、`.rc-foot`。
- 凭条页其他状态：标题“不能生成凭条”与 `#receipt-reason`；标题“这张单还没有生成过凭条”；`#receipt-error`（`role="alert"`）与按钮“重试”（`#receipt-retry`）；“单号已停用”与链接“查看 {当前单号}”。
- 下载文件：`<title>`“〔寄养〕盆栽交接凭条 · {单号}”，`body.rc-file` 中同样的 `.rc` 结构与类名。

### 7.3 测试身份（核验与冒烟用）

由部署声明 `testEnvironmentSetupCommands` 中的 `node scripts/test-env-setup.mjs` 经造数入口建立或更新（可重复执行、只建不清），固定登录名：

| 身份 | 登录名 | 所属苗圃 | `testIdentities` 机密名 | 本次用途 |
| --- | --- | --- | --- | --- |
| 前台，已登记所属苗圃 | `test-verify-qiantai` | `TVQS`（**本次新设**，原来没有） | `VERIFY_FRONT_PASSWORD` | AC1、AC2、AC4～AC10、AC15、AC16、AC12（打开别的苗圃的单） |
| 前台，没有登记所属苗圃 | `test-verify-qiantai-wu`（**新增**） | 无 | `VERIFY_FRONT_NO_NURSERY_PASSWORD`（**新增**） | AC13 |
| 主管，已登记所属苗圃 | `test-verify-zhuguan` | `TVQS` | `VERIFY_SUPERVISOR_PASSWORD` | AC11、AC12；造“已作废”“待处置”单子 |
| 主管，没有登记所属苗圃 | `test-verify-zhuguan-wu` | 无 | `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD` | AC13 |
| 财务 | `test-verify-caiwu` | 无 | `VERIFY_FINANCE_PASSWORD` | AC14、AC16（只读看记录） |

- 前台 `test-verify-qiantai` 登记 `TVQS` 只影响凭条：它看不到对账单、其他操作与以前相同（P-2），所以以前交付的核验用法不受影响。
- AC13 后半句“运维登记后该前台能生成”：核验用造数入口 `POST /api/test/accounts { login: "test-verify-…", role: "front", nursery: "T…" }` 模拟登记（与脚本调同一个 `upsertAccount`）；脚本本身的输出只能由集成测试证明（8.3）。

### 7.4 核验怎么造数（只经页面与公开接口）

1. 建单：`POST /api/test/orders`（带 `X-Test-Token`）在 `TVQS` 建本苗圃的单，在另一个 `T` 开头的苗圃（如 `TVLS` 或自取）建“别的苗圃”的单。例：`{ nursery: "TVQS", orderedOn: "2027-06-01", checkIn: "2027-06-01", pickupDate: "2027-07-20", pots: [{ diameterCm: "40", dailyPrice: "6.35" }, { diameterCm: "25", dailyPrice: "3.15" }] }`（不带 `id` 时系统给号）。AC4 的多盆可给 12 盆以上看两列与变长。
2. 设“今天”与生成时刻：页面与接口请求带 `X-Test-Token` 与 `X-Test-Now`。`X-Test-Now` 可写完整时刻（如 `2027-06-20T14:32:10+08:00`），它同时决定“今天”与生成记录的时刻；只写日期时取苗圃时区当天 12:00（现状）。AC9、AC16 连续生成 4 次时每次给不同的分钟。
3. 各状态（今天按需设定）：
   - 在养：`pickupDate` 晚于今天；待取：今天 ≥ `pickupDate`；代管：今天 ≥ 代管开始日（2027-03-01～2027-08-31 为约定取回日 + 6 天，2027-09-01 起 + 4 天，现状第 2 条）；
   - 待处置：沿用 006 计划 7.4 第 5 项的做法（约定取回日及以后记 2 次相差 ≥ 5 天的通知，代管满 30 个养护日后主管转待处置）；
   - 已结束：`POST /api/v1/orders/{id}/checkout { checkOut }`；已作废：主管 `POST /api/v1/orders/{id}/void { reason }`。
4. 转苗圃（AC-106）：今天设在养期间，`POST /api/v1/orders/{id}/move { toNursery }` 把一张 `TVLS` 的系统给号单转入 `TVQS`（转入苗圃须是系统中已有寄养单的苗圃）；转之前先用 `TVLS` 所属苗圃的账号生成一次（可经造数入口建一个所属苗圃为 `TVLS` 的 `test-verify-…` 前台）。
5. 读结果：详情 `receipt`、`GET …/receipt`、`GET …/receipt/file`；记录条数用详情 `receipt.records.length`。
6. 清理：`DELETE /api/test/nurseries/{code}`（单子、生成记录一起删）；自建的 `test-e2e-` 账号用 `DELETE /api/test/accounts/{login}`。`test-verify-` 账号不删。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`，不变），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。期望的日期时间文字用接口返回的 `receipt.timeZone` 与同一个 `receipt-doc.mjs` 算出，不另读环境变量。
- 新文件 `e2e/receipt.spec.mjs` 沿用 `e2e/support.mjs` 的夹具：`nursery()` 自取测试苗圃，`createAccount(…, { nursery })` 建一次性前台、主管、财务账号，`createSystemOrder` 建单，`loggedIn` / `setToday` 设测试时钟，结束时自动清理；用例互不依赖、可重复、可与其他文件并行。
- 打印版式（AC8）的测法：Chromium 中 `page.pdf({ preferCSSPageSize: true, printBackground: true })` 打印凭条页与下载文件，读出 PDF（`printBackground` 缺省为 `false`，不打开时下面的背景色矩形不会进 PDF；打开它不影响 `@page` 纸张尺寸、边距与排版，凭条本身不用背景色，产品打印结果不变）：
  - 页数与 `MediaBox`：只有 1 页、宽 215.4±0.5 pt（76 毫米）；
  - **凭条实际位置**（审查意见 1）：打印前用 `page.addStyleTag` 给 `.rc` 加一个只改背景色的规则 `.rc { background: #123456 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }`（背景不影响排版；强制按原色打印与上一条的 `printBackground: true` 双重保证该矩形进 PDF），再用上一条的参数打印；`e2e/support.mjs` 新增 `pdfFillBoxesMm(buffer, [0.0706, 0.2039, 0.3373])`：用 Node.js 自带 `zlib.inflateSync` 解开各内容流，按顺序累乘 `cm` 变换，找出填充色为该颜色之后的 `re` 矩形，换算成以纸面左上角为原点的毫米坐标。断言：这样的矩形只有一个（凭条没被分页）；左边 5±0.3 毫米、上边 5±0.3 毫米；右边 ≤ 71.3 毫米；宽 66±0.3 毫米（没有被浏览器缩小）；下边 ≤ 纸长 − 5 毫米。不引入新依赖（第 13 节实验 3 用同一读法实测过，实验时打开了背景打印，第 3 版补写进计划）；
  - `page.emulateMedia({ media: 'print' })` 后 `main` 中除 `.paper` 外的元素（面包屑、标题、提示条、按钮、说明）都不可见；凭条内每个元素 `scrollWidth ≤ clientWidth`（没有溢出），每个不换行的行高度等于样式表里的固定高度（没有换行）；
  - 从样式表读出 `@page` 规则的 `margin` 为 `5mm`（规则核对，位置由上面的 PDF 断言证明）。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 约 20 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 约 2 秒 |
| `build` | `node scripts/build-check.mjs`（会检查 `receipt.html` 引用的 `/assets/receipt.css`、`/assets/js/receipt.mjs` 存在） | 约 2 秒 |
| `developerTests` | `node --test tests/`（现有 225 个，本次约加 30 个） | 约 3 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/`（连 dev 库，每个文件用临时模式） | 约 2 分钟（本次新增文件约 15 秒） |
| `functionalTests` | `npm ci && npx playwright test`（平台在准备测试环境时对着测试环境执行） | 约 5 分钟（新增 `receipt.spec.mjs` 约 60 秒） |

### 8.2 用例与验收标准对应

单元测试（`tests/`）：

| 编号 | 文件 | 内容 | 覆盖 |
| --- | --- | --- | --- |
| U-1 | `receipt.test.mjs` | `receiptDenied`：五种原因各自成立；两两、三个同时成立时只返回顺序最前的（财务 + 已作废 → `finance`；没有所属苗圃 + 别的苗圃 → `no_nursery`；已作废 + 别的苗圃 → `voided`；已结束 + 别的苗圃 → `closed`）；在养、待取、代管、待处置且同苗圃 → `null`；苗圃代码大小写不同算别的苗圃 | FR-002、AC-104、AC1、AC3、AC11～AC14 |
| U-2 | `receipt.test.mjs` | `receiptView`：`receiptNo`、`last4`（系统单号与 `legacy` 单号如 `QS-7`、`T001234` 各一例）、`pots` 顺序与盆径写法（`40`、`35.5`）、`fileName`；对象中没有 `customer`、`nursery`、价格字段 | FR-022～FR-025、FR-030、A-1、A-2、AC-105 |
| U-3 | `receipt-doc.test.mjs` | `handoverText`：`2027-06-20T06:32:59Z`／`Asia/Shanghai` → `2027年6月20日 14:32`；跨日（`2027-06-20T16:05:00Z` → `2027年6月21日 00:05`）；`longDate('2027-07-20')` → `2027年7月20日` | FR-029、R4 |
| U-4 | `receipt-doc.test.mjs` | `receiptTree` + `htmlEl`：`isLongId` 的边界（10、12 个字符为普通，13、24 个字符为长）与对应类名 `rc-long`；文字逐字（标题、两联名称、“沿此撕开”、页脚、“{n} 盆”、“第 n 盆 … 厘米”）与先后；不含“元”、数字金额、条码元素（`svg`、`canvas`、`img`）、“苗圃”取值、客户字段；单号含 `<`、`&`、`"` 时被转义 | FR-020～FR-028、AC4～AC7、AC15、AC-105 |
| U-5 | `receipt-doc.test.mjs` | `receiptFileHtml`：`<title>` 为“〔寄养〕盆栽交接凭条 · {单号}”；`<style>` 中 `.rc` 的 `font-family` 以 `"Source Han Sans SC"` 开头；有 `@page { size: 76mm …mm; margin: 5mm; }`；没有 `<script`、`<link`、`src=`、`href=`、`url(` | FR-032～FR-034、AC10、AC-116、AC-117 |
| U-6 | `receipt-doc.test.mjs` | `receiptPageHeightMm`：1、2 盆相同，3 盆多一行；随盆数单调不减；长单号比同盆数的普通单号多 `longExtra`；`receiptPageRule(receipt)` 的写法 | FR-031、LF-005 |
| U-7 | `receipt-doc.test.mjs` | `receiptDenyText`：五种原因的原因句逐字；带前缀与不带前缀；`closed` 中的出园日写法；`FINANCE_NOTE` 新句逐字 | FR-003、FR-040、A-5、AC3、AC12～AC14 细化 |
| U-8 | `accounts.test.mjs`（改） | `accountNurseryProblem`：前台、主管带合格代码 → `null`；财务带 → `role_not_allowed`；格式不对 → `invalid_code` | FR-050、FR-052 |

集成测试（`tests-integration/`，真实 dev 库临时模式、进程内真实 HTTP）：

| 编号 | 文件 | 内容 | 覆盖 |
| --- | --- | --- | --- |
| I-1 | `receipt.test.mjs` | 已登记苗圃的前台、主管各对本苗圃在养、待取、代管、待处置单 `POST …/receipts` → 201，`generatedAt` 等于 `X-Test-Now` 给的时刻；库中多一行，`generated_by_login/name` 为会话账号（请求体里带 `login`、`name` 被忽略）；详情 `receipt.records[0]` 相同 | AC1、AC11、FR-005、SEC-4 |
| I-2 | `receipt.test.mjs` | 同一张单生成 4 次（4 个不同时刻）：库中只剩 3 行、`seq` 为 2～4；详情 `records` 为第 4、3、2 次，最近的在前 | AC16、AC-114、FR-036 |
| I-3 | `receipt.test.mjs` | 拒绝矩阵：财务（生成接口为 403 `forbidden`／`finance_read_only`，两个读接口为 `receipt_not_allowed`／`finance`）、没有所属苗圃的前台与主管、已作废、已结束、别的苗圃，以及几种同时成立的组合，三个接口的状态码、`code`、`reason`、附加字段与 `message` 逐字；**先生成过再变为不能生成**（审查意见 2）：本苗圃前台对一张单生成 1 次（`GET …/receipt` 200），再出园 → 同一前台 `GET …/receipt`、`GET …/receipt/file` 409 `closed`、`POST` 409；另一张生成 1 次后主管作废 → 同样 409 `voided`；这两张单的详情对前台、财务、别的苗圃前台都仍返回那 1 条记录；每次之后库中行数不变；`GET …/receipt` 的拒绝在“没生成过”之前返回；错误体中没有单号以外的寄养信息 | AC3、AC12～AC14、AC-104、FR-040、FR-041、SEC-1、SEC-2 |
| I-4 | `receipt.test.mjs` | `GET …/receipt`：没生成过 404 `receipt_not_generated`；生成后返回最近一次，连续读 3 次行数不变、`generatedAt` 不变；生成第二次后返回新的时刻，其余字段相同 | AC9、AC-101、AC-102、FR-012、FR-014 |
| I-5 | `receipt.test.mjs` | `GET …/receipt/file`：200 的 `Content-Type`、`Content-Disposition`（`JY…_hx.html`）、`X-Receipt-Ver: 1`、`Cache-Control: no-store`；正文等于用同一 `Receipt` 调 `receiptFileHtml` 的结果；正文中没有客户姓名、电话、“元”；下载后行数不变；拒绝与没生成过的响应也带 `X-Receipt-Ver: 1` | AC2、AC7、AC15、AC-115、FR-033～FR-035 |
| I-6 | `receipt.test.mjs` | 三个接口分别带 `?x=1`、`?a=1&a=2`、`?a=` → 400 `invalid_query`，`params` 正确、消息不含原值，行数不变 | AC-108、FR-044 |
| I-7 | `receipt.test.mjs` | 未登录：三个接口 401；`GET /orders/{id}/receipt` 302 到登录页（带 `next`）；`POST` 不是 `application/json` → 415 | AC-107、FR-043 |
| I-8 | `receipt.test.mjs` | 保存失败：在临时模式的 `receipt_records` 上建一个 `BEFORE INSERT` 时抛错的触发器 → `POST` 500 `internal_error`，库中行数不变、没有返回凭条；另建 `BEFORE DELETE` 抛错的触发器、对已有 3 条的单生成 → 500，仍是原来的 3 条（插入也回滚）；删掉触发器后重试 → 201、多一条 | AC-103、FR-006、R11 |
| I-9 | `receipt.test.mjs` | 系统给号单生成 1 次后转苗圃改号：详情（新单号）的 `records` 仍有那一条；新苗圃前台 `GET …/receipt` 的 `orderId`、`receiptNo`、`last4`、`fileName` 都是新单号；用原单号 `GET …/receipt` → 404 带 `currentId`、`POST` → 409 `number_retired` | AC-106、FR-030、FR-039、FR-042 |
| I-10 | `receipt.test.mjs` | 生成前后详情的 `order`（全部字段）与 `permissions` 逐字相同，列表 `counts` 相同 | AC-113、FR-007 |
| I-11 | `receipt.test.mjs` | 迁移：从本次之前的 `schema.sql`（截到“007”标记之前）建库，加一个前台、一个主管（带苗圃）→ 跑完整 `migrate` 两次（约束 `oid` 第二次不变）→ 前台可写入所属苗圃、财务写入被约束拒绝 → **再执行一次“007”之前的那段 SQL（模拟回退后的旧代码启动）不报错**，前台的所属苗圃仍在 | 第 3 节、第 10 节回退 |
| I-12 | `finance.test.mjs`（改） | 运维脚本：前台 `--nursery QS` 新建与更新的输出；前台不带 `--nursery` 保留；前台改主管、主管改前台保留并输出“，所属苗圃 QS”；改为财务清除、输出不带所属苗圃；再改回前台为“没有登记所属苗圃”；财务带 `--nursery` 退出码 2、提示逐字、账号不变；格式不对退出码 2 | AC-109～AC-111、FR-050～FR-053 |
| I-13 | `finance.test.mjs`（改） | 造数入口：前台带 `TQS1` → 200/201；前台、主管带 `QS`（非测试苗圃）→ 422 新提示；财务带 → 422；`null` 清除、不带保留 | 7.4；造数入口只碰测试苗圃的保护不变 |
| I-14 | `receipt.test.mjs` | 已登记苗圃的前台：`GET /api/v1/statements` 仍 403 `reason: "role"`；对别的苗圃的单记通知、登记暂停、出园、转苗圃与未登记时结果相同；`/api/v1/me` 的 `account` 逐字不变 | AC-112、P-2 |
| I-15 | `receipt.test.mjs` | 生成、读取、下载各一次后，收集到的日志行中没有客户姓名、电话、密码、Cookie，只有 `http.request`（路由模板，不含单号） | SEC-3 |

端到端（`e2e/receipt.spec.mjs`，对着测试环境的真实服务与浏览器）：

| 编号 | 内容 | 覆盖 |
| --- | --- | --- |
| E-1 | 已登记苗圃的前台打开本苗圃在养单详情：“生成凭条”是按钮行最后一个按钮；点击后同一标签页到 `/orders/{id}/receipt`（`page.on('popup')` 未触发、`window.print` 未被调用，先用 `addInitScript` 记录调用次数）；标签页标题、凭条各处文字（PZ 编号、标题、交接时点 = 点击时设的 `X-Test-Now`、单号、盆数、每盆盆径与详情页一致、后四位、约定取回日、撕线、页脚）；凭条上没有“元”、没有 `svg/canvas/img`、没有客户姓名与电话；点“打印”后 `window.print` 被调用 1 次 | AC1、AC4～AC7、AC10、AC15、AC-105 |
| E-2 | 点“下载留底（{单号}_hx.html）”：`download.suggestedFilename()` 为 `{单号}_hx.html`；把文件内容在新的空白页（新上下文、不登录、拦截一切网络请求）中打开，`<title>` 正确，`.rc` 的 `innerText` 与凭条页 `.rc` 的 `innerText` 相同；`getComputedStyle(.rc).fontFamily` 以 `"Source Han Sans SC"` 开头；详情页记录条数不变 | AC2、AC-116、AC-117、FR-012 |
| E-3 | 打印版式：在 4 位测试苗圃代码（`nursery(4)`，系统单号 12 个字符，普通排法）下建 1 盆单与 13 盆单，在 16 位测试苗圃代码（`nursery(16)`，系统单号 24 个字符、PZ 编号 27 个字符，长排法）下建 13 盆单，凭条页与下载文件分别 `page.pdf({ preferCSSPageSize: true, printBackground: true })`，按 7.5 的测法断言：都只有 1 页，宽 76 毫米（215.4±0.5 pt），13 盆的纸长大于 1 盆的；凭条矩形左上角距纸边 5 毫米、宽 66 毫米、右边不超出 71 毫米、只有一个；`emulateMedia('print')` 后面包屑等都不可见、只有 `.paper` 内的 `.rc`；凭条内没有溢出与换行；长单号那张的 `.rc-no` 为完整的 `PZ-{单号}`；样式表中 `@page` 的 `margin` 为 `5mm` | AC1 细化、AC8、LF-005、FR-031 |
| E-4 | 同一单在 4 个不同时刻（`X-Test-Now`）各点一次“生成凭条”：每次凭条页交接时点为那次的时刻、其余内容相同；刷新凭条页、重新打开地址后交接时点不变；详情页“凭条生成记录”只显示 3 行、最近的在前，没有第 1 次的时刻，下方注明“只保留最近 3 次…”，操作人为“姓名（账号）”；**再用财务与别的苗圃的前台打开同一张单**（审查意见 2）：“凭条生成记录”表格的 3 行与生成人看到的逐字相同，没有任何操作；之后主管出园这张单，财务与生成人再打开，记录仍是这 3 行（R7、R8） | AC9、AC16、AC-101 |
| E-5 | 已登记苗圃的主管：生成、打印、下载 | AC11 |
| E-6 | 不能生成的五种情况（财务、没有所属苗圃的前台与主管、已作废、已结束、别的苗圃），其中已作废、已结束各用一张**先生成过一次凭条、再作废或出园**的单（审查意见 2）：详情页“生成凭条”禁用、`#action-notes` 中的原因句逐字（财务为整句）；直接打开凭条地址：“不能生成凭条”、同一原因句、“返回寄养单详情”，页面上没有单号以外的寄养信息；直接请求两个读接口拿不到凭条与文件；记录条数不变；“已作废 + 别的苗圃”只显示“已作废”那句 | AC3、AC12～AC14、AC-104 |
| E-7 | 能生成但没生成过的单打开凭条地址：“这张单还没有生成过凭条”，没有“打印”“下载”按钮；详情页“凭条生成记录”只写“还没有生成过凭条。” | AC-102、AC16 |
| E-8 | 生成失败画面：用 `page.route` 让第一次 `POST …/receipts` 得到 500（浏览器端拦截，服务没有收到），页面显示 `#receipt-error` 逐字与“重试”，没有凭条，记录条数不变；点“重试”（请求真的发到服务）后出现凭条、记录多一条 | AC-103（页面部分；保存失败的回滚由 I-8 证明） |
| E-9 | 转苗圃改号：改号前生成一次，改号后新苗圃前台打开新单号的凭条页，凭条上单号、后四位、PZ 编号都是新单号；详情页记录包括改号前那条；用原单号打开凭条地址显示“单号已停用”与“查看 {新单号}” | AC-106 |
| E-10 | 本苗圃待取、代管、待处置单各生成一次成功 | AC1 |
| E-11 | 未登录打开凭条地址跳登录页；三个接口带查询参数 400 | AC-107、AC-108 |
| E-12 | `finance.spec.mjs`（改）：财务详情页 `#action-notes` 为新整句，“生成凭条”禁用；在财务打开的单子上先由本苗圃前台生成一次，财务详情页“凭条生成记录”显示这一条（只读） | AC14、AC16（R8） |

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

| 验收标准 | 为什么公开入口验证不了 | 由哪些开发者测试证明 |
| --- | --- | --- |
| AC-103 中“保存生成记录失败时不出凭条、不留记录” | 核验无法让测试环境的数据库在生成时出错；页面画面可由核验在浏览器端拦截请求看到，但那不是真实的保存失败 | I-8（真实库上触发器造成失败，证明整体回滚）、E-8 |
| AC-114 中“最早的一条不再保存，不只是不显示” | 公开接口只返回最近 3 条，看不到库里是否还有第 4 条 | I-2（直接查库） |
| AC-109～AC-111、AC13 中“运维用账号脚本登记” | 核验会话没有应用代码，跑不了 `scripts/accounts.mjs`；核验可以用造数入口模拟登记（与脚本同一个保存函数），但脚本的输出与退出码只能由集成测试证明 | I-12、U-8 |
| AC-116 中“没有为此新增日期库” | 要读 `package.json` 与代码；公开入口只能看到日期写法 | 代码评审（`package.json` 的依赖不变）、U-3 |
| AC-113 中“结算、对账单不变” | 生成凭条前后单子数据可经详情接口比对（可核验）；“没有写别的表”只能读代码与库 | I-10、代码评审（生成事务只写 `receipt_records`） |

### 8.4 要修改的已有测试（`testChanges`）

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/accounts.test.mjs` | `accountNurseryProblem('front', 'QS')` 的期望由 `'not_supervisor'` 改为 `null`；`('finance', 'QS')` 由 `'not_supervisor'` 改为 `'role_not_allowed'`；加前台格式不对一例 | FR-050、FR-052：前台可以登记所属苗圃（意图范围 4 明确改变现有行为） |
| `tests-integration/finance.test.mjs` | ① 迁移用例中第 44 行 `UPDATE accounts SET nursery = 'QS' WHERE login = 'test-old-f'` 由“被拒绝”改为“成功”，另加“财务 `test-new-fin` 写入被拒绝”；紧接着第 47～48 行的账号快照期望同步改为 `{ login: 'test-old-f', nursery: 'QS' }`（`test-new-fin` 仍为 `null`、`test-old-s` 仍为 `QS`）（审查意见 5）；② 脚本用例中主管改前台的期望由“已更新账号 test-sc-boss（前台）”、所属苗圃 `null` 改为“已更新账号 test-sc-boss（前台），所属苗圃 QS”、`QS`；`--role front --nursery QS` 由退出码 2 改为成功（用新账号），财务带 `--nursery` 的提示改为“只有前台和主管可以设定所属苗圃（--nursery）。”；③ 造数入口用例中 `{ role: 'front', nursery: 'TQS1' }` 由 422 改为成功，另加财务带苗圃 422；④ 写操作清单 `WRITES` 加一行 `['POST', `/api/v1/orders/${id}/receipts`, {}]`，与其他写操作同样断言 403 `finance_read_only`、逐字消息、带 `?x=1` 时 400、单子不变；“请求体不是 JSON 也一样先被拒绝”另加生成接口一例（审查意见 3） | FR-050～FR-053、AC-109～AC-111；其余断言（主管行为、格式校验、非测试苗圃 422、约束名单）不变 |
| `e2e/finance.spec.mjs` | 第 30 行 `#action-notes` 的逐字期望改为“…、转苗圃、生成凭条。” | FR-003、AC14 细化；该文件不在冒烟集中 |

其余已有测试不改。本会话核对过：现有测试对详情 `permissions` 的逐字比较（`api.test.mjs:49`、`finance.test.mjs:154-171`）不受影响，因为凭条字段放在新的顶层 `receipt`；冒烟用例对 `#action-notes` 只用包含匹配（`void.spec.mjs`、`move.spec.mjs`），多出的“生成凭条：…”一行不影响；`auth.test.mjs`、`finance.test.mjs` 对前台 `account` 的逐字比较不受影响，因为 `accountView` 不变。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

不变。不新增外部依赖：`db`（PostgreSQL，容器）沿用，新表与约束由应用启动时的迁移建立，现有用户已有建表、改表权限；探测脚本 `scripts/probes/db.sh` 不变。应用值 `NURSERY_TIME_ZONE`（凭条上的交接时点也按它换算）、`TEST_HOOK_TOKEN`（`testOnly`）不变。不新增运行依赖（`package.json` 不变）。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

- `services[0].description` 加“寄养单详情页生成可打印、可下载的交接凭条”；`build`、`port`、`healthPath`、`exposed` 不变。
- `testEnvironmentSetupCommands` 不变（`node scripts/test-env-setup.mjs`，脚本内容在实现第 5 步改，见 7.3）。
- `testIdentities`：`VERIFY_FRONT_PASSWORD` 的用途改写为“前台（所属苗圃 TVQS）”；新增 `VERIFY_FRONT_NO_NURSERY_PASSWORD`（核验前台 `test-verify-qiantai-wu`，没有登记所属苗圃）。其余三项不变。这些只注入核验与测试环境的检查，不注入服务。

### 9.3 日志写法与 `operations.errorLogRules`

不新增日志事件：凭条接口的请求照常记 `http.request`（路由模板，不含单号）；生成事务出错走现有 `http.unhandled_error`（`level: "error"`），已被现有规则 `app-error-log`（`level` 为 `error`、`fatal`）识别。规则不变。日志中不写凭条内容、客户内容与操作人（SEC-3）。

## 10. 回退方式

本次改代码，另在库中加一张表 `receipt_records`、把约束 `accounts_nursery_supervisor` 的定义放宽到前台；运维可能已给前台账号登记了所属苗圃（数据）。不涉及外部资源与配置。

1. **回退步骤**：回退本次合并提交并重新部署。**不需要先改库**：
   - 旧代码启动时的迁移按约束名判断 `accounts_nursery_supervisor` 已存在、不再重加，所以即使已有前台登记了所属苗圃也能正常启动（这是沿用原约束名的原因，I-11 守护）；
   - 旧代码不读 `receipt_records`；该表对 `orders` 的外键是 `ON UPDATE CASCADE`、`ON DELETE CASCADE`，旧代码转苗圃改号、测试苗圃清理照常成功。
2. **回退后留下的数据**：
   - `receipt_records` 表与其中的生成记录留在库中（旧代码不显示）；再次部署本版本时原样可用。确定不再部署本版本后可删：`DROP TABLE IF EXISTS receipt_records;`。
   - 前台账号的所属苗圃留在 `accounts.nursery`：旧代码只在对账单中读它，且先判断角色，前台仍看不到对账单，没有影响；旧代码的账号脚本再次更新这个前台时会清掉它。要清理时：`UPDATE accounts SET nursery = NULL WHERE role = 'front';`。
   - 约束保持新定义（只更宽松，旧代码只给主管写所属苗圃，满足新定义）。要恢复旧定义时须按顺序：先执行上一条 `UPDATE`，再 `ALTER TABLE accounts DROP CONSTRAINT accounts_nursery_supervisor; ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR role = 'supervisor');`。
3. **撤不回的部分**：已经打印交给客户的纸质凭条、已经下载到前台电脑的凭条文件撤不回（在系统之外）。回退后它们仍然有效（凭条上只有单号、盆数、盆径、约定取回日，这些不因回退改变），但回退期间不能补打，客户遗失凭条时前台只能按原来的方式口头告知；凭条页脚“遗失请到前台补打”在回退期间做不到，需由业务告知前台。
4. **回退期间**：详情页没有“生成凭条”与“凭条生成记录”；运维脚本恢复为前台不能带 `--nursery`（`scripts/accounts.mjs` 随代码回退）。

## 11. 风险

### 11.1 规格本身的问题

没有需要退回规格的问题。记下三处理解与一处原型问题：

1. **原型的打印纸写法无效（原型问题，不改变产品行为）**：原型 `receipt.js` 与样例 `JY27QS0008_hx.html` 用 `@page { size: 76mm auto; }`。本会话用 Chromium 打印成 PDF 实测：这个写法被整条忽略，纸张退回 Letter（612×792 pt），不是 76 毫米；`size: 76mm` 得到 76×76 毫米的方页，盆多时分成多页。规格 FR-031、AC8、LF-005 要求 76 毫米纸宽、盆多时整体变长，所以本计划按盆数算出纸长写成 `size: 76mm {H}mm`（4.6）。画面与原型相同，只是打印纸正确。
2. **下载文件中的日期时间由服务端生成**：FR-029 与组织决策写“显示用浏览器自带的 `Intl.DateTimeFormat`”；FR-035 与组织经验又要求“返回凭条文件的接口”带版本头，即文件由服务端返回。本计划让服务端用 Node.js 自带的同一个标准 `Intl.DateTimeFormat`、与页面同一段代码生成文字，不引入日期库（第 12 节 D-4）。组织决策的适用范围是“显示”且目的是不引入日期库，本计划理解为符合；页面上的显示仍由浏览器生成。
3. **“交接时点 = 点击的时刻”**：取服务端收到生成请求的时刻（业务时钟），与点击相差一次请求往返，到分钟显示时一般相同；跨分钟的极端情况下印下一分钟。这是唯一可信的时刻来源（浏览器时钟不可信、也不应由请求指定，SEC-4 同理）。
4. **下载与页面不同时读出**：凭条页与下载文件各自读“最近一次生成”。如果在打开凭条页之后、点下载之前，有人为同一张单又生成了一次，下载文件的交接时点是新的那次（与此时重新打开凭条页看到的一致）。FR-011 要求的“内容相同”在没有并发补打时成立；规格的 FR-044 不允许给接口加参数指定是哪一次，本计划不为这个极少见的情况增加机制。

### 11.2 技术风险

| 编号 | 风险 | 应对 |
| --- | --- | --- |
| RISK-1 | 算出的纸长与实际排版不一致，多出一页或末尾大段空白；页面外层的边距、面包屑被印出，凭条偏移或被缩小 | 凭条内竖向尺寸全部用毫米写死、每一行都不换行且固定高度、长单号用固定的两行排法（4.6），纸长与字体、单号长度无关；打印时只留纸面、外层边距归零（4.6）；E-3 对普通与长单号、1 盆与 13 盆的凭条页与下载文件实测“只有 1 页、宽 76 毫米、凭条左上角距纸边 5 毫米、宽 66 毫米、没有溢出与换行”；`slack` 4 毫米 |
| RISK-2 | 测试环境与前台电脑没有“Source Han Sans SC”字体，回退到后面的字体 | 字体栈按 FR-032 以它开头、后接常见中文字体；纸长与字体无关（RISK-1）；验收只要求字体栈写法（AC-116） |
| RISK-3 | 详情页加了按钮与原因行，现有端到端用例按位置或逐字断言 | 已逐个查过（8.4 末段）：只有 `e2e/finance.spec.mjs` 第 30 行要改；冒烟用例用包含匹配 |
| RISK-4 | 迁移中先由 005 那段建出旧定义、再由 007 那段替换；新库与老库都要成立 | 007 那段按“定义里没有 `front`”判断，新库、老库、重复执行都只替换一次；I-11 覆盖三种情况与回退后再启动 |
| RISK-5 | 别的苗圃判断区分大小写、所属苗圃格式只允许大写 | 所属苗圃与单子苗圃都只能是大写代码（库约束 `accounts_nursery_format`、给号规则），不会出现大小写不同的同一苗圃 |
| RISK-6 | 同一张单两个人同时点生成 | 事务先锁单子（4.2），两次依次执行，各记一条、`seq` 不重；凭条页各自显示最近一次 |
| RISK-7 | 打印依赖浏览器：前台若在打印对话框里改了纸张或缩放，打出来不是 76 毫米 | 页面用 `@page size` 指定纸张（Chromium、Edge 默认采用）；对话框中的人工改动不在系统控制内 |

### 11.3 拆分建议

无。改动为一张表、三个接口、一个页面、一个脚本的小改与测试，一次交付可以完成。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 只存生成记录、不存凭条快照；凭条内容按“最近一条记录的时刻 + 单子当前数据”现拼 | 规格 BR-3、FR-030 就是这样定义的；转苗圃改号后凭条应印新单号（AC-106），存快照反而要另做更新 |
| D-2 | 凭条权限与记录放在详情响应新的顶层 `receipt`，不放进 `permissions` | `permissions` 有现有测试逐字比较；新键不改变任何已有字段，最小改动 |
| D-3 | 凭条结构只写一份 `receiptTree(receipt, el)`，页面传 DOM 建元素函数、服务端传转义的字符串函数 | 保证页面、打印、下载逐字相同（FR-011、R14），同时保持现有约定“页面脚本只用 `textContent`、不拼 HTML” |
| D-4 | 下载文件由服务端生成并返回，日期文字用 Node.js 自带 `Intl.DateTimeFormat`，与页面同一段代码 | FR-035 要求返回凭条文件的接口带 `X-Receipt-Ver`；不引入日期库（组织决策的目的）；同一段代码保证与页面文字一致 |
| D-5 | 凭条样式单独成文件 `receipt.css`，页面引用、服务端读同一文件嵌入下载文件 | 一份样式两处用，避免下载文件与页面样式漂移；页面 CSP 不允许内联 `<style>`，所以不能把样式只写在页面脚本里 |
| D-6 | `/api/v1/me` 与登录返回的 `Account` 不变，前台不返回 `nursery`；页面要用的所属苗圃从详情 `receipt.accountNursery` 取 | 没有需求要在顶栏或别处显示前台的所属苗圃（A-6 明确顶栏“所属苗圃”字样不做）；不改已有接口形状 |
| D-7 | 约束改定义时沿用原名 `accounts_nursery_supervisor` | 回退到旧代码时旧迁移按名字判断已存在、不会重加旧定义而启动失败（第 10 节）；名字与新含义略有出入，在 `schema.sql` 注释中写明 |
| D-8 | 生成请求在详情页发出，成功后同一标签页打开凭条页；失败时用 `sessionStorage` 标记让凭条页显示失败与“重试” | 交接时点取点击时发出的请求（11.1 第 3 条）；刷新凭条页时标记已被读走，不会重复生成（FR-012）；失败画面带“返回寄养单详情”（LF-008），所以放在凭条页 |
| D-9 | 拒绝时的状态码：角色与苗圃问题 403，已作废、已结束 409，同一个 `code: "receipt_not_allowed"`、用 `reason` 区分 | 与现有约定一致（权限 403、单子状态 409）；页面只按 `code` 与 `reason` 处理 |
| D-10 | 核验前台 `test-verify-qiantai` 改为登记 `TVQS`，另加没有所属苗圃的核验前台 | 验收标准涉及“已登记的前台”“没有登记的前台或主管”两种前台身份（AC1、AC13）；前台登记所属苗圃不影响其他功能（P-2），以前的核验用法不变 |
| D-11 | `slack` 取 4 毫米，纸长常量与 `receipt.css` 放在一起维护 | 防止取整误差多出一页；E-3 守护 |
| D-12 | 生成接口对财务沿用现有 `denyFinance`（403 `forbidden`、`finance_read_only`，在查询参数检查之后、读请求体与查库之前）；两个读接口对财务仍返回 `receipt_not_allowed`／`finance` | 审查意见 3：现状“财务只读在路由里用同一个 `denyFinance` 判断”是所有写操作的约定，规格没有要求偏离；读接口不是写操作，`denyFinance` 不适用，仍按 4.1 的统一顺序给出 R9 的原因句。页面不显示生成接口的消息，凭条页与详情页对财务显示的都是 R9 那一句 |
| D-13 | 单号长于 12 个字符时用固定的两行排法、单号字号 2.4 毫米，不缩放到放得下、不省略 | 审查意见 4：省略会丢掉凭条要印的单号与编号；按文字实际宽度缩放字号需要脚本测量，下载文件不带脚本、纸长也就算不出；按长度选两种固定排法只需字符数，页面与下载文件同一段代码、纸长可算 |

## 13. 待验证假设与实验

本会话做了两个一次性实验（脚本放在仓库外的临时目录 `/tmp/exp007`，用本机 Chromium 无头模式打印成 PDF，结束前已删除）：

| 问题 | 结果 | 影响的决定 |
| --- | --- | --- |
| `@page { size: 76mm auto; }`、`size: 76mm`、`size: 76mm 120mm` 打出来的纸张 | 依次为 Letter 612×792 pt（写法被忽略）、76×76 毫米多页、76×120 毫米 | 4.6 按盆数算纸长；11.1 第 1 条 |
| 页面带 `Content-Security-Policy: default-src 'self'` 时，外部脚本用 `sheet.insertRule('@page { size: 76mm 130mm; … }')` 是否生效 | 生效，PDF 为 215×369 pt（76×130 毫米） | 4.5 凭条页用 CSSOM 设纸长，不需要放宽 CSP |
| 实验 3（第 2 版，审查意见 1）：照现有 `main { margin: 20px auto 48px; padding: 0 24px; }` 加面包屑、内放 66 毫米宽的凭条，按第 1 版打印规则与第 2 版打印规则各打印一次；能否从 PDF 读出凭条的实际位置 | 第 1 版规则：凭条矩形右移 24px、下移 59px，且整页被缩小（每 px 0.686 pt，应为 0.75 pt），面包屑印出，与审查意见一致；第 2 版规则：凭条矩形左上角 (5.03, 5.03) 毫米、宽 65.9 毫米、右边 70.9 毫米。用 Node.js `zlib.inflateSync` 解开内容流、累乘 `cm`、找指定填充色后的 `re` 即可读出位置；打印时打开了背景打印（`printBackground: true`），不打开时该填充色矩形不进 PDF（脚本在 `/tmp/exp007b`，已删除） | 4.6 打印规则；7.5、E-3 的 PDF 位置断言 |

待验证假设：无。第 1 版会话中现有单元测试作为基线已运行（225 个全部通过）；第 2 版只改计划，没有改代码。

长单号排法中“每字符最宽 0.95 em”是对 `[0-9A-Z-]` 字形宽度的保守估计，没有逐个字体实测；E-3 的“没有溢出”断言在测试环境的实际字体下守护。若某种字体下溢出，后备做法是把长排法的单号字号再降到 2.2 毫米（27 × 1.1 × 2.2 = 65.3 毫米），不改变产品行为。

## 14. 计划审查意见的处理

第 2 版按第 1 版的 5 条计划审查意见修订，全部接受，没有不同意的（下表前 5 行）。第 3 版按第 2 版的 2 条计划审查意见修订，全部接受，没有不同意的（下表第 6、7 行）；两条都只涉及测试能否写对与计划写全，产品行为不变。

| 意见 | 处理 | 改动位置 |
| --- | --- | --- |
| 1（要紧）凭条页打印时面包屑与页面主体的边距被一起印出，凭条偏移、缩小、可能变成两页（AC1 细化、AC8） | 接受。第 13 节实验 3 复现了问题。打印时 `main` 中只留 `.paper`，`main`、`.paper`、`body` 的外边距、内边距、最大宽度归零，凭条不带阴影、边框；E-3 加 PDF 断言：凭条左上角距纸边 5 毫米、宽 66 毫米、右边不超出 71 毫米、只有一个矩形 | 第 1 节第 6 条、4.6、6.2、7.5、E-3、RISK-1 |
| 2 先生成过、后结束或作废的单子，以及财务、别的苗圃账号查看生成记录，没有用例 | 接受。5.4 写明能否读取只按当前状态现算、先判断后读记录；I-3、E-6 加“先生成一次，再出园或作废，再读凭条和下载”；E-4 加财务与别的苗圃前台看到同样的 3 条记录、出园后仍显示；E-12 加财务看到记录 | 5.4、I-3、E-4、E-6、E-12 |
| 3 生成接口对财务的拒绝绕开了现有 `denyFinance` | 接受。生成接口在查询参数检查之后调用 `denyFinance`（403 `forbidden`、`finance_read_only`、现有消息），然后才检查请求体；页面遇到它时显示 R9 的财务原因句；接口加入 `finance.test.mjs` 的写操作清单。两个读接口不是写操作，仍用 `receipt_not_allowed`／`finance` | 5.3、5.4、5.8、6.1、6.2、6.3、I-3、8.4 ④、D-12 |
| 4 单号较长时首行或取值行换行，多出一页 | 接受。凭条内每一行都不换行、固定高度；单号长于 12 个字符时用固定的两行排法、单号字号 2.4 毫米（27 个字符最宽约 61.6 毫米），纸长公式加 `longExtra`；E-3 加 16 位苗圃代码的单子，断言没有溢出、没有换行、只有一页 | 4.5、4.6、U-4、U-6、E-3、D-13、第 13 节 |
| 5 迁移用例的账号快照断言漏列 | 接受。8.4 第 ① 项写明 `finance.test.mjs` 第 47～48 行的快照期望改为 `test-old-f` 的所属苗圃为 `QS` | 8.4 |
| 6（第 2 版）E-3 读凭条位置靠背景色，但打印 PDF 时没写打开背景打印 | 接受。7.5 与 E-3 的 `page.pdf` 参数加 `printBackground: true`，临时规则同时设 `print-color-adjust: exact`（含 `-webkit-` 前缀）；第 13 节实验 3 写明实验时打开了背景打印 | 7.5、E-3、第 13 节实验 3 |
| 7（第 2 版）打印规则依赖 `body.receipt-page`，凭条页骨架没写这个类 | 接受。第 2 节第 4 步 `receipt.html` 一行写明 `<body class="receipt-page">`；4.6、6.2 写明该类在静态骨架中固定带上、`has-receipt` 由脚本添加。保留两个类同时成立的条件，使不能生成凭条或没生成过时的提示页照常打印 | 第 2 节第 4 步、4.6、6.2 |
