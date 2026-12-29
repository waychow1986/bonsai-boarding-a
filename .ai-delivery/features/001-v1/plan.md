# 编码计划：寄养计费和逾期代管（苗圃前台）

依据：意图第 3 版（已接受）；规格 `spec.md`（已接受，下文 FR/AC/LF/EX/SEC/DATA 编号均指规格）；已批准原型 `prototype/`（提交 `64342ac`）；原型批准时人的答案 R1–R17；系统现状 `.ai-delivery/system-current.md`；团队寄养口径（技能 plant-boarding-rules）；项目宪章（`AGENTS.md`）；组织说明（查询参数 400、编码计划写回退方式、前端用 `Intl.DateTimeFormat` 显示日期）；第 1 轮计划审查意见与本交付人的决定 DC-HT-DLV-20261228-9066B8F16CA6-0001～0003（2026-12-28）。

版本：第 3 版。相对第 1 版、第 2 版的修订见第 14 节。

本计划只写本次改什么；现有模块 `src/orders.mjs` 的行为、代码约定（ES 模块、`.mjs`、具名导出、中文错误消息、`node:test`）沿用系统现状，不在此重写。

## 1. 总体做法

| 编号 | 决定 | 指回 |
| --- | --- | --- |
| D-1 | 新增一个 Node.js 网页服务 `web`（只用 `node:http`，不引入网页框架），同一进程提供页面（静态 HTML + 原生 JS 模块）、JSON 接口 `/api/v1/*` 与健康检查 `/healthz` | 意图范围 7、8；宪章“最简单架构” |
| D-2 | 页面不在服务端拼数据：页面骨架不含任何寄养单数据，所有数据经 `/api/v1` 取得；未登录访问页面路由时服务端直接 302 到登录页 | FR-001、SEC-1、AC16 |
| D-3 | 数据存 PostgreSQL（依赖 `db`），用 npm 包 `pg`；寄养单、通知、结算、账号、会话都在库中 | FR-062（结算要随时原样可查）、DATA-1、DATA-3；服务重启不丢数据 |
| D-4 | 计费、状态、转待处置条件、日期校验写成不碰数据库的纯函数（`src/domain/`），接口层与页面只调用它们；预览与确认用同一个函数 | FR-061“预览与确认一致”、AC-104 |
| D-5 | 金额用精确十进制（BigInt 定点），不用二进制浮点；接口中的金额一律以十进制字符串传 | 团队口径“写实现：金额不用二进制浮点”；FR-064、A-8 |
| D-6 | “今天”= 服务端当前时刻在配置时区 `NURSERY_TIME_ZONE` 下的日历日；页面的默认日期取接口返回的 `today`，不取浏览器时钟 | 意图假设 1；FR-041、FR-060、FR-072 |
| D-7 | 现有 `src/orders.mjs` 不改行为，只把内部校验函数 `check` 另以 `validateOrderInput` 名导出，供持久化的登记函数复用同一套规则与消息 | EX-1～EX-4 |
| D-8 | 测试环境用令牌开放的造数入口与两只互不影响的测试时钟（第 7 节）：业务时钟 `X-Test-Now` 只管“今天”与业务记录时刻，登录时钟 `X-Test-Auth-Now` 只管锁定与会话空闲；令牌 `TEST_HOOK_TOKEN` 标 `testOnly` | 本步骤“可测性约定”；AC4、AC10、AC11、AC13、AC14 需要指定日期，AC-101、AC-102 需要指定时刻；分开两只时钟见第 14 节 RV-1 |

## 2. 改哪些文件与顺序

按下列顺序实现，每步完成后在本地按对应的验收标准提交一次（`git commit`）。路径均为仓库相对路径。

### 第 1 步：领域纯函数与单元测试（AC1–AC4、AC6–AC8、AC10、AC11、AC13、AC14 的计算部分）

| 文件 | 改动 |
| --- | --- |
| `src/orders.mjs` | 只加一行 `export { check as validateOrderInput };`，其余不动 |
| `src/domain/dates.mjs`（新） | `isCalendarDate(s)`（`YYYY-MM-DD` 且是真实日历日）、`addDays(d, n)`、`diffDays(a, b)`（按 UTC 纪元日计算，不经本地时区）、`todayIn(timeZone, instant)`（用 `Intl.DateTimeFormat('en-CA', { timeZone })` 取日历日）、`weekdayIndex(d)` |
| `src/domain/decimal.mjs`（新） | `parseDecimal(value)`：把数字或十进制字符串（含 JS 数字 `toString()` 的指数形式）转为 `{ units: BigInt, scale }`；`formatAmount(halfUnits, scale)`：按精确值输出，至少两位小数、末尾多余的 0 去掉（A-8）；`roundToJiao(halfUnits, scale)`：四舍五入到角（0.05 元进一角），输出一位小数字符串 |
| `src/domain/status.mjs`（新） | `orderStatus(order, today)`，规则见 4.1 |
| `src/domain/billing.mjs`（新） | `settle(order, checkOut)`，规则见 4.2；输出结构见 5.4 的 `Settlement` |
| `src/domain/transfer.mjs`（新） | `transferConditions(order, notices, today)`，规则见 4.3 |
| `src/domain/rules.mjs`（新） | 出园日、续寄、通知日期的校验函数，规则与消息见 4.4；返回 `[{ field, code, message }]` 列表（空表示通过） |
| `src/domain/listing.mjs`（新） | `parseListQuery(searchParams, nurseries)`（4.5、5.3 的错误）、`sortOrders`（FR-024）、`paginate`（FR-025） |
| `tests/dates.test.mjs`、`tests/decimal.test.mjs`、`tests/status.test.mjs`、`tests/billing.test.mjs`、`tests/transfer.test.mjs`、`tests/rules.test.mjs`、`tests/listing.test.mjs`（新） | 单元测试，用例见第 8 节 |

### 第 2 步：数据库与持久化（DATA-1～DATA-3、EX-1～EX-4）

| 文件 | 改动 |
| --- | --- |
| `package.json` | 加 `dependencies: { "pg": "8.x 精确版本" }`、`devDependencies: { "@playwright/test": "1.65.1" }`（与镜像中预装浏览器同版本）、`engines: { "node": ">=22" }`、`scripts`（见第 8 节）；版本号 `0.4.0` |
| `package-lock.json`（新） | `npm install` 生成并提交 |
| `src/db/schema.sql`（新） | 第 3 节的表，全部 `CREATE TABLE IF NOT EXISTS` |
| `src/db/pool.mjs`（新） | 从 `AIDH_DEP_DB_ADDRESS/DATABASE/USER/PASSWORD` 建 `pg.Pool`（最多 5 个连接），可选 `schema` 参数（集成测试用，设 `search_path`）；不打印连接信息 |
| `src/db/migrate.mjs`（新） | 启动时在 `pg_advisory_lock` 下执行 `schema.sql`，可重复执行 |
| `src/db/repo.mjs`（新） | 寄养单、盆栽、通知、结算、账号、会话的读写；`createOrder(db, input)` 先调 `validateOrderInput`，再校验日期是真实日历日，再插入；单号冲突返回与现有相同的消息 `寄养单 {id} 已存在`；出园、续寄、转待处置、记通知都在事务内先 `SELECT … FOR UPDATE` 锁住原单再判断 |
| `tests-integration/helpers.mjs`（新） | 每个测试文件新建 `it_<随机>` 模式、迁移、结束时 `DROP SCHEMA … CASCADE` |
| `tests-integration/repo.test.mjs`、`tests-integration/orders-script.test.mjs`（新） | 见第 8 节（脚本 `scripts/orders.mjs` 在第 5 步写成后再补 `orders-script.test.mjs`） |

### 第 3 步：登录、会话与接口（AC5、AC6、AC9–AC16、AC-101～AC-113、AC-115）

| 文件 | 改动 |
| --- | --- |
| `src/auth/passwords.mjs`（新） | `hashPassword`、`verifyPassword`：`node:crypto` 的 scrypt（N=16384、r=8、p=1、64 字节、16 字节随机盐），存为 `scrypt$16384$8$1$<盐 base64>$<哈希 base64>`，用 `timingSafeEqual` 比较 |
| `src/auth/login.mjs`（新） | 登录与锁定规则（第 6 节） |
| `src/auth/sessions.mjs`（新） | 会话的建立、校验（12 小时无操作失效）、退出 |
| `src/server/log.mjs`（新） | JSON 行日志（第 9.3 节），不接受请求体、口令、Cookie、令牌作为字段 |
| `src/server/clock.mjs`（新） | 每个请求得到两个当前时刻：`businessNow`（定“今天”与业务记录时刻）与 `authNow`（锁定、会话空闲判断）；默认都取系统时钟，测试时钟见 7.2 |
| `src/web/js/redirect.mjs`（新） | `safeNext(value)`：登录后跳转地址的判断（5.5），纯函数，不依赖浏览器或 Node 专有接口；只有两处导入它：登录页脚本（登录成功后跳到 `safeNext(next)`）与服务端页面路由 `/login`（已登录时 302 到 `safeNext(next)`）；登录接口不接收跳转地址，不用它 |
| `src/server/query.mjs`（新） | 查询参数的共同校验（未列出、重复、空值，5.1），各接口共用 |
| `src/server/http.mjs`（新） | 读 JSON 请求体（上限 64 KB）、写 JSON、统一错误体（5.1）、Cookie 解析 |
| `src/server/app.mjs`（新） | `createApp({ db, config, log, clock })` 返回请求处理函数；路由表见 5.2、5.3、7.2 |
| `src/server/routes/session.mjs`、`orders.mjs`、`actions.mjs`、`test-hooks.mjs`、`pages.mjs`（新） | 各组路由 |
| `src/server/main.mjs`（新） | 读环境变量、迁移、监听 `PORT`（缺省 8080）；`SIGTERM` 时停止接收新连接后退出；未捕获异常写 `fatal` 日志后退出 |
| `tests/passwords.test.mjs`、`tests/login.test.mjs`、`tests/sessions.test.mjs`、`tests/redirect.test.mjs`、`tests/clock.test.mjs`（新） | 锁定、空闲失效的边界（用注入的时钟）；`safeNext` 各种地址；两只测试时钟互不影响 |
| `tests-integration/api.test.mjs`、`tests-integration/auth.test.mjs`、`tests-integration/logs.test.mjs`（新） | 在进程内启动 `createApp`，走真实 HTTP 与真实 dev 库，用例见第 8 节 |

### 第 4 步：页面（LF-001～LF-014、FR-012、FR-013、FR-065 的显示）

