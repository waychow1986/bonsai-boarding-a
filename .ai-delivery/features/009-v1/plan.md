# 编码计划：重打凭条逐次留底（苗圃前台）

依据：意图第 2 版（已接受）；已接受的规格 `spec.md`（下称“规格”，条目号沿用）；已批准原型 `prototype/`（提交 6633aa65）与批准原型时人的答案 R1～R9；系统现状 `.ai-delivery/system-current.md`（下称“现状”）；仓库代码。

现状中的约定（模块划分、路由声明、错误体、财务只读、查询参数校验、测试三层、造数与清理入口、测试身份、日志写法）全部沿用，本计划只写本次改什么。

## 1. 总体做法

1. **留底就是当时那份下载文件的全文。** 重打事务在记下重打记录的同一事务里，用现有的 `receiptFileHtml(receiptView(单子, 这条记录), 凭条样式全文)` 生成这一次的下载文件全文，存进这条记录的新列 `copy_html`。下载时原样返回，不再按单子现在的数据重新生成。这样，当时的单号、盆数、盆径、约定取回日、交接时点、“第 N 次打印”与当时的样式都固定下来（FR-001、FR-003、AC2、AC3）。
2. **记录不再删除。** 去掉生成、重打事务里“删掉第 4 条及更早的记录”的语句；详情返回全部记录（FR-005、FR-008、BR-3）。
3. **每条记录记下当时的单号。** 新列 `order_id_at` 在生成、重打时写入当时的单号。它不随转苗圃级联改号，用于“当时单号”注明与留底文件名（FR-011、FR-016、R3、R4）。
4. **按记录下载。** 新增只读接口 `GET /api/v1/orders/{id}/receipt-reprints/{n}/file`，用来按第几次重打取留底，资格与现有“下载留底”用同一个判断函数（FR-015～FR-025）。另有一个页面地址 `/orders/{id}/receipt-reprints/{n}`：直接打开时由页面脚本下载；没有下载到时，页面显示原因卡片（FR-020、FR-021）。
5. **上线日。** 库里一张单行表记下本功能的迁移第一次执行的时刻，按苗圃时区换成日期，就是页面上的“{上线日}”。`copy_html` 为空的重打记录就是“上线前的重打”（BR-1、A-1）。
6. 文字照旧集中在 `src/web/js/receipt-doc.mjs`（凭条与凭条页、详情页的凭条文字），财务说明在 `src/web/js/pause-text.mjs`。

## 2. 改哪些文件与顺序

### 第 1 步：领域纯函数与文字（FR-010～FR-014、FR-016、FR-018、FR-019、FR-028）

- `src/domain/receipt.mjs`：删除 `RECEIPT_KEEP`；加 `reprintCopyFileName(idAt, n)` → `` `${idAt}_hx_R${n}.html` ``；加 `parseReprintNo(text)`（见 4.4）；`receiptDenied` 不改，下载资格直接用它（FR-017）。
- `src/web/js/receipt-doc.mjs`：
  - 原因句加动词 `download`，前缀“下载凭条：”；
  - 加 `copiesSinceText`、`recordsNote(since)`；
  - 加记录表的“留底”格文字、“当时单号”文字与说明；
  - 加下载页的标题与说明；
  - 加凭条页的新说明；
  - 改 `LATEST_HINT`、`endedRecordsNote`、`reprintFlash`、`REPRINT_FAILED_TEXT`；
  - 删除 `RECORDS_NOTE`。
  - 逐字见 6.3。
- `src/web/js/pause-text.mjs`：`FINANCE_NOTE` 末尾加“、下载凭条”（FR-019）。

### 第 2 步：库（FR-001～FR-007、FR-022、FR-023、BR-1～BR-3）

- `src/db/schema.sql` 末尾加“009”一段（第 3 节）：两列、一条约束、一张单行表。
- `src/db/repo.mjs`：
  - `generateReceipt`：插入时写 `order_id_at`；删掉删除语句。
  - `reprintReceipt`：插入时写 `order_id_at` 与 `copy_html`（由调用方传入的 `ctx.renderCopy(order, record)` 生成）；删掉删除语句（4.1）。
  - `listReceiptRecords`：去掉 `LIMIT`，多取 `order_id_at` 与 `copy_html IS NOT NULL AS has_copy`，不取 `copy_html` 本身。
  - 新增 `findReprintRecord(q, orderId, n)`、`readReprintCopy(q, orderId, seq)`、`receiptCopiesSince(q)`（4.2、4.3）。
  - 新增只供测试入口的 `seedLegacyReceiptRecords(pool, orderId, records)`（7.6）。
  - `toReceiptRecord` 多带 `idAt`、`hasCopy`。

### 第 3 步：接口（FR-015～FR-025、FR-028）

- `src/server/routes/receipts.mjs`：
  - 重打接口：先读凭条样式全文，传入 `renderCopy`；响应多一项 `copyFileName`（5.3）；
  - 新增按记录下载接口（5.4），路由声明 `headers: RECEIPT_FILE_HEADERS`、`query: []`；
  - `sendDenied` 的动词可为 `download`。
- `src/server/views.mjs`：`receiptPanelView` 多一个参数 `copiesSince`，`receipt` 多 `copiesSince`，`records[]` 多 `idAt`、`copy`、`copyFileName`（5.1）。
- `src/server/routes/orders.mjs`：详情读 `receiptCopiesSince` 传给 `receiptPanelView`。
- `src/server/routes/pages.mjs`：加页面路由 `/orders/:id/receipt-reprints/:n` → `receipt-copy.html`（5.5）。
- `src/server/routes/test-hooks.mjs`：加 `POST /api/test/orders/:id/legacy-receipt-records`（7.6）。
- `src/server/app.mjs`：`match()` 解码失败时连同已匹配的路由一起返回；`handle()` 在返回解码失败的 404 前先写入该路由声明的固定响应头（4.4 末条）。其他行为不变。

### 第 4 步：页面（FR-008～FR-021、FR-028、LF-001～LF-010）

- `src/web/js/order.mjs`：“凭条生成记录”一块按 6.1 改写；“重打凭条”成功后的提示带留底文件名。
- 新页面 `src/web/receipt-copy.html` 与脚本 `src/web/js/receipt-copy.mjs`（6.2）。
- `src/web/js/receipt.mjs`：重试成功后的提示带留底文件名；“下载留底”说明下加一行（6.3）。
- `src/web/style.css`：留底列、“当时单号”、记录超过 8 条时区域内滚动且表头固定（`.rec-many`）、下载页卡片（照原型 `style.css` 第 456～461 行）。

### 第 5 步：测试、文档与声明

- 单元：`tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs` 增改（8.2、8.5）。
- 集成：新文件 `tests-integration/receipt-copy.test.mjs`；改 `tests-integration/receipt.test.mjs`、`tests-integration/receipt-reprint.test.mjs`（8.5）。
- 端到端：新文件 `e2e/receipt-copy.spec.mjs`；`e2e/support.mjs` 加辅助函数；改 `e2e/receipt.spec.mjs`、`e2e/receipt-reprint.spec.mjs`、`e2e/finance.spec.mjs`（8.5）。
- `docs/api.md`：第 1.3 节错误码、第 8 节交接凭条（8.1、8.3、8.6 改，新增 8.7、8.8）、页面路由表、只供测试的入口。
- `README.md`：页面清单加“按记录下载凭条留底”，测试入口加一行。
- `docs/deployment.json`：只改服务描述（9.2）；本目录 `runtime/deployment.json`（开发者命令，内容与 008 相同）已随本计划第一版提交（提交 494258f），批准前已就位，编码阶段不改。

顺序：第 1 步 → 第 2 步 → 第 3 步 → 第 4 步，每步跑一次单元与集成测试；第 5 步的测试随各步写。

## 3. 数据模型

`src/db/schema.sql` 末尾加一段，与现有写法相同：只建不删、可重复执行。

```sql
-- ---------- 009：重打凭条逐次留底（009 编码计划第 3 节）。可重复执行。 ----------
-- order_id_at：记下这条记录时这张单的单号。不加外键，也不随转苗圃级联改号；009 之前的行为空。
-- copy_html：重打留底，即这次重打的下载文件全文（含内嵌样式），写入后不再修改；生成记录与 009 之前的重打为空。
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS order_id_at text NULL;
ALTER TABLE receipt_records ADD COLUMN IF NOT EXISTS copy_html text NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'receipt_records'::regclass AND conname = 'receipt_records_copy_shape') THEN
    ALTER TABLE receipt_records ADD CONSTRAINT receipt_records_copy_shape CHECK (
      copy_html IS NULL OR (kind = 'reprint' AND order_id_at IS NOT NULL AND length(copy_html) > 0));
  END IF;
END $$;

-- 本功能上线的时刻：迁移第一次执行时写入一行，以后不再改（页面上的“{上线日}”）。
CREATE TABLE IF NOT EXISTS receipt_copy_launch (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  launched_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO receipt_copy_launch DEFAULT VALUES ON CONFLICT (id) DO NOTHING;
```

| 表.列 | 类型 | 含义 | 写入 |
| --- | --- | --- | --- |
| `receipt_records.order_id_at` | `text`，可空 | 这条记录发生时这张单的单号（当时单号） | 生成、重打事务写当时的 `orders.id`；009 之前的行为空（A-2：不注明“当时单号”） |
| `receipt_records.copy_html` | `text`，可空 | 重打留底：这次重打给出的下载文件全文（UTF-8 HTML，含内嵌的凭条样式与 `@page` 规则） | 只由重打事务写入一次；没有任何修改它的语句。约束 `receipt_records_copy_shape`：只有重打记录能有，有时当时单号必须有，且不能是空串 |
| `receipt_copy_launch.launched_at` | `timestamptz` | 本功能在这个库上线的时刻（迁移第一次执行时数据库的 `now()`） | 迁移写一次；再执行迁移、回退后再上线都不改 |

- 主键、`seq`、`kind`、`reprint_no`、`handover_at`、`receipt_counters` 都不变。`receipt_records` 指向 `orders(id)` 的外键仍是 `ON UPDATE CASCADE`：转苗圃改号时，记录与留底跟着单子走（FR-007）。`order_id_at` 是普通文本列，不受级联影响。
- 每张单的记录、留底都不设上限（BR-3）。一份留底大约 6～8 KB：凭条样式 4.5 KB，加凭条正文；盆多时略长。
- 查找第 N 次重打：`WHERE order_id = $1 AND kind = 'reprint' AND reprint_no = $2`。主键 `(order_id, seq)` 已经按单子缩小范围，一张单的行数很少，不另建索引。`reprint_no` 由 `receipt_counters` 单调加 1，同一张单内不会重复；仍按 `ORDER BY seq DESC LIMIT 1` 取，防御性地取最新一条。
- “上线前的重打”：`kind = 'reprint' AND copy_html IS NULL`（BR-1）。
- 生成记录不存留底（FR-004）。

