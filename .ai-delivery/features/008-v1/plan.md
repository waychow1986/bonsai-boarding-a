# 编码计划：交接凭条重打（苗圃前台）

- 交付：DLV-20261231-EC1F262D281F，Feature 目录 `.ai-delivery/features/008-v1/`
- 依据：已接受的规格 `spec.md`（提交 60ea4a4，按产品负责人退回意见修订后的版本；标记文字为“第 N 次打印”）；意图第 2 版；已批准原型 `prototype/`（f12fbcb，第 2 轮）；系统现状 `.ai-delivery/system-current.md`（下称“现状”）；仓库现状；计划审查意见（NR-…-0014）与技术负责人对审查交人决定一问的回答（DC-HT-DLV-20261231-EC1F262D281F-0001，处理见第 14 节）。
- 本计划只写本次改什么。现状中的约定（路由声明、`repo` 事务先锁单子、凭条文字集中在 `receipt-doc`、`receipt.css` 与 `RECEIPT_LAYOUT_MM` 对应、测试三层、测试时钟与造数入口、测试身份、日志写法）一律沿用，不在此重写。
- 条目编号：规格的 FR-、AC、BR-、S-、LF- 沿用；本计划新增的决定记为 D-n，用例记为 U-n（单元）、I-n（集成）、E-n（端到端），均以 `R` 开头（如 `U-R1`），与 007 的用例编号区分。

## 1. 总体做法

1. **数据**：凭条本身仍不存库。`receipt_records` 加三列，区分“生成”与“重打”记录，重打记录另记“第几次”（N）与它沿用的交接时点；新表 `receipt_counters` 只存每张单累计重打次数。两者都随寄养单级联删除、随单号级联更新（BR-4）。“最近一次给出的凭条”就是这张单 `seq` 最大的那条记录对应的凭条（BR-3）：
   - 是生成记录：交接时点 = 它的时刻，没有标记；
   - 是重打记录：交接时点 = 它记下的 `handover_at`，标记“第 {reprint_no} 次打印”。
   这条最新记录永远不会被“只留 3 条”删掉，所以交接时点不会丢（BR-1、FR-023）；累计次数单独存一张表，不受删记录影响（FR-009、AC8）。
2. **接口**：新增唯一的写接口 `POST /api/v1/orders/{id}/receipt-reprints`（重打）。读凭条、下载凭条文件两个接口不改路径与判断，返回的 `Receipt` 多一个 `reprintNo`。详情接口的 `receipt` 多几个字段（能否重打、原因、累计次数、最近一次给出的凭条、每条记录的类别）。生成接口不变（FR-011、E-1）。
3. **能否重打**：沿用 `receiptDenied`（现状第 93 条的五个原因与先后），都不成立时再看“生成过没有”（FR-002、FR-003）。详情、重打事务、两个读接口都调用同一组纯函数。
4. **凭条**：在 `receipt-doc.mjs` 的 `receiptTree` 里，有 `reprintNo` 时在两处插入标记框（FR-010、LF-005）。纸长多算标记两行的高度（S-5），其他尺寸不变。凭条页与下载文件共用这棵树，所以打印、下载与页面一致（FR-015、LF-008）。
5. **页面**：详情页加按钮“重打凭条”、能重打时的提示、原因区的“重打凭条：…”一行，并改写“凭条生成记录”一块。凭条页的提示、标题标签、不能生成或重打、保存出错这几种画面按规格改写。全部文字放在 `receipt-doc.mjs`（财务说明放在 `pause-text.mjs`，与现状相同）。
6. 不新增外部依赖、运行依赖、环境变量和只供测试的入口。不改计费、状态、结算与 `plant-boarding-rules` 技能中的口径：本次只涉及凭条记录，技能中的计费、状态、单号、暂停口径都不涉及。

## 2. 改哪些文件与顺序

按下面的顺序做，每一步完成后 `npm test`、`npm run check` 通过再进行下一步。

### 第 1 步：领域纯函数与凭条文字（FR-002～FR-004、FR-008～FR-010、FR-017、FR-019～FR-021、S-5）

| 文件 | 改动 |
| --- | --- |
| `src/domain/receipt.mjs` | ① 新增 `reprintDenied(account, order, today, latest)`：先取 `receiptDenied(...)` 的结果，为 null 且 `latest` 为 null 时返回 `{ reason: 'not_generated' }`，否则返回 null（4.1）。② `receiptView(order, record, timeZone)` 按记录的类别取交接时点与 `reprintNo`（4.3）。`receiptDenied`、`RECEIPT_KEEP`、`receiptFileName` 不变。 |
| `src/web/js/receipt-doc.mjs` | ① `receiptDenyText(denied, { prefix, verb })` 加参数 `verb`：`'generate'`（缺省，现有调用不变）、`'reprint'`、`'both'`（6.3）。② 新增常量与函数：`reprintMarkText(n)`、`recordKindText(record)`、`latestReceiptText(latest)`、`LATEST_HINT`、`REPRINT_HINT`、`REPRINT_NOT_GENERATED_TEXT`、`RECORDS_NOTE`、`endedRecordsNote(code)`、`reprintFlash(receipt)`、`receiptInfoText(receipt)`、`RECEIPT_TOOL_NOTE`、`DENIED_NOTE`、`NOT_GENERATED_TEXT`、`REPRINT_FAILED_TEXT`（全部写法见 6.3）。③ `receiptTree` 在 `receipt.reprintNo` 不为空时插入两个标记框（4.4）。④ `RECEIPT_LAYOUT_MM` 加 `mark: 13.5`，`receiptPageHeightMm(potCount, long, reprinted)` 加第三个参数，`receiptPageRule` 传 `Boolean(receipt.reprintNo)`（4.5）。 |
| `src/web/js/pause-text.mjs` | `FINANCE_NOTE` 句末“生成凭条。”改为“生成凭条、重打凭条。”（FR-004）。 |
| `src/web/receipt.css` | 加 `.rc .rc-mark` 一组规则（4.5），与 `RECEIPT_LAYOUT_MM.mark` 对应。其他规则不动。 |

### 第 2 步：库（FR-007、FR-009、FR-012、FR-023、FR-024、BR-1～BR-4）

| 文件 | 改动 |
| --- | --- |
| `src/db/schema.sql` | 文件末尾加“008”一段（第 3 节）：`receipt_records` 加列与约束，建 `receipt_counters`。只建不删、可重复执行。 |
| `src/db/repo.mjs` | ① `toReceiptRecord` 多读 `kind`、`reprint_no`、`handover_at`；`listReceiptRecords`、`latestReceiptRecord` 的 SELECT 多取这三列。② 新增 `receiptReprintCount(q, orderId)`。③ 新增 `reprintReceipt(pool, id, account, ctx)` 事务（4.2）。`generateReceipt` 不改：新列有缺省值，插入语句不用动。 |

### 第 3 步：接口（FR-007、FR-017、FR-025、FR-028）

| 文件 | 改动 |
| --- | --- |
| `src/server/routes/receipts.mjs` | 加路由 `POST /api/v1/orders/:id/receipt-reprints`（5.3）。`sendDenied` 加参数 `verb`，消息分别取 `receiptDenyText(denied, { verb })`。重打接口用 `'reprint'`；生成接口与两个读接口仍用 `'generate'`，现有消息逐字不变。 |
| `src/server/views.mjs` | `receiptPanelView(account, order, today, records, timeZone, reprintCount)` 多出能否重打、原因、累计次数、最近一次给出的凭条与每条记录的类别（5.1）。 |
| `src/server/routes/orders.mjs` | 详情接口多查一次 `repo.receiptReprintCount`，传给 `receiptPanelView`。 |

### 第 4 步：页面（FR-001、FR-004～FR-006、FR-013～FR-022、FR-024、LF-001～LF-010）

| 文件 | 改动 |
| --- | --- |
| `src/web/js/order.mjs` | 加按钮“重打凭条”与点击处理，加能重打时的提示，原因区加一行，改写“凭条生成记录”一块（6.1）。 |
| `src/web/js/receipt.mjs` | 改写各画面：刚重打的成功提示、再次打开的提示、标题旁标签、说明、不能生成或重打、没生成过、重打保存出错与“重试”（6.2）。 |
| `src/web/style.css` | 加详情页的类别标签 `.tag.gen`、`.tag.rp`，“最近一次给出的凭条”底色块 `.receipt-latest`，凭条页标题旁标签（沿用 `.tag.rp`）。取值照原型 `prototype/style.css`。 |

### 第 5 步：测试、文档与声明

