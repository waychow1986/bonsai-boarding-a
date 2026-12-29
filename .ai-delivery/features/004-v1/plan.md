# 编码计划：寄养单查询、分页和导出（苗圃前台）

依据：意图第 2 版（已确认，以下简称“意图”）；规格 `spec.md`（已接受，以下按条目编号引用 FR、BR、ER、SP、Q、LF、AC）；已批准的原型 `prototype/`，以及批准原型时产品负责人对 R1～R7 的决定（GR-ead42b2d59d5477ba3fdf52a166c7672:1）；系统现状 `.ai-delivery/system-current.md`（以下简称“现状”，后面跟条号或小节名）；仓库现状（提交 `cd2ee9a`）；第 1、2 版计划的审查意见（处理见第 15 节）。

本计划只写本次改什么。现状中的约定全部沿用，不在这里重写：模块划分、路由声明方式、错误体、查询参数的共同校验、日志写法、造数入口与测试时钟、测试分层与命令，都按现状“代码约定”“可测性约定”“只供测试的入口与开关”。

## 1. 总体做法

1. **客户资料存在寄养单上**（BR-2）：`orders` 表加两列 `customer_name`、`customer_phone`（可空，两列同时有或同时没有）。不建客户表，不合并客户。客户资料只从三处写入（BR-3）：登记脚本、续寄沿用、一次性补录。转苗圃只改 `orders.id`，客户列随行保留（FR-005），不需要另写代码。
2. **校验与脱敏写成纯函数**，放在 `src/domain/`（沿用现状约定）：
   - `customer.mjs`：客户姓名、电话校验与电话查询条件的解析；
   - `masking.mjs`：公用的手机号脱敏函数，按组织约定“各个导出共用”；
   - `backfill.mjs`：补录 CSV 的解析、逐行判断与输出文字；
   - `listing.mjs`：增加电话、每页条数、排序三个条件，以及两种进园日排序。
3. **列表接口**（`GET /api/v1/orders`）多认三个查询参数 `phone`、`pageSize`、`sort`，行数据多出客户姓名与电话。查询、计数、排序、分页仍沿用现在的做法：一条 SQL 按苗圃、单号取行，状态在 JS 中算出，再筛选、排序、分页。电话条件加进同一条 SQL 的 `WHERE`，所以状态计数自然按电话条件统计（FR-022、A1）。
4. **导出：服务端出数据，浏览器写文件**（FR-040～FR-050）。
   - 新接口 `GET /api/v1/exports/orders` 只给主管。它先判断角色（SP-1：在生成文件前判断），再用一条 SQL 按点“导出”那一刻的条件查出全部行（A7），排好序，返回已脱敏的七列数据。电话在服务端写入响应前脱敏，浏览器拿不到完整号码（FR-046）。
   - 浏览器用 `src/web/js/xlsx.mjs`（纯函数，不依赖库）分批写 .xlsx：每写 500 行让出一次主线程并更新“已写入 x / n 行”。写完后生成 Blob 并下载。
   - 这样做的理由见第 12 节 D-1。
5. **列表页改为页内切换**（R3：导出进行中翻页、换条件不影响导出）。点状态标签、翻页、查找、改排序或每页条数时，页面用 `history.pushState` 改地址并重新取数，不重新加载页面，所以进行中的导出不被打断。所有条件仍记在地址里（FR-034），刷新页面后保持。打开单子详情、退出登录是真正的离开页面，导出随之取消（R3、AC-103）。
6. **只供测试的造数入口**（`TEST_HOOK_TOKEN` 开放，沿用现有开关）。新增两个、扩展一个，理由见第 7.4 节：
   - `POST /api/test/orders` 可以带客户资料，并能按登记脚本的规则校验；
   - 新增 `POST /api/test/order-batches`，一次造几千张单，供 AC16、AC-104 使用；
   - 新增 `POST /api/test/customer-backfills`，用同一套补录逻辑处理一段 CSV 文字，只碰测试苗圃中的单子。
7. **不新增外部依赖，不新增 npm 包**：.xlsx 用自写的 ZIP（不压缩）加 SpreadsheetML 生成，见 D-2。

## 2. 改哪些文件与顺序

按下面的顺序做，每步完成后对照第 8.2 节的用例本地提交（编码会话按验收标准逐条提交）。

### 第 1 步：数据模型与领域纯函数（FR-001、BR-1～BR-4、FR-021、FR-030～FR-035、FR-046）

| 文件 | 改什么 |
| --- | --- |
| `src/db/schema.sql` | 按第 3 节加两列与三条约束（只加不删，可重复执行，沿用“先查 `pg_constraint` 再加”的写法） |
| `src/domain/customer.mjs`（新） | `normalizeCustomerName`、`normalizeCustomerPhone`、`customerNameProblem`、`customerPhoneProblem`、`parsePhoneQuery`（第 4.1、4.2 节） |
| `src/domain/masking.mjs`（新） | `maskPhone(phone)`（第 4.6 节） |
| `src/domain/listing.mjs` | `parseListQuery` 多认 `phone`、`pageSize`、`sort`；`sortOrders(rows, sort)` 支持三种排序；`paginate` 用所选的每页条数；`checkPage` 不变，页码超出时由路由在错误项上加 `totalPages`；`parseExportQuery`（导出用的同一套条件，不含 `page`、`pageSize`）（第 4.3、4.4 节） |
| `src/domain/backfill.mjs`（新） | CSV 解析、表头判断、逐行判断（不查库的部分）、输出文字（第 4.5 节） |
| `tests/customer.test.mjs`、`tests/masking.test.mjs`、`tests/backfill.test.mjs`（新）；`tests/listing.test.mjs`（改，见第 8.4 节） | 单元测试 |

### 第 2 步：库读写、脚本与接口（FR-002～FR-005、FR-010～FR-014、FR-020～FR-023、FR-030～FR-035、FR-041～FR-047、FR-060）

| 文件 | 改什么 |
| --- | --- |
| `src/db/repo.mjs` | 有以下几处改动：<br>• `toOrder`、`ORDER_COLUMNS` 读出客户两列；`insertOrder` 写入客户两列；<br>• `createOrder(pool, input, { requireCustomer })` 按第 4.1 节校验客户资料；<br>• `createLegacyOrder` 同样接受可选的客户资料；<br>• `renewOrder` 新单沿用原单客户资料（FR-004）；<br>• `listOrderRows` 加 `phone` 条件，读出客户两列；<br>• 新增 `listExportRows`（与 `listOrderRows` 同一条 SQL 加上客户列，单条语句，一个快照）；<br>• 新增 `applyCustomerBackfill(pool, rows, { allowOrder })`（一个事务，第 4.5 节）；<br>• 新增 `createOrderBatch`（只供测试） |
| `scripts/orders.mjs` | `create` 子命令传 `requireCustomer: true`；新增 `backfill-customers` 子命令（第 4.5 节）；用法提示加上新子命令 |
| `src/server/views.mjs` | 列表行加 `customerName`、`customerPhone`；详情 `order.customer`；新增 `exportRowView`（第 5 节） |
| `src/server/routes/orders.mjs` | 列表接口接收新参数；新增 `GET /api/v1/exports/orders` |
| `src/server/routes/test-hooks.mjs` | 扩展 `POST /api/test/orders`；新增 `POST /api/test/order-batches`、`POST /api/test/customer-backfills`（第 5.6 节） |
| `src/server/query.mjs` | `REASON_TEXT` 加 `invalid_phone` |
| `docs/api.md` | 按第 5 节补契约 |
| `tests-integration/customers.test.mjs`、`tests-integration/export.test.mjs`（新）；`tests-integration/orders-script.test.mjs`、`api.test.mjs`、`void-move.test.mjs`（改，见第 8.4 节） | 集成测试 |

### 第 3 步：页面（FR-006、FR-007、FR-020～FR-024、FR-030～FR-037、FR-040～FR-049、LF-001～LF-012）

| 文件 | 改什么 |
| --- | --- |
| `src/web/js/orders.mjs` | 列表页：页内切换、查询条件一行加“客户电话”、结果行加“排序”“每页 … 条”、表格加两列与命中标记、条件不合要求的提示块、导出按钮与导出状态（第 6.1 节） |
| `src/web/js/list-text.mjs`（新，纯函数） | 条件名、不合要求的原因文字、排序选项文字、条件摘要文字、电话命中范围（第 6.1 节）；直接请求导出时地址条件的拆分与 `page`、`pageSize` 检查 `splitExportAddress`（第 6.3 节） |
| `src/web/js/xlsx.mjs`（新，纯函数） | .xlsx 写出（第 4.7 节） |
| `src/web/js/export-run.mjs`（新） | 取导出数据，分批写文件，报告进度，可取消，触发下载（第 6.2 节） |
| `src/web/js/list-memory.mjs`（新） | 在 `sessionStorage` 记住、读出、清除最近一次列表地址（FR-037） |
| `src/web/js/order.mjs` | 详情页加“客户”一块（LF-009、FR-007）；面包屑“寄养单”带回列表条件（FR-037） |
| `src/web/js/renew.mjs` | 续寄页加“客户（沿用原单）”一块（FR-004、LF-010） |
| `src/web/js/topbar.mjs` | 点“退出”时先发出页面事件 `boarding:leaving`，让进行中的导出取消，并清除记住的列表地址（R3、A3） |
| `src/web/js/login.mjs` | 页面加载时清除记住的列表地址（A3：不跨登录记住） |
| `src/web/exports.html`（新）、`src/web/js/exports.mjs`（新） | 直接请求导出地址 `/exports/orders` 时的页面（FR-041、LF-011，第 6.3 节） |
| `src/server/routes/pages.mjs` | 新增页面路由 `GET /exports/orders` |
| `src/web/style.css` | 新列、命中标记、导出状态块、条件不合要求的输入框样式 |
| `tests/xlsx.test.mjs`、`tests/list-text.test.mjs`（新） | 单元测试 |

### 第 4 步：端到端用例、文档与声明

| 文件 | 改什么 |
| --- | --- |
| `e2e/support.mjs` | `createOrder`、`createSystemOrder` 可传客户资料；新增 `createOrderBatch`、`backfill` 两个封装 |
| `e2e/customers.spec.mjs`、`e2e/list-query.spec.mjs`、`e2e/export.spec.mjs`（新） | 第 8.2 节 |
| `e2e/list.spec.mjs`、`e2e/void.spec.mjs`（改，见第 8.4 节） | 默认排序改变带来的修改 |
| `README.md` | 登记脚本新增的两个必填项；补录脚本用法；列表的新条件与导出 |
| `docs/deployment.json` | 只改 `services[0].description`（第 9.2 节） |
| `.ai-delivery/features/004-v1/runtime/deployment.json` | 开发者命令（第 8.1 节，命令与上一交付相同） |

## 3. 数据模型

只改表 `orders`，写在 `src/db/schema.sql` 末尾，启动时执行，可重复执行：

```sql
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name text NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone text NULL;
-- 以下三条约束各自先查 pg_constraint，没有时才加（沿用 schema.sql 现有写法）
ALTER TABLE orders ADD CONSTRAINT orders_customer_pair
  CHECK ((customer_name IS NULL) = (customer_phone IS NULL));
ALTER TABLE orders ADD CONSTRAINT orders_customer_phone_format
  CHECK (customer_phone ~ '^[0-9]{11}$');
ALTER TABLE orders ADD CONSTRAINT orders_customer_name_length
  CHECK (char_length(customer_name) BETWEEN 1 AND 50);
```

| 列 | 类型 | 含义 | 约束 |
| --- | --- | --- | --- |
| `customer_name` | `text`，可空 | 客户姓名，存去掉首尾空白后的文字（S3） | 1～50 个字符（FR-001、A8）；与电话同时有或同时没有 |
| `customer_phone` | `text`，可空 | 客户电话，11 位数字，不带空格、分隔符或“+86”（BR-1） | `^[0-9]{11}$` |