## 4. 规则的实现口径

### 4.1 重打事务 `reprintReceipt(pool, id, account, ctx)`（FR-001、FR-002、FR-005、FR-029、R8）

在现有事务中按下面的顺序办理：

1. 锁单子；
2. 取最新一条记录；
3. 判断能否重打；
4. 累计次数加 1；
5. 算出这条重打记录 `record = { seq, kind: 'reprint', at, byLogin, byName, reprintNo, handoverAt }`，规则不变；
6. 调 `ctx.renderCopy(order, record)` 得到 `html`；
7. 插入记录，`order_id_at = order.id`，`copy_html = html`；
8. 返回 `{ ok, order, record: { …, idAt: order.id, hasCopy: true } }`。

- 删掉原来的 `DELETE FROM receipt_records … seq <= seq - 3`。
- `renderCopy` 由路由提供：`(order, record) => receiptFileHtml(receiptView(order, record, config.timeZone), css)`。`css` 是进入事务前读好的 `receiptCss()` 全文。所以留底与这次重打后“下载留底”得到的 `{单号}_hx.html` 逐字节相同；凭条页显示的也是同一张凭条。
- 记录与留底在同一条 `INSERT` 里写入，任何一步出错（含 `renderCopy` 抛出、约束不满足、库出错）整个事务回滚：没有记录，次数不变，接口返回 500 `internal_error`，凭条页显示 FR-002 的出错提示（R8）。
- `generateReceipt`：插入时多写 `order_id_at = order.id`；删掉删除语句。其他不变（AF-1）。

### 4.2 按记录下载的判断（FR-017、FR-020、FR-021、FR-022、FR-023、A-4、A-6）

接口 `GET /api/v1/orders/{id}/receipt-reprints/{n}/file` 按下面的顺序判断，只返回第一个成立的结果：

1. 未登录：401 `unauthenticated`（现有 `auth: 'api'`）。
2. 带任何查询参数：400 `invalid_query`（现有 `query: []`，在查库之前）。
3. `repo.getOrder(pool, id)`：
   - 不存在且不是停用单号：404 `not_found`；
   - 停用单号：404 `not_found`，带 `currentId`、`movedOn`（现有 `sendNotFound`）。
4. `parseReprintNo(n)` 不是正整数，或 `findReprintRecord(pool, order.id, n)` 没有找到：404 `receipt_reprint_not_found`。只按这张单的当前单号查，取不到别的单的记录（FR-022）。
5. `receiptDenied(account, order, clock.today)` 不为空：403／409 `receipt_not_allowed`，原因与状态码同现有，消息为“下载”版原因句（FR-018）。
6. 记录没有留底（上线前的重打）：404 `receipt_copy_not_kept`，带 `copiesSince`。
7. `readReprintCopy(pool, order.id, record.seq)` 读出 `copy_html`：
   - 查询出错，或读出为空：抛出，由现有处理返回 500 `internal_error`（FR-021）；
   - 正常读出：200，正文为 `copy_html` 原样的 UTF-8 字节。

- 不写库，不改次数（FR-023）。每一步都是只读查询。
- 第 4 步在第 5 步之前，是规格 A-6、FR-020 定的先后。记录本身在详情页对所有能打开详情的账号可见（现状第 96 条），所以先报“没有这条记录”不泄露信息。

### 4.3 上线日 `copiesSince`（FR-012、FR-020、A-1）

- `receiptCopiesSince(q)` 读 `receipt_copy_launch.launched_at`，用 `todayIn(config.timeZone, launchedAt)`（`src/domain/dates.mjs`）换成苗圃时区的日期 `YYYY-MM-DD`。
- 页面上用 `copiesSinceText` 写成“2027 年 7 月 1 日”：年、月、日与数字之间有空格，照规格 A-1 与原型。这与凭条上“2027年7月20日”（不带空格）的写法不同，规格就是这样定的，两者不统一。
- 每个环境各自是自己的上线日：测试环境是本版本第一次部署到测试库的那天，正式环境是发布那天。

### 4.4 第几次重打的取值（FR-020 第 1 条、FR-025）

- 第几次重打在路径里，不在查询参数里。所以 FR-025 中“放在查询参数里”的分支不适用；查询参数只有一条规则：出现任何参数名都是 400（与现有凭条接口相同，AC-108 前半）。
- `parseReprintNo(text)`：匹配 `^[1-9][0-9]{0,8}$` 时返回整数，否则返回 `null`。`null` 按“没有这条重打记录”处理（规格 FR-020 第 1 条“含第几次不是正整数”）。
- 消息不回显路径原文（计划审查意见；组织约定“错误体不回显原值”）：
  - `parseReprintNo` 得到整数时（只是这张单没有这一次），消息为“寄养单 {当前单号} 没有第 {N} 次重打的记录。”，`{N}` 是解析出的整数，与 AC-105 逐字相同；
  - 得到 `null` 时（不是不超过 9 位的正整数，如 `0`、`01`、`abc`、任意文字），消息为“寄养单 {当前单号} 没有这一次重打的记录（第几次须为正整数）。”，不含路径中的任何文字。
  - `{当前单号}` 取自库中查到的单子，不取路径原文。
  - 文字为 `receipt-doc.mjs` 的 `reprintNotFoundText(id, n)`（`n` 为 `null` 时用第二句），接口与下载页共用。
- **路径段的百分号编码不合法**（如 `…/receipt-reprints/%E0/file`）：现有路由匹配在解码失败时直接返回通用 404，早于写入路由声明的固定响应头（`src/server/app.mjs:38-42`、`93-94`、`101`）。本次改为：解码失败时仍按已匹配的路由先写入它声明的固定响应头，再返回现有的 404 `not_found`“找不到该资源。”。
  - 这样 5.4 接口的这种响应也带 `X-Receipt-Ver: 1`（FR-024、AC-107）；现有 `…/receipt/file` 同样多带版本头，其他路由没有固定响应头，不受影响。
  - 错误码仍为通用的 `not_found`，不是 `receipt_reprint_not_found`：解码失败时连单号都读不出，无法按 FR-020 第 1 条写出“寄养单 {单号} 没有……”。这是比 FR-020 第 1 条窄的一处，技术负责人已接受（DC-HT-DLV-20261231-EC05077B7041-0003：“百分号编码不合法时返回通用 404 并带版本头，这类地址页面不会产生”），记入结果信封 `narrowings`（D-15）。
- 上面不回显地址原文的两句（第几次不是正整数时的说明、下载页“没有这张寄养单，请检查单号。”）与规格 FR-020 第 1 条措辞不同，技术负责人已接受，作为对 FR-020 第 1 条措辞的收窄记录在案（DC-HT-DLV-20261231-EC05077B7041-0002），记入结果信封 `narrowings`（D-16）。

### 4.5 详情的记录（FR-008～FR-011、FR-019、A-2、A-5）

- 全部记录，按 `seq` 从大到小排列，即最近的在前，与现状相同（A-5）。
- 每条记录的 `copy`：
  - 生成记录为 `null`；
  - 重打记录有留底时为 `"kept"`；
  - 重打记录没有留底时为 `"none"`。
- 有留底时 `copyFileName = reprintCopyFileName(idAt, reprintNo)`，否则为 `null`。
- “当时单号”注明的条件：`idAt` 不为空，并且不等于这张单现在的单号。上线前的行 `idAt` 为空，不注明（A-2）。
- 能否下载：沿用详情中已有的 `canGenerate`、`deniedReason`，判断与下载接口是同一个函数（FR-017）。不另加重复的字段。

## 5. 接口契约

接口契约写在 `docs/api.md`，内容即本节。共同约定（错误体、Cookie、财务只读、版本头的写法）沿用现状。

### 5.1 `GET /api/v1/orders/{id}` 详情（改动：`receipt` 多一项，`records[]` 每项多三项）

```
receipt = {
  …现有各项不变（canGenerate, deniedReason, accountNursery, timeZone, canReprint, reprintDeniedReason, reprintCount, latest）,
  copiesSince: "YYYY-MM-DD",            // 新：本功能上线日（苗圃时区），见 4.3
  records: [                             // 改：全部记录（不再最多 3 条），最近的在前
    {
      at, byName, byLogin, kind, reprintNo,   // 现有，不变
      idAt: string | null,                    // 新：记录发生时的单号；009 之前的记录为 null
      copy: "kept" | "none" | null,           // 新：重打有留底 kept／上线前的重打 none／生成记录 null
      copyFileName: string | null             // 新：copy 为 kept 时为 "{idAt}_hx_R{reprintNo}.html"，否则 null
    }
  ]
}
```

- 能下载某条留底的条件：`copy === "kept"` 并且 `canGenerate === true`。不能下载的原因取 `deniedReason`，与现有“下载留底”相同（FR-017、AC6）。
- 所有能打开详情的账号（含财务、别的苗圃、没有所属苗圃）都返回这些字段，取值与账号无关；只有 `canGenerate`、`deniedReason` 等现有项按账号变化（现状第 96 条）。
- `latest`、`reprintCount` 的算法不变（BR-4）。

### 5.2 `Receipt` 对象

不变。读最近一次凭条、下载 `{单号}_hx.html` 两个接口的行为与响应都不变（FR-026、FR-027）。

### 5.3 `POST /api/v1/orders/{id}/receipt-reprints` 重打凭条（改动：同时存留底，响应多一项）

- 成功：201 `{ receipt: Receipt, copyFileName: "{当时单号}_hx_R{N}.html" }`。`copyFileName` 是新加的，供凭条页提示用（FR-028）。
- 判断顺序、错误码、消息都不变。
- 保存出错（记录或留底任一样）时整个回滚：500 `internal_error`，没有记录，次数不变，不返回凭条（FR-002）。

### 5.4 `GET /api/v1/orders/{id}/receipt-reprints/{n}/file` 按记录下载重打留底（新）

- 路径参数：`id` 是寄养单号（当前单号）；`n` 是第几次重打，须为正整数。
- 查询参数：不接受任何参数。
- 请求体：无。
- 要求登录。

**成功 200**