| 文件 | 改动 |
| --- | --- |
| `tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs` | 加 8.2 的单元用例；改已有断言（8.4）。 |
| `tests-integration/receipt-reprint.test.mjs`（新） | 8.2 的集成用例。 |
| `tests-integration/receipt.test.mjs` | 改已有断言（8.4）。 |
| `e2e/receipt-reprint.spec.mjs`（新） | 8.2 的端到端用例。 |
| `e2e/receipt.spec.mjs`、`e2e/finance.spec.mjs`、`e2e/support.mjs` | 改已有断言、加辅助函数（8.4）。 |
| `docs/api.md` | 第 1.3 节错误码、第 8 节交接凭条接口按第 5 节改写；页面路由一行的说明加“重打”。 |
| `docs/deployment.json` | 只改服务 `description`，加“重打”（9.2）。 |
| `README.md` | 功能列表中交接凭条一句加“可重打（沿用交接时点、印“第 N 次打印”）”。 |
| `.ai-delivery/features/008-v1/runtime/deployment.json`（新） | 开发者命令（8.1）。 |

不改：`src/server/app.mjs`、`http.mjs`、`query.mjs`、`log.mjs`、`pages.mjs`（凭条页路由不变，没有新页面）、`src/web/receipt.html`、`src/web/order.html`、`scripts/`、`Dockerfile`、`package.json`、`docs/dependencies.json`、`.github/`。

## 3. 数据模型

`src/db/schema.sql` 末尾加下面一段（只建不删，可重复执行；启动时照旧在 advisory lock 下执行）：

```sql
-- ---------- 008：凭条重打（008 编码计划第 3 节）。可重复执行。 ----------

ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'generate';
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS reprint_no integer NULL;
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS handover_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_kind_shape') THEN
    ALTER TABLE receipt_records ADD CONSTRAINT receipt_records_kind_shape CHECK (
      (kind = 'generate' AND reprint_no IS NULL AND handover_at IS NULL)
      OR (kind = 'reprint' AND reprint_no >= 1 AND handover_at IS NOT NULL));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS receipt_counters (
  order_id text PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  reprint_count integer NOT NULL CHECK (reprint_count >= 1)
);
```

| 表与列 | 含义与取值 | 依据 |
| --- | --- | --- |
| `receipt_records.kind` | `'generate'`（生成）或 `'reprint'`（重打）。缺省 `'generate'`：加列时已有的行都是生成（S-1）；回退到旧代码后旧代码插入的行也自动是生成（第 10 节） | FR-019、S-1 |
| `receipt_records.reprint_no` | 重打记录的 N（这次是这张单累计第几次重打，≥ 1），生成记录为空。写入后不再改（S-6） | FR-009、FR-019、S-6 |
| `receipt_records.handover_at` | 重打记录沿用的交接时点，等于重打时这张单最新一条记录对应凭条的交接时点；生成记录为空（生成记录的交接时点就是 `generated_at`） | FR-008、FR-023、BR-1 |
| `receipt_records.generated_at` | 不改含义：这条记录的时刻（生成时刻或重打时刻，业务时钟）。列名沿用，不改名（改名会让回退后的旧代码读不到） | FR-007、FR-019 |
| `receipt_records.seq` | 不改：生成与重打共用一个序列（取已有最大值加 1），“只留最近 3 条”照旧按 `seq` 删，生成与重打合计 | FR-020、BR-2 |
| `receipt_counters.reprint_count` | 这张单累计重打次数。没有这一行即 0 次（S-1：已有单子从 0 起）。只在重打事务中加 1，不因删记录、再生成或转苗圃而改变 | FR-009、BR-1、BR-4、AC8、AC-104 |

- 约束 `receipt_records_kind_shape` 保证两种记录的形状。不用枚举类型，与现状 `settlements.kind` 的写法一致。
- `receipt_counters` 随寄养单级联删除，测试苗圃清理入口（`DELETE /api/test/nurseries/{code}` 删 `orders`）自动带走它，清理入口不用改。转苗圃改 `orders.id` 时，次数随之改号（BR-4、E-8）。
- 不建新索引：两张表都按主键 `(order_id, …)` 查询。
- 不回填：S-1 要求已有记录都显示为“生成”、已有单子从 0 次起算，这正是列缺省值与“没有行即 0 次”的结果。

## 4. 规则的实现口径

### 4.1 能否重打（`src/domain/receipt.mjs`；FR-002、FR-003、P-1～P-4）

```js
/** latest 为这张单最新一条记录（任一类别），没有时为 null。 */
export function reprintDenied(account, order, today, latest) {
  return receiptDenied(account, order, today) ?? (latest ? null : { reason: 'not_generated' });
}
```

- 原因先后：财务 → 没有登记所属苗圃 → 已作废 → 已结束 → 别的苗圃 → 还没有生成过凭条，只给第一个（FR-003）。
- “生成过”只看这张单有没有任何记录：有重打记录就一定先生成过；最近的生成记录被挤出 3 条后仍有重打记录在（D-1）。

### 4.2 重打事务 `reprintReceipt(pool, id, account, ctx)`（`src/db/repo.mjs`；FR-007、FR-009、FR-012、FR-024、FR-025）

一个事务内依次做下面几步，任一语句出错整个回滚并抛出，由请求处理返回 500（FR-024）：

1. `lockOrder(client, id)`：单号不存在返回 `{ error: 'not_found' }`；停用单号返回 `{ error: 'number_retired', … }`（S-2，与生成相同）。单子行 `FOR UPDATE` 锁住后，同一张单的重打、生成彼此排队。
2. 取最新一条记录：`SELECT … FROM receipt_records WHERE order_id = $1 ORDER BY seq DESC LIMIT 1`。
3. `reprintDenied(account, order, ctx.today, latest)` 不为 null 时：`not_generated` 返回 `{ error: 'receipt_not_generated' }`，其余返回 `{ error: 'receipt_not_allowed', ...denied }`。不写任何东西（FR-025）。
4. 次数加 1：
   ```sql
   INSERT INTO receipt_counters (order_id, reprint_count) VALUES ($1, 1)
   ON CONFLICT (order_id) DO UPDATE SET reprint_count = receipt_counters.reprint_count + 1
   RETURNING reprint_count
   ```
   结果就是 N。单子已被锁住，两次几乎同时的重打按先后各得 N 与 N+1，不会相同（FR-009、AC2 细化）。
5. 交接时点：`handover = latest.kind === 'reprint' ? latest.handover_at : latest.generated_at`。
6. 插入记录：`seq` = 已有最大值 + 1，`kind = 'reprint'`，`reprint_no = N`，`generated_at = ctx.now`（重打时刻，业务时钟），`handover_at = handover`，操作人为会话账号。
7. 删掉第 4 条及更早的记录：`DELETE FROM receipt_records WHERE order_id = $1 AND seq <= $2`（`$2 = seq - RECEIPT_KEEP`），与生成相同（FR-020）。
8. 返回 `{ ok: true, order, record }`。

只写 `receipt_records` 与 `receipt_counters`，不碰 `orders` 及其他表（FR-012、AC10、AC-109）。

### 4.3 凭条内容 `receiptView(order, record, timeZone)`（BR-3、FR-008、FR-011）

在现有返回对象上改一处、加一项：

- `generatedAt`（交接时点）：重打记录取 `record.handoverAt`，生成记录取 `record.at`；
- `reprintNo`：重打记录为 `record.reprintNo`，生成记录为 `null`。

其余字段（编号、单号、后四位、盆、约定取回日、文件名）照旧取单子当前的数据（FR-008、A2）。两个读接口取“最新一条记录”，打开、打印、下载都是这张凭条，不写库（FR-015、AC3）。

### 4.4 凭条上的标记（`receiptTree`；FR-010、AC-105、LF-005、LF-006）

`receipt.reprintNo` 不为空时插入两处，为空时元素树与现在逐字相同（LF-006、E-4）：

- 留存联：紧跟在 `h2.rc-title` 后面插入 `div.rc-mark.rc-mark-keep > span`，文字 `第 {N} 次打印`；
- 交接联：紧跟在 `div.rc-part`（“交接联 · 客户保留”）后面、`dl.rc-kv`（单号后四位、约定取回日）前面插入 `div.rc-mark.rc-mark-give > span`，文字相同。

不印重打时刻（FR-010）。凭条的其他结构、文字、编号、页脚、撕线都不变。

### 4.5 纸长与样式（`receipt.css`、`RECEIPT_LAYOUT_MM`；S-5、LF-005）

`receipt.css` 加（取值照原型 `prototype/style.css` 第 449～452 行，竖向尺寸用毫米写死）：

```css
/* 重打标记（008）：留存联 上边距 0.5 + 高 5 + 下边距 1.5 = 7；交接联 上边距 1 + 高 5 + 下边距 0.5 = 6.5；合计 13.5 */
.rc .rc-mark { display: flex; justify-content: center; margin: 0.5mm 0 1.5mm; height: 5mm; }
.rc .rc-mark span { display: inline-block; height: 5mm; line-height: 4.4mm; padding: 0 2.5mm; border: 0.35mm solid #000; font-size: 3mm; font-weight: 700; letter-spacing: 0.3mm; }
.rc .rc-give .rc-mark { margin: 1mm 0 0.5mm; }
.rc .rc-give .rc-mark span { font-size: 3.4mm; }
```