- 加列时已有的单子两列都为空，表示“没有客户资料”（FR-007）。
- 不加索引。列表与导出本来就按苗圃、单号条件取出全部行，再在 JS 中算状态，电话条件只在同一次扫描中多一个比较。数量级是几千到几万张单，见风险 TR-2。
- 外键与 `ON UPDATE CASCADE` 不变。转苗圃改 `orders.id` 时，客户两列是同一行的数据，原样保留（FR-005、AC-110）。
- 不改其他表。补录不另记日志表：写入了哪几张单由脚本输出给运维（FR-012），库中不留补录记录。

## 4. 规则的实现口径

### 4.1 客户姓名与电话的校验（`src/domain/customer.mjs`；FR-001、FR-002、S1、S3、A2、A8）

| 函数 | 输入 | 结果 |
| --- | --- | --- |
| `customerNameProblem(v)` | 任意值 | `undefined` 或 `null` → `missing`；不是字符串，或者去掉首尾空白（`String.prototype.trim`）后为 0 个字或超过 50 个字 → `invalid`；否则 `null`。字数按 Unicode 字符计（`[...s].length`），与库中 `char_length` 一致 |
| `customerPhoneProblem(v)` | 任意值 | `undefined` 或 `null` → `missing`；不是字符串，或者去掉首尾空白后不匹配 `^[0-9]{11}$` → `invalid`；否则 `null`。只认 ASCII 数字；“138-1234-5678”“+8613812345678”、全角数字一律 `invalid`（BR-1） |
| `normalizeCustomerName(v)` / `normalizeCustomerPhone(v)` | 已通过校验的值 | 去掉首尾空白后的文字，即入库的值（S3） |

登记脚本的消息（`repo.createOrder(pool, input, { requireCustomer: true })` 抛 `OrderInputError`，由 `scripts/orders.mjs` 原样输出到标准错误、退出码 1）：

| 情况 | 输出 |
| --- | --- |
| 没有 `customerName` 键或值为 `null` | `没有登记：缺少客户姓名（customerName）` |
| `customerName` 去掉首尾空白后为空、超过 50 个字或不是字符串 | `没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）` |
| 没有 `customerPhone` 键或值为 `null` | `没有登记：缺少客户电话（customerPhone）` |
| `customerPhone` 不是 11 位数字（含不是字符串、10 位、带连字符） | `没有登记：客户电话须为 11 位数字（customerPhone）` |

- 判断顺序（S1：只提示遇到的第一项）：先按现有顺序判断单号、苗圃、日期、盆栽，消息不变（FR-003）；全部通过后再查客户姓名，最后查客户电话。所以只缺客户资料、其他都对的输入才会得到上面四条消息；原有字段不合要求的输入得到的消息与改动前相同。
- 成功仍只输出 `已登记 {单号}`；成功与失败的输出、异常类名都不含姓名与电话（FR-060）。
- `requireCustomer: false`（只给测试造数入口用，见第 5.6 节）：两项都没有时登记为“没有客户资料”的单子；只要给了其中一项，就按上表校验两项。
- `createLegacyOrder`（只供测试，带单号建单）与 `requireCustomer: false` 的规则相同。
- 续寄（`renewOrder`）把原单的 `customer_name`、`customer_phone` 原样写入新单。原单没有客户资料时，新单两列也为空（FR-004、A10、AC-109）。

### 4.2 按电话查（`parsePhoneQuery`；FR-021、FR-023、A2、BR-1）

| 输入（地址上的 `phone`，去掉首尾空白后） | 结果 | SQL 条件 |
| --- | --- | --- |
| 匹配 `^[0-9]{11}$` | `{ kind: 'full', value }` | `o.customer_phone = value` |
| 匹配 `^[0-9]{4}$` | `{ kind: 'last4', value }` | `right(o.customer_phone, 4) = value` |
| 其他（含只有空白） | 不合要求，原因 `invalid_phone` | — |
| 地址上没有 `phone` | 不按电话筛选 | — |

- 没有客户资料的单子 `customer_phone` 为空，两种比较都不成立，所以按任何电话都查不到（FR-021、AC-109）。
- 算例：
  - AC5：`phone=13812345678` 只列出电话等于它的单子；
  - AC6：`phone=5678` 列出 13812345678、13998765678 等所有后四位为 5678 的单子；
  - AC7：`123`、`13800`、`abcd` 都是 `invalid_phone`；
  - AC7（细化）：`%201234%20`（前后带空格）按 `1234` 查。
- 电话条件写在 `listOrderRows` 与 `listExportRows` 那条 SQL 的 `WHERE` 中，与苗圃、单号条件同时生效。状态在 JS 中算出后，再按状态筛选。计数 `counts` 用筛选状态之前的行，所以计数按苗圃、单号、电话条件统计，不受状态条件影响（FR-022、A1、AC-113）。

### 4.3 列表条件（`parseListQuery`；FR-030～FR-035、AC8、AC17）

| 参数 | 允许的取值 | 缺省 | 不合要求时的 `reason` |
| --- | --- | --- | --- |
| `status` | 不变：`all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` | `all` | `not_allowed`（不变） |
| `nursery` | 不变：现有寄养单中出现过的苗圃代码 | 不筛选 | `not_found`（不变） |
| `id` | 不变：完整单号（当前或曾用） | 不筛选 | 只有形状错误（不变） |
| `phone`（新） | 见第 4.2 节 | 不筛选 | `invalid_phone` |
| `pageSize`（新） | 字符串 `20`、`50`、`100`（不接受 `020`、`20.0`） | `20` | `not_allowed` |
| `sort`（新） | `checkin_desc`（进园日从新到旧）、`checkin_asc`（进园日从旧到新）、`status`（按状态） | `checkin_desc` | `not_allowed` |
| `page` | 不变：正整数，不超过总页数 | `1` | `not_integer`；`out_of_range`（小于 1，或超过总页数时另带 `totalPages`） |

- 每个参数都还可能是 `empty`（空值）、`duplicated`（出现不止一次）；不认识的参数名为 `unknown`。这三种沿用现状 `readQuery`，所有参数都适用。
- 几项同时不合要求时全部列出（AC17（细化））。列出顺序：不认识的参数在前，其余按上表从上到下。
- 页码超出总页数要等查出结果才能判断，所以只在其他条件都合要求时才报（沿用现状）。这时 `params` 为 `[{ name: 'page', reason: 'out_of_range', totalPages }]`。
- 接口错误体的 `message` 沿用现状写法“列表条件不合要求：…”，新条件名为“客户电话”“每页条数”“排序”，`invalid_phone` 的原因文字为“须为 11 位手机号或手机号后四位数字”。页面不用 `message`，按 `params` 逐条写出规格 FR-035 表中的原因（第 6.1 节）。错误体与页面提示都不回显参数原值，与现状相同。

### 4.4 排序（`sortOrders(rows, sort)`；FR-031～FR-033、A4、AC10、AC11、AC-112）

| `sort` | 先后 |
| --- | --- |
| `checkin_desc` | 进园日从晚到早；进园日相同时按单号升序 |
| `checkin_asc` | 进园日从早到晚；进园日相同时按单号升序 |
| `status` | 现有排序原样保留（待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；同一状态内未结束的按约定取回日从早到晚，已结束按出园日从近到远，已作废按作废日期从近到远；再按单号升序） |

- 单号比较沿用现有写法（JS 字符串 `<` 比较），两种进园日排序都按单号升序，这样各页先后稳定（A4）。
- 排序作用于全部筛选结果，再按页切分（FR-031）。导出用同一个 `sortOrders` 处理同样筛选出的行，所以文件中行的先后与屏幕上的排序相同（FR-043、AC14）。
- 算例（AC-112）：进园日都为 2027-06-01 的 `JY27LS0003`、`JY27LS0001`，两种进园日排序下都是 `0001` 在前、`0003` 在后。

### 4.5 一次性补录（`src/domain/backfill.mjs`、`repo.applyCustomerBackfill`、`scripts/orders.mjs backfill-customers`；FR-010～FR-014、ER-2～ER-4、S2、S4～S6、A9、R6、R7）

用法（与原型 `ops-backfill.html` 相同，在服务容器内执行）：

```
node scripts/orders.mjs backfill-customers < customers.csv
```

处理步骤：

1. **读入**：从标准输入读出全部字节，按 UTF-8 严格解码（`new TextDecoder('utf-8', { fatal: true })`）。解码失败时整个文件不处理，输出“补录文件不是 UTF-8 文字，没有写入任何单子。”（ER-4、S4）。去掉开头的 BOM（Excel 另存的“CSV UTF-8”带 BOM）。
2. **解析 CSV**（RFC 4180）：
   - 逗号分隔；字段可以用双引号括起，引号内的 `""` 表示一个双引号，引号内可以有逗号与换行；
   - 记录之间以 CRLF、LF 或 CR 分隔，文件末尾的换行不算一条记录；
   - 引号没有配对时整个文件不处理，输出“补录文件的引号没有配对，没有写入任何单子。”。这一条按 ER-4 的同类情况处理，见 D-6。
3. **表头**：第 1 条记录各字段去掉首尾空白后，必须恰好是 `单号`、`客户姓名`、`客户电话` 三个。否则整个文件不处理，输出“补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。”（ER-4、AC-106）。
4. **行号**：第 k 条记录就是表格第 k 行，表头为第 1 行（R7）。各字段都为空的记录是空白行：不算数据行，不列出，但占行号，与 Excel 中看到的行号一致（S2）。
5. **逐行判断**：每行只报第一个问题，判断顺序如下。

| 顺序 | 情况 | 原因文字（问题清单中） | 依据 |
| --- | --- | --- | --- |
| 1 | 字段数不是 3 | `这一行不是三列` | S2 |
| 2 | 单号（去掉首尾空白）在其他数据行中也出现 | `同一单号在表格中出现多次（第 a、b 行），都不写入`（列出这个单号出现的全部行号，用“、”分隔） | A9、FR-011 |
| 3 | 单号是转苗圃停用的原单号 | `单号 {原单号} 已转苗圃改为 {当前单号}，请按新单号补录` | S6、ER-3、AC-107 |
| 4 | 单号既不是当前单号也不是停用单号（含单号为空） | `单号不存在` | FR-011、S5 |
| 5 | 客户电话不是 11 位数字（`customerPhoneProblem` 不为 `null`） | `客户电话须为 11 位数字` | FR-011 |
| 6 | 客户姓名为空或超过 50 个字（`customerNameProblem` 不为 `null`） | `客户姓名为空或超过 50 个字` | FR-011、A8 |
| 7 | 这张单已有客户资料 | `这张单已有客户资料，不覆盖` | BR-4、A9、AC-105 |

   - 第 1、2、5、6 项不查库，由 `backfill.mjs` 判断；第 3、4、7 项由 `repo.applyCustomerBackfill` 在事务内查库判断。
   - 单号按完整单号精确匹配当前单号（S5）。状态不限，已结束、已作废的单子同样写入（FR-014、AC-108）。
6. **写入**：一个事务。
   - 先 `SELECT id, customer_name IS NOT NULL FROM orders WHERE id = ANY($1) FOR UPDATE`，并查 `order_moves.former_id` 认出停用单号；
   - 再对通过的行执行 `UPDATE orders SET customer_name = $2, customer_phone = $3 WHERE id = $1 AND customer_name IS NULL`；
   - 提交后输出结果。库出错时整个事务回滚，输出“补录失败：{错误类名}，没有写入任何单子。”。
7. **输出**（标准输出；FR-012、AC4（细化））：

```
共 {n} 行数据：已写入 {x} 张单，未写入 {y} 行。
未写入的行：
第 {行号} 行　{单号}　{原因}
…
```

   - n 为数据行数（不含表头与空白行），x + y = n。只有 y > 0 时才输出“未写入的行：”及其后各行，按行号升序。
   - 各行中的分隔为全角空格“　”（规格 FR-012 原文写法）。单号为空时写“（空）”。
   - 问题清单只有行号、单号与原因，不回显客户姓名和电话（FR-012、FR-060）。
8. **退出码**：全部写入为 0；有未写入的行、整个文件不处理或库出错为 1；子命令或参数不对为 2（D-7）。