- 正文是 `copy_html` 原样的 UTF-8 字节：只含凭条本身，样式内嵌，没有脚本与外部资源。标题“〔寄养〕盆栽交接凭条 · {当时单号}”（A-3），凭条带两处“第 N 次打印”。
- 响应头：
  - `Content-Type: text/html; charset=utf-8`
  - `Content-Disposition: attachment; filename="{当时单号}_hx_R{N}.html"; filename*=UTF-8''{当时单号}_hx_R{N}.html`（现有 `attachment()` 写法，ASCII 文件名中 `[^A-Za-z0-9._-]` 换成 `_`）
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`
  - `X-Receipt-Ver: 1`
- 不写库。

**失败**（按判断顺序，见 4.2；所有响应都带 `X-Receipt-Ver: 1`，错误体为现有 JSON 形状，不带寄养信息与凭条内容）

| 顺序 | 状态 | `code` | 场合 | 消息与附加字段 |
| --- | --- | --- | --- | --- |
| 1 | 401 | `unauthenticated` | 未登录 | “请先登录。登录后才能查看寄养单。” |
| 2 | 400 | `invalid_query` | 带任何查询参数 | `params: [{ name, reason: "unknown" }]`，不回显原值 |
| 3 | 404 | `not_found` | 单号不存在／停用单号 | 现有消息；停用单号带 `currentId`、`movedOn` |
| 0 | 404 | `not_found` | 路径段百分号编码不合法（解码失败，早于其他判断） | “找不到该资源。”（4.4） |
| 4 | 404 | `receipt_reprint_not_found`（新） | `n` 不是正整数，或这张单没有第 `n` 次重打的记录 | `n` 为正整数时“寄养单 {当前单号} 没有第 {n} 次重打的记录。”；否则“寄养单 {当前单号} 没有这一次重打的记录（第几次须为正整数）。”，不回显路径原文（4.4） |
| 5 | 403 | `receipt_not_allowed` | `reason`：`finance`、`no_nursery`、`other_nursery`（带 `orderNursery`、`accountNursery`） | “下载”版原因句（FR-018） |
| 5 | 409 | `receipt_not_allowed` | `reason`：`voided`、`closed`（带 `checkOut`） | 同上 |
| 6 | 404 | `receipt_copy_not_kept`（新） | 第 `n` 次重打是上线前的重打，没有留底 | “第 {n} 次重打在 {上线日，如 2027 年 7 月 1 日}以前（本功能上线前），当时没有留底，不能下载。”，带 `copiesSince` |
| 7 | 500 | `internal_error` | 读取留底出错 | 现有“系统出错了，请稍后再试。” |

- 财务账号不先返回 `forbidden`：本接口是只读接口，与现有两个读接口相同，返回 `receipt_not_allowed`，`reason: "finance"`。

### 5.5 页面路由（新）

| 路径（GET） | 内容 | 未登录时 |
| --- | --- | --- |
| `/orders/{id}/receipt-reprints/{n}` | 页面骨架 `receipt-copy.html`（不含数据），页面脚本请求 5.4 的接口：成功时就地下载文件，并显示“已下载”卡片；没有下载到时显示原因卡片（6.2）。这是详情页“下载”链接的 `href`，也是规格说的“下载地址” | 302 到 `/login?reason=required&next=…`（现有 `auth: 'page'`） |

### 5.6 错误码（`docs/api.md` 1.3 节加两行，改一行）

- 加：404 `receipt_reprint_not_found`、404 `receipt_copy_not_kept`（含义见 5.4）。
- 改：`receipt_not_allowed` 一行加“按记录下载接口用‘下载’版原因句”。

### 5.7 只供测试的入口（新，见 7.6）

`POST /api/test/orders/{id}/legacy-receipt-records`。

## 6. 页面

### 6.1 寄养单详情页“凭条生成记录”（`src/web/js/order.mjs`；FR-008～FR-015、FR-019、LF-001～LF-006）

改写 `receiptRecordsCard(data)`。照原型 `app.js` 第 316～358 行，去掉原型的待定标记。

- **标题**：`h2` 为“凭条生成记录”，有记录时后接 `span.meter#receipt-records-count`“共 N 条”。没有记录时只写“还没有生成过凭条。”，不加“共 0 条”（AF-4）。
- **最近一次给出的凭条**：`#receipt-latest` 写法不变，其下说明改为新的 `LATEST_HINT`（FR-013）。
- **表格**：表格“凭条生成记录”，列头依次为“时刻”“类别”“操作人”“留底”。
  - 每行“类别”格中是标签；记录有“当时单号”时，标签下另起一行 `div.muted.small.then-id`，写“当时单号 {idAt}”（FR-011、LF-003）。
  - “留底”格 `td.copy-cell` 按记录分三种：
    - 生成记录：`span.muted`“—”，`title`“生成的凭条不另存留底”。
    - 上线前的重打：`span.muted.small.no-copy`“上线前的重打没有留底”，没有下载入口。
    - 上线后的重打，能下载时：链接 `a.dl`，`href` 为 `/orders/{当前单号}/receipt-reprints/{N}`，文字“下载 ”加 `span.fname`“{文件名}”。可见名称是“下载 {文件名}”，`title` 为“下载第 N 次打印的凭条（重打那一刻的原样）”。
    - 上线后的重打，不能下载时：禁用按钮“下载”，`title` 为“下载”版原因句（R5、LF-004）。
  - 点链接时阻止默认跳转，在本页请求 5.4 的接口，不打开预览页，不弹确认（R2、FR-015）：
    - 200：用响应的 blob 与 `copyFileName` 触发下载；表下 `#copy-download-status`（`role="status"`）写“已下载 {文件名}。”（FR-030 惯例）。
    - 401：跳登录页（现有 `loginUrl()`）。
    - 其他：把状态码与错误体放进 `sessionStorage`，键 `boarding.copyFailed`，值 `{ id, n, status, error }`，然后同一标签页打开 5.5 的页面，由该页显示原因（FR-020、FR-021）。网络出错时 `status` 为 0。
- **记录多时**：超过 8 条时表格外层加样式类 `rec-many`。
  - 样式：`max-height: 420px; overflow-y: auto`，`thead th { position: sticky; top: 0; background: #fff }`。
  - 8 条及以下不加这个样式类，不出现区域内滚动（FR-009、AC-103、LF-005）。
  - 不分页，不折叠。
- **表下各行**（依次，`p.muted.small`）：
  1. 有“当时单号”注明时：“‘当时单号’：重打后转过苗圃、改过单号的，下载到的凭条印的是当时的单号。”（FR-011，引号见 D-5）。
  2. 有上线后的重打记录，且不能下载时：`#download-deny-note`“下载凭条：{“下载”版原因句}”（FR-019、R5）。
  3. `#records-note`：`recordsNote(copiesSince)`（FR-012）。
  4. 已结束、已作废时：`endedRecordsNote(code)` 的新句子（FR-014）。
  5. `#copy-download-status`（`role="status"`，平时为空）。
- **重打成功提示**：“重打凭条”成功时 `setFlash(reprintFlash(res.data.receipt, res.data.copyFileName))`（FR-028）。
- **财务**：`#action-notes` 照旧只有 `FINANCE_NOTE` 一句，句子已改为新整句（FR-019）。
- **手机竖屏**：390 宽时页面不横向滚动（现有 E-13 守护）。留底列的文件名允许在 `.fname` 内断行（`word-break: break-all`）。

### 6.2 按记录下载页 `/orders/{id}/receipt-reprints/{n}`（新：`src/web/receipt-copy.html`、`src/web/js/receipt-copy.mjs`；FR-020、FR-021、LF-008、LF-009）

- **骨架**：与 `receipt.html` 同样的顶栏与 `main`；`<title>〔寄养〕下载凭条留底</title>`。脚本加载后把标题改为“〔寄养〕下载凭条留底 · {单号} · 第 {n} 次重打”（LF-009：以“〔寄养〕”开头）；地址中的第几次不是正整数（`parseReprintNo` 为 `null`）时不加“ · 第 {n} 次重打”，不把地址原文写进标题（4.4）。
- **面包屑**：“寄养单 › {单号} › 凭条留底”。
- **结果从哪里来**：
  - `sessionStorage` 中有 `boarding.copyFailed`，并且其中的 `id`、`n` 与本页一致时，读出后立即删除，直接按其中的结果显示，不再请求接口。所以详情页上没下载到时，看到的就是那一次的原因（R9）。
  - 否则请求 5.4 的接口。
- **各结果的显示**：都是一张卡片 `.card.receipt-state`：`h1` 标题、说明 `p`（`#copy-reason`）、链接“返回寄养单详情”（指向当前单号的详情）。不显示凭条与寄养信息（LF-008、SP-4）。

| 接口结果 | `h1` | 说明 |
| --- | --- | --- |
| 200 | “已下载凭条留底” | 就地用 blob 下载，文件名取 `Content-Disposition` 的 `filename*`。说明为“已下载 {文件名}。下载不算生成或重打，凭条记录与重打次数不变。”，另有按钮“再下载一次”：浏览器拦下自动下载时，用户点这个按钮再下（12 节 D-9） |
| 404 `receipt_reprint_not_found` | “没有这条重打记录” | 接口错误消息原样显示（4.4 的两句之一，不含地址原文） |
| 403／409 `receipt_not_allowed` | “不能下载凭条” | “下载”版原因句；另起一段“没有下载到文件；凭条记录与重打次数不变。” |
| 404 `receipt_copy_not_kept` | “这次重打没有留底” | “第 {N} 次重打在 {上线日}以前（本功能上线前），当时没有留底，不能下载。” |
| 404 `not_found` 带 `currentId` | “单号已停用” | 现有 `retiredText`，加链接“查看 {当前单号}”（A-4） |
| 404 `not_found` | “没有这张寄养单” | “没有这张寄养单，请检查单号。”（不写出地址中的单号原文，D-16） |
| 500、网络出错、其他 | “没有下载到凭条” | “读取这一次的留底时出错，请稍后再试。凭条记录与重打次数不变。”（R9、FR-021） |
| 401 | — | 跳登录页，登录后回到本页 |

### 6.3 文字（集中在 `receipt-doc.mjs`；财务说明在 `pause-text.mjs`）

