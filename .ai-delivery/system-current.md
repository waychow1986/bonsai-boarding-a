# 系统现状

苗圃盆栽寄养系统：业务核心模块 `src/orders.mjs`（寄养单的内存登记与查询），加上前台、主管使用的网页服务（登录、寄养单列表与详情、取回通知、出园结算、续寄、转待处置），数据存在 PostgreSQL（`README.md:3`、`README.md:7-10`；`package.json:6`）。下文每条结论写出处；说明文档与代码不一致处以代码为准，两处出处并列写出。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单的内存登记与查询：`createStore`、`createOrder`、`findOrder`、`listOrders`；内部校验函数 `check` 另以 `validateOrderInput` 导出（`src/orders.mjs:51`），供持久化登记复用 |
| `src/server/main.mjs` | 服务入口：读环境变量、建表、监听端口、优雅退出 |
| `src/server/app.mjs` | 请求处理：路由匹配、登录判断、测试时钟、查询参数校验、统一错误与请求日志 |
| `src/server/http.mjs` | 读 JSON 请求体、写 JSON、统一错误体、Cookie |
| `src/server/clock.mjs` | 每个请求的业务时钟与登录时钟、测试令牌比对 |
| `src/server/query.mjs` | 查询参数的共同校验（未知、重复、空值）与原因文字 |
| `src/server/log.mjs` | JSON 行日志，过滤敏感字段名 |
| `src/server/views.mjs` | 把库里的寄养单换成接口返回的形状（状态、详情、权限） |
| `src/server/routes/session.mjs` | 登录、退出、当前账号接口 |
| `src/server/routes/orders.mjs` | 寄养单只读接口：列表、详情、结算明细、出园预览、续寄预览 |
| `src/server/routes/actions.mjs` | 寄养单写操作接口：记录取回通知、确认出园、确认续寄、转待处置 |
| `src/server/routes/test-hooks.mjs` | 只供测试的造数与清理入口（`/api/test/`） |
| `src/server/routes/pages.mjs` | 页面路由、静态文件、未登录时跳转登录页 |
| `src/domain/billing.mjs` | 计费（养护日、保底、大盆倍率、代管与待处置加价、合计取整） |
| `src/domain/status.mjs` | 寄养单状态与状态进度条 |
| `src/domain/transfer.mjs` | 转待处置三条条件的判断 |
| `src/domain/listing.mjs` | 列表的查询条件、排序、分页 |
| `src/domain/rules.mjs` | 通知日期、出园日、续寄字段的校验 |
| `src/domain/dates.mjs` | 日历日工具、时区“今天”、测试时钟取值解析 |
| `src/domain/decimal.mjs` | BigInt 定点十进制金额（解析、格式化、四舍五入到角） |
| `src/db/schema.sql` | 建表语句（只建不删） |
| `src/db/migrate.mjs` | 启动时在 advisory lock 下执行 `schema.sql` |
| `src/db/pool.mjs` | 数据库连接池，从环境变量读连接配置 |
| `src/db/repo.mjs` | 全部表的读写；登记、记通知、出园、续寄、转待处置的事务 |
| `src/auth/login.mjs` | 登录判断与连续输错锁定 |
| `src/auth/passwords.mjs` | 密码哈希（scrypt）与比对 |
| `src/auth/sessions.mjs` | 会话令牌、Cookie 名、空闲失效判断 |
| `src/web/*.html` | 页面骨架：`login`、`orders`、`order`、`checkout`、`settlement`、`renew`、`transfer`（不含数据） |
| `src/web/js/*.mjs` | 页面脚本：每页一个入口（`login`、`orders`、`order`、`checkout`、`settlement`、`renew`、`transfer`），共用 `api`、`dom`、`topbar`、`progress`、`order-parts`、`settlement-view`、`messages`、`format`、`redirect` |
| `src/web/style.css`、`src/web/favicon.svg` | 样式与图标 |
| `scripts/accounts.mjs` | 运维脚本：预设或更新账号 |
| `scripts/orders.mjs` | 运维脚本：在数据库中登记新寄养单 |
| `scripts/check.mjs` | 静态检查（`npm run check`） |
| `scripts/build-check.mjs` | 构建检查（`npm run build`） |
| `scripts/test-env-setup.mjs` | 测试环境准备：经造数入口建核验用账号 |
| `scripts/probes/db.sh` | 数据库依赖的探测脚本 |
| `tests/` | 单元测试（不连库），`*.test.mjs` |
| `tests-integration/` | 集成测试（连库，每个文件用临时模式），共用设施 `tests-integration/helpers.mjs` |
| `e2e/` | 端到端测试（Playwright），共用设施 `e2e/support.mjs` |
| `playwright.config.mjs` | 端到端测试配置 |
| `docs/api.md` | 接口契约说明 |
| `docs/dependencies.json` | 依赖声明（数据库、配置与密钥项） |
| `docs/deployment.json` | 部署声明（服务、测试环境准备命令、测试身份、错误日志规则） |
| `Dockerfile`、`.dockerignore` | 服务镜像构建 |
| `README.md` | 项目说明、启动、运维脚本、测试命令 |
| `AGENTS.md` | 项目宪章 |
| `.ai-delivery/` | 交付平台的目录：系统现状（本文件）、`features/` 下各交付的文档；`.ai-delivery/smoke/` 为平台写入、受保护的冒烟集位置，用于登记端到端冒烟用例 |

## 技术栈和版本

- 运行时：Node.js，要求 `>=22`（`package.json:7-9`）；镜像基于 Node 22（`Dockerfile:1`）。ES 模块，源文件 `.mjs`（`package.json:5`）。
- 包：`plant-boarding`，版本 `0.4.0`，`private: true`（`package.json:2-4`）。
- 运行依赖：`pg` `8.23.1`（PostgreSQL 客户端；`package.json:18-20`，锁文件 `package-lock.json`）。
- 开发依赖：`@playwright/test` `1.65.1`（端到端测试；`package.json:21-23`）。
- 数据库：PostgreSQL（`src/db/pool.mjs`；依赖声明 `docs/dependencies.json`，容器镜像版本见该文件）。
- 单元与集成测试框架：Node.js 内置 `node:test`（`package.json:11`、`package.json:15`）。
- 密码哈希、令牌、时钟比较只用 Node 内置 `node:crypto`（`src/auth/passwords.mjs:3`、`src/auth/sessions.mjs:3`、`src/server/clock.mjs:4`）。
- 前端：浏览器原生 ES 模块，没有框架和打包；日期显示用浏览器自带 `Intl.DateTimeFormat`（`src/web/js/format.mjs:1-4`）。

## 构建、运行、测试命令

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `npm ci` | 安装依赖 | `README.md:31` |
| `npm start` | 即 `node src/server/main.mjs`，启动网页服务，监听 `PORT`（缺省 8080） | `package.json:12`；`src/server/main.mjs:20-21` |
| `npm test` | 单元测试 `node --test tests/`，不连库 | `package.json:11`；`README.md:85` |
| `npm run check` | 静态检查：`src/` `scripts/` `tests/` `tests-integration/` `e2e/` 下每个 `.mjs` 语法检查；`docs/*.json`、`package.json` 与当前 Feature 目录的 `runtime/deployment.json` 为合法 JSON；`src/` 中没有疑似写死的口令 | `package.json:13`；`scripts/check.mjs:1-4` |
| `npm run build` | 构建检查（项目没有编译步骤）：服务与领域模块能导入，页面引用的静态文件与脚本导入都存在 | `package.json:14`；`scripts/build-check.mjs:1` |
| `npm run test:integration` | 集成测试 `node --test --test-concurrency=1 tests-integration/`，连 `AIDH_DEP_DB_*` 指向的库 | `package.json:15`；`README.md:88` |
| `npm run test:e2e` | 端到端测试 `npx playwright test`，对着 `AIDH_SERVICE_WEB_URL`，需要 `AIDH_SECRET_TEST_HOOK_TOKEN` | `package.json:16`；`playwright.config.mjs:1`；`e2e/support.mjs:7-9` |
| `docker build`（`Dockerfile`） | 镜像只装运行依赖，复制 `src/`、`scripts/`，以 `node` 用户运行 `node src/server/main.mjs`，暴露 8080 | `Dockerfile:1-10` |