算例（AC4、原型 `ops-backfill.html`）：10 行数据，第 6 行单号 `JY27LS9999` 不存在，第 9 行电话 `1391234567` 只有 10 位，其余 8 行正确。输出第一行为 `共 10 行数据：已写入 8 张单，未写入 2 行。`，问题清单为 `第 6 行　JY27LS9999　单号不存在` 与 `第 9 行　JY26HQ0012　客户电话须为 11 位数字`。退出码 1。

### 4.6 手机号脱敏（`src/domain/masking.mjs`；FR-046、组织约定）

`maskPhone(phone)`：
- `null` 返回 `null`；
- 11 位数字返回前 3 位 + `****` + 后 4 位，例如 `13812341234` → `138****1234`；
- 其他取值抛出错误，不原样返回。库约束已保证不会出现这种取值，抛错只为防止误把完整号码写出。

这是唯一的脱敏函数。导出接口在组装响应时对每行调用它（第 5.3 节），所以浏览器拿到的导出数据中已没有完整号码。将来别的导出也调用它。列表、详情接口不调用它，页面显示完整号码（FR-006）。

### 4.7 .xlsx 文件（`src/web/js/xlsx.mjs`；FR-044、FR-045、LF-012、R2）

- 写法：一个 ZIP（不压缩，方法 0，每项带 CRC-32），内含 Office Open XML 电子表格的最少部件：
  - `[Content_Types].xml`、`_rels/.rels`；
  - `xl/workbook.xml`（一个工作表，名为“寄养单”）、`xl/_rels/workbook.xml.rels`；
  - `xl/styles.xml`（最少样式）；
  - `xl/worksheets/sheet1.xml`。
- 第 1 行为表头七格：`单号`、`客户姓名`、`客户电话`、`苗圃`、`进园日`、`约定取回日`、`盆数`。第 2 行起每张单一行，没有其他列（FR-045、AC12）。
- 单元格：
  - 单号、客户姓名、客户电话（已脱敏）、苗圃代码、进园日、约定取回日都写成文本（`t="inlineStr"`），日期就是 `YYYY-MM-DD` 文字（A5），Excel 不会改写；
  - 盆数写成数值单元格（整数）；
  - 没有客户资料的单子，客户姓名、客户电话两格不写（打开后为空格子，FR-046、AC-102）。
- 文本先做 XML 转义（`& < > "`），再去掉 XML 1.0 不允许的控制字符与孤立代理项。单元格内容只有 `<is><t>`，没有公式，所以文件中不会出现可执行的公式。
- 编码 UTF-8，中文不乱码（AC12）。可以设列宽（只为好看，FR-070）。
- 接口：`createSheetWriter(header)` 返回 `{ addRow(cells), rowCount, toBlobParts(sheetName) }`。`export-run.mjs` 每次 `addRow` 500 行后让出主线程（第 6.2 节）。
- 工作量摊在每批里（AC16“页面不无响应”）：`addRow` 当场把这一行编码成 UTF-8 字节块存起来，并顺带累加 `sheet1.xml` 的 CRC-32 与长度；`toBlobParts` 只补上其余几个很小的部件、ZIP 项头与目录，返回字节块数组交给 `new Blob(parts)`，不再把全部行拼接或重算一遍。这样写完最后一批之后不会出现一个处理全部 5000 行的长任务。
- 体积：5000 行约 1.5 MB；不压缩以换取写法简单，见 D-2 与假设 H-1。

## 5. 接口契约

契约文档仍是 `docs/api.md`，实现时按本节补全。共同约定沿用现状“HTTP 共同约定”：错误体、`invalid_query` 的 `params`、未列出的参数名一律拒绝（`unknown`）、不回显原值、`Cache-Control: no-store`。已有字段的名称、类型与含义都不变。

### 5.1 `GET /api/v1/orders`（改）

- 查询参数：现有 `status`、`nursery`、`id`、`page`，新增 `phone`、`pageSize`、`sort`（取值见第 4.3 节）。其他参数名仍为 `unknown`。
- 成功响应 200：形状不变，仍为 `{ today, rules, counts, nurseries, page, pageSize, total, totalPages, from, to, items }`，取值有以下变化：
  - `pageSize` 为所选的 20 / 50 / 100；
  - `counts` 同时按电话条件统计；
  - `items` 按 `sort` 排序（缺省按进园日从新到旧，FR-033，有意改变）。
- `OrderRow` 加两个字段（其余不变）：

```text
OrderRow += {
  customerName: string | null,   // 去掉首尾空白后的客户姓名；没有客户资料时 null
  customerPhone: string | null   // 完整 11 位，不脱敏（FR-006）；没有客户资料时 null
}
```

- 失败：
  - 401 `unauthenticated`，不变；
  - 400 `invalid_query`，`params: [{ name, reason, totalPages? }]`。`reason` 在现有取值之外新增 `invalid_phone`（`phone`）；`pageSize`、`sort` 不在允许的取值中时为 `not_allowed`；`page` 超出总页数时 `out_of_range` 另带 `totalPages`。

例：`GET /api/v1/orders?phone=123&pageSize=30&sort=pickup&page=0` →

```json
{ "error": { "code": "invalid_query", "message": "列表条件不合要求：客户电话须为 11 位手机号或手机号后四位数字；每页条数不在允许的取值中；排序不在允许的取值中；页码超出范围。",
  "params": [ { "name": "phone", "reason": "invalid_phone" }, { "name": "pageSize", "reason": "not_allowed" },
              { "name": "sort", "reason": "not_allowed" }, { "name": "page", "reason": "out_of_range" } ] } }
```

### 5.2 `GET /api/v1/orders/{id}`（改）

`order` 加一个字段（其余不变）：

```text
order.customer: { name: string, phone: string } | null   // phone 为完整 11 位；没有客户资料时 null（FR-006、FR-007）
```

续寄页从这个接口读原单的 `order.customer`，按 FR-004 显示“客户（沿用原单）”。`GET …/renewal-preview` 与 `POST …/renewal` 的请求与响应都不变；续寄请求体中不能带客户资料，带了也忽略，与现有“其他字段忽略”相同。新单的客户资料只取自原单。

### 5.3 `GET /api/v1/exports/orders`（新；FR-040～FR-047、SP-1）

| 项 | 内容 |
| --- | --- |
| 认证 | 与其他 `/api/v1` 接口相同（`auth: api`）：未登录 401 `unauthenticated`“请先登录。登录后才能查看寄养单。”（AC18） |
| 角色 | 只有 `supervisor`。其他角色 403 `forbidden`“只有主管可以导出寄养单。”，不查库、不返回任何寄养单数据（AC13、FR-041） |
| 判断顺序 | 401 → 403 → 400 → 200 |
| 查询参数 | `status`、`nursery`、`id`、`phone`、`sort`，取值、缺省与原因同第 4.3 节；`page`、`pageSize` 不属于导出条件（FR-043），出现时与其他未列出的参数名一样为 `unknown` |
| 400 | `invalid_query`，错误体与列表接口相同（`message` 为“列表条件不合要求：…”，`params` 全部列出） |
| 数据 | `repo.listExportRows` 用一条 SQL（一个语句快照，A7）按苗圃、单号、电话条件取出全部行，状态在 JS 中算出后按 `status` 筛选，再按 `sort` 排序（与列表同一套函数），不分页 |
| 200 | 见下 |

```text
{
  exportedOn: "YYYY-MM-DD",            // 业务时钟的今天（苗圃所在地；测试时钟 X-Test-Now 生效）
  fileName: "寄养单_YYYY-MM-DD.xlsx",   // R2、FR-044
  sheetName: "寄养单",
  total: number,                       // = items.length；为 0 时页面不生成文件（FR-047）
  items: [ExportRow]                   // 与屏幕同序
}
ExportRow = {
  id: string,                          // 当前单号
  customerName: string | null,
  customerPhoneMasked: string | null,  // maskPhone 的结果，如 "138****1234"；没有客户资料时 null（FR-046）
  nursery: string,                     // 苗圃代码
  checkIn: "YYYY-MM-DD",
  pickupDate: "YYYY-MM-DD",
  potCount: number                     // 整数
}
```

- 响应中不含完整手机号（AC15）。
- 不设数量上限（R4、AC-104）。5000 行的响应约 0.6 MB，取数在 1～2 秒内（第 8.2 节用例测量，AC16）。
- 日志：只有现有的 `http.request`（方法、路由模板 `/api/v1/exports/orders`、状态码、耗时），不记查询串，所以不会记下电话（FR-060）。

### 5.4 页面路由（改）

| 路径（GET） | 内容 | 未登录时 |
| --- | --- | --- |
| `/orders` | 不变（页面脚本改为页内切换，第 6.1 节） | 不变：302 到 `/login?reason=required&next=…` |
| `/exports/orders`（新） | 页面骨架 `exports.html`（不含数据）。页面脚本带着地址上的条件调 `GET /api/v1/exports/orders`：主管就地导出并下载，前台显示“不能导出”（第 6.3 节） | 302 到 `/login?reason=required&next=…`，登录页提示“请先登录。登录后才能查看寄养单。”（AC18、FR-042） |

导出用 `/exports/orders` 与 `/api/v1/exports/orders`，不用 `/orders/export`，因为后者会与现有路由 `/orders/:id`、`/api/v1/orders/:id` 重叠，旧单号又可能是任意文字。

### 5.5 错误码

不新增错误码。新用到的组合：
- `GET /api/v1/exports/orders` 的 403 `forbidden`；
- 两个接口 400 `invalid_query` 的新 `reason` `invalid_phone`，以及 `out_of_range` 的 `totalPages`；
- 新造数入口的 422 `validation_failed`。

### 5.6 只供测试的造数入口（改一个、新增两个；只在 `X-Test-Token` 与 `TEST_HOOK_TOKEN` 一致时生效，否则 404，与现有入口相同）

`POST /api/test/orders`（改）：

- 请求体在现有字段之外可带 `customerName`、`customerPhone`（字符串）与 `requireCustomer`（布尔，缺省 `false`）。
- `requireCustomer: true` 时，按登记脚本的规则校验（第 4.1 节），422 的 `message` 就是脚本会输出的那一行（例如“没有登记：缺少客户电话（customerPhone）”）。
- `requireCustomer: false` 时客户资料可以不带，用来造“补录没覆盖到的”单子。
- `requireCustomer` 不是布尔值时 422“requireCustomer 须为 true 或 false。”。
- 其余不变：只能建在测试苗圃；带 `id` 建 `legacy` 单；成功 201 `{ order: { id } }`。

`POST /api/test/order-batches`（新）：

| 项 | 内容 |
| --- | --- |
| 请求体 | `{ nursery, count, checkIn, pickupDate, customerName?, customerPhone? }` |
| 规则 | `nursery` 须为测试苗圃（`^T[0-9A-Z]{3,15}$`）；`count` 为 1～10000 的整数；`checkIn`、`pickupDate` 为真实日历日且 `pickupDate` 不早于 `checkIn`；客户资料要么都不带，要么按第 4.1 节都合要求（所有单子用同一组客户资料） |
| 结果 | 一个事务内用 `generate_series` 建 `count` 张 `legacy` 单：单号 `{nursery}-00001` 起，五位序号；下单日期与进园日都为 `checkIn`；每单一盆，盆径 25、日单价 4.00 |
| 成功 | 201 `{ count, firstId, lastId }` |
| 失败 | 输入不合要求 422 `validation_failed`；这个苗圃中已有其中任一单号时 422“这个测试苗圃中已有同号的单子。”，不建任何单 |
| 用途 | AC16（5000 张）、AC-104（多于 5000 张）、AC8（120 张）、AC14（45 张）的造数。逐张调 `POST /api/test/orders` 造 5000 张要几分钟，核验与端到端都等不起 |

`POST /api/test/customer-backfills`（新）：