- `RECEIPT_LAYOUT_MM` 加 `mark: 13.5`。`receiptPageHeightMm(potCount, long = false, reprinted = false)` 在 `reprinted` 为真时多加 `mark`；`receiptPageRule(receipt)` 传 `Boolean(receipt.reprintNo)`。
- 纸宽 76 毫米、页边距 5 毫米、字体栈、`@page` 写法都不变（意图约束）。实线框为黑色 0.35 毫米，黑白打印能看清（LF-005）。
- 单元用例 U-R6 照现有 U-6 的做法，从 `receipt.css` 读出这几个毫米值算出 13.5，与 `RECEIPT_LAYOUT_MM.mark` 比对；端到端用例 E-R3 实际打印成 PDF 测量（8.3）。

### 4.6 “最近一次给出的凭条”与记录类别（FR-019～FR-021、AC-101）

- 最近一次给出的凭条 = 最新一条记录（BR-3）。详情接口给出 `latest = { kind, reprintNo, handoverAt }`，取法同 4.3。
- 记录的类别：生成 → “生成”；重打 → “重打 · 第 {reprint_no} 次打印”（FR-019，N 取记录上存的值，S-6）。
- 累计重打次数取 `receipt_counters`，没有行为 0。

## 5. 接口契约

契约写在 `docs/api.md`（现状接口契约的位置），本节是要写进去的内容。HTTP 共同约定（JSON、错误体、`Cache-Control`、登录、`query` 校验、财务只读）沿用现状，不重写。

### 5.1 `GET /api/v1/orders/{id}` 详情（改动：`receipt` 多几项）

`order`、`permissions` 不变。`receipt` 变为：

```
receipt = {
  canGenerate: boolean,                       // 不变
  deniedReason: null | "finance" | "no_nursery" | "voided" | "closed" | "other_nursery",   // 不变
  accountNursery: string | null,              // 不变
  timeZone: string,                           // 不变
  canReprint: boolean,                        // 新：reprintDenied(...) === null
  reprintDeniedReason: null | "finance" | "no_nursery" | "voided" | "closed" | "other_nursery" | "not_generated",  // 新，先后见 4.1
  reprintCount: integer,                      // 新：累计重打次数，≥ 0
  latest: null | {                            // 新：最近一次给出的凭条；从没生成过时 null
    kind: "generate" | "reprint",
    reprintNo: integer | null,                // kind 为 reprint 时为 N，否则 null
    handoverAt: string                        // ISO 8601 时刻，交接时点
  },
  records: [{                                 // 最近的在前，最多 3 条（生成与重打合计）
    at: string,                               // 不变：这条记录的时刻
    byName: string, byLogin: string,          // 不变
    kind: "generate" | "reprint",             // 新
    reprintNo: integer | null                 // 新：重打记录的 N，生成记录为 null
  }]
}
```

- 所有能打开详情的账号都返回这些字段，包括财务、别的苗圃、没有所属苗圃的账号（P-6、S-4），已结束、已作废的单子也返回（FR-022）。
- 不带客户、苗圃以外的寄养信息，与现状相同。

### 5.2 `Receipt` 对象（改动：加 `reprintNo`）

```
Receipt = { orderId, receiptNo, last4, generatedAt, timeZone, pickupDate, potCount, pots: [{ seq, diameterCm }], fileName,
            reprintNo: integer | null }   // 新：重打的凭条为 N，生成的凭条为 null
```

`generatedAt` 仍是“交接时点”，重打的凭条为沿用的时刻（4.3）。生成、读凭条、重打三个接口都返回这个形状。

### 5.3 `POST /api/v1/orders/{id}/receipt-reprints` 重打凭条（新）

- 路由：`{ method: 'POST', path: '/api/v1/orders/:id/receipt-reprints', auth: 'api', query: [] }`。
- 请求：`Content-Type: application/json`，请求体内容忽略（与生成相同，防跨站表单提交）。不接受任何查询参数。
- 成功：`201 { receipt: Receipt }`，`receipt.reprintNo` 为本次的 N，`generatedAt` 为沿用的交接时点。这时已记下一条重打记录、累计次数已加 1，只留最近 3 条记录。

判断顺序与失败（与生成接口同一套写法）：

| 顺序 | 状态 | `code` | 场合与错误体 | 依据 |
| --- | --- | --- | --- | --- |
| 1 | 401 | `unauthenticated` | 未登录或会话失效 | 现状 |
| 2 | 400 | `invalid_query` | 带了任何查询参数（`unknown`）、同一参数出现不止一次（`duplicated`）、空值（`empty`）；`params: [{ name, reason }]`，不回显原值；在查库之前，不写库 | FR-028、AC-107 |
| 3 | 403 | `forbidden` | 财务，`reason: "finance_read_only"`，消息“财务账号不能办理寄养单业务。”（共用 `denyFinance`） | P-4、现状财务只读 |
| 4 | 415 | `unsupported_media_type` | 不是 `application/json` | 现状 |
| 5 | 404 | `not_found` | 单号不存在，消息“寄养单不存在。” | 现状 |
| 5 | 409 | `number_retired` | 停用单号，带 `currentId`，消息“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}，请按新单号办理。” | S-2 |
| 6 | 403／409 | `receipt_not_allowed` | `reason` 为 `no_nursery`、`other_nursery`（带 `orderNursery`、`accountNursery`）时 403；`voided`、`closed`（带 `checkOut`）时 409。消息为“重打”版原因句（6.3），不带寄养信息 | FR-003、FR-025、AC4、AC6、AC-106 |
| 7 | 409 | `receipt_not_generated` | 这张单还没有生成过凭条，消息“这张单还没有生成过凭条。” | FR-002、AC5 |
| 8 | 500 | `internal_error` | 保存出错，整个回滚：没有记录，次数不变，不返回凭条 | FR-024、AC-103 |

- `receipt_not_generated` 在读接口上是 404（现状，不改），在重打接口上是 409：单子存在，只是状态不允许（D-4）。
- 未识别的查询参数一律拒绝（400），与同一服务的三个凭条接口一致（组织约定“查询参数……不静默忽略”）。

### 5.4 读凭条、下载凭条文件（路径与判断不变）

- `GET /api/v1/orders/{id}/receipt`：返回“最近一次给出的凭条”（4.3），多 `reprintNo`。判断顺序、错误码、消息不变（`receipt_not_allowed` 的消息仍为“生成”版原因句：凭条页按 `reason` 与附加字段自己写“生成或重打”版，见 6.2）。
- `GET /api/v1/orders/{id}/receipt/file`：正文为同一张凭条的下载文件；重打的凭条带两处标记与加长的 `@page`。文件名、标题、响应头（含 `X-Receipt-Ver: 1`）不变（FR-016）。
- 生成接口 `POST /api/v1/orders/{id}/receipts` 不变（FR-011）：生成记录 `kind = 'generate'`，不碰 `receipt_counters`。

### 5.5 页面路由

不新增页面，路径不变（G-3）。`/orders/{id}/receipt` 的说明在 `docs/api.md` 里改为“显示这张单最近一次给出的凭条（生成的或重打的）……不能生成或重打、没生成过、生成或重打失败、停用单号时显示相应说明”。

### 5.6 错误码（`docs/api.md` 1.3 节）

- `receipt_not_allowed` 一行：场合加“重打凭条（008）”，消息分别为“生成”版、“重打”版原因句。
- `receipt_not_generated` 一行：加“重打时这张单还没有生成过凭条（409）”。
- 财务只读的写操作清单加 `POST …/receipt-reprints`（008 重打凭条）。

## 6. 页面

### 6.1 寄养单详情页（`src/web/js/order.mjs`；FR-001～FR-006、FR-019～FR-022、LF-001～LF-004）

1. **按钮“重打凭条”**：放在按钮行“生成凭条”之后，是最后一个（LF-001）。
   - 能重打（`receipt.canReprint`）：`<button type="button" class="btn primary" id="receipt-reprint">重打凭条</button>`。
   - 不能重打：`disabledBtn('重打凭条', 原因句)`，另加 `id="receipt-reprint"`，`title` 为“重打”版原因句（`not_generated` 时为“这张单还没有生成过凭条。”）。所有能打开详情的账号都看得到这个按钮（FR-001）。
2. **点击**（FR-006、FR-007、FR-024、FR-025）：不弹确认。按钮禁用，文字改为“正在重打…”，然后 `POST …/receipt-reprints`：
   - 201：`setFlash(reprintFlash(receipt))`；
   - 状态不是 403、404、409（500、网络出错）：`sessionStorage['boarding.reprintFailed'] = 单号`；
   - 不论结果，都在同一标签页打开 `/orders/{id}/receipt`（S-3）。拒绝、没生成过、停用单号由凭条页按当时的情况显示（FR-025）。