## 外部依赖和配置

| 名字 | 用途 | 出处 |
| --- | --- | --- |
| PostgreSQL（依赖名 `db`） | 保存寄养单、盆栽、取回通知、转待处置记录、结算、账号、会话 | `docs/dependencies.json`；`src/db/pool.mjs` |
| `AIDH_DEP_DB_ADDRESS` | 数据库地址（`主机:端口`，未写端口时用 5432） | `src/db/pool.mjs:8-16` |
| `AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 库名、用户名、口令；四项缺任一项时连接池创建失败、服务不启动 | `src/db/pool.mjs:8-16`；`src/server/main.mjs:22-23`、`36-39` |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃所在地的 IANA 时区，用来确定“今天”；缺失或不合法时服务不启动 | `src/server/main.mjs:18-19`；`src/domain/dates.mjs:40-55` |
| `AIDH_SECRET_TEST_HOOK_TOKEN` | 只供测试：服务拿到它时开放 `/api/test/` 入口与测试时钟请求头（见“只供测试的入口与开关”） | `src/server/main.mjs:25`；`src/server/clock.mjs:11-17` |
| `PORT` | 监听端口，可选，缺省 8080，须为 1–65535 的整数 | `src/server/main.mjs:20-21` |
| `NODE_ENV` | 镜像中设为 production；代码中不读取 | `Dockerfile:7` |
| `AIDH_SERVICE_WEB_URL` | 端到端测试与测试环境准备命令的被测地址 | `playwright.config.mjs:13`；`scripts/test-env-setup.mjs:4` |
| `AIDH_SECRET_VERIFY_FRONT_PASSWORD`、`AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD` | 核验用“前台”“主管”账号的密码，由测试环境准备命令读取 | `scripts/test-env-setup.mjs:6-9`；`docs/deployment.json` 的 `testIdentities` |

- 连接池：最多 5 个连接，连接超时 10 秒，空闲 30 秒释放；空闲连接出错不让进程崩溃（`src/db/pool.mjs:21-31`）。`date` 列按原样返回 `YYYY-MM-DD` 字符串（`src/db/pool.mjs:5-6`）。
- 启动时在 advisory lock 下执行 `src/db/schema.sql`，可重复执行，只建不删（`src/db/migrate.mjs:1-20`；`src/server/main.mjs:23`）。
- 日志：标准输出 JSON 行 `{"time","level","event",…}`，级别 info / warn / error / fatal；字段名匹配 `pass|cookie|token|secret|body|authorization`（不分大小写）的一律丢弃（`src/server/log.mjs:1-19`）。每个请求记 `http.request`（方法、路由模板、状态码、耗时）；未处理异常记 `http.unhandled_error`；数据库不可用记 `db.unavailable`（60 秒内最多一次）；登录记 `auth.login`（只记 `ok` / `rejected`）（`src/server/app.mjs:65-78`、`137-152`；`src/server/routes/session.mjs:33-38`）。部署声明以 `level` 为 `error`、`fatal` 作为错误日志规则（`docs/deployment.json` 的 `operations.errorLogRules`）。
- 部署：一个服务 `web`，用 `Dockerfile` 构建，健康检查路径 `/healthz`，测试环境准备命令 `node scripts/test-env-setup.mjs`（`docs/deployment.json`）。

## 对外接口

对外接口有三类：网页服务的 HTTP 接口（`/api/v1`）与页面路由、业务核心模块 `src/orders.mjs` 的导出函数、运维脚本。接口契约的说明文档是 `docs/api.md`；下面按代码写。

### HTTP 共同约定

- 路由表由 `sessionRoutes`、`orderRoutes`、`actionRoutes`、`testHookRoutes`、`pageRoutes` 合成；路径匹配而方法不符时 405 `method_not_allowed`，路径不匹配 404 `not_found`（`src/server/app.mjs:23-41`、`85-91`）。
- 请求与响应体为 JSON；写操作只接受 `Content-Type: application/json`，否则 415 `unsupported_media_type`；请求体上限 64 KB，超出 413 `payload_too_large`；不是合法 JSON 或不是 JSON 对象 400 `invalid_body`（`src/server/http.mjs:3`、`30-56`）。
- 所有 JSON 响应带 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`（`src/server/http.mjs:14`）；页面另带 `Content-Security-Policy: default-src 'self'`；`/assets/*` 为 `Cache-Control: no-cache`（`src/server/routes/pages.mjs:7-12`、`52-68`）。
- 日期为 `YYYY-MM-DD` 字符串；金额、单价、盆径为十进制字符串（`src/server/views.mjs:38-45`；`src/domain/billing.mjs:73-87`；`docs/api.md:9`）。
- 错误体：`{ "error": { "code", "message", … } }`；查询参数错误另带 `params: [{ name, reason }]`，请求体字段错误另带 `fields: [{ name, code, message }]`，出园与续寄预览的 400 另带 `context: { checkIn, today }`，转待处置条件不满足另带 `transfer`（`src/server/http.mjs:26-28`；`src/server/app.mjs:114-120`；`src/server/routes/orders.mjs:41-57`；`src/server/routes/actions.mjs:14-21`）。查询参数的错误体不回显参数原值（`src/server/query.mjs:1-2`；`src/domain/listing.mjs:10-15`）。
- 未处理的异常返回 500 `internal_error`，消息固定为“系统出错了，请稍后再试。”（`src/server/app.mjs:137-144`）。
- 查询参数：每个 `/api/v1`、`/api/test` 接口只认列出的参数名；出现未列出的参数名（`unknown`）、同一参数出现不止一次（`duplicated`）、空值（`empty`）一律 400 `invalid_query`，`params` 列出参数名与原因（`src/server/query.mjs:1-32`；`src/server/app.mjs:114-120`）。列表、出园预览、续寄预览自行做同样的校验并另加取值校验（`src/domain/listing.mjs:18-43`；`src/server/routes/orders.mjs:41-57`）。页面路由、`/healthz`、`/assets/*` 不校验查询参数（`src/server/routes/pages.mjs:31-46` 中 `query: null`；`src/server/app.mjs:65-83`）。
- 登录状态：Cookie `boarding_session`，`HttpOnly`、`SameSite=Lax`、`Path=/`，请求头 `X-Forwarded-Proto` 为 `https` 时加 `Secure`（`src/auth/sessions.mjs:7`；`src/server/http.mjs:70-75`；`src/server/routes/session.mjs:11-13`）。路由的 `auth` 取值：`none`（不查会话）、`optional`（有会话就认）、`api`（没有有效会话 401 `unauthenticated`，消息“请先登录。登录后才能查看寄养单。”）、`page`（没有有效会话 302 到登录页）、`test`（见“只供测试的入口与开关”）（`src/server/app.mjs:103-112`）。会话失效时同时清除 Cookie（`src/server/app.mjs:105`）。