| 项 | 内容 |
| --- | --- |
| 请求体 | `{ csv: string }`，即补录文件的文字（请求体上限 64 KB 不变，足够几百行） |
| 规则 | 与补录脚本走同一套 `backfill.mjs` 与 `repo.applyCustomerBackfill`（第 4.5 节第 2～7 步） |
| 数据保护 | 只能碰测试苗圃中的单子：事务内发现有一行的单号（当前单号，或停用单号对应的当前单号）属于不是测试苗圃的单子时，整个请求 422“只能补录测试苗圃中的单子，没有写入任何单子。”，不写入任何单子。不存在的单号不碰任何数据，照常列为“单号不存在” |
| 成功 | 200 `{ exitCode, lines }`。`lines` 与脚本的标准输出逐行相同，`exitCode` 与脚本的退出码相同；整个文件不处理时 `lines` 只有那一行原因 |
| 用途 | AC4、AC-105～AC-108 经公开入口核验补录的结果与问题清单。按字节读入与 UTF-8 判断只在脚本中，由集成测试证明（第 8.3 节） |

现有入口 `DELETE /api/test/nurseries/{code}` 一并删除批量建的单子，不需要改。守护“只能碰测试苗圃与 `test-` 账号”的现有测试不改。

## 6. 页面

画面以已批准的原型为准（LF-001～LF-012）。页面脚本沿用现状写法：只用 `textContent` 建元素；日期显示用 `format.mjs` 中的 `Intl.DateTimeFormat`（`zh-CN`），不引入日期库（组织决策）；接口照样经 `api.mjs`。`api.mjs` 只加一个可选的 `signal` 参数，用来取消请求。

### 6.1 寄养单列表 `src/web/js/orders.mjs`（FR-020～FR-024、FR-030～FR-036、FR-040、FR-041、LF-001～LF-008）

- **页内切换**（R3、FR-034）：
  - 状态标签、分页链接、“清除条件”仍是带真实 `href` 的链接，点击时由页面拦截，改用 `history.pushState` 换地址后重新取数、重画列表区域；
  - 表单提交、改“苗圃”“排序”“每页条数”下拉框也一样；
  - 浏览器前进、后退（`popstate`）按地址重画；
  - 换地址时取消上一次还没返回的列表请求，避免旧结果覆盖新结果；
  - 标题行与导出状态块不随列表重画，所以进行中的导出不受影响。
  - 单子链接（单号、“查看”）是普通链接，点了就离开列表页。
- **地址**：条件只放非缺省值，即 `sort=checkin_desc`、`pageSize=20`、`page=1` 不写进地址。改变状态、苗圃、寄养单号、客户电话、每页条数、排序中的任一项时去掉 `page`，回到第 1 页（FR-034、AC-111）。每次列表画好后，把 `location.search` 记进 `sessionStorage`（`list-memory.mjs`），供详情页返回时用（FR-037）。
- **标题行**（LF-007）：
  - `h1`“寄养单”右侧是按钮“导出 Excel”；
  - 主管：可用，旁边写“导出当前查询结果的全部 {total} 张单，不只是这一页”；列表条件不合要求或正在导出时不可用（FR-040）；
  - 前台：按钮不可用，`aria-describedby` 指向旁边的说明“只有主管可以导出”（FR-041）。角色取自 `loadTopbar()` 返回的账号。
  - 下面是导出状态块 `#export-status`（`role="status"`、`aria-live="polite"`），内容见第 6.2 节。
- **查询条件一行**（LF-002）：依次为下拉框“苗圃”、文本框“寄养单号”、文本框“客户电话”（`placeholder`“客户电话：11 位手机号或后四位”）、按钮“查找”，有条件时再加链接“清除条件”。客户电话输入框显示地址上的原文（FR-023：保留所输内容），提交时去掉首尾空白后写进地址，为空时去掉 `phone`。
- **结果行**（LF-003）：
  - 左边写“共 {total} 张”与条件摘要（FR-070，写法自定）；
  - 右边是下拉框“排序”（选项“进园日：从新到旧”“进园日：从旧到新”“按状态”）与下拉框“每页条数”（可见文字“每页 [20|50|100] 条”）。
  - 选“按状态”时，在下方保留现有的一行排序说明（“待处置 → 代管 → … 同一状态按约定取回日从早到晚…”）；进园日排序时不显示。
- **表格**（LF-001）：
  - 列依次为：寄养单号、客户姓名、客户电话、苗圃、进园日、约定取回日、出园日、盆数、状态、进度、最近通知、查看。现有各列、单号下方的标记、作废行样式 `void` 都不变（FR-036）。
  - 客户电话为 11 位连写（R5）。
  - 没有客户资料时姓名、电话两格都为“—”（R1、FR-007）。
  - 按电话查询时，用 `<mark>` 标出命中部分：输入 11 位时标整个号码，输入 4 位时标最后 4 位（FR-024、LF-005）。命中范围由 `list-text.mjs` 的 `phoneMatchRange` 算出。
- **分页**：
  - 导航“分页”仍显示“共 {total} 条，第 {from}–{to} 条，每页 {pageSize} 条”，页码链接的可见名称仍是“第 n 页”；
  - 另加“上一页”“下一页”；
  - 页数多于 7 时只列第 1 页、最后一页与当前页前后各 2 页，中间用“…”（FR-070；5000 张、每页 20 条时有 250 页，不能全列）。
- **条件不合要求**（FR-023、FR-035、LF-004、AC7、AC17）：
  - 不显示状态标签、结果行与表格，只保留查询条件一行，下面是一块 `role="alert"` 的提示：标题“列表条件不合要求”，下面逐条一个列表项，写成“{原因}（条件：{条件名}）”，再给链接“查看全部寄养单”（`/orders`）。
  - 原因文字由 `list-text.mjs` 的 `paramProblemText(param)` 按规格 FR-035 表给出：

| `name` / `reason` | 原因文字 |
| --- | --- |
| `status` / `not_allowed` | 状态不是可选的取值 |
| `nursery` / `not_found` | 没有这个苗圃 |
| `phone` / `invalid_phone` | 客户电话须为 11 位手机号或手机号后四位数字 |
| `pageSize` / `not_allowed` | 每页条数只能是 20、50、100 |
| `sort` / `not_allowed` | 排序只能是“进园日从新到旧”“进园日从旧到新”“按状态” |
| `page` / `not_integer`，或 `out_of_range` 且没有 `totalPages` | 页码须为正整数 |
| `page` / `out_of_range` 且有 `totalPages` | 页码超出总页数（共 {totalPages} 页） |
| 任一已知条件 / `empty` | {条件名}为空 |
| 任一已知条件 / `duplicated` | {条件名}重复出现 |
| 不认识的条件 / `unknown` | 有不认识的条件 {参数名}（不写条件名后缀） |

  - 条件名：状态、苗圃、寄养单号、客户电话、每页条数、排序、页码。
  - 客户电话不合要求时，输入框带 `aria-invalid="true"`，旁边的 `#phone-error` 写“客户电话须为 11 位手机号或手机号后四位数字”，`aria-describedby` 指向它。
  - 提示中不回显任何条件的原值，只有输入框里保留用户输入的内容。
- 状态口径说明行 `#status-rules` 与“全部”的说明段落不变。

### 6.2 导出 `src/web/js/export-run.mjs`（FR-043、FR-047～FR-050、ER-6、ER-7、R3、AC14、AC16、AC-101、AC-103、AC-118）

1. 点“导出 Excel”时，取当前地址上的 `status`、`nursery`、`id`、`phone`、`sort`，作为这次导出的条件快照（A7）。之后翻页、换条件都不改这份快照。按钮马上变为“正在导出…”并不可用（SP-4）。
2. 用快照调 `GET /api/v1/exports/orders`（带 `AbortController` 的 `signal`）。状态块写“正在查询要导出的寄养单…”。
3. `total` 为 0 时不生成文件。状态块写“没有可导出的单子：按当前条件（{摘要}）查出 0 张寄养单，没有生成文件。”，按钮恢复（FR-047、AC-101）。
4. 否则状态块写：
   - “正在导出 {n} 张寄养单”；
   - `<progress max=n value=x>`；
   - “已写入 x / n 行。导出的是点“导出 Excel”那一刻的条件（{摘要}）查出的全部单子；在列表里滚动、翻页、换条件不影响这次导出；离开寄养单列表（打开单子详情、退出）会取消这次导出。”（LF-008）。

   然后用 `createSheetWriter` 每次写 500 行，每批之后 `await` 一次 `setTimeout(0)` 让出主线程，并更新进度。5000 行分 10 批，不会长时间占住主线程（Q-1）。
5. 写完生成 `Blob`（类型 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`），用带 `download="{fileName}"` 的临时链接触发下载，60 秒后释放对象地址。状态块写：
   - “导出完成：{fileName}，共 {n} 行数据”；
   - “文件已开始下载。条件：{摘要}。文件中的客户电话已脱敏（如 138****5678），页面上的显示不受影响。”；
   - 按钮“关闭提示”。
   按钮恢复（FR-049、LF-008）。
6. **取消**（R3、AC-103）：下面两种情况都中止请求，并在每批之间与下载之前检查；取消后丢弃已写的内容，不下载。
   - 页面收到 `pagehide`（打开单子详情、关闭、刷新）；
   - 收到 `boarding:leaving`（顶栏“退出”在调用退出接口之前发出）。
7. **失败**（ER-7、AC-118）：网络出错、5xx、响应不是预期形状、写文件时出错，都不下载。状态块写“导出没有完成：{原因}。没有下载文件，可以再导出一次。”，按钮恢复。
   - 401：由 `api.mjs` 转登录页，同现状；
   - 403：原因写“只有主管可以导出寄养单。”。
8. 摘要文字由 `list-text.mjs` 的 `conditionSummary(params)` 生成，例如“全部状态；全部苗圃；客户电话 5678；排序：进园日从新到旧”（写法自定，FR-070）。电话是用户自己输入的查询条件（4 位或 11 位），显示在自己的页面上，不进日志。

### 6.3 直接请求导出 `/exports/orders`（`exports.html`、`exports.mjs`；FR-041、FR-042、LF-011）

- 未登录：页面路由 302 到登录页，提示“请先登录。登录后才能查看寄养单。”（第 5.4 节）。
- 已登录：页面先画顶栏与标题“导出寄养单”，然后按下面的规则从地址上取条件，执行第 6.2 节第 2～8 步的同一流程，状态写在页面中。
- **地址上的哪些条件传给导出接口**（审查意见：直接请求的地址常是从列表地址改来的，会带着页码或每页条数）：
  - 由 `list-text.mjs` 的纯函数 `splitExportAddress(search)` 处理，返回 `{ forward, problems }`。
  - **`page`、`pageSize` 先由页面检查**（第 3 版按审查意见修订）。只有合要求的才去掉，判断口径与列表相同（第 4.3 节、FR-035；`page` 的写法同现有 `src/domain/listing.mjs` 第 30～36 行）：

| 参数 | 合要求（去掉，不转给接口） | 不合要求时的 `{ name, reason }` |
| --- | --- | --- |
| `page` | 只出现一次，取值匹配 `^\d+$` 且为不小于 1 的安全整数 | 出现不止一次 `duplicated`；空值 `empty`；不匹配 `^\d+$` 为 `not_integer`；小于 1 或超出安全整数为 `out_of_range`（不带 `totalPages`：导出没有页数，不判断是否超出总页数） |
| `pageSize` | 只出现一次，取值为字符串 `20`、`50`、`100` 之一（不接受 `020`、`20.0`） | 出现不止一次 `duplicated`；空值 `empty`；其余 `not_allowed` |

  - 合要求的 `page`、`pageSize` 去掉的理由：它们是列表的翻页状态，不是导出条件（FR-043：导出的是全部查询结果，不只是当前这一页）；列表页上的“导出 Excel”也不带它们（第 6.2 节第 1 步），所以从列表地址改来的导出地址与在该列表上点导出得到同样的文件。
  - `problems` 不为空时：**不调用导出接口、不导出、不下载**。页面按第 6.1 节的写法（标题“列表条件不合要求”，逐条“{原因}（条件：{条件名}）”，`role="alert"`，原因文字同样由 `paramProblemText` 给出，不回显原值）列出这些问题，再给“回到寄养单列表”链接。其余条件此时还没有交接口检查，提示块最后加一句“改正以上条件后再导出；其余条件在导出时检查。”。这一步不区分角色（前台也先看到条件提示），不取任何寄养单数据；改正后前台仍由接口 403 得到“不能导出”（AC13 不变）。
  - `problems` 为空时，其余参数**原样**转给 `GET /api/v1/exports/orders`（`forward`：同名参数出现几次就转几次，取值不改、不去空白，交给接口判断），包括 `status`、`nursery`、`id`、`phone`、`sort`，以及不认识的参数。接口按第 5.3 节校验：取值不合要求、重复、为空、不认识的参数一律 400，页面逐条列出，不导出。这样页面不替接口挑选或改写条件，任何条件不合要求时都不会被静默忽略（组织约定“查询参数不合要求时返回 400 并指明参数名”；SP-3）。
  - 例：
    - `/exports/orders?nursery=TX01&pageSize=50&page=2` 导出苗圃 TX01 的全部单子；
    - `/exports/orders?pageSize=abc` 显示“每页条数只能是 20、50、100（条件：每页条数）”、不导出；
    - `/exports/orders?page=0&page=0` 显示“页码重复出现（条件：页码）”、不导出；
    - `/exports/orders?page=0` 显示“页码须为正整数（条件：页码）”、不导出；
    - `/exports/orders?nursery=TX01&foo=1` 显示“有不认识的条件 foo”、不导出；
    - `/exports/orders?phone=123` 显示“客户电话须为 11 位手机号或手机号后四位数字（条件：客户电话）”、不导出。
  - 理由见第 12 节 D-15；用例见第 8.2 节 `list-text.test.mjs`、`export.spec.mjs`。
- “回到寄养单列表”链接一律为 `/orders` 加上这个导出页地址上的原查询串（经 `URLSearchParams` 重新组装，含 `page`、`pageSize`），回到前台或主管原来所在的列表位置；原查询串中不合要求的条件由列表页照常提示。
- 结果为 403（前台）时：
  - 标题改为“不能导出”；
  - 下面一块 `role="alert"`：“只有主管可以导出寄养单。当前登录的是前台账号，没有生成文件。”；
  - 再下面是按钮样式的链接“回到寄养单列表”（地址见上）。
  - 不下载任何文件（AC13、LF-011）。
- 结果为 400 时，按第 6.1 节的写法逐条列出不合要求的条件。为 0 张时显示“没有可导出的单子”。
- 主管导出完成后显示导出完成提示与“回到寄养单列表”。

### 6.4 单子详情 `src/web/js/order.mjs`（FR-006、FR-007、FR-037、LF-006、LF-009）

- 在页头与参展中提示条之后、“寄养信息”之前，加一块区域 `section[aria-label="客户"]`，标题“客户”，列出“客户姓名”“客户电话”两项（电话为完整 11 位）。
- `order.customer` 为 `null` 时两项都显示“—”，下方 `#customer-note` 写“这张单还没有补录客户资料，按客户电话查不到。客户资料由运维补录，网页上不能填写。”。
- 没有任何输入框（BR-3）。
- 面包屑“寄养单”链接：`sessionStorage` 中有列表地址时为 `/orders{记住的查询串}`，否则为 `/orders`（FR-037、AC-115）。查询串只经 `URLSearchParams` 重新组装，所以链接一定指向站内的 `/orders`。