3. **能重打时的提示**（FR-005、LF-002）：按钮行下方 `<div class="alert info" role="note"><p id="reprint-hint">{REPRINT_HINT}</p></div>`。不能重打时不显示。
4. **原因区 `#action-notes`**（FR-004、LF-003）：
   - 财务：只有一句 `FINANCE_NOTE`（已加“重打凭条”）。
   - 其他账号：在现有“生成凭条：…”之后另加一行 `<p class="muted small" id="reprint-deny-note">`：
     - 原因与生成相同时，写 `receiptDenyText(denied, { prefix: true, verb: 'reprint' })`；
     - `not_generated` 时，写 `REPRINT_NOT_GENERATED_TEXT`。
   - 原因区其他各行不变。
5. **“凭条生成记录”一块 `#receipt-records`**（FR-019～FR-022、LF-004）：
   - 有记录时，从上到下：
     - ① `<div class="receipt-latest" id="receipt-latest">`：“最近一次给出的凭条：”+ `<b>{latestReceiptText(latest)}</b>` +“，交接时点 {handoverText}。这张单累计重打 {reprintCount} 次。”，其下 `<div class="muted small">{LATEST_HINT}</div>`；
     - ② 表格 `aria-label="凭条生成记录"`，表头“时刻”“类别”“操作人”。每行依次为：时刻 `handoverText(at)`；类别 `<span class="tag gen">生成</span>` 或 `<span class="tag rp">重打 · 第 N 次打印</span>`；操作人“姓名（账号）”；
     - ③ `<p class="muted small">{RECORDS_NOTE}</p>`；
     - ④ 已结束、已作废时再加 `endedRecordsNote(code)`。
   - 没有记录时，仍只写“还没有生成过凭条。”，不显示 ①（FR-021）。
6. 记录表新增一行的突出显示、进行中状态（FR-029）：只做上面的“正在重打…”，不另加动画（D-6）。

### 6.2 交接凭条页（`src/web/js/receipt.mjs`；FR-013～FR-018、FR-024、LF-007～LF-010）

| 画面 | 写法 |
| --- | --- |
| 凭条（`showReceipt`） | 标题 `h1`“盆栽交接凭条 · {单号}”。重打的凭条在标题后加一个空格和 `<span class="tag rp">第 N 次打印</span>`（FR-013、LF-007），生成的凭条标题与现在逐字相同。提示框：有 flash 时为 `alert ok`（刚生成或刚重打），否则为 `alert info`，文字为 `receiptInfoText(receipt)`（FR-014），都是 `role="status"`。说明 `#receipt-note` 改为 `RECEIPT_TOOL_NOTE`（FR-015）。纸长规则取 `receiptPageRule(receipt)`，已含标记两行（4.5）。“打印”“下载留底”的做法不变。 |
| 不能生成或重打（`showDenied`） | `h1`“不能生成或重打凭条”。`#receipt-reason` 写 `receiptDenyText(err, { verb: 'both' })`；`code` 为 `forbidden`（财务调重打或生成接口）时写 `receiptDenyText({ reason: 'finance' }, { verb: 'both' })`。下面写 `DENIED_NOTE`，再下面是“返回寄养单详情”（FR-017、LF-009）。 |
| 没生成过（`showNotGenerated`） | `h1`“这张单还没有生成过凭条”，说明 `NOT_GENERATED_TEXT`，“返回寄养单详情”（FR-018）。 |
| 重打保存出错（`showReprintFailed`，新） | 进页面时读并删 `sessionStorage['boarding.reprintFailed']`，等于本单号时显示：`<div class="alert err" id="receipt-error" role="alert"><b>凭条没有重打。</b>{REPRINT_FAILED_TEXT}</div>`，下面是按钮“重试”（`#receipt-retry`，主要按钮）与“返回寄养单详情”。没有凭条，也没有“打印”“下载留底”（FR-024、AC-103、LF-010）。“重试”：禁用并改为“正在重打…”，再 `POST …/receipt-reprints`。结果分四种：201 时 `setFlash(reprintFlash)` 后 `location.replace(本页)`；`receipt_not_allowed` 或财务 `forbidden` 时 `showDenied`；`receipt_not_generated`、`not_found`、`number_retired` 时 `load()`；其他情况恢复“重试”。 |
| 生成保存出错（现有 `showFailed`） | 不变（E-2：只生成过的单子照常）。 |
| 停用单号、单号不存在、加载失败 | 不变。 |

两个失败标记分开存（`boarding.receiptFailed` 不变，新增 `boarding.reprintFailed`），读后即删，刷新不会再显示失败。

### 6.3 文字（集中在 `receipt-doc.mjs`；财务说明在 `pause-text.mjs`）

逐字如下（`{at}` 为 `handoverText` 的写法，如“2027年6月20日 14:32”；`{date}` 为 `longDate`）。

| 名称 | 文字 | 依据 |
| --- | --- | --- |
| `receiptDenyText` 的动词 | `verb` 为 `generate`、`reprint`、`both` 时分别写“生成”“重打”“生成或重打”。五个原因句：“财务账号只能查看，不能{动词}凭条。”“你的账号没有登记所属苗圃，不能{动词}凭条。请联系运维为账号登记所属苗圃。”“这张单已作废，不能{动词}凭条。”“这张单已结束（{date}出园结算），不能{动词}凭条。”“这张单在苗圃 {单子苗圃}，你的账号所属苗圃是 {账号苗圃}，只能为本苗圃的寄养单{动词}凭条。”。`prefix: true` 时前面加“生成凭条：”或“重打凭条：”（`both` 不加前缀）。`verb` 缺省为 `generate`，现有句子逐字不变 | FR-003、FR-004、FR-017、R5 |
| `REPRINT_NOT_GENERATED_TEXT` | 重打凭条：这张单还没有生成过凭条。第一次给客户凭条请点“生成凭条”。 | FR-004、AC5 细化 |
| `FINANCE_NOTE` | 财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条。 | FR-004、AC6 细化 |
| `REPRINT_HINT` | 客户的凭条丢了或弄脏了，要补一张：请点“重打凭条”（交接时点不变，凭条两联标题下印“第 N 次打印”）。“生成凭条”会生成一张交接时点为现在的新凭条。 | FR-005、AC9 细化、原型 |
| `reprintMarkText(n)` | 第 {n} 次打印 | FR-010 |
| `recordKindText(r)` | 生成；重打 · 第 {n} 次打印 | FR-019 |
| `latestReceiptText(latest)` | 重打 · 第 {n} 次打印；生成的凭条，没有“第 N 次打印”标记 | FR-021 |
| 最近一次给出的凭条一行 | 最近一次给出的凭条：{latestReceiptText}，交接时点 {at}。这张单累计重打 {count} 次。 | FR-021、AC-101 |
| `LATEST_HINT` | 客户拿来的凭条：没有“第 N 次打印”的是生成的凭条，按交接时点对照；印了“第 N 次打印”的，N 就是第几次重打。 | FR-021 |
| `RECORDS_NOTE` | 只保留最近 3 条记录（生成和重打合计），更早的不再显示；重打次数按这张单累计，不因记录不再显示而重新计数。 | FR-020、AC7 细化 |
| `endedRecordsNote(code)` | 这张单已结束，不能再生成或重打凭条；以前的记录照常显示。（作废时“已结束”换成“已作废”） | FR-022 |
| `reprintFlash(r)` | 已重打凭条（第 {n} 次打印）。交接时点仍为 {at}，已记入这张单的凭条生成记录。请打印后交给客户。 | FR-013 |
| 生成成功的 flash | 不变：已生成凭条，交接时点 {at}，已记入这张单的凭条生成记录。 | E-2 |
| `receiptInfoText(r)`（重打的） | 这是这张单最近一次重打的凭条（第 {n} 次打印，交接时点 {at}）。刷新或重新打开本页不算再次重打；客户还要补一张时，请回详情页点“重打凭条”。 | FR-014 |
| `receiptInfoText(r)`（生成的） | 这是这张单最近一次生成的凭条（交接时点 {at}）。刷新或重新打开本页不算再次生成；客户的凭条丢了或弄脏了要补一张时，请回详情页点“重打凭条”。 | FR-014、AC9 细化 |
| `RECEIPT_TOOL_NOTE` | 打印与下载都不算再次生成或重打，不另记记录，重打次数不变。下载文件只含下面这张凭条，内容与打印相同，可脱离系统用浏览器打开并打印。 | FR-015 |
| `DENIED_NOTE` | 没有生成或重打凭条，也没有生成下载文件，没有留下记录。 | FR-017 |
| `NOT_GENERATED_TEXT` | 请在寄养单详情页点“生成凭条”。还没有生成过凭条的单子不能重打。 | FR-018 |
| `REPRINT_FAILED_TEXT` | 保存重打记录时出错，这次没有记下，重打次数不变，也没有凭条可打印或下载。请重试。（前面是加粗的“凭条没有重打。”） | FR-024、AC-103 |