### 错误码

| 状态 | `code` | 场合 | 出处 |
| --- | --- | --- | --- |
| 400 | `invalid_query` | 查询参数不合要求 | `src/server/app.mjs:118`；`src/server/routes/orders.mjs:47`、`53`、`65`、`75` |
| 400 | `invalid_body` | 请求体不是 JSON 对象；登录缺账号或密码 | `src/server/http.mjs:47-54`；`src/server/routes/session.mjs:20-23` |
| 400 | `invalid_test_clock` | 测试时钟请求头取值不合格式（只在测试令牌一致时） | `src/server/app.mjs:100-101` |
| 400 | `bad_request` | 请求地址无法解析 | `src/server/app.mjs:129-133` |
| 401 | `unauthenticated` | 未登录或会话失效 | `src/server/app.mjs:106-108` |
| 401 | `invalid_credentials` | 登录失败（账号不存在、密码错、锁定中同一消息） | `src/server/routes/session.mjs:9`、`32-35` |
| 403 | `forbidden` | 非主管转待处置 | `src/server/routes/actions.mjs:66` |
| 404 | `not_found` | 单号不存在、还没有结算、路径不存在、测试入口令牌不一致 | `src/server/routes/orders.mjs:14`、`83`、`92`；`src/server/routes/actions.mjs:7`；`src/server/app.mjs:86-98` |
| 405 | `method_not_allowed` | 方法不支持；修改、删除通知（消息“已记录的通知不能删除或修改。”，带 `Allow: POST`） | `src/server/app.mjs:88-90`；`src/server/routes/actions.mjs:27`、`38-41` |
| 409 | `order_closed` | 单子已结束，不能再出园、续寄、记通知 | `src/server/routes/orders.mjs:17-20`；`src/server/routes/actions.mjs:8` |
| 409 | `not_in_custody` | 不是代管的单子转待处置 | `src/server/routes/actions.mjs:10` |
| 409 | `transfer_conditions_unmet` | 转待处置条件不满足，单子保持代管，错误体带 `transfer: { allMet: false, items }` | `src/server/routes/actions.mjs:11`、`19` |
| 413 | `payload_too_large` | 请求体超过 64 KB | `src/server/http.mjs:42` |
| 415 | `unsupported_media_type` | 写操作不是 `application/json` | `src/server/http.mjs:37`；`src/server/routes/actions.mjs:63` |
| 422 | `validation_failed` | 请求体字段不合要求，`fields` 全部列出；测试入口的输入不合要求 | `src/server/routes/actions.mjs:9`；`src/server/routes/test-hooks.mjs:13` |
| 500 | `internal_error` | 未处理的异常 | `src/server/app.mjs:142` |

### 登录与会话接口（`src/server/routes/session.mjs`）

| 方法与路径 | 请求 | 成功响应 | 失败 | 出处 |
| --- | --- | --- | --- | --- |
| `POST /api/v1/session` | `{ "login", "password" }`，都须为非空字符串 | 200 `{ "account": Account }`，设 Cookie | 400 `invalid_body`（`fields` 列出缺的字段名）；401 `invalid_credentials`，消息“账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。” | `src/server/routes/session.mjs:15-43` |
| `DELETE /api/v1/session` | — | 204，删除会话并清 Cookie；没有会话也 204 | — | `src/server/routes/session.mjs:44-50` |
| `GET /api/v1/me` | — | 200 `{ "account": Account, "today" }` | 401 | `src/server/routes/session.mjs:51-56` |

`Account = { login, name, role: "front"|"supervisor", roleLabel: "前台"|"主管" }`（`src/server/views.mjs:8-12`）。

### 寄养单接口

| 方法与路径 | 请求 | 成功响应 | 失败 | 出处 |
| --- | --- | --- | --- | --- |
| `GET /api/v1/orders` | 查询参数 `status`（`all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`，缺省 `all`）、`nursery`（须是现有寄养单中出现过的苗圃代码，区分大小写）、`id`（完整单号精确匹配）、`page`（正整数，不超过总页数，缺省 1） | 200 `{ today, counts, nurseries, page, pageSize, total, totalPages, from, to, items: [OrderRow] }`；`counts` 按苗圃、单号条件统计各状态数与 `all`，不受状态条件影响 | 400 `invalid_query`，原因 `not_allowed`、`not_found`、`not_integer`、`out_of_range`、`unknown`、`duplicated`、`empty`，全部列出；消息“列表条件不合要求：…” | `src/server/routes/orders.mjs:60-78`；`src/domain/listing.mjs:5-53` |
| `GET /api/v1/orders/{id}` | 无查询参数 | 200 `{ today, order, permissions }`，见下 | 404 | `src/server/routes/orders.mjs:80-87`；`src/server/views.mjs:47-82` |
| `GET /api/v1/orders/{id}/settlement` | 无查询参数 | 200 `{ settlement: Settlement }`，原样返回确认时保存的结算 | 404“这张单子还没有结算。” | `src/server/routes/orders.mjs:89-95`；`src/db/repo.mjs:163-166` |
| `GET /api/v1/orders/{id}/checkout-preview` | 查询参数 `checkOut`，缺省为今天 | 200 `{ settlement }`（`kind: "preview"`），不写库 | 404；409 `order_closed`；400 `invalid_query`（`invalid_date`、`before_check_in`、`after_today` 或 `empty`、`duplicated`、`unknown`，带 `context`） | `src/server/routes/orders.mjs:24-57`、`97-105` |
| `GET /api/v1/orders/{id}/renewal-preview` | 查询参数 `renewOn`，缺省为今天 | 200 `{ settlement, newOrderDefaults: { nursery, orderedOn, checkIn, pots } }` | 同出园预览（参数名 `renewOn`） | `src/server/routes/orders.mjs:107-118` |
| `POST /api/v1/orders/{id}/notices` | `{ "date" }`，其他字段忽略；记录人取当前账号 | 201 `{ notice: { date, counted, recordedByName } }` | 404；409 `order_closed`；422（`date`：`invalid_date`、`after_today`、`before_check_in`、`duplicate_date`） | `src/server/routes/actions.mjs:30-37`；`src/db/repo.mjs:182-195`；`src/domain/rules.mjs:6-13` |
| `PUT`、`PATCH`、`DELETE` `/api/v1/orders/{id}/notices`、`/api/v1/orders/{id}/notices/{date}` | — | — | 一律 405 | `src/server/routes/actions.mjs:38-41` |
| `POST /api/v1/orders/{id}/checkout` | `{ "checkOut" }` | 201 `{ settlement }`（`kind: "checkout"`）；事务内锁住单子、重新校验与计算，写出园日与结算 | 404；409 `order_closed`（含重复确认）；422（`checkOut`：`invalid_date`、`before_check_in`、`after_today`） | `src/server/routes/actions.mjs:42-49`；`src/db/repo.mjs:197-219`；`src/domain/rules.mjs:24-31` |
| `POST /api/v1/orders/{id}/renewal` | `{ "renewOn", "newOrderId", "newPickupDate" }` | 201 `{ settlement, newOrder: { id } }`；一个事务内：原单按续寄日结算（`kind: "renewal"`）并写出园日，插入新单 | 404；409 `order_closed`；422（`renewOn`：`invalid_date`、`before_check_in`、`after_today`；`newOrderId`：`required`、`exists`，并发撞号也报 `exists`；`newPickupDate`：`invalid_date`、`not_after_renew_on`），全部列出 | `src/server/routes/actions.mjs:50-58`；`src/db/repo.mjs:221-256`；`src/domain/rules.mjs:33-51` |
| `POST /api/v1/orders/{id}/transfer` | 请求体内容忽略，仍须 `application/json` | 200 `{ order: { id, status, transferInfo: { on, byName } } }` | 判断顺序：415 → 404 → 403 `forbidden`（“只有主管可以转待处置。”）→ 409 `not_in_custody` → 事务内按今天重新计算条件，不满足 409 `transfer_conditions_unmet` | `src/server/routes/actions.mjs:59-70`；`src/db/repo.mjs:259-276` |