| 名称 | 文字（逐字） | 依据 |
| --- | --- | --- |
| `receiptDenyText(d, { verb: 'download' })` | 现有五句，动词换成“下载”，例如“财务账号只能查看，不能下载凭条。”“这张单在苗圃 {单子苗圃}，你的账号所属苗圃是 {账号苗圃}，只能为本苗圃的寄养单下载凭条。”；`prefix: true` 时前缀“下载凭条：” | FR-018 |
| `copiesSinceText(date)` | “2027 年 7 月 1 日” | A-1 |
| `recordsNote(since)` | “生成和重打的记录全部保留，最近的在前。每次重打都留一份底，下载到的是那一次给出的凭条原样，不会被后来的重打或生成替换；{上线日}以前的重打没有留底，不能下载。生成的凭条不另存留底，最近一次给出的凭条请在凭条页“下载留底”。” | FR-012、R6 |
| `LATEST_HINT` | “客户拿来的凭条：没有“第 N 次打印”的是生成的凭条，按交接时点对照；印了“第 N 次打印”的，N 就是第几次重打，可在下表下载那一次的凭条对照。” | FR-013 |
| `endedRecordsNote(code)` | “这张单已结束，不能再生成或重打凭条，也不能下载以前的凭条；以前的记录照常显示。”（作废为“已作废”） | FR-014 |
| `NO_COPY_TEXT` | “上线前的重打没有留底” | FR-010 |
| `thenIdText(id)` | “当时单号 {单号}” | FR-011 |
| `THEN_ID_NOTE` | ““当时单号”：重打后转过苗圃、改过单号的，下载到的凭条印的是当时的单号。” | FR-011 |
| `copyLinkText(name)` | “下载 {文件名}” | FR-010 |
| `reprintNotFoundText(id, n)` | `n` 为整数：“寄养单 {单号} 没有第 {N} 次重打的记录。”；`n` 为 `null`：“寄养单 {单号} 没有这一次重打的记录（第几次须为正整数）。” | FR-020 第 1 条、AC-105、4.4 |
| `reprintFlash(r, copyFileName)` | “已重打凭条（第 N 次打印）。交接时点仍为 {时刻}，已记入这张单的凭条生成记录，并留了一份底（{文件名}），以后可在记录里再下载这一次的凭条。请打印后交给客户。”（首句加粗，凭条页现有 `flashParts` 不改） | FR-028 |
| `REPRINT_FAILED_TEXT` | “保存重打记录和留底时出错，这次没有记下，也没有留底，重打次数不变，没有凭条可打印或下载。请重试。”（前面仍是加粗的“凭条没有重打。”） | FR-002 |
| `RECEIPT_COPY_NOTE` | “这里下载的是最近一次给出的凭条。以前某一次重打的凭条，请在详情页“凭条生成记录”里下载那一条。”（凭条页 `#receipt-copy-note`，在 `#receipt-note` 之后） | FR-028 |
| 下载页各句 | 见 6.2 表 | FR-020、FR-021 |
| `FINANCE_NOTE` | “财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条、下载凭条。” | FR-019 |

- 删除 `RECORDS_NOTE`（“只保留最近 3 条记录……”），页面上任何地方不再出现这句（LF-006、AC8）。
- 引号：规格正文中嵌套的单引号只是文档里的写法，页面照原型用双引号嵌套（沿用 008 计划 D-5）。

## 7. 可测性约定

现状“可测性约定”中的控件、造数入口、清理入口、测试时钟、测试身份全部沿用。下面只写本次新增或改变的部分。

### 7.1 接口契约的位置

`docs/api.md`：第 1.3 节错误码，第 8 节交接凭条（8.1 详情、8.6 重打改动，新增 8.7 按记录下载、8.8 页面），第 9 节只供测试的入口。内容即本计划第 5 节与 7.6。

### 7.2 公开观察点（产品有意改变行为的状态）

| 状态 | 从哪里读 | 取值 |
| --- | --- | --- |
| 这张单的全部凭条记录 | 详情接口 `receipt.records`（全部，最近的在前）；详情页表格“凭条生成记录”的行、`#receipt-records-count`“共 N 条” | 条数不设上限 |
| 某条记录有没有留底 | 详情接口 `records[].copy`；“留底”格 | `kept`（下载入口）／`none`（“上线前的重打没有留底”）／`null`（生成记录，“—”） |
| 留底文件名 | 详情接口 `records[].copyFileName`；重打接口响应 `copyFileName`；下载响应 `Content-Disposition` | `{当时单号}_hx_R{N}.html` 或 `null` |
| 当时单号 | 详情接口 `records[].idAt`；类别格下 `.then-id`“当时单号 …” | 单号或 `null`（上线前的记录） |
| 能否按记录下载及原因 | 详情接口 `receipt.canGenerate`、`receipt.deniedReason`（与现有下载留底同一判断）；详情页下载按钮是否禁用、`#download-deny-note` | `true`／`false`；`null`、`finance`、`no_nursery`、`voided`、`closed`、`other_nursery` |
| 上线日 | 详情接口 `receipt.copiesSince`；`#records-note` 中的日期 | `YYYY-MM-DD` |
| 按记录下载的结果 | 5.4 接口的状态码与 `code`；下载页 `h1` 与 `#copy-reason` | 见 5.4、6.2 |

### 7.3 关键控件（角色与可见名称）

- **详情页**
  - 区域“凭条生成记录”（`#receipt-records`），标题后有“共 N 条”（`#receipt-records-count`）。
  - 表格“凭条生成记录”，列头“时刻”“类别”“操作人”“留底”。
  - 上线后的重打、能下载：链接“下载 {当时单号}_hx_R{N}.html”（`a.dl`，`href` 为 `/orders/{单号}/receipt-reprints/{N}`）。
  - 上线后的重打、不能下载：禁用按钮“下载”，`title` 为原因句。
  - 上线前的重打：文字“上线前的重打没有留底”（`.no-copy`）；生成记录为“—”。
  - 类别标签下的“当时单号 …”（`.then-id`）。
  - 表外层 `.table-wrap`，超过 8 条时带 `.rec-many`。
  - 表下：`#download-deny-note`、`#records-note`、`#copy-download-status`（`role="status"`）。
- **下载页**：`h1` 依次为“已下载凭条留底”“没有这条重打记录”“不能下载凭条”“这次重打没有留底”“没有下载到凭条”“单号已停用”“没有这张寄养单”之一；说明 `#copy-reason`；链接“返回寄养单详情”；成功时另有按钮“再下载一次”。
- **凭条页**：`#receipt-copy-note`；重打成功提示（`role="status"`）中含留底文件名；重打出错 `#receipt-error`（文字见 6.3）。

### 7.4 测试身份（沿用，不新增）

验收标准涉及的身份都已由现有的 `node scripts/test-env-setup.mjs`（部署声明 `testEnvironmentSetupCommands`）建好，固定登录名与 `testIdentities` 机密名如下：

| 身份 | 登录名 | `testIdentities` 机密名 | 用于 |
| --- | --- | --- | --- |
| 前台，所属苗圃 `TVQS` | `test-verify-qiantai` | `VERIFY_FRONT_PASSWORD` | AC1～AC5、AC7～AC9、AC-101～AC-109 |
| 前台，没有登记所属苗圃 | `test-verify-qiantai-wu` | `VERIFY_FRONT_NO_NURSERY_PASSWORD` | AC6 |
| 主管，所属苗圃 `TVQS` | `test-verify-zhuguan` | `VERIFY_SUPERVISOR_PASSWORD` | AC4（主管下载）、AC5（作废、出园结算） |
| 主管，没有登记所属苗圃 | `test-verify-zhuguan-wu` | `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD` | AC6 |
| 财务 | `test-verify-caiwu` | `VERIFY_FINANCE_PASSWORD` | AC6 |

“别的苗圃的前台或主管”（AC6）与“转入苗圃的前台”（AC3）不用另建账号。现有五个身份中有所属苗圃的只有 `TVQS` 的前台与主管，没有人能在别的苗圃生成或重打，所以都从 `TVQS` 出发（计划审查意见）：

- **AC3（转入苗圃的前台）**：
  1. `POST /api/test/orders` 在 `TVLS` 建一张单（转苗圃要求转入苗圃已有寄养单；`TVLS` 已有单时省去）；
  2. 同样在 `TVQS` 建一张系统给号的单（不带 `id`），记下单号甲；
  3. `test-verify-qiantai` 在甲上生成、重打（得 R1）；
  4. `test-verify-qiantai` 经正式转苗圃接口 `POST /api/v1/orders/{甲}/move`（`{ "toNursery": "TVLS" }`）转到 `TVLS`，单号换为乙；前台、主管转苗圃不看所属苗圃（现状角色表“转苗圃”一行；`src/server/routes/actions.mjs:154-162`）；
  5. 再把乙转回 `TVQS`，单号换为丙（流水不回退，丙 ≠ 甲）；
  6. 这时 `test-verify-qiantai` 就是转入苗圃 `TVQS` 的前台：打开丙的详情，R1 那条注明“当时单号 甲”，下载到的文件名与凭条上的单号都是甲。
- **AC6（别的苗圃）**：在 `TVQS` 重打后只做上面第 4 步（转到 `TVLS`），`TVQS` 的前台与主管就是“所属苗圃不是这张单当前苗圃”的账号。
- 也可以经现有 `POST /api/test/accounts` 另建所属苗圃为 `TVLS` 的前台（登录名须以 `test-` 开头）。这个账号不在 `testIdentities` 中，核验会话自己设密码、用完不必保留；上面的做法不需要它。

### 7.5 核验怎么造数（经页面、公开接口与造数入口）

1. **建单**：`POST /api/test/orders`（带 `X-Test-Token`）在 `TVQS`、`TVLS` 建单，不带 `id` 时系统给号，转苗圃会换号（AC3 要用，做法见 7.4）。
2. **生成与重打**：详情页点按钮，或调 `POST …/receipts`、`POST …/receipt-reprints`（请求体 `{}`）。请求带 `X-Test-Now`（如 `2027-06-21T09:00:00+08:00`），每次给不同的分钟，记录时刻才能区分。生成 1 次、重打 4 次即得 AC8 的状态；重打 14 次即得 AC-103 的 15 条。
3. **AC1 的“当次给出的凭条”**：每次重打后立即在凭条页“下载留底”得到 `{单号}_hx.html`。以后按记录下载的 `_R{N}` 文件应与它逐字节相同（4.1）。
4. **改单子的数据**：
   - 转苗圃换号：正式转苗圃接口；
   - 出园结算、作废：主管经正式接口。
   - 盆数、盆径、约定取回日在网页上不能改；续寄产生新单，不改原单。所以“数据后来变化”在测试环境只有改单号这一种可做（见 8.4）。
5. **上线前的重打（AC9）**：用 7.6 的测试入口，在新建的测试单上补“上线前”的生成与重打记录（没有留底），再经正式接口重打，就得到同一张单上新旧两种记录。
   - 补记录前先读任一张单的详情 `receipt.copiesSince`（测试库的上线日）。补的每项 `at`、`handoverAt` 都要早于上线日当天 0 点（苗圃时区），例如上线日的前一天或更早；入口会拒绝不早于上线日的时刻（7.6）。否则页面会写“{上线日}以前的重打没有留底”，而这几条记录的时刻却在上线日之后，自相矛盾。
   - 之后经正式接口重打时，`X-Test-Now` 取晚于补的记录、也晚于上线日的时刻。
6. **读取留底出错（AC-102 的页面部分）**：在浏览器端用 `page.route` 让第一次 `GET …/receipt-reprints/{n}/file` 得到 500。真实的读取出错见 8.4。
7. **重打保存出错（AC-101 的页面部分）**：照现有做法，`page.route` 让第一次 `POST …/receipt-reprints` 得到 500。
8. **清理**：`DELETE /api/test/nurseries/{code}` 照旧级联删除记录、留底与次数。