| 文件 | 改动 |
| --- | --- |
| `src/web/style.css`（新） | 以原型 `prototype/style.css` 为底，去掉原型演示用的“待定 Rn”样式 |
| `src/web/login.html`、`orders.html`、`order.html`、`checkout.html`、`settlement.html`、`renew.html`、`transfer.html`（新） | 页面骨架，结构与文案按原型与 LF 条目 |
| `src/web/js/api.mjs`（新） | `fetch` 封装：401 时跳登录页（带 `next`），错误体转成页面提示 |
| `src/web/js/messages.mjs`（新） | 出园预览、续寄预览 400 时，按“参数名 + 原因 + 错误体 `context`”与页面自己的输入拼出 4.4 中的提示文字（5.3） |
| `src/web/js/format.mjs`（新） | 日期显示：`Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month: 'numeric', day: 'numeric' })` 的 `formatToParts` 拼成“7 月 9 日”（数字与“月”“日”之间加空格，与规格文案一致）；星期用 `weekday: 'short'`；ISO 日期（如 `2027-06-09`）原样显示的地方照原型 |
| `src/web/js/progress.mjs`（新） | 由接口的状态字段生成 FR-012 的进度说明、FR-013 的进度条 |
| `src/web/js/settlement-view.mjs`（新） | 结算明细（FR-065）的渲染，出园预览、续寄预览、结算页共用 |
| `tests/messages.test.mjs`（新） | `messages.mjs` 的拼句单元测试（`node --test` 直接导入，该模块不依赖浏览器接口） |
| `src/web/js/topbar.mjs`、`orders.mjs`、`order.mjs`、`checkout.mjs`、`settlement.mjs`、`renew.mjs`、`transfer.mjs`、`login.mjs`（新） | 各页逻辑 |

### 第 5 步：测试入口、端到端用例、部署文件

| 文件 | 改动 |
| --- | --- |
| `scripts/test-env-setup.mjs`（新） | 测试环境准备命令（7.4），只用 Node 内置 `fetch` |
| `scripts/accounts.mjs`（新） | 运维用：`node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front\|supervisor`，密码从标准输入读一行，不回显、不打印；直连库（第 12 节 T-6） |
| `scripts/orders.mjs`（新） | 运维用：`node scripts/orders.mjs create < order.json`，调 `repo.createOrder`，规则与现有登记相同（第 11 节 RISK-1，按 DC-0003 采用）；成功时只输出 `已登记 {单号}`，失败时输出现有登记的原消息并以非 0 退出 |
| `scripts/check.mjs`（新） | 静态检查：对 `src/ scripts/ tests/ tests-integration/ e2e/` 下每个 `.mjs` 执行 `node --check`；校验 `docs/*.json` 与本目录 `runtime/deployment.json` 是合法 JSON；在 `src/` 中查找疑似写死的口令（`password\s*[:=]\s*['"][^'"]+['"]`），查到即失败 |
| `scripts/build-check.mjs`（新） | 构建检查：动态导入 `src/server/app.mjs` 与全部 `src/domain/*.mjs`，确认 `src/web/` 下每个页面引用的 JS/CSS 文件存在 |
| `playwright.config.mjs`（新） | `baseURL` 取 `AIDH_SERVICE_WEB_URL`；`workers: 4`；`retries: 0`；只跑 Chromium；`testDir: 'e2e'` |
| `e2e/support.mjs`（新） | 造数、建账号、测试时钟、清理的辅助函数（7.5） |
| `e2e/*.spec.mjs`（新） | 见第 8 节 |
| `Dockerfile`、`.dockerignore`（新） | 见第 9.2 节 |
| `.gitignore` | 加 `test-results/`、`playwright-report/` |
| `docs/api.md`（新） | 第 5 节接口契约的正式文本（照本计划写入，实现中同步维护） |
| `README.md` | 增补：服务启动、环境变量、两个运维脚本（含“正式环境登记新寄养单”的操作步骤与 `order.json` 示例）、测试命令 |

本计划在计划步骤已写出：`docs/dependencies.json`、`docs/deployment.json`、`scripts/probes/db.sh`、本目录 `runtime/deployment.json`。

### 已有测试

`tests/orders.test.mjs` 不改不删，照常运行（EX-1～EX-3 的确认方式）。

## 3. 数据模型（PostgreSQL，`src/db/schema.sql`）

日期列一律 `date`（苗圃日历日，不含时刻）；时刻列一律 `timestamptz`。金额与单价一律 `numeric`（不限精度，精确保存）。表都建在连接所用模式（缺省 `public`）中。

### 3.1 `orders` 寄养单（DATA-1、DATA-2）

| 列 | 类型 | 约束 | 含义 / 来源 |
| --- | --- | --- | --- |
| `id` | text | 主键 | 寄养单号，手工填写，不校验格式（DIFF-3、现有业务规则 6） |
| `nursery` | text | not null | 苗圃代码 |
| `ordered_on` | date | not null | 下单日期；续寄新单为续寄日（FR-073、R10） |
| `check_in` | date | not null | 进园日；续寄新单为续寄日 |
| `pickup_date` | date | not null，`check (pickup_date >= check_in)` | 约定取回日 |
| `check_out` | date | null | 出园日；只在出园或续寄生效时写入（DATA-2）；续寄原单为续寄日 |
| `renewed_from` | text | null，unique，外键 → `orders(id)` | 续自哪张原单（FR-074）；“续成”由反查 `renewed_from = 本单` 得出，不另存 |
| `transferred_on` | date | null | 转入待处置的日期（FR-053、R11） |
| `transferred_by_login` | text | null | 转入操作人账号 |
| `transferred_by_name` | text | null | 转入操作人姓名（操作时的快照，用于显示“主管 姓名”） |
| `created_at` | timestamptz | not null default now() | 写入时刻（只作审计，不参与业务） |

索引：`(nursery)`。

### 3.2 `order_pots` 盆栽

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `order_id` | text | 外键 → `orders(id)` on delete cascade | |
| `seq` | integer | 主键（`order_id`,`seq`），从 1 起 | 第几盆，显示为“第 n 盆” |
| `diameter_cm` | numeric | not null，`> 0` | 盆径（厘米） |
| `daily_price` | numeric | not null，`> 0` | 日单价（元） |

续寄新单逐行复制原单的盆（FR-073“盆栽同原单”）。

### 3.3 `pickup_notices` 取回通知（FR-040～FR-043、R6～R8）

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `order_id` | text | 外键 → `orders(id)` on delete cascade | |
| `notice_date` | date | 主键（`order_id`,`notice_date`） | 通知日期；主键保证同一单同一天只有一条（R6） |
| `recorded_by_login` | text | not null | 记录人账号 |
| `recorded_by_name` | text | not null | 记录人姓名快照（显示用，R8） |
| `recorded_at` | timestamptz | not null | 记录时刻（取业务时钟 `businessNow`，7.2） |

没有更新、删除通知的代码路径与接口（FR-042、R7）。

### 3.4 `settlements` 结算结果（FR-062、FR-073）

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `order_id` | text | 主键，外键 → `orders(id)` on delete cascade | 一张单最多一条结算 |
| `kind` | text | `check ('checkout','renewal')` | 出园结算 / 续寄时原单结算 |
| `check_out` | date | not null | 结算用的出园日（= `orders.check_out`） |
| `care_days` | integer | not null | 养护日个数（不含保底补足） |
| `minimum_fill_days` | integer | not null | 保底补足天数（0～3） |
| `surcharge_days` | integer | not null | 加价天数（代管加价 + 待处置加价） |
| `pots_sum` | numeric | not null | 逐盆金额相加的精确值（元） |
| `total` | numeric(12,1) | not null | 合计，四舍五入到角 |
| `detail` | jsonb | not null | 确认时由 `settle()` 算出的完整 `Settlement` 对象（5.4），结算页原样返回，保证“与确认时一致”（FR-062） |
| `settled_at` | timestamptz | not null | 确认时刻 |
| `settled_by_login`、`settled_by_name` | text | not null | 确认人（审计用，页面不显示） |

### 3.5 `accounts` 账号（DATA-3、FR-002、FR-003）

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `login` | text | 主键 | 账号名 |
| `name` | text | not null | 姓名（顶栏显示“姓名（账号）”） |
| `role` | text | `check ('front','supervisor')` | 前台 / 主管 |
| `password_hash` | text | not null | scrypt 哈希（2 第 3 步），不存明文 |
| `failed_count` | integer | not null default 0 | 连续输错次数 |
| `locked_until` | timestamptz | null | 锁定到何时 |
| `created_at` | timestamptz | not null default now() | |

### 3.6 `sessions` 登录会话（FR-004、FR-005）

| 列 | 类型 | 约束 | 含义 |
| --- | --- | --- | --- |
| `token_hash` | text | 主键 | 会话令牌（32 字节随机数）的 SHA-256 十六进制；库里不存令牌原值 |
| `login` | text | 外键 → `accounts(login)` on delete cascade | |
| `created_at` | timestamptz | not null | |
| `last_seen_at` | timestamptz | not null | 最近一次带此会话的已登录请求时刻 |

### 3.7 迁移与已有数据

- 现有系统的数据只在调用方进程内存中，没有需要迁移的数据（系统现状“数据模型”）。
- 迁移只建表、建索引，可重复执行；本次不改、不删任何已有结构。

## 4. 规则的实现口径

以下只写实现时要定死的取值；规则本身以规格为准。

### 4.1 状态 `orderStatus(order, today)`（FR-010～FR-013）

记 `k = today − pickupDate`（天）。按顺序判断，先命中者为准：

| 条件 | 状态码 | 中文 | 同时给出 |
| --- | --- | --- | --- |
| `checkOut` 不为空 | `closed` | 已结束 | `checkOut` |
| `transferredOn` 不为空 | `pending_disposal` | 待处置 | `transferredOn`、`transferredByName` |
| `k ≥ 8` | `custody` | 代管 | `custodyDay = k − 7` |
| `0 ≤ k ≤ 7` | `awaiting_pickup` | 待取 | `overdueDays = k` |
| 其余（含进园日晚于今天，A-1） | `boarding` | 在养 | `daysToPickup = −k` |

进度条（FR-013）`timeline` 五项，每项 `{ status, state: 'passed'|'current'|'future'|'skipped', since }`：