- `OrderRow = { id, nursery, checkIn, pickupDate, checkOut, potCount, renewedFrom, status: StatusView, lastNoticeDate, noticeCount }`（`src/server/views.mjs:23-36`）。
- `StatusView = { code, label, … }`：在养带 `daysToPickup`，待取带 `overdueDays`，代管带 `custodyDay` 与 `transferable`（三条转待处置条件是否全部满足），待处置带 `transferredOn`、`transferredByName`，已结束带 `checkOut`（`src/domain/status.mjs:18-32`；`src/server/views.mjs:14-21`）。
- 详情 `order`：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`checkOut`、`pots: [{ seq, diameterCm, dailyPrice, isLarge }]`、`renewedFrom`、`renewedTo`、`status`、`timeline`（五个状态各一项，`state` 为 `passed`/`current`/`future`/`skipped`，带 `since`）、`notices: [{ date, counted, recordedByName }]`（按日期升序）、`transfer`（只在代管时有值：`{ allMet, items }`）、`transferInfo`、`settlementSummary`（已结束时：`careDays`、`minimumFillDays`、`surchargeDays`、`total`）（`src/server/views.mjs:47-73`；`src/domain/status.mjs:35-60`；`src/db/repo.mjs:107-119`、`168-176`）。
- 详情 `permissions`：`canCheckout`、`canRenew`、`canNote` 为“单子未结束”；`canTransfer` 为“代管且当前账号是主管”；`transferDeniedReason` 为 `status`（不是代管）、`role`（代管但不是主管）或 `null`（`src/server/views.mjs:51-55`、`74-80`）。
- 转待处置条件项 `TransferItem = { key: "custody_days"|"notice_count"|"notice_span", result: "met"|"unmet"|"undetermined", … }`：`custody_days` 带 `custodyDay`，未满足时带 `earliestOn`；`notice_count` 带 `validCount`、`ignoredDates`；`notice_span` 有效通知不足 2 次时为 `undetermined`（带 `validCount`），否则带 `first`、`last`、`spanDays`（`src/domain/transfer.mjs:12-39`）。
- `Settlement = { orderId, kind: "preview"|"checkout"|"renewal", checkIn, pickupDate, checkOut, careDays, minimumFillDays, surchargeDays, pots: [{ seq, diameterCm, dailyPrice, multiplier: "1"|"1.5", isLarge, normal, custodySurcharge, disposalSurcharge, minimumFill（各为 { days, unitPrice }）, amount }], potsSum, total, ranges: [{ from, to, days, type }], daily: [{ date, fillIndex, type, amounts }] }`；`type` 为 `normal`、`custody_surcharge`、`disposal_surcharge`、`minimum_fill`（保底补足的天 `date` 为 `null`，带 `fillIndex`）（`src/domain/billing.mjs:20-90`）。

### 页面路由与其他路径（`src/server/routes/pages.mjs`、`src/server/app.mjs`）

| 路径（GET） | 内容 | 未登录时 | 出处 |
| --- | --- | --- | --- |
| `/login` | 登录页；已登录时 302 到 `safeNext(next)` | 正常显示 | `src/server/routes/pages.mjs:32-38` |
| `/` | 302 到 `/orders` | 302 到 `/login?reason=required` | `src/server/routes/pages.mjs:39`、`70-74` |
| `/orders`、`/orders/{id}`、`/orders/{id}/checkout`、`/orders/{id}/settlement`、`/orders/{id}/renew`、`/orders/{id}/transfer` | 页面骨架（不含寄养单数据，数据由页面脚本经 `/api/v1` 取得） | 302 到 `/login?reason=required&next=…` | `src/server/routes/pages.mjs:1`、`40-45`、`70-74` |
| `/assets/style.css`、`/assets/favicon.svg`、`/assets/js/{名称}.mjs` | 静态文件，不要求登录 | — | `src/server/routes/pages.mjs:48-68`；`src/server/app.mjs:79-83` |
| `/healthz` | 能执行 `SELECT 1` 时 200 `{"status":"ok"}`，否则 503 `{"status":"unavailable"}`；不要求登录 | — | `src/server/app.mjs:65-78` |

`safeNext`：只接受以 `/` 开头、第二个字符不是 `/` 或 `\`、不含控制字符的站内地址，其余一律 `/orders`（`src/web/js/redirect.mjs:1-11`）。

### 业务核心模块 `src/orders.mjs`

导出函数与行为：

- `createStore()`：返回 `{ orders: Map }`，键为寄养单号（`src/orders.mjs:5-7`）。
- `createOrder(store, input)`：先按 `check` 校验，再查单号是否已存在；保存 `input` 的浅拷贝，`checkOut` 强制为 `null`，`pots` 每项再浅拷贝；`input` 中其他字段原样保存；返回保存的对象本身（`src/orders.mjs:33-41`）。
- `findOrder(store, id)`：返回存储中的同一对象，不存在时 `null`（`src/orders.mjs:43-45`）。
- `listOrders(store, nursery)`：`nursery` 为假值时返回全部，否则精确匹配；按插入顺序，返回新数组、元素为存储中的同一对象（`src/orders.mjs:47-49`）。
- `validateOrderInput(input)`：即内部函数 `check`，不合要求时抛出 `Error`（`src/orders.mjs:9-31`、`51`）。

错误一律抛出 `Error`，没有错误码。校验自上而下，遇到第一个不合要求的条件即抛出：

| 条件 | 消息 | 出处 |
| --- | --- | --- |
| `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate` 任一为假值 | `缺少 {字段名}` | `src/orders.mjs:10-14` |
| `orderedOn`、`checkIn`、`pickupDate` 任一不匹配 `/^\d{4}-\d{2}-\d{2}$/` | `{字段名} 不是 YYYY-MM-DD 格式` | `src/orders.mjs:3`、`15-19` |
| `pickupDate` 按字符串比较小于 `checkIn` | `约定取回日不能早于进园日` | `src/orders.mjs:20-22` |
| `pots` 不是数组或为空 | `至少要有一盆` | `src/orders.mjs:23-25` |
| 任一盆 `diameterCm > 0` 或 `dailyPrice > 0` 不成立 | `每盆要有大于 0 的盆径和日单价` | `src/orders.mjs:26-30` |
| 存储中已有同一 `id`（只在 `createOrder`） | `寄养单 {id} 已存在` | `src/orders.mjs:35-37` |

该模块的数据只在调用方进程内存中，与网页服务的数据库互不相通；网页服务不调用 `createOrder`、`findOrder`、`listOrders`、`createStore`，只复用 `validateOrderInput`（`src/db/repo.mjs:4`、`33-48`；`README.md:80`）。

### 持久化登记 `createOrder(pool, input)`（`src/db/repo.mjs:65-79`）

供运维脚本 `scripts/orders.mjs` 与测试入口 `POST /api/test/orders` 共用。先调用 `validateOrderInput`，规则与消息同上表；另外拒绝格式对但不是真实日历日的日期（消息仍为 `{字段名} 不是 YYYY-MM-DD 格式`），要求 `id`、`nursery` 为字符串（否则 `缺少 {字段名}`），盆径、日单价须为非负十进制数或十进制字符串（否则 `每盆要有大于 0 的盆径和日单价`）；单号重复时 `寄养单 {id} 已存在`。不合要求时抛 `OrderInputError`（`src/db/repo.mjs:31-48`、`72-77`）。返回 `{ id }`。

### 运维脚本（在服务容器内执行，读同样的 `AIDH_DEP_DB_*` 变量，执行前先建表）

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front\|supervisor` | 新建或更新账号的姓名、角色、密码；密码从标准输入读一行，不进命令行参数、不打印；不改连续输错次数与锁定；成功输出“已新建账号 …”或“已更新账号 …”，参数不对退出码 2，保存失败退出码 1 且只输出错误类名 | `scripts/accounts.mjs:1-58`；`src/db/repo.mjs:286-294` |
| `node scripts/orders.mjs create < order.json` | 从标准输入读一个 JSON 对象，按持久化登记规则登记新寄养单；成功输出“已登记 {单号}”；输入不合要求时输出原消息、退出码 1；标准输入不是 JSON 对象时退出码 2 | `scripts/orders.mjs:1-44`；`README.md:57-78` |