### 6.5 办理续寄 `src/web/js/renew.mjs`（FR-004、LF-010、AC-116）

- “新单”一块旁边加一块区域 `section[aria-label="客户（沿用原单）"]`，列出“客户姓名”“客户电话”，只读，下方写“续寄产生的新单沿用原单的客户姓名和电话，这里不能修改。”。
- 原单 `order.customer` 为 `null` 时写“原单没有客户资料，续寄出的新单同样没有。”。
- 不加输入框，续寄请求体不变。

### 6.6 退出与登录（A3、AC-111）

- `topbar.mjs` 的“退出”：先 `dispatchEvent(new Event('boarding:leaving'))`，再清除 `sessionStorage` 中记住的列表地址，然后按现有做法调退出接口、转到登录页。
- `login.mjs` 加载时也清除一次。它只影响详情页面包屑“寄养单”的返回链接（第 6.4 节），使重新登录后从详情页回列表不带上一次登录的条件。
- 退出再登录后打开列表为缺省条件：全部、每页 20、进园日从新到旧（AC-111）。登录页 `/login` 不带 `next` 时登录后回到 `/orders`，地址上没有条件。
- **会话到期的情况如实说明**：会话到期后刷新列表或在列表上操作时，按现有约定跳到 `/login?reason=required&next={原地址}`，登录后回到 `next` 指向的原地址（`src/web/js/redirect.mjs` 的 `safeNext` 接受站内地址），原地址上的条件（含客户电话）会原样带回。清除 `sessionStorage` 影响不到这条路径。本计划**不改** `safeNext` 与登录跳转的现有约定：规格 AC-111 只要求“退出再登录”为缺省条件，会话到期回到原地址是现有行为。如果要求会话到期后同样不带条件，会改动现有的登录跳转约定，应由技术负责人另行决定（见第 11.1 节 RS-5）。

## 7. 可测性约定

现状“可测性约定”“只供测试的入口与开关”中的做法全部沿用：
- 契约位置 `docs/api.md`；
- 测试时钟 `X-Test-Now`；
- 开关 `AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`，不新增令牌）；
- 测试苗圃 `^T[0-9A-Z]{3,15}$`，账号 `test-` / `test-e2e-`；
- 清理入口 `DELETE /api/test/nurseries/{code}`。

本次扩展一个、新增两个造数入口（第 5.6 节）。它们只碰测试苗圃，与现有入口的保护范围相同，不关、不绕、不放宽现有的数据保护；守护它的现有测试不改。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 客户资料 | 列表 `items[].customerName`、`customerPhone`；详情 `order.customer`；页面列表两列、详情区域“客户”、续寄区域“客户（沿用原单）” | 字符串 / `null`；页面无资料时为“—” |
| 列表的排序 | 列表 `items` 的先后；地址上的 `sort`；下拉框“排序”的选中项 | `checkin_desc`（缺省）/ `checkin_asc` / `status` |
| 每页条数 | 列表 `pageSize`、`totalPages`；下拉框“每页条数”；分页说明“每页 n 条” | 20（缺省）/ 50 / 100 |
| 电话条件 | 列表 `counts`、`items`；地址上的 `phone`；结果行中的 `<mark>` | 11 位 / 4 位 |
| 列表条件不合要求 | 列表接口 400 的 `params`；页面 `role="alert"` 的提示块与 `#phone-error` | 第 4.3 节、第 6.1 节的取值与文字 |
| 能否导出 | 按钮“导出 Excel”是否可用及其说明；`GET /api/v1/exports/orders` 的状态码 | 主管 200；前台 403；未登录 401 |
| 导出过程与结果 | `#export-status` 的文字（查询中 / 正在导出 n 张 + `progress` / 导出完成 / 没有可导出的单子 / 导出没有完成）；按钮文字“导出 Excel” / “正在导出…”；浏览器下载事件的文件名；导出接口的 `items` | 第 6.2 节 |
| 导出文件内容 | 下载的 .xlsx（ZIP，内含 `xl/worksheets/sheet1.xml`，Python `zipfile` 或任意解压工具可读） | 表头七列；电话为 `138****1234` 形式 |
| 登记校验 | `POST /api/test/orders`（`requireCustomer: true`）的 422 `message` | 第 4.1 节四条消息 |
| 补录结果 | `POST /api/test/customer-backfills` 的 `lines` 与 `exitCode` | 第 4.5 节 |

### 7.2 关键控件的无障碍角色与可见名称（本次新增或改动；其余沿用现状）

| 页面 | 控件 |
| --- | --- |
| 列表 | 按钮“导出 Excel”（主管可用；前台 `disabled`，`aria-describedby` 指向说明“只有主管可以导出”；进行中文字为“正在导出…”）<br>状态块 `#export-status`（`role="status"`），其中 `progressbar`（`<progress>`）<br>文本框“客户电话”（`aria-label`，不合要求时 `aria-invalid="true"`，说明 `#phone-error`）<br>下拉框“排序”（选项“进园日：从新到旧”“进园日：从旧到新”“按状态”）<br>下拉框“每页条数”（选项“20”“50”“100”）<br>表格“寄养单列表”的列标题“客户姓名”“客户电话”，命中标记为 `mark` 元素<br>导航“分页”中的链接“第 n 页”“上一页”“下一页”<br>条件不合要求时 `role="alert"` 的提示块，标题“列表条件不合要求”，每条一个 `listitem`<br>按钮“关闭提示”（导出完成后） |
| 直接请求导出 `/exports/orders` | 标题 `h1`“导出寄养单”或“不能导出”；`role="alert"` 的拒绝原因；链接“回到寄养单列表”；导出状态块同列表 |
| 详情 | 区域 `region`“客户”（含“客户姓名”“客户电话”两项）；没有资料时的说明 `#customer-note`；面包屑（导航“面包屑”）中的链接“寄养单” |
| 办理续寄 | 区域 `region`“客户（沿用原单）” |

### 7.3 测试身份（核验与冒烟用）

沿用部署声明的两个测试身份，不新增。它们由 `node scripts/test-env-setup.mjs` 建立或更新，这个命令不变。验收标准涉及前台、主管两种账号身份（运维操作的是脚本，不登录网页）：

| 身份 | 固定登录名 | `testIdentities` 机密名 | 本次用途 |
| --- | --- | --- | --- |
| 前台 | `test-verify-qiantai`（姓名“核验前台”） | `VERIFY_FRONT_PASSWORD` | 列表查询、每页条数、排序、详情与续寄（AC2、AC3、AC5～AC11、AC17、AC19、AC-109～AC-116），以及导出不可用与直接请求被拒（AC13） |
| 主管 | `test-verify-zhuguan`（姓名“核验主管”） | `VERIFY_SUPERVISOR_PASSWORD` | 导出（AC12、AC14～AC16、AC-101～AC-104、AC-118），以及上面全部 |

### 7.4 核验怎么造数（核验会话只经页面与公开接口）

为可测性新增、扩展造数入口的理由：
- AC1、AC4 的对象是运维脚本，核验会话跑不了仓库里的命令；
- AC16、AC-104 要几千张单，逐张造等不起。

所以把脚本的同一套逻辑和批量建单开放为只在测试环境生效的造数入口（第 5.6 节）。这三项都只是造数与执行同一段业务逻辑，没有为测试另开读取或判断结果的专用端点；结果仍从页面与 `/api/v1` 读。

- **客户资料与登记（AC1、AC3）**：`POST /api/test/orders` 带 `requireCustomer: true` 与客户资料建单（系统给号）。缺项、错项看 422 的 `message` 与第 4.1 节是否一致；成功后用列表、详情看显示。
- **没有客户资料的单子（AC-102、AC-109、R1）**：`POST /api/test/orders` 不带客户资料。
- **续寄（AC2、AC-109、AC-116）**：在建好的单上经页面或 `POST /api/v1/orders/{id}/renewal` 办理续寄（续寄日与新约定取回日用 `X-Test-Now` 配合）。
- **转苗圃（AC-110）**：用系统给号的单子经 `POST /api/v1/orders/{id}/move` 转到另一个自造的测试苗圃（转入苗圃要先有单子）。
- **补录（AC4、AC-105～AC-108）**：
  - 先用 `POST /api/test/orders` 建 9 张单：带 `id` 的旧单号单子，或系统给号的单子；其中 8 张不带客户资料，1 张带客户资料（供 AC-105）；
  - 再用 `POST /api/test/customer-backfills` 交一段 CSV 文字（表头加 10 行，按 AC4 安排 1 行不存在的单号、1 行 10 位电话），看 `lines`；之后用列表按电话查；
  - AC-107：先转苗圃，再用原单号补录；
  - AC-108：对已出园、已作废的单子补录。