- 各状态的转入日期：在养 = `checkIn`；待取 = `pickupDate`；代管 = `pickupDate + 8`；待处置 = `transferredOn`；已结束 = `checkOut`。
- 已结束的单：在养经过 ⇔ `checkIn < pickupDate`；待取经过 ⇔ `checkOut ≥ pickupDate`；代管经过 ⇔ `checkOut ≥ pickupDate + 8`；待处置经过 ⇔ `transferredOn` 不为空；没经过的为 `skipped`（页面写“未经过”）。
- 未结束的单：当前状态之前的状态按同样的条件判 `passed` 或 `skipped`（例：进园日等于约定取回日时在养为 `skipped`），之后的为 `future`。

### 4.2 计费 `settle(order, checkOut)`（FR-064、FR-065）

- 养护日：`checkIn + 1` 到 `checkOut`（含）逐日；`checkOut = checkIn` 时为 0 个。调用方保证 `checkOut ≥ checkIn`。
- 每日类型：`transferredOn` 不为空且日期 ≥ `transferredOn` → `disposal_surcharge`（待处置加价）；否则日期 ≥ `pickupDate + 8` → `custody_surcharge`（代管加价）；否则 `normal`。
- 保底：养护日个数 < 3 时补 `3 − 个数` 天 `minimum_fill`，不带日期，每日明细中写作“保底补足第 n 天”（原型 qt-settlement-JY27QS0004.html）。
- 倍率：`diameterCm ≥ 40` 为 1.5（显示“×1.5（大盆）”），否则 1（显示“×1”）。
- 定点算法：取所有盆日单价的最大小数位数 `S`（至少 2），单价换成 `10^−S` 元的整数 `p`；每天每盆金额以“半个单位”计：`p × (大盆 ? 3 : 2) × (加价日 ? 2 : 1)`；逐盆累加得整数，全程不取整；
  - 逐盆金额、逐盆相加、当天单价按精确值输出（至少两位小数，去掉多余的 0，A-8）；
  - 合计：`round_half_up(逐盆相加, 到 0.1 元)`，输出一位小数字符串，例 `88.725 → "88.7"`、`88.75 → "88.8"`。
- 区间 `ranges`：按日期把相邻同类型的养护日连成区间 `{ from, to, days, type }`；保底补足单列一项 `{ from: null, to: null, days, type: 'minimum_fill' }`。
- 待转为单元测试的算例（全部取自规格）：AC1（88.725→88.7）、AC2（40 厘米 4.00 → 6.00/天，39 厘米 → 4.00/天）、AC3（24.0，及同日进出 0 个养护日补 3 天）、AC7（52.0；40 厘米盆加价日 12.00）、AC8 细化（332.0）、AC13（92.0）、AC14（12.0 与 124.0）。

### 4.3 转待处置条件 `transferConditions(order, notices, today)`（FR-050、FR-051、FR-054、R12）

- 有效通知：`noticeDate ≥ pickupDate`；不计入的通知按日期列出。
- 条件一 `custody_days`：`k ≥ 38` 满足；不满足时给 `earliestOn = pickupDate + 38`。`custodyDay = k − 7`。
- 条件二 `notice_count`：有效通知 ≥ 2 满足。
- 条件三 `notice_span`：有效通知 < 2 时为 `undetermined`（暂无法判断，不计入未满足）；否则 `最晚 − 最早 ≥ 5` 满足，并给出 `first`、`last`、`spanDays`。
- 返回 `{ allMet, items: [{ key, result: 'met'|'unmet'|'undetermined', … }], unmet: [key…] }`；`allMet` 只在三条都为 `met` 时为真。
- 只在单子为“代管”时计算；其他状态返回 `null`。

### 4.4 输入校验（FR-041、FR-060、FR-072、SEC-4）

全部在服务端校验；页面只把服务端返回的消息放到对应字段下方。几个条件同时不合要求时全部返回（顺序同下表）。消息中的 `{…}` 用 `YYYY-MM-DD`。

| 场景 | 字段 | 错误码 | 消息 |
| --- | --- | --- | --- |
| 通知 | `date` | `invalid_date` | `通知日期不是有效的日期。` |
| 通知 | `date` | `after_today` | `通知日期 {date} 晚于今天 {today}，不能记录。` |
| 通知 | `date` | `before_check_in` | `通知日期 {date} 早于进园日 {checkIn}，不能记录。` |
| 通知 | `date` | `duplicate_date` | `{date} 已经记录过一次通知，同一天不能重复记录。` |
| 出园 | `checkOut` | `invalid_date` | `出园日不是有效的日期。` |
| 出园 | `checkOut` | `before_check_in` | `出园日 {checkOut} 早于进园日 {checkIn}，请重新选择。` |
| 出园 | `checkOut` | `after_today` | `出园日 {checkOut} 晚于今天 {today}，请重新选择。` |
| 续寄 | `renewOn` | `invalid_date` / `before_check_in` / `after_today` | `续寄日不是有效的日期。` / `续寄日 {renewOn} 早于原单进园日 {checkIn}，请重新选择。` / `续寄日 {renewOn} 晚于今天 {today}，请重新选择。` |
| 续寄 | `newOrderId` | `required` / `exists` | `请填写新寄养单号。` / `寄养单 {newOrderId} 已存在，请换一个单号。` |
| 续寄 | `newPickupDate` | `invalid_date` / `not_after_renew_on` | `新约定取回日不是有效的日期。` / `新约定取回日必须晚于续寄日 {renewOn}。` |

规格原文给出的消息（FR-041、FR-060、FR-072 的例子）逐字采用；规格未给出原文的消息（“晚于今天”等）为本计划自定，属于 FR-080 的辅助显示。

### 4.5 列表（FR-020～FR-026、R1～R3）

- 每次请求按苗圃、单号条件从库中取出寄养单（含盆数、通知数与最近通知日期、续自单号），在服务内逐张算状态，再按状态筛选、排序、分页。数据量见风险 RISK-4。
- 排序键：状态序（待处置 0、代管 1、待取 2、在养 3、已结束 4）；同状态内未结束的按 `pickupDate` 升序，已结束的按 `checkOut` 降序；再按单号升序（使顺序稳定，本计划自定）。
- 各状态数量 `counts` 按苗圃、单号条件计算，不受状态条件影响（原型：标签上的数在切换状态时不变）。
- 苗圃下拉的选项 = 库中现有寄养单出现过的苗圃代码，升序（A-7）。

## 5. 接口契约

契约的正式位置：`docs/api.md`（实现第 5 步照本节写入，之后以它为准，改接口时同步改它）。下面是完整内容。

### 5.1 共同约定

- 基础路径 `/api/v1`；请求与响应体都是 `application/json; charset=utf-8`。写操作（POST）只接受 `Content-Type: application/json`，否则 415 `unsupported_media_type`；请求体上限 64 KB，超出 413 `payload_too_large`；不是合法 JSON 或不是对象 400 `invalid_body`。
- 日期一律 `YYYY-MM-DD` 字符串；金额、单价、盆径一律十进制字符串（如 `"66.675"`、`"88.7"`、`"40"`），不用 JSON 数字。
- 登录状态：Cookie `boarding_session`（`HttpOnly`、`SameSite=Lax`、`Path=/`；请求经 HTTPS 到达时——`X-Forwarded-Proto: https`——加 `Secure`），值为会话令牌。除 `POST /api/v1/session` 外，`/api/v1` 下所有接口没有有效会话时一律 401 `unauthenticated`，不返回任何寄养单数据、不做任何改动（FR-001、SEC-1、AC-113）。
- 错误体（所有 4xx/5xx）：

```json
{
  "error": {
    "code": "invalid_query",
    "message": "给人看的中文说明",
    "params": [ { "name": "status", "reason": "not_allowed" } ],
    "context": { "checkIn": "2027-06-10", "today": "2027-07-09" },
    "fields": [ { "name": "checkOut", "code": "before_check_in", "message": "出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。" } ]
  }
}
```

  `params` 只在查询参数错误（400 `invalid_query`）时出现，`fields` 只在请求体字段错误（422 `validation_failed`）时出现；`context` 只在出园预览、续寄预览的 400 中出现，只含单子本身的进园日 `checkIn` 与服务的今天 `today`。
  - 查询参数的错误体（`message`、`params`、`context`）一律不回显参数原值（组织说明）；`message` 只写参数中文名与原因。请求体字段错误（422 的 `fields[].message`）不是查询参数，可以带用户填的日期（规格 FR-060、FR-072 的原文例句就带）。
- 查询参数：每个接口只认本节列出的参数名；出现未列出的参数名时 400，`reason: "unknown"`（本服务所有接口一致：拒绝，不忽略；技术负责人已按 DC-0002 接受，见 T-7）；同一参数出现不止一次时 400，`reason: "duplicated"`；空值 400，`reason: "empty"`。列表页（5.5 `/orders`）把地址栏的查询串原样交给列表接口，所以列表页地址上多出的参数（如转发链接时加的跟踪参数）同样显示“列表条件不合要求”的提示，这是已接受的行为。
- 通用错误码：401 `unauthenticated`；403 `forbidden`；404 `not_found`（单号不存在）；409 `order_closed`（单子已结束，FR-063）；500 `internal_error`（消息固定为“系统出错了，请稍后再试。”，不带细节）。

### 5.2 登录与会话

| 方法与路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `POST /api/v1/session` | `{ "login": string, "password": string }`，都必填、非空；不接收跳转地址（请求体中其他字段忽略），登录后去哪里由登录页脚本按 5.5 决定 | 200 `{ "account": Account }`，并设 Cookie | 400 `invalid_body`（缺字段或类型不对，`fields` 列出字段名）；401 `invalid_credentials`，消息固定为 `账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。`——账号不存在、密码错误、处于锁定都返回这一个错误（FR-002、FR-003、SEC-5） |
| `DELETE /api/v1/session` | — | 204，删除会话并清 Cookie（FR-005） | 没有会话时也返回 204 |
| `GET /api/v1/me` | — | 200 `{ "account": Account, "today": "YYYY-MM-DD" }` | 401 |

`Account = { "login": string, "name": string, "role": "front" | "supervisor", "roleLabel": "前台" | "主管" }`

### 5.3 寄养单

#### `GET /api/v1/orders` 列表（FR-020～FR-026）

查询参数（全部可省略）：

| 参数 | 允许的取值 | 缺省 | 不合要求时 `params[].reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed` | `all` | `not_allowed`、`empty`、`duplicated` |
| `nursery` | 现有寄养单中出现过的苗圃代码之一（区分大小写） | 全部苗圃 | `not_found`、`empty`、`duplicated` |
| `id` | 非空文字，按完整单号精确匹配（A-2），前后空白不去掉 | 不按单号查找 | `empty`、`duplicated` |
| `page` | 十进制正整数，1 到总页数（没有结果时只有第 1 页） | `1` | `not_integer`、`out_of_range`、`empty`、`duplicated` |

