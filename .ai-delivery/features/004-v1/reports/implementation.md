# 实现报告：寄养单查询、分页和导出（004-v1）

依据：已批准的编码计划 `plan.md`（第 3 版）、规格 `spec.md`、已批准的原型与产品负责人对 R1～R7 的决定（GR-ead42b2d59d5477ba3fdf52a166c7672:1）。

## 进度

- 已完成：
  - 第 1 步：`orders` 加客户两列与三条约束（`src/db/schema.sql`）；`src/domain/customer.mjs`、`masking.mjs`、`backfill.mjs`；`listing.mjs` 的电话、每页条数、排序条件与进园日排序；单元测试。
  - 第 2 步：`src/db/repo.mjs`（客户列读写、续寄沿用、电话条件、补录事务、批量造数）、`scripts/orders.mjs`（登记必填客户资料、`backfill-customers` 子命令）、列表接口新参数、导出接口 `GET /api/v1/exports/orders`、三个造数入口、`docs/api.md`；集成测试。
  - 第 3 步：列表页（页内切换、电话框、两列与命中标记、排序与每页条数、条件不合要求的提示、导出按钮与状态块）、`xlsx.mjs`、`export-run.mjs`、`list-text.mjs`、`list-memory.mjs`、直接请求导出页 `/exports/orders`、详情页“客户”、续寄页“客户（沿用原单）”、退出与登录清除记住的列表条件、样式。
  - 第 4 步：`e2e/support.mjs` 扩展，新用例 `customers.spec.mjs`、`list-query.spec.mjs`、`export.spec.mjs`；已有 `list.spec.mjs`、`void.spec.mjs` 按计划 8.4 修改；README；截图。
  - 修复评审意见（ai-review，条件不合要求时苗圃条件被悄悄去掉）：`src/web/js/orders.mjs` 苗圃框保留并选中地址上的苗圃；新增端到端断言。见“修复说明”。
- 正在做：无。
- 剩余：无（测试环境部署、独立核验与 Excel 实机打开见下文“没有在本环境证明的”）。
- 关键决定：见“偏离计划的说明”与结果信封中的自定事项。
- 下一步：平台准备测试环境。

## 改了什么

| 模块 / 文件 | 目的 |
| --- | --- |
| `src/db/schema.sql` | `customer_name`、`customer_phone` 两列（可空、成对、电话 11 位、姓名 1～50 字），只加不删、可重复执行 |
| `src/domain/customer.mjs` | 姓名、电话校验与入库整理；登记脚本的四条消息；`parsePhoneQuery`（11 位 / 后四位） |
| `src/domain/masking.mjs` | 唯一的手机号脱敏函数 `maskPhone`，各导出共用 |
| `src/domain/backfill.mjs` | 补录 CSV：严格 UTF-8、RFC 4180 解析、表头、行号、逐行判断顺序、输出文字与退出码 |
| `src/domain/listing.mjs`、`src/server/query.mjs` | `phone`、`pageSize`、`sort` 三个条件与 `invalid_phone`；进园日两种排序（同日按单号升序）；导出条件 `parseExportQuery` |
| `src/db/repo.mjs` | 客户列读写；`createOrder(…, { requireCustomer })`；续寄沿用原单客户资料；列表 SQL 加电话条件；`applyCustomerBackfill`（一个事务，`FOR UPDATE`）；`createOrderBatch`（只供测试） |
| `scripts/orders.mjs` | `create` 必填客户资料；新增 `backfill-customers` |
| `src/server/routes/orders.mjs`、`views.mjs` | 列表接口新参数、`OrderRow` 两字段、详情 `order.customer`；导出接口（401 → 403 → 400 → 200，服务端脱敏）；页码超出时带 `totalPages` |
| `src/server/routes/test-hooks.mjs` | `POST /api/test/orders` 可带客户资料与 `requireCustomer`；新增 `order-batches`、`customer-backfills`（只碰测试苗圃） |
| `src/server/routes/pages.mjs`、`src/web/exports.html`、`js/exports.mjs` | 直接请求导出页（先检查 `page`、`pageSize`，其余原样交给接口） |
| `src/web/js/orders.mjs` | 列表页改为页内切换；新控件、两列、命中标记、分页省略号与跳页、条件不合要求的提示、导出 |
| `src/web/js/xlsx.mjs`、`export-run.mjs` | 不压缩 ZIP + 最少部件的 .xlsx，每 500 行让出主线程；取消、失败、0 张的处理 |
| `src/web/js/list-text.mjs`、`list-memory.mjs` | 原因文字、条件摘要、电话命中范围、导出地址拆分；记住列表地址供详情页返回 |
| `src/web/js/order.mjs`、`renew.mjs`、`topbar.mjs`、`login.mjs`、`api.mjs`、`style.css` | 详情“客户”、续寄“客户（沿用原单）”、退出时取消导出并清除记住的条件、请求可取消、样式 |
| `docs/api.md`、`README.md` | 契约与运维用法 |