### 7.6 只在测试环境开放的造数入口（新）：`POST /api/test/orders/{id}/legacy-receipt-records`

- **为什么要加**：AC9 要求有“上线前已有的重打记录”的单子。上线后每次重打都会留底，公开入口造不出没有留底的重打记录，测试环境也没有上线前的数据。只有加这个入口，核验才能经公开入口验证 AC9；不加，AC9 整条只能记为测试缺口。
- **人的决定**：技术负责人已同意加（DC-HT-DLV-20261231-EC05077B7041-0001，2026-12-31），限定为：只在测试环境开放、沿用现有测试令牌、只能作用于测试苗圃的单子、不能给已有上线后记录的单子补记录。下面的开关与规则逐条落实这四项；第 12 步更新系统现状时，把现状第 424 行“凭条没有专门的造数入口……”改为如实描述本入口（X-3）。
- **开关**：与现有 `/api/test/` 入口相同。服务拿到 `AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明中已有的 `TEST_HOOK_TOKEN`，`testOnly: true`），并且请求头 `X-Test-Token` 与它一致时才开放，否则 404；不经登录。不新增开关或令牌。
- **请求**：`{ "records": [ { "kind": "generate" | "reprint", "at": "带时区的 ISO 8601 时刻", "handoverAt"?: "带时区的 ISO 8601 时刻" } ] }`，1～20 项，按顺序追加。
- **规则**（任一项不合要求时 422 `validation_failed`，整个不写）：
  - 单号须为现有寄养单的当前单号，单子须在测试苗圃（`^T[0-9A-Z]{3,15}$`），否则 422“只能为测试苗圃中的寄养单补记录。”；
  - 这张单不能已有本功能上线后写下的记录（`order_id_at` 不为空的行），否则 422“这张单已有上线后的凭条记录，不能再补上线前的记录。”。这样补出来的数据与真实的上线前数据一样，排在上线后的记录之前；
  - `kind` 只能是两种之一；`at` 须为合法时刻；
  - 每项的 `at` 与给出的 `handoverAt` 都须早于上线日（`receiptCopiesSince`，苗圃时区）当天 0 点，否则 422“补的上线前记录，时刻须早于上线日 {上线日，如 2027 年 1 月 5 日}。”。这样补出的记录与页面说明“{上线日}以前的重打没有留底”一致（计划审查意见）；
  - 各项 `at` 须不早于这张单已有最新一条记录的时刻，且按请求中的顺序不递减，否则 422“补的记录时刻须按先后排列，且不早于已有的记录。”。这样按 `seq` 排出的“最近的在前”与时刻一致；
  - 重打项的交接时点：给了 `handoverAt` 就用它，没给时按现有规则取这张单最近一条记录（生成取其时刻，重打取其 `handover_at`）。两者都没有时 422“没有可沿用的交接时点，请给出 handoverAt。”。给 `handoverAt` 是为了造出“生成那条已按只留 3 条删掉”的上线前数据（原型 `JY27QS0026`）。
- **写入**：一个事务内先 `FOR UPDATE` 锁单子，逐项插入 `receipt_records`：`seq` 接着已有最大值，操作人 `test-legacy`／“上线前记录”，`order_id_at` 与 `copy_html` 都为空；重打项同时把 `receipt_counters` 加 1，`reprint_no` 取加 1 后的值。只写这两张表。
- **成功**：201 `{ records: [{ seq, kind, reprintNo }], reprintCount }`。
- **数据保护**：
  - 只碰测试苗圃的单子，与现有入口用同一个 `TEST_NURSERY` 判断；
  - 不关掉、不绕开、不放宽任何现有保护；
  - 守护测试入口的现有测试不改。
- **端到端封装**：`e2e/support.mjs` 加 `seedLegacyReceiptRecords(id, records)`。

### 7.7 端到端用例怎么运行

- 新文件 `e2e/receipt-copy.spec.mjs`，与现有用例同一套设施：`e2e/support.mjs`，被测地址 `AIDH_SERVICE_WEB_URL`，造数与测试时钟用 `AIDH_SECRET_TEST_HOOK_TOKEN`。每个用例自取 `test-e2e-` 开头的一次性账号与 `T` 开头的随机测试苗圃，结束时删除；互不依赖，可重复执行。
- 全量：`npm ci && npx playwright test`。只跑本次：`npx playwright test e2e/receipt-copy.spec.mjs`。
- `e2e/support.mjs` 加三个辅助函数，已有函数不改：
  - `seedLegacyReceiptRecords`；
  - `downloadCopy(context, id, n)`：经 API 请求，返回状态、响应头与正文字节；
  - `copiesSinceText`：从 `receipt-doc.mjs` 转出。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，已就位，命令与 008 相同）

| 类别 | 命令 | 全量运行一次的大致用时 |
| --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 约 20 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 约 2 秒 |
| `build` | `node scripts/build-check.mjs` | 约 2 秒 |
| `developerTests` | `node --test tests/`（现有 250 个，本会话实测约 1.7 秒；本次约加 15 个） | 约 2 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/`（连 dev 库，每个文件用临时模式） | 约 3 分钟（新文件约 25 秒） |
| `functionalTests` | `npm ci && npx playwright test`（平台准备测试环境时对着测试环境执行） | 约 7.5 分钟（新文件 `receipt-copy.spec.mjs` 约 90 秒） |

### 8.2 用例与验收标准对应

**单元**（`tests/receipt.test.mjs`、`tests/receipt-doc.test.mjs`）

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| U-C1 | `parseReprintNo`：“1”“12”“999999999”得整数；“0”“-1”“01”“1.0”“1e3”“abc”“”“1234567890”得 `null`。`reprintNotFoundText('JY27QS0001', 5)` 为 AC-105 逐字；`n` 为 `null` 时为第二句逐字，不含任何传入的路径文字 | FR-020 第 1 条、AC-105、4.4 |
| U-C2 | `reprintCopyFileName('JY27QS0019', 1) === 'JY27QS0019_hx_R1.html'` | FR-016、AC1 细化、AC3 细化 |
| U-C3 | `receiptDenyText` 的 `download` 动词五句逐字，带前缀时以“下载凭条：”开头；不给 `verb` 时与现有逐字相同 | FR-018、AC6 细化 |
| U-C4 | 6.3 表中各文字逐字；`copiesSinceText('2027-07-01') === '2027 年 7 月 1 日'`；`receipt-doc.mjs` 源文件中不再有“只保留最近 3 条” | FR-010～FR-014、FR-019、FR-028、LF-006 |
| U-C5 | `receiptPanelView`：`copiesSince` 原样返回；记录的 `idAt`、`copy`（`kept`／`none`／`null`）、`copyFileName` 按 4.5 得出；条数不截断（传入 15 条得 15 条） | FR-008、FR-010、FR-011、AC8 |

**集成**（新文件 `tests-integration/receipt-copy.test.mjs`；真实库，进程内启动服务）

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| I-C1 | 生成后重打：库中这条记录 `order_id_at` 为单号、`copy_html` 不为空。重打后立即请求 `…/receipt/file` 得到正文 X，`…/receipt-reprints/1/file` 的正文与 X 逐字节相同。响应头逐项与 5.4 相同（含 `X-Receipt-Ver: 1`、文件名 `{单号}_hx_R1.html`）。重打响应 `copyFileName` 同名。正文标题、两处“第 1 次打印”、交接时点为生成时刻 | AC1、FR-001、FR-016、AC-107 |
| I-C2 | 再重打两次、再生成一次：R1、R2、R3 各印各自的 N。R1 的 SHA-256 与第一次下载时相同。直接在库中改这张单的盆径、约定取回日后，R1 仍相同；凭条读接口按新数据出凭条 | AC2、FR-003 |
| I-C3 | 系统给号的单在苗圃 A 生成、重打，转到 B 换号。B 的前台按新单号请求 R1：200，文件名与正文都是旧单号；详情 `idAt` 为旧单号、`copyFileName` 为 `{旧单号}_hx_R1.html`。按旧单号请求：404 带 `currentId`、`movedOn`。A 的前台：403 `other_nursery`，“下载”版原因句 | AC3、FR-007、A-4、AC6 |
| I-C4 | 生成 1 次、重打 4 次：库中 5 行，详情 5 条，最近的在前，R1 仍可下载。另一张单生成 5 次：5 行全在 | AC8、FR-005、BR-3 |
| I-C5 | 拒绝矩阵：财务 403 `finance`、没有所属苗圃的前台与主管 403 `no_nursery`、别的苗圃 403 `other_nursery`（带两个苗圃）、已作废 409 `voided`、已结束 409 `closed`（带 `checkOut`）。消息为“下载”版逐字；错误体不含盆径、约定取回日、客户姓名电话；都带 `X-Receipt-Ver`；不写库。已作废、已结束时 `…/receipt/file` 也 409。不存在的 N 在各账号下都先报 `receipt_reprint_not_found` | AC5、AC6、FR-017～FR-020、SP-1、SP-4 |
| I-C6 | `n` 为 `0`、`-1`、`01`、`abc`、`1234567890`、`%E8%AF%B7%E8%87%B4%E7%94%B5`（“请致电”）：404 `receipt_reprint_not_found`，消息为 4.4 第二句逐字，正文不含路径原文；`n` 为 `99`：消息“寄养单 {单号} 没有第 99 次重打的记录。”。单 A 重打 1 次、单 B 重打 3 次，按 A 请求 3：404，正文不含 B 的单号。不存在的单号：404 `not_found` | AC-105、AC-109、FR-022 |
| I-C7 | 用测试入口给单子补“上线前”的生成与重打：详情中那条重打 `copy: "none"`、`idAt: null`，下载 404 `receipt_copy_not_kept`，消息含上线日，带 `copiesSince`。再经正式接口重打：新的 N 接着数，有留底可下载。别的苗圃账号请求上线前那条：先得 `receipt_not_allowed` | AC9、FR-020 第 2～3 条、A-6 |
| I-C8 | 查询参数 `?x=1`、`?a=1&a=2`、`?a=`：400 `invalid_query`，`params` 指明参数名，正文不含原值，带版本头。路径段编码不合法（`…/receipt-reprints/%E0/file`、`…/orders/%E0/receipt-reprints/1/file`）：404 `not_found`“找不到该资源。”，带版本头；`…/receipt/%E0` 这类不匹配凭条文件路由的地址行为不变。未登录：401，带版本头。页面路由未登录：302 到登录页，`next` 为本页地址 | AC-107、AC-108、AC-111 |
| I-C9 | 连续下载 R1 五次、被拒五次：`receipt_records` 行与 `receipt_counters` 不变；`…/receipt` 仍为最近一次给出的凭条 | AC7、FR-023、FR-026 |
| I-C10 | 保存出错整个回滚：建 `BEFORE INSERT` 触发器，`NEW.copy_html IS NOT NULL` 时出错，再重打：500，记录与次数与出错前相同，没有凭条。另建 `receipt_counters` 写入出错的触发器，同样回滚。去掉触发器后重打成功，N 为出错前加 1，可下载 | AC-101、FR-002 |
| I-C11 | 读取出错：在临时模式中把 `copy_html` 列改名，再下载：500 `internal_error`，带版本头，没有文件；行与次数不变；日志有 `http.unhandled_error`。改回列名后下载正常 | AC-102、FR-021 |
| I-C12 | 迁移：在 009 之前的结构（截取 `schema.sql` 到“009”一段之前）上，用 008 的语句插入生成与重打行，再执行迁移：两列为空，详情为 `copy: "none"`／`null`；`receipt_copy_launch` 一行。再执行迁移：`launched_at` 不变、约束不重建。约束拒绝生成记录带留底、留底为空串、有留底却没有当时单号。回退：旧迁移再执行不报错，008 语句插入的重打行显示为上线前的重打 | BR-1、A-1、第 10 节 |
| I-C13 | 重打、下载、被拒、读取出错时的服务日志：没有 `copy_html` 内容、盆径、约定取回日、客户姓名与电话，只有 `http.request`（路由模板 `/api/v1/orders/:id/receipt-reprints/:n/file`）与出错时的 `http.unhandled_error` | AC-110、SP-5 |
| I-C14 | 测试入口：令牌不对 404；非测试苗圃、已有上线后记录、没有可沿用的交接时点、21 项、`kind` 不对、`at` 不合法、`at` 或 `handoverAt` 不早于上线日当天 0 点、`at` 早于已有记录或不按先后都是 422，不写；成功时 `seq` 连续、次数加上重打项数、两列为空 | 7.6 |
| I-C15 | `copiesSince` 等于 `launched_at` 在 `NURSERY_TIME_ZONE` 下的日期；把 `launched_at` 改到某时区跨日的时刻，验证按苗圃时区取日 | FR-012、A-1 |
| I-C16 | 同一张单 5 个重打请求同时发出：5 份留底各印各自的 N，互不相同 | AC1、FR-001 |