- **按电话查（AC5～AC7、AC19、AC-113、AC-114）**：
  - 用同一个 11 位号码建 3 张单；
  - 再用后四位相同、前 7 位不同的号码建 2 张单；
  - 另建 1 张后四位不同的单作对照；
  - 状态用 `X-Test-Now` 加通知、出园、作废造出。
- **分页、排序（AC8～AC11、AC-111、AC-112）**：
  - `POST /api/test/order-batches`（`count: 120`）造 120 张同进园日的单；
  - 排序另用 `POST /api/test/orders` 建几张进园日不同、或进园日相同而单号不同的单。
- **导出（AC12、AC14、AC15、AC-101～AC-104）**：
  - 主管登录后在列表上点“导出 Excel”，用浏览器的下载事件取得文件，解压查看 `xl/worksheets/sheet1.xml` 与 `xl/workbook.xml`；
  - 45 张用 `order-batches`（`count: 45`），5000 张用 `order-batches`（`count: 5000`），AC-104 在其上再建 1 张；
  - 0 张用一个不存在的电话后四位查出。
- **导出出错（AC-118）**：在浏览器端拦截 `GET /api/v1/exports/orders` 并让它失败（例如 Playwright `page.route` 返回 500 或中断连接），看页面提示与按钮恢复。这是测试一侧自备的条件，服务不需要开关。
- **AC16 分三项证明**（5000 张，`order-batches` 造数）：
  1. **用时**：不做任何拦截与降速，从点“导出 Excel”到下载事件不超过 60 秒，文件 5000 行。
  2. **等待接口返回的阶段可操作**：拦截导出请求并延迟几秒，在这段时间里翻页、切换标签，看页面照常响应、导出完成后的文件仍是点导出那一刻的条件。
  3. **拿到数据后写 .xlsx 的阶段不卡住主线程**（审查意见：第 2 项时主线程本来空闲，真正可能卡住页面的是写文件阶段）：
     - 用 Chromium 的 CDP 会话 `Emulation.setCPUThrottlingRate`（`rate: 4`）把页面降速 4 倍，模拟慢电脑，也让写文件阶段拉长到能观察；
     - 点导出前在页面中注册 `PerformanceObserver({ type: 'longtask', buffered: false })`，把每个长任务的 `startTime`、`duration` 记进 `window.__longTasks`，并记下点击时刻 `performance.now()`；
     - 下载事件发生后读出 `window.__longTasks`，只看点击之后的条目，断言**没有一个长任务超过 200 毫秒**。阈值依据：每批 500 行在不降速时估计几毫秒，降速 4 倍仍在几十毫秒内；200 毫秒是人能明显察觉点击没反应的量级，远低于浏览器弹出“页面无响应”的时长；
     - 同时在进度条出现（`progressbar` 的 `value` 大于 0）后立即点“下一页”，断言 1 秒内分页说明变为第 2 页的“第 21–40 条”。降速后写文件阶段约在一秒以上，这一步通常能在写文件期间完成；即使写完得比点击快，第一项长任务断言仍覆盖了整个写文件阶段，不让用例依赖时机而时过时不过。
     - 这一项只证明“不卡住”，不计 60 秒用时（降速下的用时不代表真实设备）。
  - 第 1、3 项都用 Playwright 的 `chromium` 项目（`playwright.config` 现有唯一项目），CDP 与 `longtask` 都可用；这是测试一侧自备的条件，服务不需要开关。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`，不变），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。
- 新用例文件 `e2e/customers.spec.mjs`、`e2e/list-query.spec.mjs`、`e2e/export.spec.mjs`：
  - 与其他文件一样，用夹具 `test` 的 `nursery()` 自取测试苗圃，用 `createAccount` 建 `test-e2e-` 账号，结束时清理，可重复、可并行；
  - 下载用 `page.waitForEvent('download')` 取得，文件写到 Playwright 的临时目录；在用例中用 Node 解开不压缩的 ZIP，检查表头、行数、单号集合、顺序与脱敏；
  - 列表断言一律带 `nursery` 条件，只核对自己造的数据。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装依赖（不新增包） | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法、JSON 声明、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 模块可导入，页面引用的静态文件与脚本导入（含新的 `exports.html`、`xlsx.mjs`、`export-run.mjs`、`list-text.mjs`、`list-memory.mjs`、`exports.mjs`）都存在 | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试，不连库 | 约 12 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`，每个文件独立临时模式，进程内启动服务；含运行两个脚本子命令 | 约 130 秒 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境（含两次 5000 张单的导出：一次计时、一次降速观察长任务） | 约 12 分钟 |

### 8.2 用例与验收标准对应

单元测试（`tests/`，不连库）：

| 文件 | 内容 | 对应 |
| --- | --- | --- |
| `customer.test.mjs`（新） | 第 4.1 节表中各情况：缺键、`null`、空串、只有空白、50 字与 51 字（含中文与表情字符）、10 位、12 位、带连字符、`+86`、全角数字、数字类型的电话；去空白后入库的值；`parsePhoneQuery` 的 11 位、4 位、前后空格、`123`、`13800`、`abcd`、只有空白 | AC1、AC7、FR-001、A2、A8 |
| `masking.test.mjs`（新） | `13812341234` → `138****1234`；`null` → `null`；10 位、带字母时抛错 | AC15 |
| `backfill.test.mjs`（新） | 第 4.5 节：引号、引号内逗号与换行、CRLF / LF / CR、BOM、末尾换行、引号不配对、表头不对、空白行占行号不计数、列数不对、重复单号（两行都列出、行号写法）、电话与姓名的判断、输出文字逐字（含 AC4 原型算例） | AC4、AC-105、AC-106、S2、S4、R7 |
| `listing.test.mjs`（改，见 8.4；另加新用例） | 新参数的取值与每种不合要求（含几项同时不合要求的顺序）；三种排序（AC-112 的同日两单、AC11 状态排序与原默认排序相同）；每页 20 / 50 / 100 时 120 张的页数与首末行号 | AC8、AC10、AC11、AC17、AC-112 |
| `list-text.test.mjs`（新） | `paramProblemText` 逐条对照第 6.1 节表；`phoneMatchRange`（11 位整串、4 位末 4 位、不按电话查时无标记）；`conditionSummary` 不含姓名；`splitExportAddress` 逐条对照第 6.3 节表：`page=2&pageSize=50` 两项都去掉、`problems` 为空，其余参数（含重复的、不认识的、空值的）原样保留在 `forward` 中；`pageSize=abc`、`pageSize=30`、`pageSize=020` 为 `not_allowed`；`pageSize=` 为 `empty`；`pageSize=20&pageSize=20` 为 `duplicated`；`page=0` 为 `out_of_range` 且不带 `totalPages`；`page=x` 为 `not_integer`；`page=0&page=0` 为 `duplicated`；两项同时不合要求时都列出 | AC7、AC17、AC-114、FR-035、SP-3 |
| `xlsx.test.mjs`（新） | 写 3 行（含没有客户资料的一行、含 `&<>"` 与控制字符的姓名）后解开 ZIP：每项 CRC-32 正确，部件齐全，工作表名“寄养单”，第 1 行七个表头依次正确，没有第 8 列，没有资料的两格不存在，盆数为数值单元格，日期为文字；写 5000 行用时（Node 中应在 1 秒内），其中每 500 行一批的 `addRow` 与最后的 `toBlobParts` 各自都在 50 毫秒内（第 4.7 节：工作量摊在每批里） | AC12、AC15、AC16、AC-102、LF-012 |

集成测试（`tests-integration/`，连 dev 库）：

| 文件 | 内容 | 对应 |
| --- | --- | --- |
| `customers.test.mjs`（新） | 第 1～4 项是脚本与数据：<br>1. 运行 `scripts/orders.mjs create`：带客户资料登记成功，输出只有“已登记 {单号}”，列表与详情返回姓名、电话；四种缺项、错项逐字输出第 4.1 节消息、退出码 1、库中没有新单；原有字段错误的消息不变；输出中不含所填姓名与电话。<br>2. 续寄沿用客户资料（有、无两种）；转苗圃换号后客户资料不变，按新单号详情、按电话查都对。<br>3. 运行 `scripts/orders.mjs backfill-customers`：AC4 的 10 行（输出逐字、退出码 1、8 张写入、2 行未写入）；全部正确时退出码 0；表头不对、非 UTF-8 字节（如 GBK 编码的同一文件）、引号不配对时整个文件不写入；已有资料不覆盖；重复单号；停用原单号；已结束、已作废的单子照常写入；输出不含姓名、电话。<br>4. 库约束：直接写入只有姓名没有电话、电话 10 位、姓名 51 字时被拒。<br>第 5～7 项是造数入口：<br>5. `POST /api/test/customer-backfills` 的 `lines` 与脚本输出相同；含非测试苗圃单子时 422，且什么都没写。<br>6. `POST /api/test/order-batches` 的建单、重号 422、非测试苗圃 422。<br>7. `POST /api/test/orders` 的 `requireCustomer`。 | AC1、AC2、AC4、AC-105～AC-110、FR-003、FR-014、ER-3、ER-4 |
| `export.test.mjs`（新） | 列表部分：<br>• 列表新参数：电话 11 位、4 位、与状态、苗圃、单号叠加，计数随电话变化、不随状态变化；<br>• `pageSize` 三档与 120 张的页数；<br>• 三种排序与缺省排序；<br>• 400 的 `params`（含 `totalPages`），不回显原值。<br>导出接口部分：<br>• 未登录 401、前台 403（且没有 `items`），参数不对 400，`page`、`pageSize` 为 `unknown`；<br>• 主管 200：45 张时 `items` 与列表同条件同排序的单号序列完全相同（不分页），电话全部为脱敏形式，响应文字中找不到任何完整号码，`fileName` 用 `X-Test-Now` 的日期，0 张时 `total` 为 0；<br>• 5000 张时响应在 5 秒内（dev 库）。<br>日志：登记、补录、按电话查、详情、导出之后，收集到的日志行中找不到所用的姓名与完整电话（扩展现有 `logs.test.mjs` 的做法，写在本文件中）。 | AC5～AC11、AC13～AC15、AC17～AC19、AC-104、AC-113、AC-117 |

端到端（`e2e/`，对着测试环境）：

| 文件 | 用例 | 对应 |
| --- | --- | --- |
| `customers.spec.mjs`（新） | 列表行与详情显示姓名、完整电话；没有资料显示“—”与说明；续寄页“客户（沿用原单）”只读，续寄后新单显示相同资料（无资料的原单续出的新单为“—”）；转苗圃后资料不变；经补录入口补录 AC4 的 10 行后，8 张能按电话查到；AC-105～AC-108 | AC2、AC3、AC4、AC-105～AC-110、AC-116 |
| `list-query.spec.mjs`（新） | 电话 11 位查 3 张、4 位查不同客户（姓名区分）、标记；`123`、`13800`、`abcd` 的提示与输入框标红、不显示表格；120 张选 50 / 100 的行数与页数；选定状态、苗圃、电话、每页条数、排序后翻到第 2 页再回第 1 页，控件与行都保持；改条件回到第 1 页、刷新保持、退出再登录为缺省；缺省进园日从新到旧、切从旧到新、按状态（与原默认排序相同）；同日按单号升序；地址上 `pageSize=30`、`sort=pickup`、`page=0`、`page=9` 的逐条提示；状态、苗圃、单号与电话叠加，计数随电话变化；详情“寄养单”链接带回原条件 | AC5～AC11、AC17、AC19、AC-111～AC-115 |
| `export.spec.mjs`（新） | 主管导出 45 张、每页 20 条在第 1 页时：文件 45 行，单号集合与顺序同屏幕，表头七列，工作表名，文件名，电话脱敏且页面电话不变；没有资料的单子两格为空；0 张不下载、提示；前台按钮不可用与说明，前台直接打开 `/exports/orders` 看到“不能导出”且没有下载，前台请求导出接口为 403；未登录打开 `/exports/orders` 与请求接口：跳转登录页、提示、401；5000 张在 60 秒内下载完成、5000 行；进行中（拦截并延迟导出请求）翻页、切换标签照常、按钮为“正在导出…”且不能再点，文件内容仍是点导出时的条件；CPU 降速 4 倍时导出 5000 张，点击到下载之间没有超过 200 毫秒的长任务（`PerformanceObserver` 收集 `longtask`），进度条推进时点“下一页” 1 秒内到第 2 页（第 7.4 节 AC16 第 3 项）；主管直接打开从列表地址改来的 `/exports/orders?nursery=N&pageSize=50&page=2`（45 张）下载 45 行，打开 `/exports/orders?nursery=N&foo=1` 看到“有不认识的条件 foo”且没有下载；打开 `/exports/orders?nursery=N&pageSize=abc` 看到“列表条件不合要求”与“每页条数只能是 20、50、100（条件：每页条数）”、没有下载、没有发出导出接口请求，打开 `/exports/orders?nursery=N&page=0&page=0` 看到“页码重复出现（条件：页码）”且没有下载（第 6.3 节）；进行中打开详情后不再下载、回到列表可再导出；再加 1 张（5001 张）照常导出、没有上限提示；导出请求失败时提示且按钮恢复 | AC12～AC16、AC18、AC-101～AC-104、AC-118 |

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