文字中的引号照原型写法用中文双引号。规格正文里嵌套引号写成单引号（如“生成的凭条，没有‘第 N 次打印’标记”），页面上显示为双引号，与原型一致（D-5）。

## 7. 可测性约定

现状“可测性约定”中的控件、造数入口、清理入口、测试时钟、测试身份全部沿用。下面只写本次新增或改变的部分。

### 7.1 接口契约的位置

`docs/api.md`（第 1.3 节错误码、第 8 节交接凭条），内容即本计划第 5 节。

### 7.2 公开观察点（产品有意改变行为的状态）

| 状态 | 从哪里读 | 取值 |
| --- | --- | --- |
| 这张单能否重打及原因 | `GET /api/v1/orders/{id}` 的 `receipt.canReprint`、`receipt.reprintDeniedReason`；详情页 `#receipt-reprint` 是否禁用、`#reprint-deny-note` | `true`／`false`；`null`、`finance`、`no_nursery`、`voided`、`closed`、`other_nursery`、`not_generated` |
| 累计重打次数 | 详情接口 `receipt.reprintCount`；详情页 `#receipt-latest` 中“累计重打 n 次” | 整数 ≥ 0 |
| 最近一次给出的凭条 | 详情接口 `receipt.latest`；详情页 `#receipt-latest`；`GET …/receipt` 的 `receipt.reprintNo` 与 `generatedAt` | `null` 或 `{ kind: generate|reprint, reprintNo, handoverAt }` |
| 记录的类别 | 详情接口 `receipt.records[].kind`、`reprintNo`；记录表“类别”列 | `generate`／`reprint`；“生成”／“重打 · 第 N 次打印” |
| 凭条上的标记 | 凭条页与下载文件中的 `.rc-mark-keep`、`.rc-mark-give` | 不存在（生成的凭条）或文字“第 N 次打印” |

### 7.3 关键控件（角色与可见名称）

- 详情页：
  - 按钮“重打凭条”（`#receipt-reprint`；能重打时可点，点后文字“正在重打…”；不能重打时禁用，`title` 为原因句）；
  - 能重打时的提示 `#reprint-hint`（在 `role="note"` 的提示框内）；
  - 原因区 `#action-notes` 中的 `#reprint-deny-note`（以“重打凭条：”开头）；
  - 区域“凭条生成记录”（`#receipt-records`）中的 `#receipt-latest`，表格“凭条生成记录”的列头“时刻”“类别”“操作人”，类别标签 `.tag.gen`／`.tag.rp`。
- 凭条页：
  - 标题 `h1`“盆栽交接凭条 · {单号}”，重打时其后有标签 `.tag.rp`“第 N 次打印”；
  - 提示框 `role="status"`；
  - 凭条 `article`“盆栽交接凭条”中，区域“留存联”内的 `.rc-mark-keep`、区域“交接联”内的 `.rc-mark-give`；
  - 不能时 `h1`“不能生成或重打凭条”与 `#receipt-reason`；
  - 重打出错时 `role="alert"` 的 `#receipt-error`“凭条没有重打。…”与按钮“重试”（`#receipt-retry`）。

### 7.4 测试身份（沿用，不新增）

验收标准涉及的身份都已由现有的 `node scripts/test-env-setup.mjs`（部署声明 `testEnvironmentSetupCommands`）建好，固定登录名与 `testIdentities` 机密名如下：

| 身份 | 登录名 | `testIdentities` 机密名 | 用于 |
| --- | --- | --- | --- |
| 前台，所属苗圃 `TVQS` | `test-verify-qiantai` | `VERIFY_FRONT_PASSWORD` | AC1～AC3、AC5、AC7～AC10、AC-101～AC-109 |
| 前台，没有登记所属苗圃 | `test-verify-qiantai-wu` | `VERIFY_FRONT_NO_NURSERY_PASSWORD` | AC6 |
| 主管，所属苗圃 `TVQS` | `test-verify-zhuguan` | `VERIFY_SUPERVISOR_PASSWORD` | AC1、AC4（作废、出园结算） |
| 主管，没有登记所属苗圃 | `test-verify-zhuguan-wu` | `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD` | AC6 |
| 财务 | `test-verify-caiwu` | `VERIFY_FINANCE_PASSWORD` | AC6、P-6 |

“别的苗圃的前台或主管”（AC6、AC-106）不用另建账号：在另一个测试苗圃（如 `TVLS`）建单，用 `TVQS` 的前台、主管打开即可；也可以转苗圃把 `TVQS` 的单转到 `TVLS`。

### 7.5 核验怎么造数（只经页面、公开接口与现有造数入口）

1. 建单：`POST /api/test/orders`（`X-Test-Token`）在 `TVQS` 或 `TVLS` 建单，进园日、约定取回日按需要的状态给出。在养、待取、代管、待处置随业务时钟 `X-Test-Now` 与正式的转待处置接口得到。
2. 生成与重打的时刻：页面与接口请求带 `X-Test-Token` 与 `X-Test-Now`（可写完整时刻，如 `2027-06-20T14:32:10+08:00`），它同时决定“今天”、生成时刻与重打时刻。每次给不同的分钟，交接时点与重打时刻才能在页面上区分。
3. 生成：详情页点“生成凭条”或 `POST /api/v1/orders/{id}/receipts`。重打：详情页点“重打凭条”或 `POST /api/v1/orders/{id}/receipt-reprints`（请求体 `{}`，`Content-Type: application/json`）。连续重打 4 次即得 AC8 的状态。生成 1 次再重打 3 次，最近一次生成的记录就被挤出表外。
4. 已结束：主管经正式出园接口结算；已作废：主管经正式作废接口；别的苗圃：在 `TVLS` 建单或经正式转苗圃接口。
5. 几乎同时的重打（AC2 细化）：用两个已登录的请求上下文同时 `POST …/receipt-reprints`（如 Playwright `Promise.all`），读两张凭条的 `reprintNo`。
6. 重打保存出错的画面（AC-103 的页面部分）：在浏览器端用 `page.route` 让第一次 `POST …/receipt-reprints` 得到 500（服务没有收到）。真实的保存失败与回滚见 8.4 测试缺口。
7. 清理：`DELETE /api/test/nurseries/{code}`，连带删除生成与重打记录、累计次数（级联）。

本次没有新增只供测试的入口或开关，造数入口不改。

### 7.6 端到端用例怎么运行