## 数据模型

网页服务的数据存在 PostgreSQL，全部表定义在 `src/db/schema.sql`（启动时 `CREATE TABLE IF NOT EXISTS`，只建不删；`src/db/schema.sql:1`）。读写都在 `src/db/repo.mjs`。

| 表 | 是什么 | 主要字段与约束 | 出处 |
| --- | --- | --- | --- |
| `orders` | 寄养单 | 主键 `id`（单号）；`nursery`、`ordered_on`、`check_in`、`pickup_date`（`pickup_date >= check_in`）；`check_out` 出园日（空表示未结束）；`renewed_from` 续自的原单号（唯一、外键指向 `orders`）；`transferred_on`、`transferred_by_login`、`transferred_by_name` 转待处置的日期与操作人；`created_at`；按 `nursery` 建索引 | `src/db/schema.sql:3-16` |
| `order_pots` | 寄养单的盆栽 | 主键 `(order_id, seq)`；`diameter_cm`、`daily_price` 为 `numeric` 且大于 0；随寄养单级联删除 | `src/db/schema.sql:18-24` |
| `pickup_notices` | 取回通知记录 | 主键 `(order_id, notice_date)`（同一单同一天只有一条）；`recorded_by_login`、`recorded_by_name`、`recorded_at`；随寄养单级联删除 | `src/db/schema.sql:26-33` |
| `settlements` | 结算结果（每单至多一条） | 主键 `order_id`；`kind` 为 `checkout` 或 `renewal`；`check_out`、`care_days`、`minimum_fill_days`、`surcharge_days`、`pots_sum`、`total`（`numeric(12,1)`）；`detail`（`jsonb`，确认时的完整 `Settlement` 对象）；`settled_at`、`settled_by_login`、`settled_by_name`；随寄养单级联删除 | `src/db/schema.sql:35-48`；`src/db/repo.mjs:197-206` |
| `accounts` | 登录账号 | 主键 `login`；`name`；`role` 为 `front` 或 `supervisor`；`password_hash`（只存哈希）；`failed_count` 连续输错次数；`locked_until` 锁定到的时刻；`created_at` | `src/db/schema.sql:50-58` |
| `sessions` | 登录会话 | 主键 `token_hash`（会话令牌的 SHA-256）；`login`（外键，随账号级联删除）；`created_at`、`last_seen_at` | `src/db/schema.sql:60-65`；`src/auth/sessions.mjs:9-16` |

- 寄养单的状态不存库，每次按“今天”由 `check_out`、`transferred_on`、`pickup_date` 算出（`src/domain/status.mjs:18-32`）。续成的新单号由 `renewed_from` 反查得到（`src/db/repo.mjs:88-90`）。
- 改动单子的事务（记通知、出园、续寄、转待处置）先 `SELECT … FOR UPDATE` 锁住单子再判断（`src/db/repo.mjs:1-2`、`107-108`）。
- 业务核心模块 `src/orders.mjs` 另有进程内存中的寄养单集合（`Map`，`createStore()` 创建，不持久化；`src/orders.mjs:5-7`），字段为 `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`checkOut`（登记时固定为 `null`）、`pots: [{ diameterCm, dailyPrice }]`（`src/orders.mjs:10-30`、`38`；示例 `README.md:14-24`）。
- 集成测试在同一库中新建 `it_` 开头的临时模式运行、结束时删除（`tests-integration/helpers.mjs:1-22`；`src/db/pool.mjs:18-26`）。

## 可测性约定

- 关键控件（角色与名称，均出自页面脚本或页面骨架）：
  - 登录页：文本框“账号”（`#login`）、密码框“密码”（`#password`）、按钮“登录”；提示框 `role="alert"`（`src/web/login.html:17-21`；`src/web/js/login.mjs:8-14`）。
  - 顶栏：链接“寄养单”（导航“主导航”）、角色标签、“姓名（账号）”、按钮“退出”（`src/web/js/topbar.mjs:7-27`）。
  - 列表页：标签页组“状态筛选”，标签“全部”“在养”“待取”“代管”“待处置”“已结束”（`role="tab"`，带计数）；搜索表单中下拉框“苗圃”、文本框“寄养单号”、按钮“查找”；表格“寄养单列表”，每行单号链接与“查看 {单号}”链接；导航“分页”，链接“第 n 页”（`src/web/js/orders.mjs:9-11`、`26-87`）。
  - 详情页：按钮或链接“登记出园”“办理续寄”“查看结算明细”；区域“寄养信息”“盆栽”“待处置”“结算”“转待处置”“取回通知（n 次）”；日期框“通知日期”（`#notice-date`）、按钮“记录”、错误框 `#notice-error`；表格“取回通知记录”；按钮“转为待处置”（前台为禁用）（`src/web/js/order.mjs:24-111`；`src/web/js/order-parts.mjs:49-73`）。
  - 登记出园页：日期框“出园日”（`#checkout-date`）、按钮“重新计算”“确认出园并结算”、链接“取消”、错误框 `#checkout-error`（`src/web/js/checkout.mjs:36-40`、`98-108`）。
  - 结算明细（出园页、结算页、续寄页共用）：表格“逐盆明细”“养护日与加价日”“每日明细”（`src/web/js/settlement-view.mjs:23`、`60`、`73`、`97-98`）。
  - 续寄页：日期框“续寄日”（`#renew-on`）、文本框“新寄养单号”（`#new-order-id`）、日期框“新约定取回日”（`#new-pickup`），各自错误框 `#renew-on-error`、`#new-order-id-error`、`#new-pickup-error`；按钮“展开原单结算明细”“确认续寄”；区域“原单结算预览”“新单”（`src/web/js/renew.mjs:45-57`、`98-106`、`144-159`）。
  - 转待处置确认页：按钮“确认转为待处置”、链接“取消”“返回单子详情”（`src/web/js/transfer.mjs:26-80`）。