**端到端**（新文件 `e2e/receipt-copy.spec.mjs`；对着测试环境）

| 编号 | 内容 | 验收标准 |
| --- | --- | --- |
| E-C1 | 本苗圃前台：生成后在详情页点“重打凭条”两次。每次到凭条页后：提示逐字含 `{单号}_hx_R{N}.html`、`#receipt-copy-note` 逐字，点“下载留底”存下 `_hx.html`。回详情页：<br>① 列头 4 列；两条重打记录的“留底”格为链接“下载 {单号}_hx_R1.html”“…R2.html”，生成记录为“—”。<br>② 点 R1 链接：得到下载，没有确认框（`dialog` 未触发），页面地址不变；`#copy-download-status` 为“已下载 …。”；文件名为 `_R1`，字节与第 1 次重打后存下的 `_hx.html` 相同。<br>③ 在断网的新页面打开：只有一张凭条，两处“第 1 次打印”，没有按钮、链接、脚本，没有发出请求。R2 同样做 | AC1、AC4、AC-104、AC-106、LF-002、LF-007、LF-010 |
| E-C2 | E-C1 之后再重打一次、再点“生成凭条”：再下载 R1，字节与之前相同。下载前后 `records.length`、`reprintCount` 不变；凭条页与“下载留底”是最近一次给出的凭条（生成的） | AC2、AC7 |
| E-C3 | 两个随机测试苗圃 A、B（用例自取，与 7.4 核验做法相同的路线）：A 的前台在 A 建系统给号的单甲，生成并重打，转到 B 得乙，再转回 A 得丙。A 的前台打开丙的详情（A 是转入苗圃）。下面的旧单号即甲：<br>① 那条记录类别下“当时单号 {旧单号}”，表下 `THEN_ID_NOTE`；<br>② 链接文字为“下载 {旧单号}_hx_R1.html”；<br>③ 下载的文件 `.rc-id`、`.rc-no` 为旧单号，标题含旧单号 | AC3、AC3 细化、LF-003 |
| E-C4 | 有重打的单子出园结算、另一张作废。本苗圃前台打开详情：<br>① “重打凭条”禁用；每条重打记录的“下载”按钮禁用，`title` 为“下载”版原因句；<br>② `#download-deny-note` 逐字；记录区新的 `endedRecordsNote` 逐字；记录照常全部列出；<br>③ 直接打开下载页：`h1`“不能下载凭条”，原因与“没有下载到文件；凭条记录与重打次数不变。”；<br>④ 凭条页“下载留底”也下载不到（现有“不能生成或重打凭条”画面） | AC5、AC5 细化、FR-014、FR-027 |
| E-C5 | 财务、没有所属苗圃的前台与主管、别的苗圃的前台，打开有重打的在养单详情：<br>① 下载按钮禁用、`title` 原因句逐字；<br>② `#download-deny-note` 逐字（财务的 `#action-notes` 为新的 `FINANCE_NOTE` 整句）；<br>③ 直接打开下载页为“不能下载凭条”与同一原因句；<br>④ 接口 `reason` 与 `…/receipt/file` 的 `reason` 相同 | AC6、AC6 细化、FR-019 |
| E-C6 | 生成 1 次、重打 4 次：标题旁“共 5 条”，5 行最近的在前，生成那行仍在且为“—”。4 条重打各自下载，各印各自的 N，“第 1 次打印”那条可下载。`#records-note` 为 `recordsNote(copiesSince)` 逐字；整页不出现“只保留最近 3 条” | AC8、AC8 细化、LF-001、LF-006 |
| E-C7 | 读 `copiesSince`，用 7.6 的入口给新单补“上线前”的生成 1 条、重打 2 条（时刻在上线日前一天），再经页面重打 1 次。详情页：第 3 次重打为下载链接；第 1、2 次“留底”格为“上线前的重打没有留底”，没有链接、没有按钮；直接打开 `/receipt-reprints/1` 为“这次重打没有留底”与逐字说明（含上线日） | AC9、AC9 细化 |
| E-C8 | 生成 1 次、重打 14 次：15 行全列出，没有分页或“显示全部”。表格外层有 `.rec-many`，可在区域内滚动（`scrollHeight > clientHeight`）；滚到底后 `thead th` 的上沿仍等于区域上沿。另一张 8 条的单：没有 `.rec-many`，`scrollHeight <= clientHeight` | AC-103、FR-009、LF-005 |
| E-C9 | 单 A 重打 1 次、单 B 重打 3 次：打开 A 的 `/receipt-reprints/3`、`/5`，得“没有这条重打记录”与逐字说明，没有下载事件；浏览器标题以“〔寄养〕”开头 | AC-105、AC-109、LF-008、LF-009 |
| E-C10 | `page.route` 让详情页第一次下载请求得到 500：同一标签页到下载页，显示“没有下载到凭条”与 R9 逐字说明，点“返回寄养单详情”回到详情；记录条数与次数不变；之后再点下载成功 | AC-102（页面部分）、R9 |
| E-C11 | `page.route` 让第一次重打请求得到 500：凭条页 `#receipt-error` 为“凭条没有重打。”加新的 `REPRINT_FAILED_TEXT`。点“重试”成功后，提示带留底文件名，详情页多一条可下载的重打记录 | AC-101（页面部分）、FR-002、FR-028 |
| E-C12 | 接口：带 `?x=1` 得 400，有参数名、没有原值；成功、被拒、400、401 的响应都带 `X-Receipt-Ver: 1`。未登录打开下载页跳登录页，登录后回到下载页并下载 | AC-107、AC-108、AC-111 |
| E-C13 | 打印样式，见 8.3 | AC1 细化、LF-007 |
| E-C14 | 本苗圃主管下载；在养、待取、代管、待处置的单子都能下载 | AC4 |
| E-C15 | 手机竖屏 390 宽，有上线后重打记录的详情页不横向滚动，记录表在卡片内 | LF-002 |

### 8.3 打印样式怎么测（E-C13，沿用 007 E-3、008 E-R3 的测法）

- 造三张重打过一次的凭条，取它们的留底：
  - 4 位测试苗圃代码（`nursery(4)`，普通排法）下 1 盆、13 盆各一张；
  - 16 位代码（`nursery(16)`，长单号排法）下 13 盆一张。
- 下载的留底文件在断网的新页面中打开，`page.pdf({ preferCSSPageSize: true, printBackground: true })`，断言下面各项：
  - 只有 1 页；
  - 纸宽 76 毫米（215.4±0.5 pt）；
  - 纸长等于 `receiptPageHeightMm(盆数, 长单号, true)`（±0.5 毫米）；
  - 与同一次重打后下载的 `{单号}_hx.html` 打印结果尺寸相同；
  - `@page` 的 `margin` 为 `5mm`。
- `emulateMedia('print')` 后，留底中 `.rc-mark-keep`、`.rc-mark-give` 的位置与 008 E-R3 的断言相同，`.rc` 没有溢出。
- 现有 E-3、E-R3 不改，仍守护凭条页与 `_hx.html` 的打印版式（FR-029）。

### 8.4 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

| 验收标准 | 为什么公开入口验证不了 | 由哪些开发者测试证明 |
| --- | --- | --- |
| AC-101“记录或留底存不上时这次重打不算” | 核验无法让测试环境的数据库在重打时出错；页面画面可以在浏览器端拦截请求看到，但那不是真实的保存失败 | I-C10（真实库上用触发器造成失败，证明整体回滚）、E-C11 |
| AC-102“读取留底出错” | 核验无法让测试环境的数据库在读取时出错 | I-C11、E-C10 |
| AC-110“日志里没有凭条内容与客户姓名电话” | 核验看不到服务日志 | I-C13 |
| FR-003 中“盆数、盆径、约定取回日后来变化”“凭条版式或文字后来修改”后留底不变 | 网页上没有修改盆栽与约定取回日的入口；测试环境不能换一版凭条样式 | I-C2（直接改库后下载不变）；代码评审：没有任何修改 `copy_html` 的语句，下载原样返回存下的字节 |
| AC9 中“真实的上线前数据” | 测试环境没有上线前的数据；核验用 7.6 的入口造出形状相同的记录 | I-C12（从 009 之前的结构迁移） |

### 8.5 要修改的已有测试（`testChanges`）