- 新文件 `e2e/receipt-reprint.spec.mjs`，与现有用例同一套设施（`e2e/support.mjs`，被测地址 `AIDH_SERVICE_WEB_URL`，造数与测试时钟用 `AIDH_SECRET_TEST_HOOK_TOKEN`）。每个用例自取 `test-e2e-` 开头的一次性账号与 `T` 开头的随机测试苗圃，结束时删除，互不依赖、可重复执行。
- 全量：`npm ci && npx playwright test`。只跑本次：`npx playwright test e2e/receipt-reprint.spec.mjs`。
- `e2e/support.mjs` 加辅助函数 `reprintAt(context, id, instant, restore)`，照 `generateAt` 的写法，以给定时刻调重打接口。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 约 20 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 约 2 秒 |
| `build` | `node scripts/build-check.mjs` | 约 2 秒 |
| `developerTests` | `node --test tests/`（现有 241 个，本次约加 20 个；本会话实测现有的约 2 秒） | 约 3 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/`（连 dev 库，每个文件用临时模式） | 约 2.5 分钟（新文件约 20 秒） |
| `functionalTests` | `npm ci && npx playwright test`（平台准备测试环境时对着测试环境执行） | 约 6 分钟（新文件 `receipt-reprint.spec.mjs` 约 60 秒） |

### 8.2 用例与验收标准对应

单元（`tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs`）：

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| U-R1 | `reprintDenied`：五个原因与 `not_generated` 的先后；同时成立时只给最前的；`latest` 为任一类别时都算生成过 | AC4～AC6、FR-003 |
| U-R2 | `receiptView`：生成记录 `reprintNo: null`、交接时点 = `at`；重打记录 `reprintNo = N`、交接时点 = `handoverAt`（不是 `at`）；其他字段与生成的相同 | AC2、FR-008 |
| U-R3 | `receiptDenyText` 三种动词、两种前缀逐字，`verb` 缺省时与现有逐字相同；`FINANCE_NOTE` 新整句 | AC4 细化、AC6 细化 |
| U-R4 | `receiptTree`：有 `reprintNo` 时的全文逐字与先后（标题后、交接联名称后各一处“第 N 次打印”，交接联依次为联名、标记、后四位、约定取回日）；没有 `reprintNo` 时与现有 U-4 的全文逐字相同；不含重打时刻 | AC2 细化、AC-105、LF-006 |
| U-R5 | 下载文件：重打凭条的标题、文件名与生成凭条相同；正文含两处标记；`@page` 纸长多 13.5 毫米 | FR-016、S-5 |
| U-R6 | `receipt.css` 中 `.rc-mark` 两处的边距与高度相加等于 `RECEIPT_LAYOUT_MM.mark`（13.5）；`receiptPageHeightMm(n, long, true) - receiptPageHeightMm(n, long, false) === 13.5` | S-5、LF-005 |
| U-R7 | 6.3 表中各文字函数逐字（标记、类别、最近一次、两种提示、flash、说明、出错） | FR-005、FR-013～FR-024 |

集成（新文件 `tests-integration/receipt-reprint.test.mjs`，真实库，进程内启动服务）：

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| I-R1 | 本苗圃前台、主管对生成过的在养、待取、代管、待处置单重打 → 201：`reprintNo` 为 1，`generatedAt` 为生成时刻（不是重打时刻）；详情最上面一条为重打（`kind`、`reprintNo`、操作人为会话账号、时刻为重打时刻），`reprintCount` 为 1，`latest` 为重打；读凭条与下载文件都是这张凭条，带两处标记 | AC1、AC2、AC7、AC-101 |
| I-R2 | 生成 1 次、重打 4 次：凭条 N 依次为 1～4；第 4 次后库中只剩 3 行（重打 2、3、4），生成那行已删；第 4 次凭条的交接时点仍是生成时刻；`reprintCount` 为 4 | AC8、FR-020、FR-023 |
| I-R3 | 重打后连续读凭条、下载 5 次：记录行数、`reprint_count` 不变；`reprintNo` 不变 | AC3 |
| I-R4 | 重打后再生成，再重打：生成的凭条 `reprintNo: null`、交接时点为新时刻；再重打 N 为上次加 1、交接时点为新生成的时刻；`latest` 依次变化 | AC9、AC-104、AC-101 |
| I-R5 | 拒绝矩阵：财务 403 `forbidden`（`finance_read_only`）；没有所属苗圃 403；别的苗圃 403（带两个苗圃）；已作废、已结束 409（已结束带 `checkOut`）；没生成过 409 `receipt_not_generated`；消息为“重打”版原因句逐字；错误体没有寄养信息；全都不写库、次数不变 | AC4～AC6、FR-003 |
| I-R6 | 详情 `receipt` 新字段对各账号（财务、别的苗圃、没有所属苗圃）都返回且相同；`reprintDeniedReason` 先后与 U-R1 相同；已结束、已作废的单仍返回以前的记录与 `latest` | AC6、P-6、S-4、FR-022 |
| I-R7 | 同一张单 2 个、5 个重打请求同时发出：全部 201，N 互不相同且连续，`reprint_count` 等于请求数 | AC2 细化、FR-009 |
| I-R8 | 保存失败整个回滚：分别在 `receipt_records` 插入、`receipt_records` 删除、`receipt_counters` 写入上建会出错的触发器，各重打一次 → 500，记录、次数与出错前相同，不返回凭条；去掉触发器后重打成功，N 为出错前次数加 1 | AC-103、FR-024 |
| I-R9 | 打开后单子变了：先读详情（可重打），再改单子，再用原单号重打，都不写库。出园结算 → 409 `closed`；作废 → 409 `voided`；旧单号（`legacy`，不换号）转到别的苗圃 → 403 `other_nursery`。系统单号转苗圃换号后用旧号重打得到 409 `number_retired`，见 I-R11 | AC-106、FR-025、S-2 |
| I-R10 | 带查询参数（`?x=1`、`?a=1&a=2`、`?a=`）→ 400 `invalid_query`，`params` 指明参数名与原因，正文不含参数原值，不写库；不是 `application/json` → 415；未登录 401 | AC-107、FR-028 |
| I-R11 | 转苗圃改号：改号前生成、重打 2 次，改号后新苗圃前台重打 → N 为 3，凭条印新单号；记录随单子；原单号重打 409 `number_retired`；原苗圃前台不能重打 | BR-4、S-2、E-8 |
| I-R12 | 重打前后详情的 `order`、`permissions` 逐字相同，列表计数相同，`settlements`、`orders` 行不变 | AC10、AC-109、FR-012 |
| I-R13 | 迁移：在 008 之前的结构上插入 2 行旧记录 → 执行迁移 → 两行 `kind = 'generate'`，详情显示为“生成”，`reprintCount` 为 0，可以重打；迁移再执行一次不报错、不重建约束；约束拒绝形状不对的行；回退后旧代码（007 的 `generateReceipt` 语句）插入的行为 `generate` | S-1、第 10 节 |
| I-R14 | 重打的日志只有 `http.request`（路由模板 `/api/v1/orders/:id/receipt-reprints`），没有客户姓名、电话与凭据 | FR-027 |

端到端（新文件 `e2e/receipt-reprint.spec.mjs`，对着测试环境）：

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| E-R1 | 前台打开生成过的在养单：“重打凭条”在“生成凭条”之后、可点；`#reprint-hint` 逐字。点击后没有确认框（`page.on('dialog')` 未触发），同一标签页到凭条页：成功提示逐字，标题旁“第 1 次打印”，交接时点 = 生成时刻，两联标记位置正确，`.rc` 中没有重打时刻。点“打印”调用 `window.print`；下载文件名 `{单号}_hx.html`，文件在断网的新页面中打开后 `.rc` 文字与页面相同、带标记 | AC1、AC2、AC-102、AC-105、FR-013、FR-016、LF-005、LF-007、LF-008 |
| E-R2 | 同一单以 4 个不同时刻重打 4 次：每次凭条 N 递增、交接时点不变。详情页依次核对：`#receipt-latest` 逐字；表头“时刻、类别、操作人”；只 3 行且最上面为“重打 · 第 4 次打印”；生成那行已不在表中；`RECORDS_NOTE` 逐字。凭条页刷新、打印、下载后记录与次数不变，提示为“最近一次重打的凭条”那句 | AC2、AC3、AC7、AC8、AC-101、FR-014 |
| E-R3 | 打印样式（见 8.3）：重打的 1 盆、13 盆与长单号凭条，在凭条页与下载文件中各打印成 PDF | AC-105、S-5、LF-005、LF-008 |
| E-R4 | 不能重打：财务、没有所属苗圃的前台与主管、已作废、已结束（各先生成过）、别的苗圃。逐一核对：详情页“重打凭条”禁用；`#reprint-deny-note` 逐字（财务只有整句）；直接打开凭条页标题“不能生成或重打凭条”、原因句为“生成或重打”版、`DENIED_NOTE`，没有寄养信息；重打接口不是 201；记录条数不变 | AC4、AC6、AC4 细化、AC6 细化 |
| E-R5 | 生成过但没重打过的单可以重打。从没生成过的单：“重打凭条”禁用；`#reprint-deny-note` 逐字；没有 `#receipt-latest`；直接打开凭条页为“这张单还没有生成过凭条”与 `NOT_GENERATED_TEXT` | AC5、AC5 细化、FR-018 |
| E-R6 | 重打后点“生成凭条”：新凭条没有标记、交接时点为点击时刻；`#receipt-latest` 为“生成的凭条，没有“第 N 次打印”标记”，累计次数不变；凭条页提示指向“重打凭条”，页面不出现“要补打新的凭条，请回详情页再点“生成凭条”。”；再重打 N 接着加 1 | AC9、AC9 细化、AC-104 |
| E-R7 | 重打保存出错画面：`page.route` 让第一次重打请求得到 500。凭条页显示 `#receipt-error` 逐字与“重试”，没有凭条、打印、下载；详情页记录与次数不变。点“重试”（真的发到服务）后凭条为第 1 次打印 | AC-103（页面部分） |
| E-R8 | 打开详情页后，另一个上下文改了单子，再点原页面的“重打凭条”，记录与次数都不变。按改法分三种写期望：① 作废、出园结算（系统单号的单子，`createSystemOrder`）：凭条页 `h1`“不能生成或重打凭条”，`#receipt-reason` 为“生成或重打”版原因句。② 转到别的苗圃，系统单号的单子：转苗圃会换号，原页面用旧单号提交，重打接口返回 409 `number_retired`。凭条页用旧单号加载，显示现有的停用单号画面：`h1`“单号已停用”，`retiredText` 那句带当前单号（S-2），不显示“不能生成或重打凭条”。③ 转到别的苗圃，旧单号的单子（`createOrder(nursery, id, …)`，`idSource: "legacy"`，不换号）：凭条页显示“不能生成或重打凭条”，原因句为别的苗圃那句（带两个苗圃代码）。②、③ 在接口层另有 I-R11、I-R9 覆盖 | AC-106、S-2 |
| E-R9 | 重打前后详情页的状态进度、寄养信息、盆栽、客户、结算摘要、参展暂停、取回通知文字相同；列表中这张单的行相同 | AC10、AC-109 |
| E-R10 | 两个上下文同时调重打接口：两张凭条 N 不同 | AC2 细化 |
| E-R11 | 重打凭条接口带查询参数 400，错误体有参数名、没有原值；重打凭条与下载文件中没有客户姓名、电话、苗圃、操作人、“元”与 `svg/canvas/img` | AC-107、AC-108 |
| E-R12 | 待取、代管、待处置单各生成一次后重打成功；主管重打、打印、下载成功 | AC1 |