## 怎么证明（验收标准 → 测试）

| 验收标准 | 证明 |
| --- | --- |
| AC1、AC1（细化） | `tests/customer.test.mjs`；`tests-integration/customers.test.mjs`“AC1：登记脚本带客户资料登记成功…”“AC1、FR-002、FR-003：缺项、错项…”；`e2e/customers.spec.mjs`“AC1、AC3…” |
| AC2、AC-109、AC-116 | 集成“AC2、AC-109：续寄沿用…”；e2e“AC2、AC-116、AC-109…” |
| AC3、AC3（细化）、LF-006 | e2e“AC1、AC3…”“AC-109、R1、LF-006…” |
| AC4、AC4（细化）、AC-105～AC-108 | `tests/backfill.test.mjs`；集成“AC4：补录脚本 10 行…”“AC-106、ER-4…”“AC-105、AC-107…”“补录：全部正确时退出码 0…”；e2e“AC4、AC4（细化）…”“AC-105～AC-108、AC-106…” |
| AC5、AC6、AC-113、AC-114 | 集成 `export.test.mjs`“AC5、AC6、AC19、AC-113…”；e2e `list-query.spec.mjs`“AC5、AC6、AC-114、AC-113…”；`tests/list-text.test.mjs`“AC-114：电话命中范围” |
| AC7、AC17 | `tests/listing.test.mjs`；集成“AC7、AC17：400 的 params…”；e2e“AC7、AC7（细化）…”“AC17、AC17（细化）…” |
| AC8 | 单元“AC8：120 张每页 20 / 50 / 100”；集成“AC8…”；e2e“AC8：120 张单…” |
| AC9、AC-111、AC-115 | e2e“AC9、AC-111、AC-115…” |
| AC10、AC11、AC-112 | 单元；集成“AC10、AC11、AC-112…”；e2e“AC10、AC-112…”“AC11…” |
| AC12、AC14、AC15、AC-102 | `tests/xlsx.test.mjs`、`tests/masking.test.mjs`；集成“AC12、AC14、AC15、AC-102…”“AC14：45 张…”；e2e `export.spec.mjs`“AC12、AC14、AC15、AC-102…” |
| AC13、LF-011 | 集成“AC13、AC18：导出未登录 401，前台 403…”；e2e“AC13、LF-011…” |
| AC16、AC-104、AC16（细化）、AC-103 | 单元“AC16：5000 行用时…”；集成“AC16、AC-104：5000 张…5 秒内”；e2e“AC16、AC-104：5000 张（再加 1 张）…60 秒内”“AC16（第 3 项）：CPU 降速 4 倍…没有超过 200 毫秒的长任务”“AC16（细化）、AC-103…” |
| AC18 | 集成同 AC13；e2e“AC18：未登录时打开导出地址…” |
| AC19、AF-1～AF-11 | 集成与 e2e“AC19…”；已有集成 75 个、已有端到端 64 个全部通过 |
| AC-101、AC-118 | e2e“AC-101…”“AC-118…” |
| AC-117 | 集成“AC-117：登记、补录、按电话查、详情、导出之后，日志中没有姓名与完整电话”；请求日志只记路由模板 |
| 直接请求导出（计划 6.3、D-15） | `tests/list-text.test.mjs`“D-15…”；e2e“第 6.3 节：直接请求导出…” |

运行结果（本会话，Agent Pod）：

- `node scripts/check.mjs`、`node scripts/build-check.mjs`：通过（约 4 秒）。
- `node --test tests/`：161 个，全部通过（约 2 秒）。
- `node --test --test-concurrency=1 tests-integration/`：97 个，全部通过（约 19 秒，连 dev 实例 `db`）。
- `npx playwright test`：对本机 localhost 服务（dev 库的临时模式）全量 87 个，连续两次全部通过（各约 23 秒）。没有在测试环境运行（由平台执行）。

没有在本环境证明的：

- AC12“用 Excel 直接打开”：环境里没有 Excel。文件结构由单元测试（ZIP、CRC、部件、表头）与 Python `openpyxl` 读取下载文件核对过（工作表“寄养单”、5001 行、七列、电话脱敏）；验收时请产品负责人用 Excel 打开核验留下的文件（计划 H-1）。
- 运维脚本的命令行形态（AC1、AC4）只由集成测试证明，测试环境经造数入口核验同一套逻辑（计划 8.3）。

## 偏离计划的说明（非实质）