- **AC1 中“登记脚本”本身的命令行形态**：从标准输入读 JSON、输出到终端、退出码。脚本与造数入口调用的是同一个 `createOrder`，核验经造数入口（`requireCustomer: true`）验证校验规则与消息、经页面验证显示；命令行这一层由 `tests-integration/customers.test.mjs` 第 1 项证明。
- **AC4、ER-4 中“补录脚本”本身的命令行形态**：按字节读标准输入、非 UTF-8 文件整个不处理、退出码。核验经 `POST /api/test/customer-backfills` 验证同一套逐行判断、写入与输出文字；命令行与按字节读入这一层由 `tests-integration/customers.test.mjs` 第 3 项证明。
- **AC-117（服务日志中不出现客户姓名与完整电话）**：核验看不到服务日志（规格已注明“需要读代码证明”）。由 `tests-integration/export.test.mjs` 的日志用例与代码阅读证明：请求日志只记路由模板，不记查询串；脚本输出不含客户资料。
- **AC12 中“用 Excel 直接打开”**：核验与开发环境都没有 Excel，只能检查文件结构（ZIP、部件、工作表名、表头、UTF-8）。核验保存下载的文件作为证据，**验收时请产品负责人用 Excel 打开这份文件确认**（假设 H-1）。

### 8.4 要修改的已有测试（`testChanges`）

都只因本次规格明文改变的行为而改，其余断言不动：

| 文件 | 改哪里 | 理由 |
| --- | --- | --- |
| `tests/listing.test.mjs` | “缺省条件”用例（第 7～10 行）的两处逐字核对：第 8 行（空查询串）与第 9 行（`status=custody&nursery=LS&id=JY27LS0001&page=2`）的期望值都加上 `phone: null`、`pageSize: 20`、`sort: 'checkin_desc'`；两行的输入与已有四项的期望值不变 | 两行都用 `deepEqual` 核对 `parseListQuery` 结果的全文。按 FR-030（电话条件）、FR-031（每页条数）、FR-033（缺省排序改为进园日从新到旧），结果多了三个条件，缺省值就是这三项。其余用例不动：`sortOrders` 不传排序时仍为按状态排序（第 4.4 节、D-5）；第 22、25 行 `page=0` 小于 1，不带 `totalPages`，不变；第 38 行 `checkPage` 不变，`totalPages` 由路由加上（第 4.3 节） |
| `tests-integration/api.test.mjs` | 第 96～97 行取“全部”时加 `&sort=status` | 该断言核对的是“状态优先”的先后。FR-033 把缺省排序改为进园日从新到旧，“按状态”成为可选项（AC11 要求它与原默认排序相同），断言的先后不变 |
| `tests-integration/api.test.mjs` | 第 116 行（27 张单、`page=3`）的期望值由 `[{ name: 'page', reason: 'out_of_range' }]` 改为 `[{ name: 'page', reason: 'out_of_range', totalPages: 2 }]`；第 114～115 行的 400 状态码断言不变 | FR-035 要求页码超出总页数时页面写“页码超出总页数（共 n 页）”，页面按 `params` 组织文字、不读 `message`（第 6.1 节），所以接口须在这一项上带出总页数（第 4.3、5.1 节）。改的只是多出 `totalPages` 一个字段，参数名与原因不变；第 126 行 `page=0` 小于 1，不带 `totalPages`，不改 |
| `tests-integration/void-move.test.mjs` | 第 60～62 行两个列表请求加 `&sort=status` | 同上：断言的是作废单排在已结束之后、按作废日期从近到远（现状业务规则 52），改为在“按状态”下核对 |
| `tests-integration/orders-script.test.mjs` | 第 23～26 行登记成功用例的输入加 `customerName`、`customerPhone` | FR-002：登记新单必须填客户姓名与电话，原输入现在会被拒。错误输入的用例不改（原有字段的消息不变，FR-003） |
| `e2e/list.spec.mjs` | 第 45 行打开 `?nursery=${N}&sort=status`；删去第 57～58 行“不显示客户姓名、电话” | 前者同 `api.test.mjs`（FR-033、AC11）；后者与 FR-006 相反：本次列表就是要显示客户姓名与电话两列 |
| `e2e/void.spec.mjs` | 第 49 行打开 `?nursery=${N}&sort=status` | 第 54～55 行核对的是状态排序下的先后，理由同上 |

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

沿用，不改：
- 外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，dev 与 test 都要真实实例，探测脚本 `scripts/probes/db.sh` 不变）；
- 应用值沿用 `NURSERY_TIME_ZONE`（配置）与 `TEST_HOOK_TOKEN`（机密，`testOnly: true`）。新增的两个造数入口由同一个令牌开放，不新增令牌。

本次不新增依赖、npm 包、配置项或机密。.xlsx 由页面脚本自写，不需要外部服务（D-2）。

### 9.2 部署声明 `docs/deployment.json`

- 服务不变：一个服务 `web`，`Dockerfile` 构建，端口 8080，`healthPath` `/healthz`，对外。`Dockerfile` 不变，`scripts/` 已复制进镜像，所以补录脚本在服务容器内可用。
- 只把 `services[0].description` 改为“苗圃寄养网页与接口：登录、寄养单列表（按客户电话查、每页条数、按进园日或状态排序）与详情、主管导出 Excel、取回通知、参展暂停、转待处置、出园结算（按出园日选用第 1／2 版口径）、续寄、作废、转苗圃（Node.js，同一进程提供页面与 /api/v1 接口）”。
- `testEnvironmentSetupCommands`（`node scripts/test-env-setup.mjs`）、`testIdentities`（`VERIFY_FRONT_PASSWORD`、`VERIFY_SUPERVISOR_PASSWORD`）不变；不新增测试身份；不写 `fullEndToEndCommands`。
- 数据结构的改动（第 3 节）由服务启动时执行的 `schema.sql` 完成，只加不删、可重复执行，没有单独的部署步骤。
- 上线后的一次性补录由运维在服务容器内执行，不属于部署：`node scripts/orders.mjs backfill-customers < customers.csv`。补录前，新单登记已要求填写客户资料。

### 9.3 日志写法与 `operations.errorLogRules`

- 不新增日志事件，也不新增会写出错误级别日志的路径。新接口与造数入口只产生现有的 `http.request`（路由模板，不含查询串）；未处理异常仍记 `level: "error"` 的 `http.unhandled_error`（只有错误类名与堆栈，不含请求参数）。
- 现有规则（`structured`，`level` 为 `error`、`fatal`，`messageField: "event"`）照常适用，不改。
- 运维脚本的输出写到执行者的终端，不是服务日志，内容见第 4.1、4.5 节，不含客户资料。

## 10. 回退方式

本次改了代码，也改了数据结构（`orders` 加两列与三条约束），没有配置与外部资源的改动。

回退步骤：
1. 回退本交付的合并提交，重新部署上一版镜像。上一版代码不读这两列；它新建单子（运维登记、续寄）时不写这两列，两列为空，满足约束，所以不需要先改库，服务即可正常运行。
2. 默认**保留这两列与已写入的客户资料**，以便修复后重新上线时直接可用。回退期间登记、续寄出的新单没有客户资料，重新上线后可用补录脚本补上。
3. 只有在明确决定要删除客户资料时（例如因个人信息问题回退），才在第 1 步之后执行下面的语句：

```sql
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_customer_pair,
  DROP CONSTRAINT IF EXISTS orders_customer_phone_format,
  DROP CONSTRAINT IF EXISTS orders_customer_name_length,
  DROP COLUMN IF EXISTS customer_name, DROP COLUMN IF EXISTS customer_phone;
```

   删除后客户资料无法恢复，需要时只能重新补录。必须先回退代码再删列：本版代码在库中没有这两列时会出错。

回退后会留下的：
- 库中的客户两列与其中的数据（除非按第 3 步删除）；
- 运维手里的补录 CSV 文件。

撤不回的：
- 主管已经下载的导出文件留在他们自己的电脑上，系统无法收回。文件中电话已脱敏，但有客户姓名；
- 补录写入的资料在不删列时一直保留。

本次没有对外发送的通知。

## 11. 风险

### 11.1 规格本身的问题

没有发现与意图矛盾、做不到或缺少必须规则的地方。逐条对照了意图 AC1～AC19、规格 AC-101～AC-118 与 R1～R7，每一条在第 8.2 节都有用例。下面几点不需要退回规格，批准时请技术负责人知悉：

- **RS-1（客户电话会出现在网址上）**：A3、FR-034 要求查询条件（含客户电话）记在列表地址里，所以电话会作为查询串出现在页面地址与接口地址上。本服务的日志只记路由模板、不记查询串（AC-117 满足）。但平台网关或其他基础设施如果记录完整网址，会在本服务之外留下电话。
  - 这不改变产品行为，本计划不处理；
  - 如果网关会记录查询串，要由技术负责人决定是否另行要求关掉，或另提交付把电话改为不放进地址（那会改变 A3 的行为）；
  - 依据：意图约束“客户电话、姓名不进日志”，项目宪章“绝不记录客户内容”。
- **RS-2（两种消息写法并存，按规格做）**：
  - 登记脚本中，新增的客户资料错误按 FR-002 写成“没有登记：{原因}（{字段名}）”，原有字段错误按 FR-003 保持原样（如“缺少 nursery”），两种写法并存；
  - 列表页按 FR-035 的表写原因（如“状态不是可选的取值”），接口 `message` 保持现有写法（如“状态不在允许的取值中”）。页面只用 `params` 组织文字，所以两者不冲突。
- **RS-3（条件不合要求时不再显示状态标签）**：现在列表条件不合要求时页面仍显示没有计数的状态标签。LF-004 要求“不显示状态标签与表格”，本计划按 LF-004 去掉。已有端到端用例只断言提示与表格不存在，不受影响。
- **RS-4（“Excel 能直接打开”无法在本环境机器验证）**：见第 8.3 节与假设 H-1，验收时请产品负责人用 Excel 打开核验留下的文件。
- **RS-5（会话到期后重新登录会带回原列表条件）**：
  - 会话到期后，现有页面路由把列表地址放进 `/login?reason=required&next=…`，登录后回到原地址，地址上的条件（含客户电话）原样带回（现状页面路由表；`src/web/js/redirect.mjs` 第 1～11 行）。
  - A3“不跨登录记住”在规格中落为 AC-111“退出再登录后为默认条件”，本计划满足；会话到期经 `next` 回到原地址是现有登录跳转约定，本计划不改（第 6.6 节）。
  - 如果技术负责人认为 A3 也要覆盖会话到期，需要改动 `safeNext` / 登录跳转的现有约定（例如登录后回到 `/orders` 时去掉查询串），会同时改变其他页面会话到期后的返回位置，应另行决定，不在本计划内自行改。

### 11.2 技术风险