多个参数同时不合要求时 `params` 全部列出。`message` 写“列表条件不合要求：{参数中文名}{原因}”，参数中文名为 状态 / 苗圃 / 寄养单号 / 页码。

200 响应：

```json
{
  "today": "2027-07-09",
  "counts": { "all": 27, "boarding": 9, "awaiting_pickup": 3, "custody": 5, "pending_disposal": 2, "closed": 8 },
  "nurseries": ["LS", "QS"],
  "page": 1, "pageSize": 20, "total": 27, "totalPages": 2, "from": 1, "to": 20,
  "items": [ OrderRow ]
}
```

`OrderRow = { "id", "nursery", "checkIn", "pickupDate", "checkOut": string|null, "potCount": number, "renewedFrom": string|null, "status": StatusView, "lastNoticeDate": string|null, "noticeCount": number }`

`StatusView = { "code": 状态码, "label": "在养"|"待取"|"代管"|"待处置"|"已结束", "daysToPickup"?: number, "overdueDays"?: number, "custodyDay"?: number, "transferable"?: boolean, "transferredOn"?: string, "transferredByName"?: string, "checkOut"?: string }`——只带当前状态用到的字段（4.1）；`transferable` 只在代管时出现，为 `transferConditions().allMet`，页面据此在进度后加“可转待处置”（FR-012）。

#### `GET /api/v1/orders/{id}` 详情（FR-030～FR-032、FR-043、FR-051、FR-074）

没有查询参数（出现任何参数按 5.1 返回 400 `unknown`）。200 响应：

```json
{
  "today": "2027-07-09",
  "order": {
    "id", "nursery", "orderedOn", "checkIn", "pickupDate", "checkOut": null,
    "pots": [ { "seq": 1, "diameterCm": "42", "dailyPrice": "6.00", "isLarge": true } ],
    "renewedFrom": null, "renewedTo": null,
    "status": StatusView,
    "timeline": [ { "status": "boarding", "state": "passed", "since": "2027-06-10" } ],
    "notices": [ { "date": "2027-06-20", "counted": true, "recordedByName": "刘芳" } ],
    "transfer": null | { "allMet": false, "items": [ TransferItem ] },
    "transferInfo": null | { "on": "2027-07-09", "byName": "李建国" },
    "settlementSummary": null | { "careDays": 21, "minimumFillDays": 0, "surchargeDays": 2, "total": "92.0" }
  },
  "permissions": { "canCheckout": true, "canRenew": true, "canNote": true, "canTransfer": false, "transferDeniedReason": "role" | "status" | null }
}
```

- `notices` 按日期升序（A-3），`counted = date ≥ pickupDate`。
- `transfer` 只在代管时有值；`TransferItem = { "key": "custody_days"|"notice_count"|"notice_span", "result": "met"|"unmet"|"undetermined", "custodyDay"?, "earliestOn"?, "validCount"?, "ignoredDates"?: [日期], "first"?, "last"?, "spanDays"? }`。
- `permissions.canTransfer` 只在“代管且当前账号是主管”时为真；前台看代管单时为假且 `transferDeniedReason = "role"`（页面显示 FR-055 的说明）。
- 页面上的进度说明、条件说明文字由页面按这些字段生成（4.1、FR-012、FR-051 的文案）。

#### `POST /api/v1/orders/{id}/notices` 记录取回通知（FR-040～FR-043）

请求 `{ "date": "YYYY-MM-DD" }`。201 `{ "notice": { "date", "counted", "recordedByName" } }`。失败：422 `validation_failed`（4.4 的通知各项）；409 `order_closed`。记录人取当前会话的账号，请求体中多余的字段（如记录人）一律忽略不用。

不提供修改、删除通知的接口：对 `…/notices` 或 `…/notices/{date}` 的 PUT、PATCH、DELETE 返回 405 `method_not_allowed`（AC-106）。

#### `GET /api/v1/orders/{id}/checkout-preview?checkOut=YYYY-MM-DD` 出园预览（FR-060、FR-061）

`checkOut` 可省略，缺省为今天。不合要求时 400 `invalid_query`：

- `params: [{ "name": "checkOut", "reason": "invalid_date"|"before_check_in"|"after_today"|"empty"|"duplicated"|"unknown" }]`（`unknown` 指出现了 `checkOut` 以外的参数名，`name` 为该参数名）；
- `context: { "checkIn": 单子的进园日, "today": 今天 }`；
- `message` 不带参数原值，固定为：`invalid_date` → `出园日不是有效的日期。`；`before_check_in` → `出园日早于进园日 {checkIn}，请重新选择。`；`after_today` → `出园日晚于今天 {today}，请重新选择。`；`empty`/`duplicated`/`unknown` → `出园预览条件不合要求：{参数名}{为空|重复|不认识}。`
- 页面（`messages.mjs`）不直接显示 `message`，而是用自己出园日框里的值与 `context` 拼出 4.4 的提示，例如 `出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。`（规格 FR-060、AC-103 的原文），显示在出园日下方；页面上看到的文字与第 1 版相同。

单子已结束 409 `order_closed`。200 `{ "settlement": Settlement }`（`kind: "preview"`）。只读，不写库。

#### `POST /api/v1/orders/{id}/checkout` 确认出园（FR-062、FR-063）

请求 `{ "checkOut": "YYYY-MM-DD" }`。事务内锁住原单后重新校验、重新计算、写 `orders.check_out` 与 `settlements`。201 `{ "settlement": Settlement }`（`kind: "checkout"`）。失败：422（4.4 出园各项）；409 `order_closed`（含同一单重复确认，已有结算不变）。

#### `GET /api/v1/orders/{id}/settlement` 结算明细（FR-062、FR-065）

200 `{ "settlement": Settlement }`，原样返回确认时保存的 `detail`。单子没有结算时 404 `not_found`。

#### `GET /api/v1/orders/{id}/renewal-preview?renewOn=YYYY-MM-DD` 续寄预览（FR-071）

`renewOn` 可省略，缺省为今天；参数错误的写法同出园预览：参数名 `renewOn`，`context` 同上（`checkIn` 为原单进园日），`message` 不带原值，固定为 `续寄日不是有效的日期。` / `续寄日早于原单进园日 {checkIn}，请重新选择。` / `续寄日晚于今天 {today}，请重新选择。` / `续寄预览条件不合要求：{参数名}{为空|重复|不认识}。`；页面用续寄日框里的值与 `context` 拼出 4.4 续寄日各项的提示（规格 FR-072）。200 `{ "settlement": Settlement, "newOrderDefaults": { "nursery", "orderedOn": renewOn, "checkIn": renewOn, "pots": [...] } }`。

#### `POST /api/v1/orders/{id}/renewal` 确认续寄（FR-072～FR-075）

请求 `{ "renewOn": "YYYY-MM-DD", "newOrderId": string, "newPickupDate": "YYYY-MM-DD" }`。一个事务内：锁住原单 → 校验全部字段（4.4 续寄各项，全部列出）→ 原单按 `renewOn` 结算（`kind: "renewal"`）并写出园日 → 插入新单（下单日期、进园日 = `renewOn`，苗圃、盆同原单，`renewed_from` = 原单）。任一步失败整体回滚，原单和新单都不变。201 `{ "settlement": Settlement, "newOrder": { "id" } }`。失败：422（字段错误；新单号已存在为 `newOrderId`/`exists`，并发插入撞主键时同样转成这一错误）；409 `order_closed`。

#### `POST /api/v1/orders/{id}/transfer` 转待处置（FR-050～FR-056）

请求体 `{}`（内容忽略）。判断顺序：未登录 401 → 单号不存在 404 → 当前账号不是主管 403 `forbidden`（消息“只有主管可以转待处置。”，单子不变）→ 单子不是代管 409 `not_in_custody`（消息“只有代管的单子可以转待处置。”）→ 事务内锁住原单按当天重新计算条件 → 不满足 409 `transfer_conditions_unmet`，错误体另带 `"transfer": { "allMet": false, "items": [TransferItem] }`，单子保持代管 → 满足时写 `transferred_on = 今天`、操作人，200 `{ "order": { "id", "status": StatusView, "transferInfo" } }`。

### 5.4 `Settlement` 结算对象

```json
{
  "orderId": "JY27QS0001", "kind": "preview" | "checkout" | "renewal",
  "checkIn": "2027-03-03", "pickupDate": "2027-03-10", "checkOut": "2027-03-10",
  "careDays": 7, "minimumFillDays": 0, "surchargeDays": 0,
  "pots": [ {
    "seq": 1, "diameterCm": "40", "dailyPrice": "6.35", "multiplier": "1.5", "isLarge": true,
    "normal": { "days": 7, "unitPrice": "9.525" },
    "custodySurcharge": { "days": 0, "unitPrice": "19.05" },
    "disposalSurcharge": { "days": 0, "unitPrice": "19.05" },
    "minimumFill": { "days": 0, "unitPrice": "9.525" },
    "amount": "66.675"
  } ],
  "potsSum": "88.725", "total": "88.7",
  "ranges": [ { "from": "2027-03-04", "to": "2027-03-10", "days": 7, "type": "normal" } ],
  "daily": [ { "date": "2027-03-04", "fillIndex": null, "type": "normal", "amounts": ["9.525", "3.15"] } ]
}
```

- `type` 取 `normal`（普通）、`custody_surcharge`（代管加价 ×2）、`disposal_surcharge`（待处置加价 ×2）、`minimum_fill`（保底补足）；保底补足的 `daily` 行 `date` 为 null、`fillIndex` 为 1、2…。
- 页面的“加价养护日”一栏显示代管加价与待处置加价天数之和与当天单价（两者单价相同），区间表与每日明细中两类分开标（AC8 细化）。

### 5.5 页面路由（全部 GET，返回 HTML 骨架）