- `tests-integration/orders-script.test.mjs` 除计划 8.4 列出的第 23～26 行外，第 62 行起的“流水编满”用例的输入同样加上客户姓名与电话：理由与计划相同（FR-002 登记必填客户资料，原输入现在会先被客户资料校验拒绝，测不到流水编满）；断言不变。
- `createLegacyOrder` 也接受 `requireCustomer`（造数入口带 `id` 时同样按登记规则校验），与计划 5.6“`requireCustomer: true` 时按登记脚本的规则校验”一致。
- 列表页的状态标签、分页、“清除条件”链接在点击时按当前地址重新算出目标；查询条件一行重画时保留用户还没提交的输入。原因：页内切换时上一次结果还没画出来就点击，会丢掉刚选的条件（端到端用例发现）。
- 续寄页“客户（沿用原单）”放在“新单”一块的下方而不是右侧：现有续寄页的“新单”是占满整行的两栏表单，并排会挤压表单。

## 截图清单（`reports/screenshots/`，桌面 1366×900，LF-003 为手机宽 390）

| 文件 | 页面 | 检查点 |
| --- | --- | --- |
| LF-001.png | 前台 列表 `/orders?nursery=TLSA` | LF-001、AC3 |
| LF-002.png | 前台 列表 `?phone=123` | LF-002、AC7 |
| LF-003.png | 前台 列表（手机宽）按状态排序、每页 50 | LF-003、AC11 |
| LF-004.png | 前台 列表 `?pageSize=30&sort=pickup&page=0` | LF-004、AC17 |
| LF-005.png | 前台 列表 `?phone=5678` | LF-005、AC6、AC-114 |
| LF-006.png | 详情（没有客户资料） | LF-006、AC-109 |
| LF-007.png | 主管 列表（导出按钮与说明） | LF-007、AC12 |
| LF-008.png | 主管 导出 5000 张进行中（进度块、按钮“正在导出…”） | LF-008、AC16 |
| LF-009.png | 详情（有客户资料） | LF-009、AC3 |
| LF-010.png | 办理续寄“客户（沿用原单）” | LF-010、AC-116 |
| LF-011.png | 前台直接请求导出 | LF-011、AC13 |

LF-012（Excel 打开的样子）无法截图，见上文。

## 改了哪个用例与理由

- `e2e/list-query.spec.mjs`（评审意见修复）：新增用例“AC7（改正再查）：条件不合要求时苗圃框仍选中地址上的苗圃，改正电话再查后苗圃条件不丢”；已有用例未改。
- `tests/listing.test.mjs`、`tests-integration/api.test.mjs`、`tests-integration/void-move.test.mjs`、`tests-integration/orders-script.test.mjs`、`e2e/list.spec.mjs`、`e2e/void.spec.mjs`：按计划 8.4（默认排序改为进园日从新到旧、页码超出带 `totalPages`、登记必填客户资料、列表显示客户两列）；`orders-script.test.mjs` 多改一处，见上。

## 修复说明

### 评审意见（ai-review）：条件不合要求、改正后再查时苗圃条件丢失

- 现象：地址为 `/orders?nursery=TX01&phone=123` 时页面提示“列表条件不合要求”，但“苗圃”框只剩“全部苗圃”、没有选中 TX01；把电话改成 `5678` 再点“查找”，新地址变为 `/orders?phone=5678`，苗圃条件被悄悄去掉，查出所有苗圃里后四位为 5678 的单子。
- 根因：条件不合要求时接口返回 400、不带苗圃清单，列表页用空清单 `toolbar([], …)` 重画查询条件一行，苗圃框里没有地址上的苗圃这一项；提交时取的是框里的值（空值）。接口出错（非 400）时的重画路径同一根因，一并修。
- 修改：`src/web/js/orders.mjs` 记住最近一次成功取到的苗圃清单，条件不合要求或出错时用它画苗圃框；地址上的苗圃不在清单里时（例如直接打开不合要求的地址）也加进框里并选中。只改了列表页查询条件一行，接口与其他行为不变。
- 测试：先写端到端用例 `e2e/list-query.spec.mjs`“AC7（改正再查）…”（直接打开 `?nursery=N&phone=123`，断言苗圃框为 N；改为后四位再查，断言地址仍带 `nursery=N`、只列出本苗圃那张单、另一苗圃后四位相同的单不出现）。修改前运行：失败（苗圃框值为 `""`，期望为测试苗圃代码）；修改后运行：通过，`list-query.spec.mjs` 与 `list.spec.mjs` 共 14 条全部通过。
- 可能影响的验收标准：AC7、AC9、AC17、AC19（查询条件一行的条件保持）；外观上只有带苗圃条件且条件不合要求时苗圃框显示所选苗圃，LF-002（`?phone=123`，不带苗圃）画面不变，未重截。