- 造数入口：测试环境中经 `POST /api/test/accounts` 建账号、`POST /api/test/orders` 建寄养单（只能建在 `T` 开头的测试苗圃）（`src/server/routes/test-hooks.mjs:16-54`）；端到端用例的封装 `createAccount`、`createOrder`（`e2e/support.mjs:30-45`）。集成测试在临时模式中直接调用 `src/db/repo.mjs` 或在进程内启动服务（`tests-integration/helpers.mjs:7-42`）。单元测试直接导入 `src/domain/` 纯函数与 `src/orders.mjs`（`tests/`）。
- 清理入口：`DELETE /api/test/nurseries/{code}` 删除测试苗圃下全部寄养单（连同盆栽、通知、结算），`DELETE /api/test/accounts/{login}` 删除 `test-e2e-` 开头的账号（`src/server/routes/test-hooks.mjs:29-36`、`55-62`；`src/db/repo.mjs:346-349`）；端到端用例的 `cleanup`（`e2e/support.mjs:47-50`）。集成测试结束时删除临时模式（`tests-integration/helpers.mjs:14-19`）。
- 测试时钟：请求头 `X-Test-Now`（业务日期，可只写 `YYYY-MM-DD`）与 `X-Test-Auth-Now`（登录锁定与会话空闲，带时区的 ISO 8601 时刻），只在测试令牌一致时生效（`src/server/clock.mjs:18-37`；`src/domain/dates.mjs:75-83`）。
- 测试身份：核验与冒烟用账号 `test-verify-qiantai`（前台）与 `test-verify-zhuguan`（主管），由 `node scripts/test-env-setup.mjs` 经造数入口建立或更新，密码取自环境变量 `AIDH_SECRET_VERIFY_FRONT_PASSWORD`、`AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD`（`scripts/test-env-setup.mjs:6-9`；`docs/deployment.json` 的 `testIdentities`）。端到端用例每个文件自取 `test-e2e-` 开头的一次性账号与 `T` 开头的随机测试苗圃，结束时删除（`e2e/support.mjs:17`、`30-35`；`README.md:92`）。

## 代码约定

- ES 模块、具名导出，源文件 `.mjs`：`package.json:5`。
- 计费、状态、条件、日期、金额写成不依赖库与网络的纯函数，放在 `src/domain/`：`README.md:9`；`src/domain/*.mjs`。
- 金额用 BigInt 定点十进制计算，不用二进制浮点：`src/domain/decimal.mjs:1`。
- 日期一律 `YYYY-MM-DD` 字符串，按 UTC 纪元日计算：`src/domain/dates.mjs:1`。
- 库访问集中在 `src/db/repo.mjs`，改动单子的事务先锁单子再判断：`src/db/repo.mjs:1-2`。
- 路由以 `{ method, path, auth, query, handler }` 对象声明，按文件分组：`src/server/routes/*.mjs`；`src/server/app.mjs:14-23`。
- 写操作的结果以 `{ ok: true, … }` 或 `{ error: 代码, … }` 返回，由路由换成 HTTP 状态：`src/db/repo.mjs:178-179`；`src/server/routes/actions.mjs:14-21`。
- 页面骨架不含数据，页面脚本只用 `textContent` 建元素、不拼 HTML：`src/server/routes/pages.mjs:1`；`src/web/js/dom.mjs:1`。
- 日志只经 `createLogger` 输出 JSON 行，不记口令、Cookie、令牌、请求体：`src/server/log.mjs:1`。
- 测试分三层：`tests/`（单元，`*.test.mjs`）、`tests-integration/`（连库）、`e2e/`（`*.spec.mjs`）：`package.json:11-16`；`playwright.config.mjs:6-7`。

## 只供测试的入口与开关

开关是环境变量 `AIDH_SECRET_TEST_HOOK_TOKEN`：服务拿到它、且请求头 `X-Test-Token` 与之一致时，下列入口与测试时钟才生效；否则 `/api/test/` 下一律 404、测试时钟头一律忽略。这些入口不经登录（`src/server/app.mjs:94-98`；`src/server/clock.mjs:1-2`、`11-17`；`src/server/main.mjs:25`）。依赖声明中该项标为只供测试（`docs/dependencies.json` 的 `secrets` 中 `TEST_HOOK_TOKEN`，`testOnly: true`）。

| 入口 | 作用与限制 | 出处 |
| --- | --- | --- |
| `POST /api/test/accounts` | 建或更新账号，请求 `{ login, name, role, password }`；`login` 必须以 `test-` 开头且不超过 64 字符；新建 201、更新 200，返回 `{ account }`；不合要求 422 | `src/server/routes/test-hooks.mjs:16-28` |
| `DELETE /api/test/accounts/{login}` | 删除账号，只能删 `test-e2e-` 开头的，其他 422；成功 204 | `src/server/routes/test-hooks.mjs:29-36` |
| `POST /api/test/orders` | 按持久化登记规则建寄养单；`nursery` 必须匹配 `^T[0-9A-Z]{3,15}$`；成功 201 `{ order: { id } }`，不合要求 422（消息为登记原消息） | `src/server/routes/test-hooks.mjs:10`、`37-54` |
| `DELETE /api/test/nurseries/{code}` | 删除测试苗圃下全部寄养单，返回 200 `{ deletedOrders }`；`code` 不是测试苗圃 422 | `src/server/routes/test-hooks.mjs:55-62` |
| 请求头 `X-Test-Now` | 覆盖业务时钟（“今天”与业务记录时刻） | `src/server/clock.mjs:24-29` |
| 请求头 `X-Test-Auth-Now` | 覆盖登录时钟（锁定与会话空闲） | `src/server/clock.mjs:30-35` |

测试时钟头取值不合格式时 400 `invalid_test_clock`，不回显取值（`src/server/app.mjs:100-101`）。测试环境准备命令 `node scripts/test-env-setup.mjs` 只经上面的账号入口工作（`scripts/test-env-setup.mjs:1-2`；`docs/deployment.json` 的 `testEnvironmentSetupCommands`）。

# 二、产品层

## 角色与权限

| 能做的事 | 前台（`front`） | 主管（`supervisor`） | 出处 |
| --- | --- | --- | --- |
| 登录、退出 | 能 | 能 | `src/server/routes/session.mjs:15-50` |
| 查看寄养单列表、详情、结算明细 | 能 | 能 | `src/server/routes/orders.mjs:60-95`（只要求登录） |
| 记录取回通知 | 能 | 能 | `src/server/routes/actions.mjs:30-37`；`src/server/views.mjs:76` |
| 登记出园并结算 | 能 | 能 | `src/server/routes/actions.mjs:42-49`；`src/server/views.mjs:74` |
| 办理续寄 | 能 | 能 | `src/server/routes/actions.mjs:50-58`；`src/server/views.mjs:75` |
| 转待处置 | 不能（接口 403；页面按钮禁用，提示“只有主管可以转待处置。条件满足时请联系主管处理。”） | 能 | `src/server/routes/actions.mjs:66`；`src/server/views.mjs:78-79`；`src/web/js/order-parts.mjs:57-62`；`src/web/js/transfer.mjs:32-36` |