| 路径 | 页面 | 未登录时 |
| --- | --- | --- |
| `/login` | 登录（LF-001）；`?reason=required` 时显示“请先登录。登录后才能查看寄养单。”；`?next=` 由 `safeNext` 判断：只接受第 1 个字符是 `/`、第 2 个字符既不是 `/` 也不是 `\`（或只有一个 `/`）、且全文不含控制字符（U+0000–U+001F、U+007F）的值，接受时原样返回；其余一律（含缺省、为空、`//evil.example`、`/\evil.example`、`https://…`、`javascript:…`）返回 `/orders`。用到 `safeNext` 的只有两处：登录页脚本（登录成功后跳到 `safeNext(next)`）与本路由（已登录时，见右栏）；登录接口 `POST /api/v1/session` 不接收、不判断跳转地址 | 未登录：正常显示登录页。已登录：302 到 `safeNext(next)` 的结果——`next` 是合格的站内地址时去该地址（如 `/login?next=/orders/JY27LS0007` 去 `/orders/JY27LS0007`），缺省或不合格时去 `/orders` |
| `/` | 302 到 `/orders` | 302 到 `/login?reason=required` |
| `/orders` | 列表（LF-003）；URL 查询参数原样转给列表接口，接口 400 时页面显示提示、不显示列表 | 302 到 `/login?reason=required&next=…` |
| `/orders/{id}` | 详情（LF-005～LF-009） | 同上 |
| `/orders/{id}/checkout` | 登记出园（LF-010） | 同上 |
| `/orders/{id}/settlement` | 结算（LF-011） | 同上 |
| `/orders/{id}/renew` | 续寄（LF-012） | 同上 |
| `/orders/{id}/transfer` | 转待处置确认（LF-013）；前台账号打开时显示 FR-055 的说明、没有确认按钮 | 同上 |
| `/assets/*` | CSS、JS（不含数据，不要求登录） | — |
| `/healthz` | 200 `{"status":"ok"}`（能执行 `SELECT 1`）；否则 503 `{"status":"unavailable"}`；不要求登录 | — |

所有响应带 `Cache-Control: no-store`（`/assets/*` 除外）与 `X-Content-Type-Options: nosniff`；页面带 `Content-Security-Policy: default-src 'self'`。

## 6. 登录、锁定与会话（FR-001～FR-005、SEC-1～SEC-5、AC16、AC-101、AC-102）

- 时钟：本节所有“now”都是登录时钟 `authNow`（7.2）；“今天”与业务记录时刻用的业务时钟 `businessNow` 不影响登录、锁定和会话。
- 登录：先查账号。账号不存在时仍做一次同样代价的 scrypt 计算（对固定的假哈希），再返回 401，使“账号不存在”和“密码错误”在响应和耗时上都不可区分。
- 锁定：`locked_until > now` 时直接返回 401（同一消息），不校验密码、不计数、不延长锁定。否则校验密码：
  - 错：`failed_count + 1`；达到 5 时设 `locked_until = now + 15 分钟`、`failed_count = 0`；
  - 对：`failed_count = 0`，建会话。（A-6：一次成功登录后重新计数）
  - 边界：锁定期为 `[第 5 次输错的时刻, 该时刻 + 15 分钟)`；整 15 分钟时可以登录。
- 会话：令牌 32 字节随机数（base64url），库中只存 SHA-256；每个已登录请求先判 `now − last_seen_at ≥ 12 小时` 则删除会话并按未登录处理（页面 302、接口 401），否则把 `last_seen_at` 更新为 `now`。边界：整 12 小时即失效。不设绝对时长上限（规格只要求无操作 12 小时退出）。
- 页面中“已登录”的判断与接口相同，由服务端在每个页面路由上做；页面骨架本身不含数据，所以即使缓存也不泄露数据。
- 权限：转待处置在接口层按会话账号的 `role` 判断（SEC-2）；其余写操作前台、主管都可以（意图假设 4）。
- 跨站请求：Cookie 为 `SameSite=Lax`，写操作只接受 `application/json`（跨站表单无法发出），两者合起来防止跨站伪造请求；不另做令牌。
- 日志：登录成功 / 失败只记事件名与结果，不记账号名原文、密码、Cookie（AC-115、SEC-3）。

## 7. 可测性约定

### 7.1 公开观察点

| 观察什么 | 从哪里读 | 取值 |
| --- | --- | --- |
| 寄养单状态 | 接口 `GET /api/v1/orders/{id}` 的 `order.status.code`、列表 `items[].status.code`；页面详情页头与列表“状态”列的状态徽标文字 | `boarding` 在养、`awaiting_pickup` 待取、`custody` 代管、`pending_disposal` 待处置、`closed` 已结束 |
| 转待处置条件 | 详情接口 `order.transfer.items[].result`；页面“转待处置”卡片每行行首 | `met` ✓、`unmet` ✗、`undetermined` – |
| 结算 | `GET /api/v1/orders/{id}/settlement`；页面结算页 | 见 5.4 |
| 续寄关系 | 详情接口 `order.renewedFrom` / `order.renewedTo` | 单号或 null |
| 登录状态 | `GET /api/v1/me`（200 / 401）；未登录打开页面时跳到 `/login?reason=required` | — |

### 7.2 只在测试环境开放的造数入口

开关：依赖声明中的应用机密 `TEST_HOOK_TOKEN`（`testOnly: true`，只有 dev、test 两个环境有值；模拟运行环境与正式环境不带）。服务没有拿到该值时，下面的入口一律 404、测试时钟头一律忽略；拿到了但请求头 `X-Test-Token` 缺失或不一致时也一律 404（不暴露入口存在）。比较用 `timingSafeEqual`。这些入口不经登录。

| 方法与路径 | 请求 | 响应 | 限制（守住数据保护） |
| --- | --- | --- | --- |
| `POST /api/test/accounts` | `{ "login", "name", "role": "front"\|"supervisor", "password" }` | 201 `{ "account": Account }`；账号已存在时更新姓名、角色、密码，返回 200 | `login` 必须以 `test-` 开头，否则 422；不改 `failed_count`、`locked_until`（不能用它解锁） |
| `DELETE /api/test/accounts/{login}` | — | 204（不存在也 204） | 只删 `test-e2e-` 开头的账号，其他 422 |
| `POST /api/test/orders` | 与现有登记相同的寄养单字段：`{ "id", "nursery", "orderedOn", "checkIn", "pickupDate", "pots": [ { "diameterCm", "dailyPrice" } ] }`（数字或十进制字符串） | 201 `{ "order": { "id" } }`；不合要求 422，`message` 为现有登记的原消息（如“约定取回日不能早于进园日”“寄养单 {id} 已存在”） | 走与运维登记相同的 `repo.createOrder`（D-7）；`nursery` 必须匹配 `^T[0-9A-Z]{3,15}$`（测试专用苗圃，与真实的两位代码区分开），否则 422；只能建新单，不能直接写出园日、通知、转待处置或结算——这些状态都要经公开接口加业务时钟 `X-Test-Now` 得到 |
| `DELETE /api/test/nurseries/{code}` | — | 200 `{ "deletedOrders": n }` | `code` 必须匹配上面的测试苗圃格式；删除该苗圃的全部寄养单（连带盆、通知、结算） |

测试时钟（D-8）：分成两只，互不影响，各自只在请求同时带正确的 `X-Test-Token` 时生效（令牌不对或服务没有令牌时，两个头都被忽略，按真实时钟）：

| 请求头 | 影响什么 | 不影响什么 | 用在哪些验收标准 |
| --- | --- | --- | --- |
| `X-Test-Now`（业务时钟 `businessNow`） | “今天”（状态、日期校验、出园与续寄的缺省日期、转待处置的转入日期与条件）；通知的 `recorded_at`、结算的 `settled_at` | 登录、锁定、会话空闲判断、`last_seen_at` | AC4、AC6–AC8、AC10、AC11、AC13、AC14、AC-103～AC-108 |
| `X-Test-Auth-Now`（登录时钟 `authNow`） | 锁定判断与 `locked_until`；会话空闲判断、会话的 `created_at` 与 `last_seen_at` | “今天”及一切业务数据 | AC-101、AC-102 |

- 取值：带时区的 ISO 8601 时刻（如 `2027-07-09T10:00:00+08:00`）；`X-Test-Now` 另可只写日期 `YYYY-MM-DD`（表示该日在 `NURSERY_TIME_ZONE` 中的 12:00）。不合格式时 400 `invalid_test_clock`（错误体写出是哪个头，不回显取值）。
- 不跨请求保存：不带该头的请求用真实时钟。
- 结果：在同一个登录会话里任意切换 `X-Test-Now`（从一天切到后一天，或从真实日期切到 2027 年的算例日期）**不会**被当作无操作而退出登录，切换后不需要重新登录。只有 AC-101、AC-102 的用例使用 `X-Test-Auth-Now`。
- 使用 `X-Test-Auth-Now` 的注意事项：把它设到将来某时刻后用真实时钟发请求，会话的空闲判断按 `last_seen_at` 算出负数，视为未空闲；因此锁定、空闲用例一律用单独建的一次性账号（7.4、7.5），用完删除账号（会话随账号级联删除），不用两个核验账号做这类测试。
- Playwright 用 `browserContext.setExtraHTTPHeaders({ 'X-Test-Token': …, 'X-Test-Now': … })`，页面导航和页面内 `fetch` 都会带上；改日期时只需再调一次 `setExtraHTTPHeaders`。

### 7.3 关键控件的无障碍角色与可见名称

| 页面 | 控件 | 角色 | 可见名称 |
| --- | --- | --- | --- |
| 登录 | 账号、密码输入框 | textbox / （密码框用 `getByLabel`） | `账号`、`密码` |
| 登录 | 登录按钮 | button | `登录` |
| 登录 | 错误、要求登录的提示 | alert | 文案见 FR-001、5.2 |
| 顶栏 | 角色标签、账号 | 文本 | `前台` / `主管`；`姓名（账号）` |
| 顶栏 | 退出 | button | `退出` |
| 列表 | 状态筛选 | tablist（名称 `状态筛选`），每项 tab | `全部 27`、`在养 9`…（状态名 + 空格 + 数量；用例按 `^代管` 匹配） |
| 列表 | 苗圃筛选 | combobox | `苗圃`，选项 `全部苗圃`、各代码 |
| 列表 | 单号输入框、查找 | textbox / button | `寄养单号` / `查找` |
| 列表 | 表格 | table（名称 `寄养单列表`），列头 `寄养单号`、`苗圃`、`进园日`、`约定取回日`、`出园日`、`盆数`、`状态`、`进度`、`最近通知`、`操作` | 每行单号为 link（名称即单号），另有 link `查看` |
| 列表 | 分页 | navigation（名称 `分页`），页码为 link `第 n 页`；说明文字 `共 N 条，第 a–b 条，每页 20 条` | |
| 列表 | 条件错误 / 无结果 | alert / status | 文案见 5.3、FR-023 |
| 详情 | 单号 | heading level 1 | 单号 |
| 详情 | 登记出园、办理续寄 | link（已结束时为 `aria-disabled="true"` 的 button） | `登记出园`、`办理续寄` |
| 详情 | 查看结算明细 | link | `查看结算明细` |
| 详情 | 续寄关系 | link | `续自 {单号}` / `续成 {单号}` |
| 详情 | 状态进度条 | list（名称 `状态进度`），每项文字“状态名 日期或未经过” | |
| 详情 | 转待处置卡片 | region（名称 `转待处置`），条件为 listitem；按钮 | button `转为待处置`（前台为 disabled） |
| 详情 | 取回通知卡片 | region（名称以 `取回通知` 开头，如 `取回通知（2 次）`），table；日期框 | textbox/日期框 `通知日期`，button `记录` |
| 出园 | 出园日、重新计算、确认、取消 | 日期框 / button / button / link | `出园日`、`重新计算`、`确认出园并结算`、`取消` |
| 出园 / 结算 / 续寄 | 逐盆明细、区间表、每日明细 | table | `逐盆明细`、`养护日与加价日`、`每日明细`；展开按钮 button `展开每日明细（n 行）`（`aria-expanded`） |
| 出园 / 结算 | 合计 | 文本 | `预计合计 x 元`（预览）/ `合计 x 元`（结算页） |
| 续寄 | 表单 | 日期框 / textbox / 日期框 / button / link | `续寄日`、`新寄养单号`、`新约定取回日`、`确认续寄`、`取消` |
| 转待处置确认 | 标题、按钮 | heading / button / link | `把 {单号} 转为待处置？`、`确认转为待处置`、`取消` |
| 各页 | 成功提示条 | status | 如 `已转为待处置（2027-07-09，主管 姓名）` |