- **TR-1（列表与导出每次读出全部行）**：沿用现状做法。按苗圃、单号、电话条件取行后，在 JS 中算状态再筛选、排序。几万张单时一次列表请求约 1～2 秒，5000 张单的导出取数在 2 秒内，远低于 60 秒（AC16）。单子数量远超这个量级时要改为在库中排序分页，那是现有结构的问题，不在本次范围。
- **TR-2（不加索引）**：电话条件不加索引（第 3 节），理由同 TR-1。只有改为在库中分页时，才需要为 `customer_phone`、`right(customer_phone, 4)` 加索引。
- **TR-3（列表页改为页内切换）**：所有链接仍保留真实 `href`，地址仍是唯一的状态来源。已有端到端用例用 `page.goto` 与 `toHaveURL` 核对，行为不变。风险在于重画时漏了事件或旧请求覆盖新结果，对策是取消上一次请求（第 6.1 节），并在第 8.2 节由 `list-query.spec.mjs` 覆盖翻页、前进后退与改条件。
- **TR-4（浏览器内存）**：导出数据与文件都在页面内存中。5000 行约 2 MB，10 万行约 40 MB，现代浏览器都承受得了。R4 不设上限，更大的量级见 TR-1。
- **TR-5（补录与续寄、转苗圃同时发生）**：
  - 补录事务先 `FOR UPDATE` 锁住要写的单子，再按单号判断，所以与续寄、转苗圃（也先锁单子）不会交错。
  - 补录开始后才被转苗圃换号的单子，按“单号是停用的原单号”列出，不写入。

### 11.3 拆分建议

不建议拆分。改动集中在一张表、一个列表接口、一个新的只读接口、三个页面和一个脚本，没有新依赖，在一次交付中能完成。

如果技术负责人仍希望缩小单次交付，可以拆成两个，先后进行：
1. 客户资料、补录与列表查询：第 3 节，第 4.1～4.5 节，第 5.1、5.2、5.6 节，第 6.1（不含导出）、6.4～6.6 节；
2. 导出：第 4.6、4.7 节，第 5.3、5.4 节，第 6.2、6.3 节。

第 2 个依赖第 1 个的客户两列与列表条件。

## 12. 自行决定的技术做法与理由

这些做法都不改变已确认的产品行为：

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 导出由服务端判断角色、按快照查出并脱敏，浏览器分批写 .xlsx 并下载；不在服务端生成文件 | 一是 FR-048 要显示“已写入 x / n 行”，在浏览器写文件时这个数就是实际写入的行数；服务端生成时浏览器只能看到收到的字节数。二是分批写、每批让出主线程，页面始终可操作（AC16）。三是一次请求一条 SQL，内容就是点导出那一刻的条件查出的数据（A7）。四是角色在服务端、交出任何数据前判断（SP-1），完整号码不离开服务端（FR-046）。直接请求导出的页面复用同一流程（第 6.3 节） |
| D-2 | .xlsx 用自写的不压缩 ZIP 加最少部件，文本用行内字符串，不引入 npm 包 | 只需写一个工作表、七列、没有样式要求；不压缩省去压缩代码，体积大一些（5000 行约 1.5 MB）可以接受；不增加依赖与升级负担。是否能被 Excel 打开见 H-1 |
| D-3 | 列表页用 `history.pushState` 页内切换 | R3 要求翻页、换条件不影响进行中的导出；整页跳转会结束页面脚本，导出随之中止。地址仍记着全部条件（FR-034） |
| D-4 | FR-037 用 `sessionStorage` 记住最近一次列表地址，退出与打开登录页时清除 | 详情页地址不用加参数，现有链接与用例不变；只在本标签页内有效，详情页的返回链接不跨登录带回条件（A3）。会话到期后经 `next` 回到原地址是现有登录跳转的行为，不受这项清除影响，本计划不改（第 6.6 节） |
| D-5 | `sortOrders(rows, sort = 'status')` 不传排序时仍按状态排序；路由总是传入所选排序 | 保留现有函数的行为，已有单元测试不用改；缺省排序由 `parseListQuery` 决定（`checkin_desc`） |
| D-6 | 补录 CSV 的引号没有配对时整个文件不处理 | 这时无法确定行的边界，逐行判断会误报行号；与 ER-4“文件不合格式时整个不处理”同类 |
| D-7 | 补录退出码：全部写入为 0，有未写入的行或整个不处理为 1，用法错误为 2 | 与登记脚本一致（失败为 1，用法为 2），运维与自动化可以按退出码判断是否要处理问题行 |
| D-8 | 批量造数建 `legacy` 单（单号 `{苗圃}-00001` 起），一条 `INSERT … SELECT generate_series` | 造 5000 张在几秒内完成；单号来源与本次验收无关；仍只在测试苗圃，清理入口照常删除 |
| D-9 | 新路径用 `/api/v1/exports/orders` 与 `/exports/orders` | 避开 `/orders/:id` 与 `/api/v1/orders/:id` 的路由重叠（旧单号可以是任意文字） |
| D-10 | 登记时客户资料放在原有字段之后校验 | S1 只提示第一项。原有字段不合要求的输入（多半同时也没有客户资料）得到的消息与改动前相同，符合 FR-003 |
| D-11 | 导出文件中的日期写成文本单元格 | A5 要求写成 YYYY-MM-DD；写成日期值时 Excel 会按本机区域格式改写显示 |
| D-12 | 每批写 500 行后让出主线程 | 5000 行分 10 批，每批几毫秒，既不占住主线程，进度也能平滑更新 |
| D-13 | 地址参数名 `phone`、`pageSize`、`sort`，排序取值 `checkin_desc`、`checkin_asc`、`status` | 与现有参数（英文小写、驼峰）一致；原型中的 `per`、`pickup` 只是原型演示 |
| D-14 | 只在服务端脱敏（`maskPhone`），导出接口不返回完整号码 | 组织约定“写入单元格前脱敏、公用函数”；放在服务端，浏览器里根本没有完整号码，比在页面上脱敏更稳妥 |
| D-15 | 直接请求导出的页面先检查地址上的 `page`、`pageSize`：合要求的去掉，不合要求的逐条提示、不导出；其余参数原样转给导出接口（第 6.3 节） | 一是合要求的这两项与列表页上点“导出 Excel”的结果一致（那里同样不带这两项），从列表地址改来的导出地址能直接用，不因不影响导出内容的翻页状态挡住一次正确的导出（FR-043）。二是不合要求的取值（如 `pageSize=abc`、`page=0&page=0`）不能当作没有传（组织约定、SP-3），审查意见给的两种做法中选“逐条提示、不导出”：与列表页、导出接口对不合要求条件的处理一致（第 6.1 节、第 5.3 节），用户一定看得到；“提示一句再导出”会让提示与下载同时出现，容易被忽略。三是有这类问题时不调导出接口：接口把 `page`、`pageSize` 当作不认识的条件，无法一并校验；为了同时列出其余条件的问题去取一次完整导出数据（可达数千行）不值当，所以提示中写明其余条件在改正后导出时检查。四是其余条件一律交接口校验，不在页面上挑拣。接口本身（第 5.3 节）不变，仍把 `page`、`pageSize` 当作不认识的条件，供直接调接口的调用方得到明确提示 |

## 13. 待验证假设与后备做法

- **H-1（Excel 能直接打开不压缩的 .xlsx）**：
  - 依据：ZIP 规范允许“存储”方式的项，Office Open XML 读写方普遍接受不压缩的部件与行内字符串单元格（`inlineStr`）。
  - 本环境没有 Excel，开发者测试只能核对文件结构与 CRC。
  - 依赖它的决定：D-2。
  - 后备做法：验收时如果 Excel 提示文件损坏，就把部件改为压缩（浏览器自带的 `CompressionStream('deflate-raw')`），并把文本改为共享字符串表。只改 `xlsx.mjs`，接口与页面不变。
- **H-2（5000 张单导出在 60 秒内）**：
  - 依据：现有列表请求已能一次读出全部行；5000 行的 JSON 约 0.6 MB，写文件约 10 批。估计全程在 5 秒内。
  - 由 `export.test.mjs`（接口用时）与 `export.spec.mjs`（从点击到下载的用时）测量。
  - 后备做法：接口慢时，把 `listOrderRows` 中每行的几个子查询改为按单号分组聚合后连接，只改 SQL，接口不变。

## 14. 需要决定的事项

没有。本计划没有改变产品行为、体验要求或范围的地方；规格层面的几点提醒见第 11.1 节，批准时请技术负责人知悉。

## 15. 计划审查意见与人的决定怎么处理的

这是第 3 版计划。第 2 版按第 1 版的四条计划审查意见修订（下表 1～4）；第 3 版按第 2 版的一条计划审查意见修订（下表 5）。五条都同意，没有不同意的意见：

| 审查意见 | 怎么改的 |
| --- | --- |
| 1. “要修改的已有测试”漏列 `tests-integration/api.test.mjs` 第 116 行与 `tests/listing.test.mjs` 第 9 行 | 已核对两处确为逐字核对。第 8.4 节补上 `api.test.mjs` 第 116 行（期望值加 `totalPages: 2`，依据 FR-035），并把 `listing.test.mjs` 一行改写为第 8、9 两行（依据 FR-030、FR-031、FR-033）；同时写明同文件中其他 `out_of_range` 断言（`listing.test.mjs` 第 22、25、38 行，`api.test.mjs` 第 126 行）不受影响、不改 |
| 2. AC16 用例只覆盖等待接口返回的阶段 | 第 7.4 节把 AC16 分为三项证明，新增第 3 项：CPU 降速 4 倍、`PerformanceObserver` 收集 `longtask`，断言点击到下载之间没有超过 200 毫秒的长任务，并在进度条推进时点“下一页”看 1 秒内响应；第 4.7 节写明 `addRow` 当场编码、`toBlobParts` 不再重算全部行，避免写完后出现一个大长任务；第 8.2 节 `export.spec.mjs`、`xlsx.test.mjs` 相应补充；第 8.1 节端到端用时改为约 12 分钟 |
| 3. “会话到期后重新登录同样不带旧条件”与现有登录跳转不符 | 第 6.6 节改为如实说明：登录页清除 `sessionStorage` 只影响详情页的返回链接；会话到期后按现有 `next` 跳转回到原地址、条件带回，本计划不改 `safeNext`。D-4 同步修改；新增风险 RS-5，交技术负责人在批准时知悉，若要求会话到期也不带条件需另行决定 |
| 4. 直接请求导出页面时地址上哪些条件传给接口没写清 | 第 6.3 节写定：去掉 `page`、`pageSize`，其余参数原样转给导出接口、由接口校验；补“回到寄养单列表”链接的地址；理由写入 D-15；第 8.2 节 `export.spec.mjs` 加两个用例（带 `pageSize=50&page=2` 照常导出全部，带 `foo=1` 提示不认识的条件且不下载） |
| 5. 直接请求导出时，地址上不合要求的 `page`、`pageSize`（如 `pageSize=abc`、`page=0&page=0`）被直接丢掉、没有提示 | 采用意见中的第一种做法：第 6.3 节改为由 `list-text.mjs` 的 `splitExportAddress` 先检查这两项，只去掉合要求的（`page` 为只出现一次的正整数，`pageSize` 为只出现一次的 20、50、100），不合要求的按第 6.1 节写法逐条提示、不调导出接口、不下载；给出判断表与例子。D-15 改写理由（为什么选“提示、不导出”而不是“提示后再导出”，为什么这时不调接口）。第 8.2 节 `list-text.test.mjs` 加 `splitExportAddress` 的逐条用例，`export.spec.mjs` 加 `pageSize=abc`（不下载、不发导出请求）与 `page=0&page=0` 两个用例。导出接口（第 5.3 节）与导出内容不变 |

已用到的人的决定：原型 R1～R7（GR-ead42b2d59d5477ba3fdf52a166c7672:1），分别落在第 6.1、6.4 节（R1、R5）、第 4.7、5.3、6.2 节（R2～R4）、第 4.5 节（R6、R7）。