- 只有这两种角色，角色名显示为“前台”“主管”（`src/db/schema.sql:53`；`src/server/views.mjs:8`）。
- 未登录时看不到任何寄养单数据：接口一律 401，页面一律跳转登录页并提示“请先登录。登录后才能查看寄养单。”（`src/server/app.mjs:106-112`；`src/web/js/login.mjs:16`）。
- 账号由运维用 `scripts/accounts.mjs` 预设；没有注册、找回密码、改密码或账号管理页面（`scripts/accounts.mjs:1-3`；`src/web/login.html:23`）。
- 登录锁定：同一账号连续输错 5 次，从第 5 次输错的时刻锁定 15 分钟，到整 15 分钟可以再登录；锁定期间不校验密码、不计数、不延长锁定；登录成功后连续输错次数清零。账号不存在、密码错误、锁定中都返回同一提示“账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。”（`src/auth/login.mjs:7-29`；`src/db/repo.mjs:304-322`；`src/server/routes/session.mjs:9`）。
- 会话：登录后每次已登录的请求刷新最近操作时刻，整 12 小时没有已登录请求即失效，按未登录处理（`src/auth/sessions.mjs:6`、`18-20`；`src/server/app.mjs:49-61`）。
- 通知记录人、出园与续寄的结算人、转待处置操作人都自动取当前登录账号（`src/server/routes/actions.mjs:23-25`；`src/db/repo.mjs:189-192`、`197-206`、`266-269`）。

## 页面与入口

| 页面 | 地址 | 内容与入口 | 出处 |
| --- | --- | --- | --- |
| 登录 | `/login` | 账号、密码、登录按钮；登录成功后回到原来要去的站内页面，否则到寄养单列表 | `src/web/login.html`；`src/web/js/login.mjs` |
| 寄养单列表 | `/orders`（`/` 跳到这里） | 状态标签页（全部、在养、待取、代管、待处置、已结束，带数量，代管与待处置醒目显示）；苗圃下拉框；按寄养单号查找；表格列：寄养单号（续寄单另标“续自 {原单号}”）、苗圃、进园日、约定取回日、出园日、盆数、状态、进度、最近通知（日期与共几次，没有时“未记录”）、查看；分页，每页 20 条 | `src/web/js/orders.mjs:9-115`；`src/server/routes/pages.mjs:39-40` |
| 单子详情 | `/orders/{id}` | 状态与进度条；寄养信息（苗圃、下单日期、进园日、约定取回日、出园日、续自、续成）；盆栽（盆径、日单价、大盆标“大盆 ×1.5”）；待处置说明（转入日期与主管）；结算摘要；转待处置条件（只在代管时）；取回通知记录与记录表单；按钮“登记出园”“办理续寄”（已结束时禁用，并有“查看结算明细”） | `src/web/js/order.mjs:24-138`；`src/web/js/order-parts.mjs` |
| 登记出园 | `/orders/{id}/checkout` | 出园日（默认今天）、按出园日算出的结算预览、“确认出园并结算”；确认后跳到结算明细 | `src/web/js/checkout.mjs` |
| 出园结算 | `/orders/{id}/settlement` | 确认时保存的结算原样显示：逐盆明细（盆径、日单价、倍率、普通养护日、加价养护日、保底补足、金额）、逐盆金额相加、合计；养护日与加价日分段表；可展开的每日明细；续寄结算另显示续成的新单 | `src/web/js/settlement.mjs`；`src/web/js/settlement-view.mjs` |
| 办理续寄 | `/orders/{id}/renew` | 续寄日（默认今天）、原单按续寄日结算的预览（可展开明细）、新寄养单号（手工填写）、新约定取回日；苗圃、下单日期、盆栽沿用原单且只读；“确认续寄”后跳到新单详情 | `src/web/js/renew.mjs` |
| 转待处置确认 | `/orders/{id}/transfer` | 当前状态与代管第几个养护日、转入后的影响说明、三条条件逐条显示、“确认转为待处置”；不是代管或不是主管时只显示说明 | `src/web/js/transfer.mjs` |

- 网页中没有“登记寄养单”页面；网页里的新单只由续寄产生（`src/web/js/orders.mjs:114`；`src/server/routes/pages.mjs:31-46`）。其他新寄养单由运维在服务容器内执行 `node scripts/orders.mjs create` 登记（`scripts/orders.mjs:1-2`；`README.md:57-63`）。
- 用 `src/orders.mjs` 的 `createOrder` 登记的单只在调用方进程内存中，不会出现在网页上（`src/orders.mjs:5-7`；`README.md:80`）。
- 页面上不显示客户姓名、电话；寄养单没有这些字段（`src/db/schema.sql:3-15`）。
- 页面上的日期用“7 月 9 日”这类写法时，由浏览器自带的 `Intl.DateTimeFormat`（`zh-CN`）生成（`src/web/js/format.mjs:1-20`）。

## 业务规则

### 日期与“今天”

1. 日期一律是不含时刻的 `YYYY-MM-DD` 日历日；“今天”是服务端当前时刻在配置时区 `AIDH_CONFIG_NURSERY_TIME_ZONE` 下的日历日（`src/domain/dates.mjs:1`、`51-55`；`src/server/clock.mjs:37`；`src/server/main.mjs:18-19`）。状态、出园日、续寄日、通知日期“不晚于今天”都按它判断（`src/domain/rules.mjs:6-22`）。

### 寄养单状态

2. 只有五种状态：在养、待取、代管、待处置、已结束（`src/domain/status.mjs:5-13`）。按以下顺序判断（k = 今天 − 约定取回日，单位天）（`src/domain/status.mjs:18-32`）：
   - 已登记出园日 → 已结束；
   - 已转待处置 → 待处置；
   - k ≥ 8 → 代管，显示“代管第 k − 7 个养护日”（约定取回日之后的第 1～7 天仍是待取，第 8 天及以后为代管）；
   - 0 ≤ k ≤ 7 → 待取（约定取回日当天即为待取）；
   - 其余 → 在养。
3. 状态只能往后走：已结束只由出园或续寄写入出园日产生，待处置只由主管转入产生，系统中没有清除出园日或转入日期的操作，所以待处置不会变回代管、待取或在养，已结束不会重新打开（`src/db/repo.mjs:197-276`；`src/server/routes/actions.mjs`）。在养、待取、代管、待处置都可以直接登记出园或续寄（`src/server/views.mjs:51`、`74-76`）。

### 计费（`src/domain/billing.mjs`）

4. 养护日：进园日当天不计，出园日当天计；同一天进出为 0 个养护日（`src/domain/billing.mjs:21`、`56-59`）。
5. 保底：整张单养护日不足 3 个时补足到 3 个；补足的天按各盆普通日单价（含大盆倍率）计，不加价，不带日期（`src/domain/billing.mjs:7`、`23`、`60-61`、`82`）。
6. 大盆：盆径 40 厘米及以上（含 40）日单价乘 1.5（`src/domain/billing.mjs:8`、`28-30`）。
7. 代管加价：约定取回日之后第 8 天及以后的养护日为代管加价日，日单价翻倍，与大盆倍率相乘（`src/domain/billing.mjs:12`、`22`、`31`；`src/domain/status.mjs:16`）。
8. 待处置加价：转入待处置当天及以后的养护日为待处置加价日，同样翻倍并与大盆倍率相乘（`src/domain/billing.mjs:11`、`31`）。
9. 节假日没有特殊处理，照常计费（`src/domain/billing.mjs` 中没有节假日判断）。
10. 金额：逐盆按“日单价 × 倍率 × 天数”精确累加、不取整（明细至少显示两位小数）；整单逐盆相加后只取整一次，四舍五入到角（0.05 元进一角），显示一位小数（`src/domain/billing.mjs:16-19`、`63-87`；`src/domain/decimal.mjs:44-54`）。
11. 结算明细能看出每一天的类型（普通、代管加价、待处置加价、保底补足），连续同类的天合并成一段显示（`src/domain/billing.mjs:34-61`；`src/web/js/settlement-view.mjs:60-99`）。