字段错误提示用 `aria-describedby` 关联到对应输入框，并带 `role="alert"`。

### 7.4 测试账号（核验与冒烟用）

部署声明 `testEnvironmentSetupCommands` 执行 `node scripts/test-env-setup.mjs`：读 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`、`AIDH_SECRET_VERIFY_FRONT_PASSWORD`、`AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD`，经 `POST /api/test/accounts` 建（或更新）下面两个账号；可重复执行、只建不清、不输出密码。

| 身份 | 固定登录名 | 姓名 | 密码所在的 `testIdentities` 机密 |
| --- | --- | --- | --- |
| 前台 | `test-verify-qiantai` | `核验前台` | `VERIFY_FRONT_PASSWORD` |
| 主管 | `test-verify-zhuguan` | `核验主管` | `VERIFY_SUPERVISOR_PASSWORD` |

核验怎样拿到造数与测试时钟要用的令牌、怎样造数：

- 令牌：`TEST_HOOK_TOKEN` 是依赖声明中标 `testOnly` 的应用机密，平台把它的 `test` 值以 `AIDH_SECRET_TEST_HOOK_TOKEN` 注入核验、测试环境的准备命令、端到端用例与冒烟（与准备命令同一来源，见 `runtime/candidate.md`）；所以它不写进 `testIdentities`。核验在每个造数请求与需要指定日期的请求上带请求头 `X-Test-Token: <该值>`；令牌不写进核验证据。
- 寄养单：公开接口没有登记新单的入口（规格 FR-081），核验用 `POST /api/test/orders` 在自取的测试苗圃（`TV` + 随机 4 位大写字母数字）中建单，结束时用 `DELETE /api/test/nurseries/{code}` 清理。在养、待取、代管、待处置、已结束这些状态都经公开接口加业务时钟得到（出园、续寄、转待处置走公开接口，待处置要先由主管账号经转待处置接口转入）。
- 指定“今天”：请求头 `X-Test-Now: YYYY-MM-DD`（业务时钟，7.2）。用两个核验账号登录后可以在同一会话里任意切换日期，不需要重新登录；切换日期后被退出登录才是缺陷。
- 锁定（AC-101）、无操作退出（AC-102）：不用两个核验账号，用 `POST /api/test/accounts` 另建 `test-verify-lock-<随机>`、`test-verify-idle-<随机>` 前台账号（密码自拟，不写进证据），配合登录时钟 `X-Test-Auth-Now`（7.2）验证；这两个账号不以 `test-e2e-` 开头，造数入口删不掉，留在测试库中无害（锁定或会话的状态只影响它们自己）。
- 苗圃筛选（AC-111）：造数入口只接受测试苗圃代码（T-10），核验不能造出苗圃 `LS` 的单子。AC-111 按“任一苗圃代码”核验：在两个自取的测试苗圃中各造几张单，用其中一个代替 `LS`，检查只列出且列全该苗圃的单子、与“代管”筛选组合时只列出该苗圃的代管单。苗圃代码在筛选逻辑中只作为普通文字比较，没有对 `LS` 的特殊处理，所以换代码不影响结论。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（开发者命令 `functionalTests`），平台在测试环境部署健康、准备命令执行后对着测试环境执行。
- 读取：`AIDH_SERVICE_WEB_URL`（被测地址）、`AIDH_SECRET_TEST_HOOK_TOKEN`；浏览器用镜像预装的 Chromium（`PLAYWRIGHT_BROWSERS_PATH` 已由镜像设置，`@playwright/test` 固定为 1.65.1 与之匹配）。
- 数据：每个用例文件在 `beforeAll` 中生成自己的测试苗圃代码（`T` + 5 位随机大写字母数字）、自己的账号（`test-e2e-<随机>-qiantai` / `-zhuguan` / `-lock`，随机密码只在内存中）；用例只在自己的苗圃里造单、查列表（列表一律带 `nursery` 条件，不受同时运行的其他用例与冒烟影响）；`afterAll` 删除自己的苗圃和账号。用例之间不依赖、可重复执行。
- `e2e/support.mjs` 的时钟辅助函数：`setToday(context, 'YYYY-MM-DD')` 只改 `X-Test-Now`，不重新登录（7.2 保证会话不受影响）；`setAuthNow(context, iso)` 只在 `auth.spec.mjs` 的锁定、空闲用例中用，且只对该文件的 `-lock`、`-idle` 一次性账号用。AC4（同一会话依次 5/31、6/1、6/8、6/9）、AC10/AC11（6/1、6/6 记通知，7/8、7/9 转待处置）、AC13/AC14（6/10 续寄、6/11 查看、7/9 出园）都在同一登录会话内连续切换日期，并在每次切换后断言页面仍是已登录状态（顶栏显示账号），以防会话被误判空闲。
- 锁定用例（AC-101）：所有登录请求都带 `X-Test-Auth-Now`，取用例开始时的真实时刻 T0：T0 时连续 5 次错密码；T0+1 分钟用正确密码仍失败；T0+14 分 59 秒仍失败；T0+15 分钟整（以第 5 次输错的 T0 为起点）用正确密码成功。空闲用例（AC-102）：T0 登录；T0+11 小时 59 分打开列表仍可见；以这次操作为起点再过 12 小时打开任一页面跳到登录页、看不到寄养单数据。
- 本地自测：编码会话在 Pod 内 `localhost` 启动服务（dev 库、dev 令牌），设 `AIDH_SERVICE_WEB_URL=http://localhost:8080` 后执行同一命令。

## 8. 怎么证明做对

### 8.1 开发者命令（写在本目录 `runtime/deployment.json`）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装 `pg`、`@playwright/test` | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法检查、JSON 声明合法、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 全部服务模块能导入、页面引用的静态文件都存在（项目无编译步骤；镜像构建由平台做） | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试（含现有 `tests/orders.test.mjs`），不连库 | 约 5 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`（`AIDH_DEP_DB_*`），每个文件独立临时模式；进程内启动服务走真实 HTTP | 约 40 秒 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境 | 约 4 分钟 |

`package.json` 的 `scripts`：`test` 保持 `node --test tests/`（现有命令不变）；另加 `start`（`node src/server/main.mjs`）、`check`、`build`、`test:integration`、`test:e2e`。

### 8.2 用例与验收标准对应