| 文件 | 改什么 | 理由 |
| --- | --- | --- |
| `tests/receipt.test.mjs` | 删去第 4 行对 `RECEIPT_KEEP` 的导入与第 18～20 行“保留最近 3 次”用例 | FR-005、BR-3：不再只留 3 条，常量删除 |
| `tests/receipt-doc.test.mjs` | ① 第 8 行导入改 `RECORDS_NOTE` 为 `recordsNote`；② 第 115 行 `FINANCE_NOTE` 改为新整句；③ 第 215 行 `LATEST_HINT`、第 217 行改为 `recordsNote('2027-07-01')` 的新句、第 218～219 行 `endedRecordsNote`、第 221 行 `reprintFlash(rp, 'JY27QS0008_hx_R2.html')`、第 227 行 `REPRINT_FAILED_TEXT` 改为 6.3 的新文字 | FR-002、FR-012～FR-014、FR-019、FR-028：文字按规格改写；改后仍逐字守护 |
| `tests-integration/receipt.test.mjs` | ① I-1 第 93 行、I-3 第 252 行、I-9 第 335 行 `records` 的逐字期望各加 `idAt`（I-9 为转苗圃前的旧单号）、`copy: null`、`copyFileName: null`；② I-3 第 227～230 行财务 `receipt` 逐字期望加 `copiesSince`（取自库中上线时刻）；③ I-2 改为“生成 4 次、5 次后库中 4、5 行全在，详情依次全部列出”；④ I-8 后半（删除出错的触发器）改为“建同样的删除触发器后生成仍成功，说明不再删除旧记录”，前半（插入出错整体回滚）不改 | FR-005、5.1：生成的行为、权限与原有字段不变，只是不再删除、记录多三项 |
| `tests-integration/receipt-reprint.test.mjs` | ① I-R1 第 103 行 `records[0]` 期望加 `idAt`、`copy: 'kept'`、`copyFileName`；② I-R2 第 128～133 行：库中 5 行全在（生成 + 重打 1～4），详情 `reprintNo` 依次为 `[4, 3, 2, 1, null]`；③ I-R4 第 170 行期望改为 5 条全列，第 171～173 行“再生成 3 次后重打记录全删”改为“重打记录全在”，再重打仍为第 4 次；④ I-R8 删去 `it_rp_del`（删除出错）一项，其余两项与“去掉触发器后成功、N 为 3”不改 | FR-005、FR-008：不再删除；重打的 N、交接时点、回滚的守护不变 |
| `e2e/receipt.spec.mjs` | ① 第 9 行导入改 `RECORDS_NOTE` 为 `recordsNote`；② E-4：第 290 行列头改为 4 列，第 291 行改为 4 行，`expectedRows` 改为 4 个时刻全列、每行末尾加“—”，去掉“最早那次不在表中”的断言，第 295 行改为 `recordsNote(copiesSince)`；③ E-5 第 336 行、E-9 第 494 行记录行期望末尾加“—”，E-9 的类别格另含“当时单号 {原单号}” | FR-005、FR-008、FR-010、FR-011、FR-012。该文件在冒烟集中（“寄养交接凭条端到端”），改后仍守护生成、打印、下载与不能生成的行为，只是记录表随规格多一列、全部列出 |
| `e2e/receipt-reprint.spec.mjs` | ① 第 11 行导入改 `RECORDS_NOTE` 为 `recordsNote`；② E-R1 第 85 行改为 `reprintFlash(receipt, copyFileName)`；③ E-R2 第 143 行列头 4 列，第 145～150、161、167 行改为 5 条全列（重打行末尾为“下载 {单号}_hx_R{N}.html”，生成行在最后、末尾为“—”），去掉“生成那行不在表中”的断言，说明改为 `recordsNote(copiesSince)` | 同上，FR-028。该文件在冒烟集中，改后仍守护重打的 N、交接时点与不另记 |
| `e2e/finance.spec.mjs` | 第 36 行 `#action-notes` 改为新的 `FINANCE_NOTE` 整句；第 42 行记录行期望末尾加“—” | FR-019、FR-010 |
| `e2e/support.mjs` | 只加 7.7 的三个辅助函数；第 217 行 `receiptCount` 的注释“最多 3”改为“全部”，函数不改 | 新用例要用 |

其余已有测试不改。本会话核对过下面几处：
- `REPRINT_FAILED_TEXT`、`LATEST_HINT`、`FINANCE_NOTE` 在 E-R4、E-R7、E-6 中经导入常量比较，常量改了期望随之改，不用改测试；
- E-13（手机宽）生成 3 次仍是 3 行；
- `e2e/void.spec.mjs`、`e2e/move.spec.mjs` 对 `#action-notes` 只用包含匹配；
- 现有迁移测试 I-11、I-R13 截取 007、008 之前的结构，再执行完整迁移，新增的“009”一段不影响它们的断言。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

- 不变，不新增外部依赖。
- `db`（PostgreSQL，容器）沿用：新列、新表、约束由应用启动时的迁移建立，现有用户已有建表、改表权限；探测脚本 `scripts/probes/db.sh`（`probe.path`）不变。
- 应用值不变：`NURSERY_TIME_ZONE`（上线日也按它取日）；`TEST_HOOK_TOKEN`（`testOnly`，7.6 的新入口用同一个令牌开放，不新增令牌或开关）。
- 留底存在同一个库里，不需要对象存储等新服务。
- `package.json` 不变，不新增运行依赖；日期显示照旧用 `Intl.DateTimeFormat`（组织决策）。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

- 只改 `services[0].description`：“……生成与重打可打印、可下载的交接凭条”改为“……生成与重打可打印、可下载的交接凭条（每次重打留底，可按记录再下载）”。
- 其余都不变：
  - `build`、`port`、`healthPath`、`exposed`；
  - `testEnvironmentSetupCommands`（`node scripts/test-env-setup.mjs`）；
  - `testIdentities`（五个，见 7.4）；
  - `operations`。
- 不加 `fullEndToEndCommands`：全量端到端照旧经本目录 `runtime/deployment.json` 的 `functionalTests` 执行。

### 9.3 日志写法与 `operations.errorLogRules`

- 日志写法不变。重打保存出错、读取留底出错都由现有的未处理异常处理记录，`level: "error"`、`event: "http.unhandled_error"`，日志只带路由模板，不带留底内容。
- 现有规则 `app-error-log`（`level` 为 `error`、`fatal`）已经覆盖，不改。
- 404 `receipt_reprint_not_found`、`receipt_copy_not_kept` 与拒绝都是正常结果，只记 `http.request`，不算出错。

## 10. 回退方式

本次改了数据结构（加两列、一条约束、一张单行表），也改变了数据的保留方式（不再删记录）。回退按下面的顺序：

1. **回退前（可选）**：要保住留底时，先由运维导出留底，例如 `pg_dump --data-only -t receipt_records`。原因见第 3 条：回退后旧代码会删除记录。本交付不执行。
2. **回退**：回退合并提交，重新部署上一版（008）镜像。旧代码的迁移只建不删，遇到新列、新表、新约束不报错（I-C12 守护）。旧代码插入生成、重打记录时不写新列，两列为空，满足新约束。
3. **回退后的数据**：
   - 新列、`receipt_copy_launch` 留在库里，旧代码不读。
   - 旧代码每次生成、重打都会删掉这张单第 4 条及更早的记录，那些记录的留底随行一起删掉，撤不回。只有回退期间又生成、重打过的单子受影响，其他单子的记录与留底原样保留。
   - 旧代码的详情页只显示最近 3 条，也没有下载入口。
4. **再次上线本版本**：迁移再执行不重复建，`launched_at` 不变。回退期间旧代码写下的重打没有留底，会显示为“上线前的重打没有留底”，但它们的时刻晚于页面上写的上线日。这是回退带来的已知不一致（11.2）；要消除，只能由运维把 `receipt_copy_launch.launched_at` 改到重新上线的时刻。本交付不执行。
5. **撤不回的**：
   - 已经下载、打印出去的凭条与留底文件在系统之外，撤不回；
   - 回退期间被旧代码删掉的记录与留底撤不回（第 3 条）。
6. **永久放弃本功能时**：在回退后的旧代码下执行下面的语句，留底随之永久丢失。只在决定永久放弃本功能时由运维执行，本交付不执行。

   ```sql
   DROP TABLE receipt_copy_launch;
   ALTER TABLE receipt_records DROP CONSTRAINT receipt_records_copy_shape, DROP COLUMN copy_html, DROP COLUMN order_id_at;
   ```

## 11. 风险

### 11.1 规格本身的问题

1. **项目决策“每张寄养单只保留最近 3 次生成凭条的记录”与本次不同（已决定，记为例外）。** 意图范围 3 已按人的答案（Q1 选 A）把它记为有理由的例外，规格 FR-005 照写。本计划照做，并在 12.1 记为重大决策 X-1。AGENTS.md 是平台保护文件，本交付不改；决策条文要不要改，由技术负责人在交付外经项目知识的修改决定。
2. **“上线日”在每个环境各不相同（不是问题，写明口径）。** 规格 A-1 只说写本功能上线当天。本计划按每个库迁移第一次执行的日期算（4.3），所以测试环境显示的是测试库的上线日。核验比对时以详情接口的 `copiesSince` 为准，不要写死某一天。
3. **FR-025 的“查询参数”分支不适用（不是问题）。** 第几次重打放在路径里（4.4），查询参数只有一条规则：出现任何参数名都是 400，与现有凭条接口相同。AC-108 后半“指明第几次重打的查询参数取值不合要求”在本设计下没有对应的参数；路径上不合要求的取值按 FR-020 第 1 条得“没有这条重打记录”。规格写的是“如果放在查询参数里”，本设计没有缩窄规格。
4. **各层说明对凭条标题、页边距的写法不同（与本次无关，不改）。**
   - 组织说明：标题“寄养交接单”、3 毫米；
   - 个人全局说明：“寄养交接小票”、5 毫米；
   - 项目说明：“盆栽交接凭条”。
   - 现有凭条为“盆栽交接凭条”、5 毫米。规格 9.5 已说明本次不改凭条内容与版式。留底就是当时的文件，不产生新的冲突。
5. **项目说明内部的条码规则互相矛盾（与本次无关，不改）。** AGENTS.md 的约定写“印寄养单号的条码”，决策又写“不印条码”。现状与意图都是不印，本次照旧。
6. 没有发现与意图矛盾、缺规则或做不到的地方。

### 11.2 技术风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| 回退期间旧代码删除记录与留底 | 回退期间又生成、重打过的单子丢失较早的记录与留底 | 第 10 节：回退前可先导出；写明撤不回 |
| 回退后再上线，回退期间的重打显示为“上线前的重打”，但时刻晚于上线日 | 说明文字与个别记录的时刻不一致 | 第 10 节第 4 条；只在发生过回退时出现 |
| 留底占用库空间 | 每份约 6～8 KB，按每天 100 次重打算，一年约 0.3 GB 以内 | 测试库与正式库现有容量足够（依赖声明 2 Gi 为测试容器）；空间不够时由运维扩容。本次不做清理（规格范围外：不删除留底） |
| 页面脚本的自动下载被浏览器拦下（下载页直接打开时没有用户点击） | 直接打开下载地址时没有得到文件 | 下载页成功卡片另有按钮“再下载一次”（D-9）；从详情页点链接是用户点击，不受影响 |
| 现有冒烟用例 `e2e/receipt.spec.mjs`、`e2e/receipt-reprint.spec.mjs` 的逐字断言随规格改写 | 改动不同步会让冒烟失败 | 8.5 逐条列出要改的断言，实现时一起改 |
| 同一张单并发重打时，留底的 N 与记录不对应 | 违反 AC1 | 现有事务先 `FOR UPDATE` 锁单子行；留底在同一 `INSERT` 中写入；I-C16 并发验证 |