### 出园结算

12. 只支持整单一次出园（`src/web/js/checkout.mjs:28`；`src/db/repo.mjs:208-219` 一次写入整单出园日）。
13. 出园日须为有效日期，不能早于进园日，不能晚于今天；默认今天（`src/domain/rules.mjs:16-31`；`src/server/routes/orders.mjs:50`）。
14. 先按出园日显示结算预览，点“确认出园并结算”后才生效；生效后单子为已结束，结算原样保存，不能撤销或修改；已结束的单子不能再登记出园（`src/web/js/checkout.mjs:70-105`；`src/db/repo.mjs:197-219`；`src/web/js/settlement.mjs:39`）。

### 取回通知

15. 只记日期，记录人自动取当前登录账号并显示（`src/db/repo.mjs:182-195`；`src/web/js/order-parts.mjs:65-73`）。
16. 通知日期须为有效日期，不能晚于今天，不能早于进园日；同一张单同一天只能记一次；几项同时不合要求时全部提示（`src/domain/rules.mjs:6-13`；`src/db/schema.sql:32`）。
17. 已记录的通知不能删除或修改（`src/server/routes/actions.mjs:27`、`38-41`）。已结束的单子不能再记录通知（`src/db/repo.mjs:186`；`src/server/views.mjs:76`）。
18. 早于约定取回日的通知会保存并显示“早于约定取回日，不计入”，不计入转待处置条件；约定取回日当天及以后的显示“计入转待处置条件”（`src/server/views.mjs:69`；`src/web/js/order-parts.mjs:70-71`）。

### 转待处置

19. 只有代管的单子、只有主管可以操作；先到确认页，确认时系统按当天重新校验条件（`src/server/routes/actions.mjs:59-70`；`src/db/repo.mjs:259-276`；`src/web/js/transfer.mjs`）。
20. 三条条件都满足才转（`src/domain/transfer.mjs:5-39`）：
    - 代管满 30 个养护日：今天 − 约定取回日 ≥ 38，即第 31 个代管养护日当天及以后可转；未满足时提示最早可转的日期；
    - 有效取回通知至少 2 次（约定取回日当天及以后的通知才有效）；
    - 最早与最晚一次有效通知相差不少于 5 天；有效通知不足 2 次时这一条显示“暂无法判断”，不列为未满足。
21. 条件不满足时不转，单子保持代管，提示“没有转为待处置，单子保持“代管”。”并列出全部未满足的条件（`src/server/routes/actions.mjs:11`；`src/web/js/order-parts.mjs:42-47`）。
22. 转入成功时记下转入日期（今天）与操作人，详情页显示“{日期} 由主管 {姓名} 转入待处置。”；不填原因（`src/db/repo.mjs:266-269`；`src/web/js/order.mjs:62-66`）。

### 续寄

23. 在养、待取、代管、待处置的单子可以续寄；已结束的不能（`src/server/views.mjs:75`；`src/db/repo.mjs:226`）。
24. 续寄日即原单出园日，须为有效日期、不能早于原单进园日、不能晚于今天，默认今天；新约定取回日须为有效日期且晚于续寄日；新寄养单号手工填写，必填，不能与已有单号相同；几项不合要求时全部提示（`src/domain/rules.mjs:33-51`；`src/web/js/renew.mjs:45-51`）。
25. 确认续寄时在一个事务内完成：原单按续寄日结算并结束（之前的代管、待处置加价照算，结算种类为续寄）；建立新单，苗圃、盆栽沿用原单，下单日期与进园日都取续寄日（续寄日在新单中不计养护日），新单记下续自的原单；任一步失败整体不生效（`src/db/repo.mjs:221-256`）。
26. 新单的状态、保底、代管和待处置天数都按新单自己的进园日与约定取回日单独计算（`src/domain/status.mjs:18-32`；`src/domain/billing.mjs:20-23` 只用本单字段）。新单详情显示“续自 {原单号}”，原单详情显示“续成 {新单号}”，列表中续寄单标“续自 {原单号}”（`src/web/js/order.mjs:46-49`；`src/web/js/orders.mjs:66`）。一张原单只能续成一张新单（`src/db/schema.sql:10` `renewed_from` 唯一）。

### 寄养单列表

27. 状态筛选：全部、在养、待取、代管、待处置、已结束；“全部”包含已结束的单子；各标签显示数量（`src/domain/listing.mjs:6`；`src/server/routes/orders.mjs:69-72`；`src/web/js/orders.mjs:9-11`、`114`）。
28. 默认排序：待处置 → 代管 → 待取 → 在养 → 已结束；同一状态内未结束的按约定取回日从早到晚，已结束的按出园日从近到远；再按单号升序（`src/domain/listing.mjs:8`、`54-67`）。
29. 每页 20 条；页码超出总页数时提示“列表条件不合要求”（`src/domain/listing.mjs:5`、`50-52`；`src/server/routes/orders.mjs:74-75`）。
30. 苗圃筛选只能选现有寄养单中出现过的苗圃代码；寄养单号按完整单号精确查找（`src/domain/listing.mjs:25-29`；`src/db/repo.mjs:130-146`）。
31. 列表地址上带不认识、重复或空的条件时，不显示列表，提示“列表条件不合要求：…”（`src/web/js/orders.mjs:1`、`98-108`；`src/domain/listing.mjs:10-43`）。

### 登记寄养单（运维脚本与测试入口）

32. 必须给出单号、苗圃代码、下单日期、进园日、约定取回日、至少一盆；日期须是真实日历日的 `YYYY-MM-DD`；约定取回日不能早于进园日（可同一天）；每盆盆径、日单价都须大于 0；单号不能重复（`src/orders.mjs:9-31`；`src/db/repo.mjs:33-48`、`75`）。单号格式、苗圃代码取值、日期先后（下单日期与进园日）不校验；盆数、盆径、日单价没有上限（同上出处中没有这些判断）。
33. 内存版 `createOrder` 只做 `YYYY-MM-DD` 正则校验，不校验是否为真实日历日（`src/orders.mjs:3`、`15-19`）。

### 用户能感知的限制

34. 没有文件上传。接口请求体上限 64 KB（`src/server/http.mjs:3`、`42`）。
35. 没有在线付款、开发票、发短信、参展暂停、部分盆先出园、撤销结算的功能（`src/server/routes/*.mjs` 中只有上文列出的接口）。

## 说明文档与代码的差异（以代码为准）

- `README.md:22` 写日单价为“元，两位小数”；代码不校验小数位数，库中以 `numeric` 保存，显示至少两位小数（`src/orders.mjs:27`；`src/db/repo.mjs:45-47`；`src/db/schema.sql:22`；`src/server/views.mjs:42`）。
- `README.md:26` 写日期“按苗圃所在地的日历日”；内存版 `createOrder` 只做 `YYYY-MM-DD` 正则匹配，不校验日历有效性（`src/orders.mjs:3`、`15-19`）；持久化登记与网页服务校验日历有效性并按配置时区取“今天”（`src/db/repo.mjs:39-41`；`src/server/clock.mjs:37`）。
- `docs/api.md:167` 写转待处置的判断顺序为“未登录 401 → 单号不存在 404 → …”；代码在查单号之前先检查请求体类型，不是 `application/json` 时 415（`src/server/routes/actions.mjs:63-65`）。