| 验收标准 | 单元（`tests/`） | 集成（`tests-integration/`） | 端到端（`e2e/`） |
| --- | --- | --- | --- |
| AC1、AC2、AC3（含细化） | `billing.test.mjs`：三个算例逐项比对 `amount`、`potsSum`、`total`、`minimumFillDays`、`ranges`；88.8 反例 | `api.test.mjs`：出园后 `GET …/settlement` 与预览一致 | `checkout.spec.mjs`：AC1 页面显示 66.675、22.05、逐盆金额相加 88.725、合计 88.7 元、`×1.5（大盆）`；AC3 保底补足 2 天、同日进出 0 个养护日补 3 天 |
| AC4（含细化） | `status.test.mjs`：5/31、6/1、6/8、6/9 的状态码与字段；进度条日期 | `api.test.mjs`：同一会话依次用业务时钟 5/31、6/1、6/8、6/9 请求详情，状态依次为在养、待取、待取、代管，且每次都是 200（不被退出登录） | `status.spec.mjs`：同一登录会话内用业务时钟依次切到 5/31、6/1、6/8、6/9 打开列表与详情，看徽标与进度说明，并确认仍是已登录状态 |
| AC5、AC-109、AC-110、AC-111 | `listing.test.mjs`：排序键、分页边界 | `api.test.mjs`：五种状态混合时 `status=custody`/`pending_disposal` 只列且列全；counts；27 条分两页 | `list.spec.mjs`：标签筛选、排序顺序 E…F、分页说明文字、苗圃 + 状态组合、单号查找与查无结果 |
| AC6、AC-104 | `status.test.mjs` | `api.test.mjs`：四种状态各出园；重复确认 409 且结算不变；待处置不回退 | `checkout.spec.mjs`：预览取消不变、确认后已结束、按钮不可用 |
| AC7、AC8（含细化） | `billing.test.mjs`：52.0、12.00/天、332.0，区间类型 | `api.test.mjs`：转待处置后出园的明细类型 | `checkout.spec.mjs`：AC7 区间表两行文字；AC8 三段 |
| AC9、AC-105、AC-106 | `rules.test.mjs`：通知日期各边界 | `api.test.mjs`：重复日期 422、PUT/DELETE 405、已结束 409 | `notices.spec.mjs`：两条通知与记录人、四种错误提示、列表不变 |
| AC10、AC11、AC12、AC-107 | `transfer.test.mjs`：(a)–(d) 与多条同时不满足；R12 | `api.test.mjs`：前台 403 状态不变；待取 409；条件不满足 409 带全部未满足项 | `transfer.spec.mjs`：主管 7/9 成功、7/8 被卡、前台按钮不可用并直接 `POST` 得 403、确认页取消 |
| AC13、AC14、AC15、AC-108 | `billing.test.mjs`：92.0、12.0、124.0 | `api.test.mjs`：续寄事务（任一字段错误两件都不生效）；已结束 409；并发同号；**AC15 逐个状态**：在养、待取、代管、待处置四张单各办理一次续寄（待处置一例先用主管账号经 `POST …/transfer` 转入，再续寄），每例断言原单为已结束、有 `kind: "renewal"` 的结算、新单为在养且 `renewedFrom` 指向原单 | `renew.spec.mjs`：AC13/AC14 全流程（同一会话内切换日期）、续自/续成链接、新单 6/11 为在养、各错误提示；待处置单的详情页有可用的“办理续寄”链接 |
| AC16、AC-101、AC-102、AC-113、AC-115 | `login.test.mjs`、`sessions.test.mjs`：第 5 次锁、15 分钟整解锁、12 小时整失效；`clock.test.mjs`：`X-Test-Now` 不改 `authNow`、`X-Test-Auth-Now` 不改“今天”、令牌不对时两头都忽略；`redirect.test.mjs`：`safeNext` 接受 `/orders`、`/orders/JY27LS0007?status=custody`、`/`，拒绝缺省、空、`//evil.example`、`/\evil.example`、`/\/evil.example`、`https://evil.example`、`javascript:alert(1)`、`orders`、含换行或制表符的值（都返回 `/orders`） | `auth.test.mjs`：未登录访问全部接口 401 且数据不变；不存在账号与错误密码响应相同；同一会话切换业务时钟跨 400 天仍是 200；已登录访问 `/login?next=/\evil.example` 与不带 `next` 的 `/login` 都 302 到 `/orders`，访问 `/login?next=/orders/<本例单号>` 302 到 `/orders/<本例单号>`；`logs.test.mjs`：捕获日志输出，登录成功 / 失败 / 锁定后不含密码原文 | `auth.spec.mjs`：未登录打开各页跳登录页、错密码、锁定与 15 分钟后登录、12 小时后要求重新登录 |
| AC-103 | `rules.test.mjs`；`messages.test.mjs`：页面按参数名、原因、`context` 与输入值拼出的文字等于 4.4 的消息 | `api.test.mjs`：出园预览 `checkOut=2027-06-09` 得 400，`params` 为 `checkOut`/`before_check_in`、`context.checkIn` 为 `2027-06-10`，整个错误体的文字中不含 `2027-06-09`；确认出园 422 的字段消息为规格原文 | `checkout.spec.mjs`：出园日下方显示“出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。” |
| AC-112 | `listing.test.mjs`：每个参数的每种 reason | `api.test.mjs`：列表、详情、出园预览、续寄预览四个带查询参数的接口都检查：400 且错误体有参数名、不含原值；未列出的参数名得 `unknown` | `list.spec.mjs`：页面提示 |
| AC-114 | — | — | `list.spec.mjs`、`checkout.spec.mjs`：页面中没有“客户”“电话”字样 |
| EX-1～EX-4 | 现有 `orders.test.mjs` 照常通过 | `repo.test.mjs`：`createOrder` 同样的规则与消息（另加 T-8 的非真实日期一例）；`orders-script.test.mjs`：以子进程执行 `node scripts/orders.mjs create` 登记一张进园日在今天之前、约定取回日在今天之后的单，之后经列表接口看到它为在养、出园日为空；错误输入时输出现有消息、退出码非 0 | —（核验经造数入口登记，走同一个 `repo.createOrder`） |

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明）