### 11.3 拆分建议

无。改动集中在凭条一处：一张表加两列、一张单行表、一个只读接口、一个新页面、详情页一块。一次能做完。

## 12. 自行决定的技术做法与理由

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 留底存整份下载文件全文（含当时的样式），不只存数据再按当时版式重新生成 | 意图假设 1“原样”包含当时的样式；以后改版式、改样式也不影响已存的留底（FR-003）。存全文最简单，下载时不需要任何拼装 |
| D-2 | 留底放在 `receipt_records` 的新列，不另建表 | 一条重打记录最多一份留底（BR-2），与记录同生同灭；同一 `INSERT` 写入，天然满足“记录与留底一起保存”（R8）；转苗圃改号时由现有级联跟着单子走（FR-007）。列表查询不取这一列，不影响详情的速度 |
| D-3 | 存放在现有 PostgreSQL，不用对象存储 | 不新增外部依赖（宪章“最简单架构”）；数据量很小（11.2） |
| D-4 | 当时单号另存一列 `order_id_at`，不从转苗圃记录反推 | 反推要按时刻对照 `order_moves`，规则复杂且旧单号（`legacy`）不换号时还要分情况；直接记下最简单、不会错。生成记录也记，供 FR-011 的“当时单号”注明 |
| D-5 | “上线日”取迁移第一次执行时写下的时刻，按苗圃时区取日 | 不能写死日期（发布日未知）；由数据决定，正式与测试环境各自准确；不需要人配置 |
| D-6 | 上线前、上线后用“有没有留底”区分，不按时刻比较 | 与“能不能下载”直接对应，不会出现“上线后的重打却没有留底”的情况（回退期间的例外见第 10 节） |
| D-7 | 第几次重打放在路径里（`…/receipt-reprints/{n}/file`），按重打的 N 取，不按记录序号 `seq` | N 就是凭条上印的“第 N 次打印”、文件名里的 `_R{N}`，前台对照最直观；路径参数不涉及查询参数的取值规则，接口照旧不接受任何查询参数 |
| D-8 | 详情页“下载”是指向下载页的链接，点击时在本页取文件；没有下载到时才跳到下载页显示原因（结果经 `sessionStorage` 交给下载页） | R2 要求直接下载、不打开预览页；FR-020、FR-021 要求没下载到时显示一张带“返回寄养单详情”的页面。直接打开链接、新标签打开也能用 |
| D-9 | 下载页成功时显示“已下载”卡片和“再下载一次”按钮 | FR-030 惯例；浏览器拦下没有用户点击的自动下载时，用户仍能拿到文件 |
| D-10 | 按记录下载的拒绝原因直接用 `receiptDenied`，详情不另加 `canDownload` 字段 | 规格 FR-017 规定与现有下载留底判断相同；同一个函数、同一个字段，不会出现两处判断不一致 |
| D-11 | 表下“下载凭条：{原因}”只在有上线后的重打记录时显示 | 没有可下载的记录时，这句没有对象；照原型 `app.js` 第 352 行的条件 |
| D-12 | 页面上“{上线日}”写作“2027 年 7 月 1 日”（带空格），与凭条上的“2027年7月20日”不同 | 规格 A-1 指定原型写法；凭条上的写法是现有行为，不改 |
| D-13 | 加只在测试环境开放的造数入口 `POST /api/test/orders/{id}/legacy-receipt-records` | AC9 的状态在测试环境无法经公开接口造出（7.6）。这不是为测试增加的产品能力，只在测试令牌下开放。技术负责人已同意并给出四项限定（DC-HT-DLV-20261231-EC05077B7041-0001），7.6 逐条落实；另加“时刻早于上线日、按先后排列”两条，使补出的数据与页面说明一致 |
| D-14 | 引号照原型用双引号嵌套 | 规格正文的单引号是文档里的嵌套写法；沿用 008 计划 D-5 |
| D-15 | 路径段编码不合法时，先写入路由的固定响应头，再返回通用 404 `not_found`；不改成 `receipt_reprint_not_found` | FR-024、AC-107 要求所有响应带版本头，改动只是把现有的写头提前到这一分支，最小。解码失败时单号也读不出，写不出 FR-020 第 1 条的“寄养单 {单号} 没有……”；这类地址不是由页面产生的，只能是手工拼错。技术负责人已接受这处收窄（DC-HT-DLV-20261231-EC05077B7041-0003），记为 `narrowings` 一条 |
| D-16 | “没有这条重打记录”与新下载页的“没有这张寄养单”都不回显地址原文；第几次只在是正整数时写出 | 计划审查意见：地址里的任意文字会被显示成提示，可用来伪造说明；组织约定“错误体不回显原值”。AC-105 的数字写法不变。现有其他页面“寄养单 {单号} 不存在”的写法本次不改（范围外）。技术负责人已接受与 FR-020 第 1 条措辞的这处差异（DC-HT-DLV-20261231-EC05077B7041-0002），记为 `narrowings` 一条 |

### 12.1 重大决策与有理由的例外（宪章“记录重大决策和有充分理由的例外”）

| 编号 | 内容 | 依据与理由 | 后续 |
| --- | --- | --- | --- |
| X-1 | **例外：凭条记录全部保留。** 项目说明 AGENTS.md 决策“凭条生成记录”写“每张寄养单只保留最近 3 次生成凭条的记录”。本交付起生成与重打记录都不删除，重打记录另带留底 | 意图范围 3（人的答案 Q1 选 A）：需求要求每一次重打都能原样下载，只留 3 条就做不到；规格 FR-005 | 决策条文由技术负责人在交付外经项目知识的修改去改；本交付不改 AGENTS.md（平台保护文件）。实现报告原样转述本条，供第 12 步更新系统现状 |
| X-2 | **新增存储内容：凭条留底。** 系统从“不存凭条本身”变为“每次重打存一份凭条文件”。留底不含客户姓名电话、金额与操作人（SP-3），与现有凭条内容相同 | 意图范围 1、规格 FR-001 | 第 12 步更新系统现状时改写现状第 257 行“凭条本身不存库” |
| X-3 | **新增只在测试环境开放的造数入口**：`POST /api/test/orders/{id}/legacy-receipt-records`（7.6） | 技术负责人的决定 DC-HT-DLV-20261231-EC05077B7041-0001 | 第 12 步更新系统现状时，把现状第 424 行“凭条没有专门的造数入口，生成与重打记录经正式的生成、重打接口造出”改为如实描述本入口及其限定；实现报告原样转述本条 |

## 13. 待验证假设与实验

无。本计划的决定都能由代码与文档回答：

- `ADD COLUMN IF NOT EXISTS`、`DO $$ … pg_constraint …`、`ON CONFLICT DO NOTHING`、行锁与级联改号，现有 `schema.sql` 与 `repo.mjs` 都已在用；
- 下载留底的写法与响应头沿用现有接口；
- 打印尺寸沿用 007、008 已验证过的测法。

唯一不能事先验证的是浏览器会不会拦下下载页的自动下载（11.2），已有后备做法 D-9，不影响任何决定。没有做实验，也没有留下临时文件。

## 14. 计划审查意见的处理

### 14.1 第三版：第二次计划审查交人决定的两问

第二次计划审查（coding-plan.review）结论为可以批准、没有阻断问题，另把两处与规格 FR-020 第 1 条不同的写法交技术负责人决定。技术负责人都已接受，计划做法不变，只把决定记入相应条目。没有不同意的意见。

| 交人决定的问题 | 技术负责人的决定 | 改在哪里 |
| --- | --- | --- |
| 第几次不是不超过 9 位的正整数时提示改为“寄养单 {单号} 没有这一次重打的记录（第几次须为正整数）。”；下载页单号不存在时写“没有这张寄养单，请检查单号。”，不回显地址原文 | 接受计划写法，作为对 FR-020 第 1 条措辞的收窄记录在案（DC-HT-DLV-20261231-EC05077B7041-0002） | 4.4、D-16；结果信封 `narrowings` |
| 路径段百分号编码不合法时返回通用 404“找不到该资源。”并带版本头，不返回“没有这条重打记录”（D-15） | 接受（DC-HT-DLV-20261231-EC05077B7041-0003） | 4.4、D-15；结果信封 `narrowings` |

### 14.2 第二版：第一次计划审查

按第一次计划审查（coding-plan.review）的意见与技术负责人的决定修订。全部采纳，没有不同意的。

| 意见 | 处理 | 改在哪里 |
| --- | --- | --- |
| 交人决定：是否同意加补“上线前”记录的测试造数入口 | 技术负责人已同意（DC-HT-DLV-20261231-EC05077B7041-0001），按其四项限定落实；第 12 步改写现状中“没有专门的造数入口”一句 | 7.6、D-13、X-3 |
| AC3 造数说明用现有测试身份做不到（没有人能在 `TVLS` 生成、重打） | 改为在 `TVQS` 生成、重打后转到 `TVLS` 再转回 `TVQS`；另写明可用 `POST /api/test/accounts` 另建 `TVLS` 前台的备选。端到端 E-C3 同样改为往返路线 | 7.4、8.2 E-C3 |
| 补上线前记录的时刻要早于上线日 | 造数说明写明先读 `copiesSince`；入口本身也拒绝不早于上线日的时刻，不只靠说明 | 7.5 第 5 条、7.6、I-C14、E-C7 |
| 路径百分号编码不合法时响应没有版本头 | 不接受这一例外：改 `app.mjs`，解码失败时先写路由的固定响应头再返回 404；错误码仍为通用 `not_found`，理由见 D-15；集成测试加这一种 | 4.4、5.4、第 2 节第 3 步、I-C8、D-15 |
| “没有这条重打记录”回显路径任意文字 | 只在第几次是正整数时写出数字，否则用不带原文的句子；下载页标题与“没有这张寄养单”也不回显 | 4.4、5.4、6.2、U-C1、I-C6、D-16 |
| 本交付的开发者命令文件还没有写出 | 核对：`.ai-delivery/features/009-v1/runtime/deployment.json` 已随第一版计划提交（提交 494258f），内容与 008 相同，批准前已就位。审查时看到的目录列表可能早于该提交。计划中写明已就位 | 第 2 节第 5 步、8.1 |