### 8.3 打印样式怎么测（E-R3，沿用 007 E-3 的测法）

- 造三张重打过一次的凭条：4 位测试苗圃代码（`nursery(4)`，普通排法）下 1 盆、13 盆各一张，16 位代码（`nursery(16)`，长单号排法）下 13 盆一张。
- 凭条页与下载文件（断网的新页面中打开）分别 `page.pdf({ preferCSSPageSize: true, printBackground: true })`，断言下面各项：
  - 只有 1 页（标记加长后不分页、不截断，S-5）；
  - 纸宽 76 毫米（215.4±0.5 pt）；
  - 纸长等于 `receiptPageHeightMm(盆数, 长单号, true)`（±0.5 毫米），比同一张单没有标记时长 13.5 毫米；
  - 样式表中 `@page` 的 `margin` 仍为 `5mm`。
- `emulateMedia('print')` 后，在页面上测量：
  - `.rc-mark-keep` 在 `.rc-title` 下方、`.rc-kv` 上方；
  - `.rc-mark-give` 在交接联 `.rc-part` 下方、`.rc-last4` 上方；
  - 两处 `span` 的 `border-top-style` 为 `solid`、颜色为黑色；
  - 两处都在 `.rc` 内，`.rc` 没有溢出（`scrollHeight <= clientHeight`、`scrollWidth <= clientWidth`）；
  - 屏幕上只有 `.paper` 内的 `.rc` 可见。
- 生成的凭条（没有标记）：现有 E-3 不改，仍守护纸长与版式与改动前相同（LF-006）。

### 8.4 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

| 验收标准 | 为什么公开入口验证不了 | 由哪些开发者测试证明 |
| --- | --- | --- |
| AC-103 中“保存重打记录出错时不记记录、次数不变、没有凭条” | 核验无法让测试环境的数据库在重打时出错；页面画面可在浏览器端拦截请求看到，但那不是真实的保存失败 | I-R8（真实库上用触发器造成失败，证明整体回滚）、E-R7 |
| AC7 中“最早的一条不再保存，不只是不显示” | 公开接口只返回最近 3 条 | I-R2（直接查库） |
| S-1“上线前已有的凭条记录显示为‘生成’、累计次数从 0 起” | 测试环境中造不出“迁移前”的数据 | I-R13 |
| AC10、AC-109 中“没有写别的表” | 前后对比详情、列表可以核验；“没写别的表”只能查库、读代码 | I-R12、代码评审（重打事务只写 `receipt_records`、`receipt_counters`） |
| FR-027“重打不把客户内容写进日志” | 核验看不到服务日志 | I-R14 |

### 8.5 要修改的已有测试（`testChanges`）

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/receipt.test.mjs` | U-2 对 `receiptView` 返回值的逐字比较多一项 `reprintNo: null` | 5.2：`Receipt` 加 `reprintNo`（FR-008）；生成的凭条其余字段不变 |
| `tests/receipt-doc.test.mjs` | 第 113 行 `FINANCE_NOTE` 的期望改为“…、生成凭条、重打凭条。” | FR-004、AC6 细化 |
| `tests-integration/receipt.test.mjs` | ① 第 93、332 行 `records[0]` 的逐字期望各加 `kind: 'generate', reprintNo: null`；I-3 第 250 行（已结束、已作废后四种账号读到的记录）的逐字期望同样改为 `[{ at: AT_ISO, byName: '王敏', byLogin: 'test-it-rf', kind: 'generate', reprintNo: null }]`，改后仍守护“已结束、已作废的单子对各账号照常显示以前的记录”与三个凭条接口都拒绝、不写库。② 第 227 行财务 `receipt` 的逐字期望加 `canReprint: false, reprintDeniedReason: 'finance', reprintCount: 0, latest: null`。③ 第 41 行 `allRows` 不改（只取原有四列）。I-11（迁移）不改：它截取 007 之前的部分，008 段在其后 | 5.1：详情 `receipt` 加字段（FR-019、FR-021）；生成的行为与原有字段的值不变 |
| `e2e/receipt.spec.mjs` | ⓪ 第一个用例（新建、没生成过凭条的在养单）：第 57～58 行原断言“按钮行最后一个按钮是可点的‘生成凭条’”，改为两条断言：倒数第二个按钮（`buttons.nth(await buttons.count() - 2)`）是可点的“生成凭条”；最后一个按钮（`buttons.last()`）是禁用的“重打凭条”（LF-001、AC5）。第 59 行原断言 `#action-notes` 不含“生成凭条”四字，改为只断言没有以“生成凭条：”开头的拒绝原因：`page.locator('#action-notes p', { hasText: /^生成凭条：/ })` 数量为 0。改后仍守护这张单能生成凭条，不会因原因区新出现的“重打凭条：……请点“生成凭条”。”一行而失败。① E-4：第 279 行再次打开的提示改为 `receiptInfoText` 的“生成的”那句；第 285 行列头改为 `['时刻', '类别', '操作人']`；第 290 行说明改为 `RECORDS_NOTE`；`expectedRows` 与第 331、485 行的记录行期望在时刻后加“生成”；第 308 行改为 `endedRecordsNote('closed')`。② `expectDenied`（E-6）：`#action-notes p` 的“最后一行”改为按文字定位“生成凭条：{原因}”，另断言 `#reprint-deny-note` 为“重打凭条：…”；凭条页标题改为“不能生成或重打凭条”，`#receipt-reason` 改为“生成或重打”版原因句；说明改为 `DENIED_NOTE`。③ 第 84 行标题断言不改（生成的凭条标题不变） | FR-014、FR-017、FR-019～FR-022、AC9 细化、R5。该文件在冒烟集中（“寄养交接凭条端到端”），改后仍守护生成、打印、下载与不能生成的行为，只是文字随规格改写 |
| `e2e/finance.spec.mjs` | 第 36 行 `#action-notes` 期望改为新整句；第 40～41 行记录行期望在时刻后加“生成”；另断言“重打凭条”禁用 | FR-004、FR-019、AC6 |
| `e2e/support.mjs` | 只加 `reprintAt`（7.6），已有函数不改 | 新用例要用 |

其余已有测试不改。本会话核对过下面几处（按审查意见补查：在 `e2e/`、`tests-integration/`、`tests/` 中查过按钮行 `.actions`、`#action-notes`、记录 `byLogin` 的逐字比较，以及 `Receipt` 的字面量比较；除上表各处外没有别的会失败）：
- `tests-integration/receipt.test.mjs` 第 128 行比较的两个凭条都来自新代码，都带 `reprintNo: null`，不用改。
- `tests-integration/finance.test.mjs` 的写操作清单只断言已列出的接口。重打接口的财务 403 由 I-R5 覆盖，不改这个文件。
- 冒烟集中其他用例对 `#action-notes` 只用包含匹配（`void.spec.mjs`、`move.spec.mjs`），多出的“重打凭条：…”一行不影响。
- E-7（没生成过）的断言（“请在寄养单详情页点“生成凭条”。”包含匹配、记录区全文“凭条生成记录还没有生成过凭条。”）在新写法下仍成立。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

不变。不新增外部依赖。`db`（PostgreSQL，容器）沿用：新列、新表与约束由应用启动时的迁移建立，现有用户已有建表、改表权限；探测脚本 `scripts/probes/db.sh`（`probe.path`）不变。应用值 `NURSERY_TIME_ZONE`（交接时点、重打时刻也按它显示）与 `TEST_HOOK_TOKEN`（`testOnly`）不变。不新增运行依赖，`package.json` 不变，日期显示照旧用 `Intl.DateTimeFormat`（组织决策）。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

- 只改 `services[0].description`：“……寄养单详情页生成可打印、可下载的交接凭条”改为“……寄养单详情页生成与重打可打印、可下载的交接凭条”。
- `build`、`port`、`healthPath`、`exposed`、`testEnvironmentSetupCommands`（`node scripts/test-env-setup.mjs`）、`testIdentities`（五个，见 7.4）都不变。
- 不加 `fullEndToEndCommands`：全量端到端照旧经本目录 `runtime/deployment.json` 的 `functionalTests` 执行。

### 9.3 日志写法与 `operations.errorLogRules`

日志写法不变：未处理异常（含重打保存出错）照旧记 `level: "error"`、`event: "http.unhandled_error"`。现有规则 `app-error-log`（`level` 为 `error`、`fatal`）已经覆盖，不改。

## 10. 回退方式

本次改了数据结构（加列、加表），回退按下面的顺序：