- AC-115 中“代码中没有写死的账号密码”“日志中没有密码”：核验看不到代码与服务日志，由 `scripts/check.mjs` 与 `tests-integration/logs.test.mjs` 证明，核验记为 `test-gap`，在验收（G4）时交产品负责人确认。
- AC-102 的“12 小时”与 AC-101 的“15 分钟”在公开入口上只能借登录时钟 `X-Test-Auth-Now` 验证（不真的等），时钟换算本身由单元测试证明；这一点在核验中如实写明。
- EX-1 中“用现有登记做法登记新单”：正式环境的登记做法是运维脚本 `scripts/orders.mjs`（RISK-1，DC-0003），只能在服务容器内执行，核验够不到；核验经造数入口登记（同一个 `repo.createOrder`）验证“列表显示在养、出园日为‘—’”，脚本本身由集成测试 `orders-script.test.mjs` 证明，核验记为 `test-gap`。
- AC-111 中的“苗圃 LS”：核验用自取的测试苗圃代替（7.4），不是缺口，但在核验证据中写明代替关系。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`（本步骤已写出）

| 项 | 内容 |
| --- | --- |
| 依赖 `db` | PostgreSQL；推荐 `container`（镜像 `postgres:16`，端口 `pg` 5432，持久存储 2 Gi，数据目录设在挂载路径下的子目录 `pgdata`，以 UID/GID 999 运行，口令由平台生成 `DB_PASSWORD`）；`realInstance` dev、test 都为真；接入字段 `ADDRESS`（目标，主机名:端口）、`DATABASE`、`USER`、`PASSWORD`（机密）；探测脚本 `scripts/probes/db.sh`（握手、登录、执行 `SELECT 1`；支持 SCRAM-SHA-256、MD5、明文三种认证；不走 TLS）；没有具名约束（客户没有提出硬性要求） |
| 应用配置 `NURSERY_TIME_ZONE` | `secret: false`，dev、test 必填，`requiredInProduction: true`；建议值 `Asia/Shanghai`（由人在准备依赖时提供，见 RISK-6） |
| 应用机密 `TEST_HOOK_TOKEN` | `secret: true`、`testOnly: true`，dev、test 必填；开放 7.2 的造数入口与两只测试时钟（`X-Test-Now`、`X-Test-Auth-Now`） |

应用读取：`AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD`、`AIDH_CONFIG_NURSERY_TIME_ZONE`、`AIDH_SECRET_TEST_HOOK_TOKEN`（可无）、`PORT`（可无，缺省 8080）。`AIDH_DEP_DB_AUTH_MODE` 只会是 `credential`，应用只实现口令登录。`NURSERY_TIME_ZONE` 不是合法 IANA 时区时服务启动失败并写 `fatal` 日志。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

- 一个服务 `web`：构建上下文 `.`、构建文件 `Dockerfile`、端口 8080、健康检查 `/healthz`、对外。
- `Dockerfile`（实现第 5 步写）：`FROM node:22-bookworm-slim`；`WORKDIR /app`；先复制 `package.json`、`package-lock.json` 执行 `npm ci --omit=dev`；再复制 `src/`、`scripts/`；`ENV NODE_ENV=production PORT=8080`；`USER node`；`EXPOSE 8080`；`CMD ["node", "src/server/main.mjs"]`。`.dockerignore` 排除 `.git`、`.ai-delivery`、`node_modules`、`tests*`、`e2e`、`test-results`。
- `testEnvironmentSetupCommands`：`node scripts/test-env-setup.mjs`（7.4）。
- `testIdentities`：`VERIFY_FRONT_PASSWORD`、`VERIFY_SUPERVISOR_PASSWORD`（7.4）。
- 不声明 `fullEndToEndCommands`：本项目目前的端到端用例全部属于本交付，已在 `functionalTests` 中执行；同时声明两处会让同一套用例对同一测试环境并发跑两遍。以后的交付有项目级全量用例时再加。
- `operations.errorLogRules`：规则 `app-error-log`，`structured`，字段 `level` 取 `error` 或 `fatal`，消息字段 `event`，严重度 high。

### 9.3 日志写法（与 errorLogRules 一致）

服务只往标准输出写 JSON 行：`{"time":"ISO 时刻","level":"info|warn|error|fatal","event":"事件名", …}`。

- `info`：`server.started`（端口）、`http.request`（方法、路由模板如 `/api/v1/orders/:id`、状态码、耗时毫秒；不写具体单号、查询串、请求体）、`db.migrated`。
- `error`：`http.unhandled_error`（路由模板、错误类名、堆栈），`db.unavailable`（健康检查失败时，每分钟最多一条）。
- `fatal`：`server.start_failed`（配置缺失或非法、迁移失败）、`process.uncaught_exception`（随后退出）。
- 4xx（含登录失败、校验失败、权限不足）不是错误，只在 `http.request` 里记状态码。
- 任何日志都不写密码、Cookie、会话令牌、测试令牌、连接口令、请求体与客户内容（SEC-3、宪章“安全与隐私”）。

## 10. 回退方式

本次改动涉及代码、数据结构和一个外部依赖。上线后出问题时按下列顺序撤回：

1. 回退本交付的合并提交，重新部署：服务回到“只有业务模块、没有网页服务”的状态（系统现状），页面与接口不再可用。
2. 数据库中的 6 张表（3.1–3.6）与其中的数据**保留不删**：回退后的代码不读它们，留着可在修复后重新上线时继续使用，也便于核对已做的结算。确需删除时由运维对 `db` 执行 `DROP TABLE sessions, accounts, settlements, pickup_notices, order_pots, orders;`（先备份）。
3. 依赖 `db` 实例与应用配置、机密保留，是否释放由技术负责人在平台上决定；释放即丢失全部寄养数据，不可恢复。
4. 撤不回的部分：已经“确认出园并结算”或“确认续寄”的结算结果、转待处置记录，是已经发生的业务事实（可能已据此向客户收费、已据此处置盆栽），代码回退不会也不应撤销它们；回退后这些结果仍在库中，只是页面上看不到。

## 11. 风险

### 11.1 规格本身的问题

- RISK-1 正式环境里怎么登记新寄养单（规格 FR-081、EX-1）：规格要求网页不提供登记页面、登记“沿用现有登记做法”，而现有做法是调用 `createOrder` 往调用方进程内存里写（系统现状），网页服务看不到这些单。证据：`src/orders.mjs:5-7`、`src/orders.mjs:33-41`；系统现状“外部依赖和配置”。本计划的做法：持久化的 `repo.createOrder` 复用同一套校验与消息，运维经 `node scripts/orders.mjs create` 登记（在服务容器内执行，读同样的 `AIDH_DEP_DB_*`）。
  - 决定：产品负责人决定不回退规格（DC-HT-DLV-20261228-9066B8F16CA6-0003，2026-12-28，按推荐）。本计划据此按上面的做法实现，不另做登记页面或给其他程序调用的登记接口（范围外，见规则“只做本次”）。
  - 批准本计划时请技术负责人确认“运维脚本登记”这一做法，并由技术负责人告知产品负责人：上线后前台不能自己登记新寄养单，日常登记要请运维在服务容器内执行脚本，或等后续交付补登记入口。
  - 遗留影响（写进 README 与实现报告）：若苗圃另有程序调用现有 `src/orders.mjs` 的 `createOrder` 登记，它登记的单只在那个程序的内存里，不会出现在网页上，需要以后另行接通；本次不处理。
  - 网页中新单仍只通过续寄产生（FR-081）。
- RISK-2 规格 FR-012 / FR-051 的文案写作“7 月 9 日”（数字与汉字之间有空格），组织决定日期显示用 `Intl.DateTimeFormat`；`zh-CN` 输出为“7月9日”（无空格）。本计划用 `formatToParts` 取出月、日后按规格文案拼空格，二者都满足；不另提问。
- RISK-3 规格 AC-102 / AC-101 的“12 小时”“15 分钟”在测试环境中无法真实等待，只能借登录时钟 `X-Test-Auth-Now`（7.2）；测试时钟只在带正确令牌时生效，正式环境不开放。

### 11.2 技术风险

- RISK-4 列表在服务内逐张算状态：每次列表请求读出符合苗圃、单号条件的全部寄养单。按 8 名用户、几个苗圃的规模（每年数千张单）单次在百毫秒级；若数据增长到数十万张需改为按日期区间在库中预筛。本次不做，指回 FR-021“列全”的要求与“最简单架构”。
- RISK-5 端到端命令要从公共 npm 源安装 `@playwright/test`；若测试环境执行机不能访问 npm 源，`functionalTests` 会失败（见 13 H-2）。
- RISK-6 时区由人提供（`NURSERY_TIME_ZONE`），填错会使“今天”偏一天，影响状态与日期校验；服务启动时校验它是合法 IANA 名称，但无法判断是否是苗圃真实所在地。
- RISK-7 客户改为自己提供 PostgreSQL 且强制 TLS 时，本次的连接与探测脚本不支持（容器形态不需要 TLS）。到时作为依赖问题提出。
- RISK-8 并发：同一单两人同时确认出园 / 续寄 / 转待处置，靠事务内 `SELECT … FOR UPDATE` 串行化，后到者按已结束 / 已转处理（FR-063）；预览与确认之间单子被他人转待处置时，确认按最新数据重新计算，金额可能与预览不同（确认结果以接口返回为准，页面显示确认后的结算）。

### 11.3 拆分建议

不拆分。全部改动约 30 个源文件，领域规则、接口、页面彼此紧密相关（每条验收标准都要从页面走到计费），拆开后单独交付的部分无法独立验收。若技术负责人认为一次过大，可按以下先后拆成两个交付：① 领域规则 + 数据库 + 接口 + 登录（AC1–AC16 的接口层证据，页面只有登录页）；② 列表、详情、出园、结算、续寄、转待处置页面（LF-001～LF-014）。

## 12. 自行决定的技术做法与理由

- T-1 不引入网页框架与前端框架（只用 `node:http` 与原生 JS 模块）：页面只有 8 个、接口十余个，框架带来的依赖与升级负担大于收益（宪章“最简单架构”；系统现状“不依赖第三方包”的风格）。
- T-2 唯一新增的运行时依赖是 `pg`：Node 没有内置 PostgreSQL 客户端，自写协议风险更大。
- T-3 页面骨架 + JSON 接口，而不是服务端拼 HTML：同一套接口既供页面用、也是公开接口（核验经它验证 AC12、AC-113 的“绕过页面直接提交”），校验只写一处（SEC-4）。
- T-4 会话存库而不是签名 Cookie：要能做“12 小时无操作失效”（需要服务端记录最近操作时刻）与“退出即失效”。
- T-5 结算结果整体以 JSON 快照保存：FR-062 要求结算页与确认时一致，不受日后规则代码变动影响。
- T-6 账号由运维脚本 `scripts/accounts.mjs` 预设（意图假设 7“账号在部署时预先设好”，没有账号管理页面）：在服务容器内执行，密码从标准输入读，不进命令行参数、不进日志。
- T-7 查询参数遇到未列出的参数名时拒绝（400 `unknown`）：组织说明要求写明并在同一服务内一致，本服务以前没有接口，取更不易让调用方误以为条件生效的一种。技术负责人已接受（DC-HT-DLV-20261228-9066B8F16CA6-0002，按推荐）；列表页地址带多余参数时显示“列表条件不合要求”是已接受的结果。
- T-8 持久化登记在现有规则之外多拒绝“格式对但不是真实日历日”的日期（如 `2027-02-30`），消息仍用现有的 `{字段} 不是 YYYY-MM-DD 格式`：数据库日期列存不下这种值，否则会变成 500。现有内存版 `createOrder` 行为不变（列入结果信封的 `narrowings`）。技术负责人已接受（DC-HT-DLV-20261228-9066B8F16CA6-0001，按推荐）。
- T-11 两只测试时钟（7.2）：业务时钟与登录时钟分开，使测试中切换日期不影响登录会话，而锁定与空闲仍可借登录时钟验证；两者都只在测试令牌正确时生效，正式环境不开放（第 14 节 RV-1）。
- T-12 出园预览、续寄预览的 400 错误体不带参数原值，提示文字由页面拼出（5.3）：保留 GET 预览（只读、可重复），满足组织说明“错误体不回显参数原值”，页面看到的文字不变（第 14 节 RV-2）。
- T-9 列表同状态内再按单号升序：R1 未规定同一约定取回日之间的先后，加这一键只为分页稳定。
- T-10 测试苗圃代码格式 `^T[0-9A-Z]{3,15}$`：与真实两位代码区分，造数和清理入口只能碰这些苗圃，保证测试入口碰不到真实数据。

## 13. 待验证假设与后备做法

- H-1 测试环境执行准备命令与端到端命令的机器能访问对外服务地址 `AIDH_SERVICE_WEB_URL`（平台文档如此描述）。准备命令只依赖这一点，不直连数据库。
- H-2 端到端执行机能访问 npm 源安装 `@playwright/test@1.65.1`，且镜像中 `/ms-playwright` 的 Chromium 版本与之匹配（本 Pod 实测：预装 playwright 1.65.1，`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`）。后备：若不能访问 npm 源，改用镜像全局安装的 `playwright` 包（`NODE_PATH=/usr/lib/node_modules`），用例只用 `playwright` 的库接口加 `node --test` 驱动，需回到计划修订开发者命令。
- H-3 探测脚本的 SCRAM-SHA-256 计算已用 RFC 7677 的测试向量核对一致、连不上时的输出已实测；但本 Pod 没有 PostgreSQL，没有对真实实例跑过。若平台探测失败，在准备依赖时按探测证据修脚本（属于计划的一部分，回到计划修订）。
- H-4 本 Pod 的 Node 是 26，平台文档写 Pod 预装 Node 22；代码只用 Node 22 已有的接口（`node:test`、`fetch`、`crypto.scrypt`、`Intl`），镜像固定 `node:22`。

## 14. 计划审查意见的处理

### 第 1 轮审查（第 2 版）

第 1 轮审查的意见全部采纳，没有不同意的意见。

| 编号 | 意见 | 处理 | 改动位置 |
| --- | --- | --- | --- |
| RV-1 | 测试时钟也用于会话空闲判断，切换日期后会被当作 12 小时无操作而退出登录 | 采纳审查给出的第一种做法：分成业务时钟 `X-Test-Now` 与登录时钟 `X-Test-Auth-Now`，会话空闲与最近操作时刻不受业务时钟影响，只有锁定、空闲用例用登录时钟；切换日期不需要重新登录 | D-8；第 2 节 `clock.mjs`；3.3；第 6 节；7.2；7.4；7.5；8.2 AC4、AC16 行；T-11 |
| RV-2 | 出园预览、续寄预览的 400 错误提示带出了参数原值 | 采纳第一种做法：400 错误体只给参数名、原因与 `context`（进园日、今天），页面用自己的输入拼出 FR-060、FR-072 的提示，页面文字不变 | 5.1；5.3 两个预览；第 4 步 `messages.mjs`；8.2 AC-103、AC-112 行；T-12 |
| RV-3 | AC15 缺少在养、待取、待处置三种状态的续寄测试 | 采纳：集成测试加四种状态各续寄一次（待处置先经转待处置接口转入） | 8.2 AC13–AC15 行 |
| RV-4 | 核验从哪里拿到测试令牌没有写；AC-111 的苗圃 LS 只能换代码验证 | 采纳：写明令牌以 `AIDH_SECRET_TEST_HOOK_TOKEN` 注入核验（`testOnly` 应用机密的 `test` 值，与准备命令同一来源）；AC-111 用测试苗圃代替 LS | 7.4；8.3 |
| RV-5 | 登录后跳转地址没有排除 `/\` 开头 | 采纳：`safeNext` 第 2 个字符既不能是 `/` 也不能是 `\`，并排除控制字符；加单元测试与集成测试 | 第 2 节 `redirect.mjs`；5.5；8.2 AC16 行 |
| RV-6 | 规格问题：新单登记“沿用现有登记做法”，现有做法写进程内存 | 产品负责人决定不回退（DC-0003）；按运维脚本登记实现，批准时由技术负责人确认并告知产品负责人；加脚本的集成测试 | 11.1 RISK-1；第 5 步 `scripts/orders.mjs`、`README.md`；8.2 EX 行；8.3 |
| DC-0001 | T-8 持久化登记多拒绝非真实日历日 | 技术负责人接受，照第 1 版 | T-8；结果信封 `narrowings` |
| DC-0002 | T-7 未列出的查询参数名一律拒绝 | 技术负责人接受，照第 1 版 | 5.1；T-7 |

### 第 2 轮审查（第 3 版）

第 2 轮审查的意见采纳，没有不同意的意见；DC-0001～0003 的决定照第 2 版（T-8、T-7、RISK-1），未改。

| 编号 | 意见 | 处理 | 改动位置 |
| --- | --- | --- | --- |
| RV-7 | 已登录时打开带跳转地址的登录页，计划前后说法不一致（第 2 节说服务端按 `safeNext` 302，5.5 表右栏写“302 到列表”，且说登录接口也用该函数而登录接口并不接收跳转地址） | 采纳审查建议的做法：已登录访问 `/login?next=…` 时 302 到 `safeNext(next)` 的结果（合格的站内地址去该地址，否则去 `/orders`）；`safeNext` 只由登录页脚本与 `/login` 页面路由使用；删去“登录接口用同一函数判断”的说法，并在登录接口中写明不接收跳转地址（`docs/api.md` 在实现第 5 步照本节写入，不会出现该说法）。不影响任何验收标准 | 第 2 节 `redirect.mjs`；5.2 `POST /api/v1/session`；5.5 `/login` 行；8.2 AC16 行集成测试 |