1. 回退合并提交，重新部署上一版镜像。旧代码的迁移只建不删，遇到已有的新列、新表不报错（I-R13 守护）。
2. 回退后：
   - **数据**：新列、`receipt_counters` 表与其中的累计次数都留在库里，旧代码不读也不写。旧代码生成凭条时，新列取缺省值（`kind = 'generate'`），约束仍满足。
   - **旧代码的显示**：读最近一条记录时不看类别。如果某张单最近一条是重打记录，旧代码的凭条页把那次重打的时刻当作交接时点，也不印“第 N 次打印”。详情页把重打记录当作普通的生成记录列出。
   - **处理办法**：回退期间要补给客户的凭条，前台照现状的办法再点“生成凭条”。
3. 再次上线本版本：迁移再执行不重复建，累计次数接着原来的数，回退期间旧代码插入的记录都显示为“生成”。
4. 撤不回的：已经打印、交给客户的“第 N 次打印”凭条在纸上，撤不回。回退后系统里仍留着重打记录与次数，前台对照时以留在库里的记录为准。
5. 不需要删列删表。确实要清掉时，在回退后的旧代码下执行 `DROP TABLE receipt_counters; ALTER TABLE receipt_records DROP CONSTRAINT receipt_records_kind_shape, DROP COLUMN kind, DROP COLUMN reprint_no, DROP COLUMN handover_at;`。这样会丢掉重打记录的类别与次数，只在决定永久放弃本功能时由运维执行，本交付不执行。

## 11. 风险

### 11.1 规格本身的问题

1. **重打标记的文字前后有两种写法（已由产品负责人决定，计划按规格写）。** 批准原型的记录（GR-381e8ddc…:1）中，R1、R3、R4 写的是“重打 · 第 n 次”；产品负责人退回上一版规格的意见（GR-08a78963…:1）指明以原型对话第 2 条消息为准，即“第 N 次打印”。已接受的规格按退回意见写，本计划全部按规格的“第 N 次打印”写。没有新问题。
2. **交接联的内容与项目说明不同（已由产品负责人决定）。** 项目说明 AGENTS.md 领域“交接联”写的是“只印寄养单号后四位和约定取回日”，R1 让交接联也印“第 N 次打印”。意图 Q2 提问时已写明这一冲突，规格 FR-010 也记下了。技术负责人已回答（DC-HT-DLV-20261231-EC1F262D281F-0001）：按产品负责人的决定实现，不改计划，例外记入本交付的重大决策（见 12.1 X-1）；领域定义在交付外经项目知识的修改去改，本交付不改 AGENTS.md。
3. **项目说明内部的条码规则互相矛盾（与本次无关，不改）。** AGENTS.md 的约定写“凭条上印寄养单号的条码”，决策又写“凭条上不印条码”。现状与意图非目标都是不印，本次照旧不印（FR-026）。
4. **各层说明对凭条标题、页边距的写法不同（与本次无关，不改）。** 组织写“寄养交接单”、3 毫米，个人全局说明写“寄养交接小票”、5 毫米，项目写“盆栽交接凭条”。现有凭条为“盆栽交接凭条”、5 毫米。意图约束“标题、页边距沿用现有凭条”，本次不动。
5. 没有发现与意图矛盾、缺规则或做不到的地方。

### 11.2 技术风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 标记加高后打印分页或截断 | 凭条印成两张，或丢掉页脚 | 纸长按 `RECEIPT_LAYOUT_MM.mark` 加长；U-R6 守护 CSS 与常量一致；E-R3 实际打印测量（单页、纸长、位置） |
| 同时重打得到相同的 N | 违反 AC2 | 事务先 `FOR UPDATE` 锁住单子行，次数用 `RETURNING` 取；I-R7、E-R10 并发验证 |
| 回退后旧代码对“最近一条是重打”的单显示错的交接时点 | 回退期间补打的凭条时点不对 | 第 10 节写明，回退期间改用“生成凭条” |
| 现有冒烟用例 `e2e/receipt.spec.mjs` 的逐字断言随文字改写 | 改动不同步会让冒烟失败 | 8.5 逐条列出要改的断言，实现时一起改 |

### 11.3 拆分建议

无。改动集中在凭条一处（一张表加列、一张小表、一个写接口、两页），一次能做完。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 交接时点存在每条重打记录上（`handover_at`），累计次数单独存一张表；没有另存“最近一次生成的时刻” | 最新一条记录永远不会被“只留 3 条”删掉，从它就能得出交接时点，不需要第二份要同步的数据（BR-1）。次数无法从留下的记录得出（重打后再生成 3 次，重打记录就全删了），只能单独存（FR-009、AC-104）。另外不用回填：缺省值就满足 S-1，回退后再上线也不会有过期的数据 |
| D-2 | 生成与重打共用 `receipt_records` 与 `seq` | 规格要求同一张表、合计 3 条（FR-019、FR-020），删记录的语句可以不改 |
| D-3 | 重打是一个新的写接口 `POST …/receipt-reprints`，不给生成接口加参数 | 生成接口的行为必须不变（FR-011）；组织约定不允许用查询参数改变行为；一个接口一个动作，权限与错误码各自清楚 |
| D-4 | 重打时没生成过返回 409 `receipt_not_generated` | 沿用已有的 `code`，页面一处判断；单子存在、只是状态不允许，用 409 与 `receipt_not_allowed` 的 `voided`、`closed` 一致。读接口上仍是 404（不改现有行为） |
| D-5 | 页面文字照原型用双引号嵌套 | 规格正文的单引号只是文档里的嵌套写法；已批准原型的画面是双引号 |
| D-6 | 进行中只显示“正在重打…”并禁用按钮，不加别的动效 | FR-029 交给编码；与“生成凭条”的现有做法一致 |
| D-7 | 读凭条、下载文件接口拒绝时的消息仍是“生成”版原因句 | 这两个接口的错误码、消息是现有行为（I-3 守护）。凭条页按 `reason` 与附加字段自己写“生成或重打”版（FR-017），不改接口 |
| D-8 | 能重打时“重打凭条”用主要按钮样式，“生成凭条”保持普通样式 | 照原型与 LF-001 |

### 12.1 重大决策与有理由的例外（宪章“记录重大决策和有充分理由的例外”）

| 编号 | 内容 | 依据与理由 | 后续 |
| --- | --- | --- | --- |
| X-1 | **例外：交接联另印“第 N 次打印”。** 项目说明 AGENTS.md 领域“交接联”写“只印寄养单号后四位和约定取回日”。本交付重打的凭条在交接联另印“第 N 次打印”（4.4），位置在联名下、单号后四位上。生成的凭条，交接联与原来逐字相同（LF-006） | 产品负责人对原型 R1 的回答与退回规格的意见：两联都印，前台才能从客户手里那一联分辨是哪一张（意图“想要的”第 2 点、AC2）；规格 FR-010。技术负责人的回答 DC-HT-DLV-20261231-EC1F262D281F-0001：按此实现，不改计划，记为本交付的例外 | 领域定义改为“交接联印单号后四位和约定取回日，重打的凭条在交接联另印‘第 N 次打印’”。由技术负责人在交付外经项目知识的修改去改；本交付不改 AGENTS.md（平台保护文件）。实现报告在“实现中自定的事项”之外原样转述本条，供第 12 步更新系统现状时把“交接联”的现状写成新内容 |

## 13. 待验证假设与实验

无。本计划的决定都能由代码与文档回答：PostgreSQL 的 `ADD COLUMN IF NOT EXISTS … DEFAULT`、`ON CONFLICT … RETURNING`、行锁，现有代码都已在用。打印尺寸沿用 007 已验证过的测法，本次只多一个固定高度。没有做实验，也没有留下临时文件。

## 14. 计划审查意见的处理

第二版，按计划审查（NR-DLV-20261231-EC1F262D281F-0014）与技术负责人的回答修订。各条都采纳，没有不同意的。

| 意见 | 处理 |
| --- | --- |
| 交人决定：交接联另印“第 N 次打印”与 AGENTS.md 领域定义不一致，怎样留档 | 按技术负责人的回答（DC-HT-…-0001）：实现不变，在 12.1 记为例外 X-1，11.1 第 2 条改为已决定；领域定义由技术负责人在交付外修改 |
| 已有测试的改动清单漏了几处 | 已核对属实（`e2e/receipt.spec.mjs:56-59`、`src/web/js/order.mjs:79-89`、`tests-integration/receipt.test.mjs:250`）。8.5 补上 `e2e/receipt.spec.mjs` 第 57～59 行与 `tests-integration/receipt.test.mjs` 第 250 行，写明改后仍守护的内容。又在三类测试中补查了同类断言，没有别的遗漏。`testChanges` 涉及的文件没有变 |
| E-R8 对转苗圃的期望与换号后的画面不符 | 已核对属实（`src/db/repo.mjs:546-552` 系统单号转苗圃改 `orders.id`，`src/db/repo.mjs:329-334` 旧号返回 `number_retired`）。E-R8 改为三种：作废和出园看“不能生成或重打凭条”；系统单号转苗圃看停用单号画面；旧单号转苗圃看别的苗圃原因。I-R9 同样改写，写明转苗圃用旧单号的单子，换号的情况归 I-R11 |
