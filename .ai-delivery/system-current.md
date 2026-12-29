# 系统现状

苗圃盆栽寄养系统：业务核心模块 `src/orders.mjs`（寄养单的内存登记与查询），加上前台、主管使用的网页服务（登录、寄养单列表与详情、取回通知、参展暂停、出园结算、续寄、转待处置、作废、转苗圃），数据存在 PostgreSQL（`README.md:3`、`README.md:7-12`；`package.json:6`；`docs/deployment.json` 的 `services[0].description`）。计费与状态按日期选用两版口径（第 1 版、第 2 版，2027-03-01 当天及以后为第 2 版），口径写在代码里，没有切换的配置或选项（`src/domain/rule-versions.mjs:1-18`；`README.md:11`）。下文每条结论写出处；说明文档与代码不一致处以代码为准，两处出处并列写出（见文末“说明文档与代码的差异”）。

# 一、技术层

## 模块结构

| 位置 | 职责 |
| --- | --- |
| `src/orders.mjs` | 寄养单的内存登记与查询：`createStore`、`createOrder`、`findOrder`、`listOrders`；内部校验函数 `check` 另以 `validateOrderInput` 导出，除单号外的字段校验以 `validateOrderFields` 导出，供持久化登记复用（`src/orders.mjs:9-39`、`59`） |
| `src/server/main.mjs` | 服务入口：读环境变量、建表、监听端口、优雅退出 |
| `src/server/app.mjs` | 请求处理：路由匹配、登录判断、测试时钟、查询参数校验、统一错误与请求日志 |
| `src/server/http.mjs` | 读 JSON 请求体、写 JSON、统一错误体、Cookie |
| `src/server/clock.mjs` | 每个请求的业务时钟与登录时钟、测试令牌比对 |
| `src/server/query.mjs` | 查询参数的共同校验（未知、重复、空值）与原因文字 |
| `src/server/log.mjs` | JSON 行日志，过滤敏感字段名 |
| `src/server/views.mjs` | 把库里的寄养单换成接口返回的形状（状态、详情、暂停、权限、口径版本） |
| `src/server/routes/session.mjs` | 登录、退出、当前账号接口 |
| `src/server/routes/orders.mjs` | 寄养单只读接口：列表、详情、结算明细、出园预览、续寄预览；停用单号的 404 |
| `src/server/routes/actions.mjs` | 寄养单写操作接口：记录取回通知、确认出园、确认续寄、转待处置、参展暂停（登记、修改回园日、撤销）、作废、转苗圃 |
| `src/server/routes/test-hooks.mjs` | 只供测试的造数与清理入口（`/api/test/`） |
| `src/server/routes/pages.mjs` | 页面路由、静态文件、未登录时跳转登录页 |
| `src/domain/rule-versions.mjs` | 两版计费与代管口径（第 2 版生效日、各版大盆界线与第几个养护日起代管、“代管满 30 个养护日”）；按日期选版本、按单子选版本、接口下发的版本形状 |
| `src/domain/billing.mjs` | 计费（养护日、参展暂停日、保底、按出园日所在版本的大盆倍率与代管开始日、代管与待处置加价、合计取整）；结算所用版本 `settlementRules` |
| `src/domain/status.mjs` | 寄养单状态（含已作废）、按版本的代管开始日、2027-03-01 起代管开始日的新旧对比、状态进度条 |
| `src/domain/transfer.mjs` | 转待处置三条条件与按版本的最早可转日期（待取、代管时计算） |
| `src/domain/pauses.mjs` | 参展暂停：状态、可否登记与修改、次数、登记与修改回园日的校验、“状态不能退回”的判断 |
| `src/domain/pause-days.mjs` | 参展暂停的数天工具（某天是否暂停日、跳过暂停日数第 n 天、区间内不是暂停日的天数、一次暂停的天数） |
| `src/domain/numbering.mjs` | 正式寄养单号的格式与年份 |
| `src/domain/listing.mjs` | 列表的查询条件、排序、分页 |
| `src/domain/rules.mjs` | 通知日期、出园日、续寄字段、作废原因、转入苗圃的校验；不能作废的原因 |
| `src/domain/dates.mjs` | 日历日工具、时区“今天”、测试时钟取值解析 |
| `src/domain/decimal.mjs` | BigInt 定点十进制金额（解析、格式化、四舍五入到角） |
| `src/db/schema.sql` | 建表与加列语句（只建不删，可重复执行） |
| `src/db/migrate.mjs` | 启动时在 advisory lock 下执行 `schema.sql` |
| `src/db/pool.mjs` | 数据库连接池，从环境变量读连接配置 |
| `src/db/repo.mjs` | 全部表的读写；给号；登记、记通知、出园、续寄、转待处置、参展暂停、作废、转苗圃的事务；测试苗圃清理 |
| `src/auth/login.mjs` | 登录判断与连续输错锁定 |
| `src/auth/passwords.mjs` | 密码哈希（scrypt）与比对 |
| `src/auth/sessions.mjs` | 会话令牌、Cookie 名、空闲失效判断 |
| `src/web/*.html` | 页面骨架（不含数据）：`login`、`orders`、`order`、`checkout`、`settlement`、`renew`、`transfer`、`pause-new`、`pause-edit`、`pause-revoke`、`void`、`move` |
| `src/web/js/*.mjs` | 页面脚本：每页一个入口（同上 12 个名称）；共用 `api`、`dom`、`topbar`、`progress`、`order-parts`、`settlement-view`、`messages`、`format`、`redirect`、`sub-page`（暂停、作废、转苗圃子页面的读详情与页头）、`pause-text`（暂停、作废、转苗圃的提示文字）、`rules-text`（口径版本相关的全部页面文字，`dom` 的 `parts` 负责渲染） |
| `src/web/style.css`、`src/web/favicon.svg` | 样式与图标 |
| `scripts/accounts.mjs` | 运维脚本：预设或更新账号 |
| `scripts/orders.mjs` | 运维脚本：在数据库中登记新寄养单（系统给号） |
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
| `.ai-delivery/` | 交付平台的目录：系统现状（本文件）、`features/` 下各交付的文档；`.ai-delivery/smoke/` 为平台写入、受保护的冒烟集位置（清单 `index.json`），用于登记端到端冒烟用例 |

## 技术栈和版本

- 运行时：Node.js，要求 `>=22`（`package.json:7-9`）；镜像基于 Node 22（`Dockerfile:1`）。ES 模块，源文件 `.mjs`（`package.json:5`）。
- 包：`plant-boarding`，版本 `0.5.0`，`private: true`（`package.json:2-4`）。
- 运行依赖：`pg` `8.23.1`（PostgreSQL 客户端；`package.json:18-20`，锁文件 `package-lock.json`）。
- 开发依赖：`@playwright/test` `1.65.1`（端到端测试；`package.json:21-23`）。
- 数据库：PostgreSQL（`src/db/pool.mjs`；依赖声明 `docs/dependencies.json`，容器镜像版本见该文件）。
- 单元与集成测试框架：Node.js 内置 `node:test`（`package.json:11`、`package.json:15`）。
- 密码哈希、令牌、时钟比较只用 Node 内置 `node:crypto`（`src/auth/passwords.mjs:3`、`src/auth/sessions.mjs:3`、`src/server/clock.mjs:4`）。
- 前端：浏览器原生 ES 模块，没有框架和打包；日期显示用浏览器自带 `Intl.DateTimeFormat`（`src/web/js/format.mjs:1-4`）。

## 构建、运行、测试命令

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `npm ci` | 安装依赖 | `README.md:33` |
| `npm start` | 即 `node src/server/main.mjs`，启动网页服务，监听 `PORT`（缺省 8080） | `package.json:12`；`src/server/main.mjs:20-21` |
| `npm test` | 单元测试 `node --test tests/`，不连库 | `package.json:11`；`README.md:89` |
| `npm run check` | 静态检查：`src/` `scripts/` `tests/` `tests-integration/` `e2e/` 下每个 `.mjs` 语法检查；`docs/*.json`、`package.json` 与当前 Feature 目录的 `runtime/deployment.json` 为合法 JSON；`src/` 中没有疑似写死的口令 | `package.json:13`；`scripts/check.mjs:1-4` |
| `npm run build` | 构建检查（项目没有编译步骤）：服务与领域模块能导入，页面引用的静态文件与脚本导入都存在 | `package.json:14`；`scripts/build-check.mjs:1` |
| `npm run test:integration` | 集成测试 `node --test --test-concurrency=1 tests-integration/`，连 `AIDH_DEP_DB_*` 指向的库 | `package.json:15`；`README.md:92` |
| `npm run test:e2e` | 端到端测试 `npx playwright test`，对着 `AIDH_SERVICE_WEB_URL`，需要 `AIDH_SECRET_TEST_HOOK_TOKEN` | `package.json:16`；`playwright.config.mjs:1`；`e2e/support.mjs:7-9` |
| `docker build`（`Dockerfile`） | 镜像只装运行依赖，复制 `src/`、`scripts/`，以 `node` 用户运行 `node src/server/main.mjs`，暴露 8080 | `Dockerfile:1-10` |

## 外部依赖和配置

| 名字 | 用途 | 出处 |
| --- | --- | --- |
| PostgreSQL（依赖名 `db`） | 保存寄养单、盆栽、取回通知、参展暂停、转苗圃记录、单号流水、结算、账号、会话 | `docs/dependencies.json`；`src/db/pool.mjs`；`src/db/schema.sql` |
| `AIDH_DEP_DB_ADDRESS` | 数据库地址（`主机:端口`，未写端口时用 5432） | `src/db/pool.mjs:8-16` |
| `AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | 库名、用户名、口令；四项缺任一项时连接池创建失败、服务不启动 | `src/db/pool.mjs:8-16`；`src/server/main.mjs:22-23`、`36-39` |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃所在地的 IANA 时区，用来确定“今天”；缺失或不合法时服务不启动 | `src/server/main.mjs:18-19`；`src/domain/dates.mjs:40-55` |
| `AIDH_SECRET_TEST_HOOK_TOKEN` | 只供测试：服务拿到它时开放 `/api/test/` 入口与测试时钟请求头（见“只供测试的入口与开关”） | `src/server/main.mjs:25`；`src/server/clock.mjs:11-17` |
| `PORT` | 监听端口，可选，缺省 8080，须为 1–65535 的整数 | `src/server/main.mjs:20-21` |
| `NODE_ENV` | 镜像中设为 production；代码中不读取 | `Dockerfile:7` |
| `AIDH_SERVICE_WEB_URL` | 端到端测试与测试环境准备命令的被测地址 | `playwright.config.mjs:13`；`scripts/test-env-setup.mjs:4` |
| `AIDH_SECRET_VERIFY_FRONT_PASSWORD`、`AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD` | 核验用“前台”“主管”账号的密码，由测试环境准备命令读取 | `scripts/test-env-setup.mjs:6-9`；`docs/deployment.json` 的 `testIdentities` |

- 连接池：最多 5 个连接，连接超时 10 秒，空闲 30 秒释放；空闲连接出错不让进程崩溃（`src/db/pool.mjs:21-31`）。`date` 列按原样返回 `YYYY-MM-DD` 字符串（`src/db/pool.mjs:5-6`）。
- 启动时在 advisory lock 下执行 `src/db/schema.sql`，可重复执行，只建不删：建表用 `CREATE TABLE IF NOT EXISTS`，加列用 `ADD COLUMN IF NOT EXISTS`，约束先查 `pg_constraint` 再加，外键改为 `ON UPDATE CASCADE` 时跳过已改过的（`src/db/migrate.mjs:1-20`；`src/server/main.mjs:23`；`src/db/schema.sql:69-86`、`127-142`）。
- 日志：标准输出 JSON 行 `{"time","level","event",…}`，级别 info / warn / error / fatal；字段名匹配 `pass|cookie|token|secret|body|authorization`（不分大小写）的一律丢弃（`src/server/log.mjs:1-19`）。每个请求记 `http.request`（方法、路由模板、状态码、耗时）；未处理异常记 `http.unhandled_error`；数据库不可用记 `db.unavailable`（60 秒内最多一次）；登录记 `auth.login`（只记 `ok` / `rejected`）（`src/server/app.mjs:65-78`、`137-152`；`src/server/routes/session.mjs:33-38`）。请求体（含作废原因）不进日志。部署声明以 `level` 为 `error`、`fatal` 作为错误日志规则（`docs/deployment.json` 的 `operations.errorLogRules`）。
- 部署：一个服务 `web`，用 `Dockerfile` 构建，健康检查路径 `/healthz`，测试环境准备命令 `node scripts/test-env-setup.mjs`（`docs/deployment.json`）。

## 对外接口

对外接口有三类：网页服务的 HTTP 接口（`/api/v1`）与页面路由、业务核心模块 `src/orders.mjs` 的导出函数、运维脚本。接口契约的说明文档是 `docs/api.md`；下面按代码写。

### HTTP 共同约定

- 路由表由 `sessionRoutes`、`orderRoutes`、`actionRoutes`、`testHookRoutes`、`pageRoutes` 合成；路径匹配而方法不符时 405 `method_not_allowed`，路径不匹配 404 `not_found`（`src/server/app.mjs:23-41`、`85-91`）。因此 `PUT`、`PATCH`、`DELETE /api/v1/orders/{id}` 与 `PUT`、`DELETE /api/v1/orders/{id}/pauses/{seq}` 都是 405，没有修改单号的接口（`src/server/routes/orders.mjs:103-111`；`src/server/routes/actions.mjs:115-122`）。
- 请求与响应体为 JSON；读请求体的写操作只接受 `Content-Type: application/json`，否则 415 `unsupported_media_type`；请求体上限 64 KB，超出 413 `payload_too_large`；不是合法 JSON 或不是 JSON 对象 400 `invalid_body`（`src/server/http.mjs:3`、`30-56`）。请求体内容忽略的写操作（转待处置、撤销暂停）同样只接受 `application/json`（`src/server/routes/actions.mjs:52-59`）。
- 所有 JSON 响应带 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`（`src/server/http.mjs:14`）；页面另带 `Content-Security-Policy: default-src 'self'`；`/assets/*` 为 `Cache-Control: no-cache`（`src/server/routes/pages.mjs:7-12`、`53-73`）。
- 日期为 `YYYY-MM-DD` 字符串；金额、单价、盆径为十进制字符串（`src/server/views.mjs:68-76`；`src/domain/billing.mjs:75-103`；`docs/api.md:9`）。
- 错误体：`{ "error": { "code", "message", … } }`；查询参数错误另带 `params: [{ name, reason }]`；请求体字段错误另带 `fields: [{ name, code, message, args? }]`（`args` 为页面组织提示用的日期、天数等）；出园与续寄预览的 400 另带 `context: { checkIn, today, pause? }`；转待处置条件不满足另带 `transfer`；其他附加字段见错误码表（`src/server/http.mjs:26-28`；`src/server/app.mjs:114-120`；`src/server/routes/orders.mjs:61-81`；`src/server/routes/actions.mjs:33-42`）。查询参数的错误体不回显参数原值（`src/server/query.mjs:1-2`；`src/domain/listing.mjs:10-15`）。
- 未处理的异常返回 500 `internal_error`，消息固定为“系统出错了，请稍后再试。”（`src/server/app.mjs:137-144`）。
- 查询参数：每个 `/api/v1`、`/api/test` 接口只认列出的参数名；出现未列出的参数名（`unknown`）、同一参数出现不止一次（`duplicated`）、空值（`empty`）一律 400 `invalid_query`，`params` 列出参数名与原因（`src/server/query.mjs:1-32`；`src/server/app.mjs:114-120`）。列表、出园预览、续寄预览自行做同样的校验并另加取值校验（`src/domain/listing.mjs:18-43`；`src/server/routes/orders.mjs:61-81`）。页面路由、`/healthz`、`/assets/*` 不校验查询参数（`src/server/routes/pages.mjs:31-51` 中 `query: null`；`src/server/app.mjs:65-83`）。
- 登录状态：Cookie `boarding_session`，`HttpOnly`、`SameSite=Lax`、`Path=/`，请求头 `X-Forwarded-Proto` 为 `https` 时加 `Secure`（`src/auth/sessions.mjs:7`；`src/server/http.mjs:70-75`；`src/server/routes/session.mjs:11-13`）。路由的 `auth` 取值：`none`（不查会话）、`optional`（有会话就认）、`api`（没有有效会话 401 `unauthenticated`，消息“请先登录。登录后才能查看寄养单。”）、`page`（没有有效会话 302 到登录页）、`test`（见“只供测试的入口与开关”）（`src/server/app.mjs:103-112`）。会话失效时同时清除 Cookie（`src/server/app.mjs:105`）。
- 写操作的“操作人”（通知记录人、结算人、转待处置人、暂停登记人／修改人／撤销人、作废人、转苗圃人）一律取当前会话账号，“今天”与记录时刻取业务时钟（`src/server/routes/actions.mjs:44-48`）。

### 错误码

| 状态 | `code` | 场合 | 出处 |
| --- | --- | --- | --- |
| 400 | `invalid_query` | 查询参数不合要求 | `src/server/app.mjs:118`；`src/server/routes/orders.mjs:67`、`77`、`89`、`99` |
| 400 | `invalid_body` | 请求体不是 JSON 对象；登录缺账号或密码 | `src/server/http.mjs:47-54`；`src/server/routes/session.mjs:20-23` |
| 400 | `invalid_test_clock` | 测试时钟请求头取值不合格式（只在测试令牌一致时） | `src/server/app.mjs:100-101` |
| 400 | `bad_request` | 请求地址无法解析 | `src/server/app.mjs:129-133` |
| 401 | `unauthenticated` | 未登录或会话失效 | `src/server/app.mjs:106-108` |
| 401 | `invalid_credentials` | 登录失败（账号不存在、密码错、锁定中同一消息） | `src/server/routes/session.mjs:9`、`32-35` |
| 403 | `forbidden` | 非主管转待处置（“只有主管可以转待处置。”）；非主管作废（“只有主管可以作废单子。”） | `src/server/routes/actions.mjs:26`、`102` |
| 404 | `not_found` | 单号不存在；路径不存在；测试入口令牌不一致；还没有结算（“这张单子还没有结算。”）。只读接口（详情、两个预览）收到停用单号时消息为“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}。”，另带 `currentId`、`movedOn` | `src/server/routes/orders.mjs:15-23`、`116`；`src/server/routes/actions.mjs:12`；`src/server/app.mjs:86-98` |
| 404 | `pause_not_found` | 这张单没有这一序号的暂停（序号不是正整数也如此） | `src/server/routes/actions.mjs:20`、`49`；`src/db/repo.mjs:428-429` |
| 405 | `method_not_allowed` | 方法不支持；修改、删除通知（消息“已记录的通知不能删除或修改。”，带 `Allow: POST`） | `src/server/app.mjs:88-90`；`src/server/routes/actions.mjs:63`、`74-77` |
| 409 | `number_retired` | 写操作收到停用单号（转苗圃换号前的号）；带 `currentId`，消息“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}，请按新单号办理。” | `src/server/routes/actions.mjs:13`；`src/db/repo.mjs:289-295` |
| 409 | `order_voided` | 单子已作废：记通知、出园、续寄（含两个预览）、转待处置、登记／修改／撤销暂停、再次作废、转苗圃都如此，消息“这张单子已作废，不能再办理任何业务。” | `src/server/routes/actions.mjs:14`；`src/server/routes/orders.mjs:31-34`；`src/db/repo.mjs:297` |
| 409 | `order_closed` | 单子已结束，不能再出园、续寄、记通知、修改或撤销暂停 | `src/server/routes/orders.mjs:35-38`；`src/server/routes/actions.mjs:15`；`src/db/repo.mjs:298`、`431` |
| 409 | `not_in_custody` | 不是代管的单子转待处置 | `src/server/routes/actions.mjs:17` |
| 409 | `transfer_conditions_unmet` | 转待处置条件不满足，单子保持代管，错误体带 `transfer: { allMet: false, items }` | `src/server/routes/actions.mjs:18`、`40` |
| 409 | `pause_not_allowed` | 待处置、已结束的单子登记暂停；带 `status` | `src/server/routes/actions.mjs:19`；`src/db/repo.mjs:405-408` |
| 409 | `pause_revoked` | 修改或撤销已撤销的暂停 | `src/server/routes/actions.mjs:21` |
| 409 | `pause_locked` | 今天不早于回园日时修改或撤销暂停（“回园日当天及以后不能再修改或撤销。”） | `src/server/routes/actions.mjs:22`；`src/domain/pauses.mjs:60` |
| 409 | `void_not_allowed` | 已续成新单的原单（`reason: "renewed"`，带 `renewedTo`）或已出园结算的单子（`reason: "closed"`）作废 | `src/server/routes/actions.mjs:23-25` |
| 409 | `move_not_allowed` | 待处置、已结束的单子转苗圃；带 `status` | `src/server/routes/actions.mjs:27`；`src/db/repo.mjs:492-495` |
| 409 | `serial_exhausted` | 续寄、转苗圃给号时该苗圃该年的流水已编到 9999；带 `serial: { nursery, year, lastId }`，消息写明续寄或转苗圃没有办理、请联系运维 | `src/server/routes/actions.mjs:28-30`；`src/db/repo.mjs:46-63` |
| 413 | `payload_too_large` | 请求体超过 64 KB | `src/server/http.mjs:42` |
| 415 | `unsupported_media_type` | 写操作不是 `application/json` | `src/server/http.mjs:37`；`src/server/routes/actions.mjs:52-59` |
| 422 | `validation_failed` | 请求体字段不合要求，`fields` 全部列出；测试入口的输入不合要求 | `src/server/routes/actions.mjs:16`、`36-38`；`src/server/routes/test-hooks.mjs:13` |
| 500 | `internal_error` | 未处理的异常 | `src/server/app.mjs:142` |

### 登录与会话接口（`src/server/routes/session.mjs`）

| 方法与路径 | 请求 | 成功响应 | 失败 | 出处 |
| --- | --- | --- | --- | --- |
| `POST /api/v1/session` | `{ "login", "password" }`，都须为非空字符串 | 200 `{ "account": Account }`，设 Cookie | 400 `invalid_body`（`fields` 列出缺的字段名）；401 `invalid_credentials`，消息“账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。” | `src/server/routes/session.mjs:15-43` |
| `DELETE /api/v1/session` | — | 204，删除会话并清 Cookie；没有会话也 204 | — | `src/server/routes/session.mjs:44-50` |
| `GET /api/v1/me` | — | 200 `{ "account": Account, "today" }` | 401 | `src/server/routes/session.mjs:51-56` |

`Account = { login, name, role: "front"|"supervisor", roleLabel: "前台"|"主管" }`（`src/server/views.mjs:10-14`）。

### 寄养单只读接口（`src/server/routes/orders.mjs`）

| 方法与路径 | 请求 | 成功响应 | 失败 | 出处 |
| --- | --- | --- | --- | --- |
| `GET /api/v1/orders` | 查询参数 `status`（`all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided`，缺省 `all`）、`nursery`（须是现有寄养单中出现过的苗圃代码，区分大小写）、`id`（完整单号精确匹配，与当前单号或任一曾用单号相同即匹配）、`page`（正整数，不超过总页数，缺省 1） | 200 `{ today, rules: RulesView, counts, nurseries, page, pageSize, total, totalPages, from, to, items: [OrderRow] }`；`rules` 为今天适用的版本；`counts` 按苗圃、单号条件统计各状态（含 `voided`）数与 `all`，不受状态条件影响 | 400 `invalid_query`，原因 `not_allowed`、`not_found`、`not_integer`、`out_of_range`、`unknown`、`duplicated`、`empty`，全部列出；消息“列表条件不合要求：…” | `src/server/routes/orders.mjs:84-102`、`100`；`src/server/views.mjs:78-81`；`src/domain/listing.mjs:5-85`；`src/db/repo.mjs:230-264` |
| `GET /api/v1/orders/{id}` | 无查询参数 | 200 `{ today, order, permissions }`，见下 | 404（停用单号带 `currentId`、`movedOn`） | `src/server/routes/orders.mjs:103-111`；`src/server/views.mjs:90-156` |
| `GET /api/v1/orders/{id}/settlement` | 无查询参数 | 200 `{ settlement: Settlement }`，确认时保存的结算原样返回，另加 `rules: SettlementRules`（按保存的出园日与该单有效暂停在读取时算出，不写库） | 404“这张单子还没有结算。” | `src/server/routes/orders.mjs:112-121`；`src/db/repo.mjs:266-269`；`src/domain/billing.mjs:106-113` |
| `GET /api/v1/orders/{id}/checkout-preview` | 查询参数 `checkOut`，缺省为今天 | 200 `{ settlement }`（`kind: "preview"`，带 `rules`，按 `checkOut` 选版本），不写库 | 判断顺序：404（停用单号带 `currentId`）→ 409 `order_voided` → 409 `order_closed` → 400 `invalid_query`（`invalid_date`、`before_check_in`、`after_today`、`in_pause` 或 `empty`、`duplicated`、`unknown`，带 `context`；`in_pause` 时 `context.pause = { startsOn, returnsOn }`） | `src/server/routes/orders.mjs:25-81`、`122-131` |
| `GET /api/v1/orders/{id}/renewal-preview` | 查询参数 `renewOn`，缺省为今天 | 200 `{ settlement, newOrderDefaults: { nursery, orderedOn, checkIn, pots, numberRule: { nursery, year } } }`；`settlement` 带 `rules`，按 `renewOn` 选版本；`newOrderDefaults.pots[].isLarge` 按今天适用的版本判断；`numberRule` 只说明新单号的苗圃与年份（年份取续寄日），不给具体单号 | 同出园预览（参数名 `renewOn`） | `src/server/routes/orders.mjs:132-147` |

### 寄养单写操作接口（`src/server/routes/actions.mjs`、`src/db/repo.mjs`）

每个事务先 `SELECT … FOR UPDATE` 锁住单子；单号不存在而是停用单号时 409 `number_retired`，都不是时 404（`src/db/repo.mjs:289-295`）。下表“顺序”是同一请求有多个拒绝理由时返回第一个的判断顺序。

| 方法与路径 | 请求 | 成功响应 | 顺序与失败 | 出处 |
| --- | --- | --- | --- | --- |
| `POST /api/v1/orders/{id}/notices` | `{ "date" }`，其他字段忽略 | 201 `{ notice: { date, counted, recordedByName } }` | 404／`number_retired` → `order_voided` → `order_closed` → 422（`date`：`invalid_date`、`after_today`、`before_check_in`、`duplicate_date`） | `src/server/routes/actions.mjs:66-73`；`src/db/repo.mjs:301-315`；`src/domain/rules.mjs:7-14` |
| `PUT`、`PATCH`、`DELETE` `…/notices`、`…/notices/{date}` | — | — | 一律 405 | `src/server/routes/actions.mjs:74-77` |
| `POST /api/v1/orders/{id}/checkout` | `{ "checkOut" }` | 201 `{ settlement }`（`kind: "checkout"`，带 `rules`）；事务内重新校验与计算，写出园日与结算（库中保存的结算不含 `rules`） | 404／`number_retired` → `order_voided` → `order_closed`（含重复确认）→ 422（`checkOut`：`invalid_date`、`before_check_in`、`after_today`、`in_pause`，`in_pause` 带 `args: { startsOn, returnsOn }`） | `src/server/routes/actions.mjs:78-85`；`src/db/repo.mjs:328-341`；`src/domain/rules.mjs:17-46` |
| `POST /api/v1/orders/{id}/renewal` | `{ "renewOn", "newPickupDate" }`；带 `newOrderId` 键（不论取值）即 422 | 201 `{ settlement, newOrder: { id } }`；一个事务内：校验 → 给号（原单苗圃、续寄日年份）→ 原单按续寄日结算（`kind: "renewal"`，响应中带按续寄日选出的 `rules`，库中不存）并写出园日 → 插入新单 | 404／`number_retired` → `order_voided` → `order_closed` → 422（`renewOn`：`invalid_date`、`before_check_in`、`after_today`、`in_pause`；`newOrderId`：`not_allowed`“新寄养单号由系统给出，不能填写。”；`newPickupDate`：`invalid_date`、`not_after_renew_on`；全部列出）→ 409 `serial_exhausted`（整体回滚，原单不结算） | `src/server/routes/actions.mjs:86-94`；`src/db/repo.mjs:344-371`；`src/domain/rules.mjs:49-63` |
| `POST /api/v1/orders/{id}/transfer` | 请求体内容忽略 | 200 `{ order: { id, status, transferInfo: { on, byName } } }` | 415 → 404（单号不存在、也不是停用单号）→ 403 `forbidden` → `number_retired` → `order_voided` → 409 `not_in_custody` → 事务内按今天重算条件，不满足 409 `transfer_conditions_unmet` | `src/server/routes/actions.mjs:95-106`；`src/db/repo.mjs:374-392` |
| `POST /api/v1/orders/{id}/pauses` | `{ "startsOn", "returnsOn" }` | 201 `{ pause: Pause }` | 404／`number_retired` → `order_voided` → 409 `pause_not_allowed` → 422（见下） | `src/server/routes/actions.mjs:107-114`；`src/db/repo.mjs:401-422`；`src/domain/pauses.mjs:116-153` |
| `PATCH /api/v1/orders/{id}/pauses/{seq}` | `{ "returnsOn" }`，开始日不能改 | 200 `{ pause: Pause }`，记修改日期与修改人 | 404／`number_retired` → 404 `pause_not_found` → `order_voided` → `order_closed` → `pause_revoked` → `pause_locked` → 422（见下） | `src/server/routes/actions.mjs:115-122`；`src/db/repo.mjs:425-449`；`src/domain/pauses.mjs:56-62`、`156-181` |
| `POST /api/v1/orders/{id}/pauses/{seq}/revoke` | 请求体内容忽略 | 200 `{ pause: Pause }`（`state: "revoked"`），记撤销日期与撤销人 | 415 → 同修改回园日（没有 422） | `src/server/routes/actions.mjs:123-130`；`src/db/repo.mjs:451-461` |
| `POST /api/v1/orders/{id}/void` | `{ "reason" }` | 200 `{ order: { id, status, voidInfo: { on, byName, reason } } }` | 404／`number_retired` → `order_voided` → 409 `void_not_allowed`（先 `renewed` 后 `closed`）→ 403 `forbidden` → 422（`reason`：`required`“请填写作废原因。”、`too_long`“作废原因最多 200 字，现在 {n} 字。”） | `src/server/routes/actions.mjs:131-138`；`src/db/repo.mjs:466-483`；`src/domain/rules.mjs:65-96` |
| `POST /api/v1/orders/{id}/move` | `{ "toNursery" }` | 200 `{ order: { id, nursery, formerId } }`；`id_source` 为 `system` 的单子换号，`formerId` 为原单号；`legacy` 的单子不换号，`formerId: null` | 404／`number_retired` → `order_voided` → 409 `move_not_allowed` → 422（`toNursery`：`required`“请选择转入苗圃。”、`same_nursery`“转入苗圃不能是当前苗圃。”、`not_allowed`“只能选择系统中已有的苗圃。”）→ 409 `serial_exhausted`（单子不变） | `src/server/routes/actions.mjs:139-146`；`src/db/repo.mjs:487-515`；`src/domain/rules.mjs:79-84` |

登记暂停的 422 `fields`（几项同时不合要求时全部列出，按此顺序；`message` 中的日期为 `YYYY-MM-DD`）（`src/domain/pauses.mjs:116-153`）：

| `name` | `code` | 条件 | `args` |
| --- | --- | --- | --- |
| `startsOn` | `invalid_date` | 开始日期不是有效日期 | — |
| `returnsOn` | `invalid_date` | 回园日期不是有效日期 | — |
| `startsOn` | `before_check_in` | 开始日期早于进园日 | `{ checkIn }` |
| `returnsOn` | `before_start` | 回园日期早于开始日期 | — |
| `returnsOn` | `too_long` | 首尾共超过 14 天，消息“单次暂停不能超过 14 天（首尾都算），现在是 {n} 天。” | `{ days }` |
| `startsOn` | `overlap` | 与某次有效暂停有任一天重叠（每次重叠各一条） | `{ startsOn, returnsOn }`（已登记的那次） |
| `startsOn` | `year_limit` | 这张单开始日在同一年的有效暂停已有 2 次 | `{ year }` |
| `startsOn` | `status_regress` | 前 6 项都没有问题时才查：加上这次暂停会让单子从代管退回待取，或从待处置退回代管 | `{ from: "custody", to: "awaiting_pickup", custodyStart }` 或 `{ from: "pending_disposal", to: "custody", earliestOn, transferredOn }` |

修改回园日的 422（`name` 都是 `returnsOn`）：`invalid_date`（有它时不再查别的）、`before_start`、`too_long`、`overlap`，前几项都没有问题时再查 `status_regress`（`src/domain/pauses.mjs:156-181`）。

接口返回的数据形状（`src/server/views.mjs`）：

- `OrderRow = { id, nursery, checkIn, pickupDate, checkOut, potCount, renewedFrom, status: StatusView, lastNoticeDate, noticeCount, idSource: "system"|"legacy", activePause: { startsOn, returnsOn }|null, foundBy: { formerId, movedOn, currentId }|null }`；`activePause` 只在今天落在某次有效暂停中、且单子未结束未作废时给出；`foundBy` 只在按曾用单号查到时给出（`src/server/views.mjs:26-49`；`src/db/repo.mjs:241-258`）。
- `StatusView = { code, label, … }`：在养带 `daysToPickup`；待取带 `overdueDays` 与 `daysToCustody`（代管开始日减今天的天数），代管开始日被暂停顺延时另带 `postponedDays`；代管带 `custodyDay` 与 `transferable`（三条转待处置条件是否全部满足）；待处置带 `transferredOn`、`transferredByName`；已结束带 `checkOut`；已作废（`code: "voided"`）带 `voidedOn`、`voidedByName`（`src/domain/status.mjs:43-71`；`src/server/views.mjs:17-23`）。
- 详情 `order`：`id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`checkOut`、`pots: [{ seq, diameterCm, dailyPrice, isLarge }]`（`isLarge` 按该单适用版本的大盆界线）、`rules: OrderRules`、`custodyStartChange: { current, previous }|null`、`renewedFrom`、`renewedTo`、`status`、`timeline`、`notices: [{ date, counted, recordedByName }]`（按日期升序）、`transfer`（待取、代管时有值：`{ allMet, items }`，其余为 `null`）、`transferInfo`、`settlementSummary`（已结束时：`careDays`、`minimumFillDays`、`surchargeDays`、`total`，有暂停日时另带 `pauseDays`）、`idSource`、`formerIds: [{ id, movedOn }]`、`moves: [{ seq, on, byName, fromNursery, toNursery, formerId, newId }]`、`pauses: [Pause]`（含已撤销，按开始日、序号排序）、`pauseCounts`（`{ 年份: 有效暂停次数 }`，按开始日所在年份）、`activePause`、`voidInfo: { on, byName, reason }|null`、`moveTargets`（现有寄养单中出现过的苗圃代码去掉当前苗圃，升序）（`src/server/views.mjs:68-76`、`90-139`；`src/domain/transfer.mjs:20-26`；`src/db/repo.mjs:185-207`、`224-227`、`272-283`）。
- 口径版本的形状（`src/domain/rule-versions.mjs:25-35`；`src/domain/billing.mjs:106-113`；`src/server/views.mjs:78-87`；`src/domain/status.mjs:32-41`）：
  - `RulesView = { version: 1|2, name, shortName, effectiveFrom: "2027-03-01", largePotCm: 40|35, custodyFromDay: 8|6 }`，`name` 为“老口径（第 1 版）”或“新口径（第 2 版，2027 年 3 月 1 日起）”，`shortName` 为“第 1 版”或“第 2 版”（`src/domain/rule-versions.mjs:10-11`）；
  - `SettlementRules = RulesView + { custodyStart }`：按结算日期（出园日或续寄日）选版本，`custodyStart` 为该版下本单的代管开始日（按有效暂停顺延）；
  - `OrderRules = RulesView + { basis: "checkOut"|"today", custodyStart }`：已结束的单子按出园日（`checkOut`），其余（含已作废）按今天（`today`）；
  - `custodyStartChange`：今天不早于 2027-03-01、约定取回日早于 2027-03-01、未作废、未结束、未转待处置时给出 `{ current, previous }`（第 2 版与第 1 版下的代管开始日，都按有效暂停顺延），否则 `null`。
- `timeline`：五个状态各一项，`state` 为 `passed`／`current`／`future`／`skipped`，带 `since`；代管项被暂停顺延时带 `postponedDays`；在养、待取时代管项（`future`）带 `expectedOn`（预计代管开始日）；已作废的单子五项都是 `{ state: "inactive", since: null }`（`src/domain/status.mjs:74-108`）。
- `Pause = { seq, startsOn, returnsOn, days, state: "upcoming"|"active"|"returned"|"revoked", registeredOn, registeredByName, modifiedOn, modifiedByName, revokedOn, revokedByName, editDeniedReason: null|"voided"|"closed"|"revoked"|"returned" }`（`src/server/views.mjs:51-66`；`src/domain/pauses.mjs:20-25`、`56-62`）。
- 详情 `permissions`（`src/server/views.mjs:94-109`、`140-154`）：
  - `canCheckout`、`canRenew`、`canNote`：未结束且未作废；`actionsDeniedReason` 为 `voided`、`closed` 或 `null`。
  - `canTransfer`：代管且当前账号是主管；`transferDeniedReason` 为 `status`（不是代管）、`role`（代管但不是主管）或 `null`。
  - `canPause`：在养、待取、代管；`pauseDeniedReason` 为 `voided`、`status` 或 `null`。
  - `canVoid`：`voidDeniedReason` 按 `voided` → `renewed`（另给 `voidRenewedTo`）→ `closed` → `role` 取第一个，都不是时可作废（`src/domain/rules.mjs:90-96`）。
  - `canMove`：`moveDeniedReason` 为 `voided`、`status`（待处置、已结束）、`no_target`（没有其他苗圃）或 `null`。
- 转待处置条件项 `TransferItem = { key: "custody_days"|"notice_count"|"notice_span", result: "met"|"unmet"|"undetermined", … }`：`custody_days` 带 `custodyDay`，未满足时带 `earliestOn`（待取的单子 `custodyDay` 为 0、`result` 恒为 `unmet`，`allMet` 恒为 `false`）；`notice_count` 带 `validCount`、`ignoredDates`；`notice_span` 有效通知不足 2 次时为 `undetermined`（带 `validCount`），否则带 `first`、`last`、`spanDays`（`src/domain/transfer.mjs:24-52`）。
- `Settlement = { orderId, kind: "preview"|"checkout"|"renewal", checkIn, pickupDate, checkOut, careDays, minimumFillDays, surchargeDays, pots: [{ seq, diameterCm, dailyPrice, multiplier: "1"|"1.5", isLarge, normal, custodySurcharge, disposalSurcharge, minimumFill（各为 { days, unitPrice }）, amount, pause?: { days } }], potsSum, total, pauseDays?, ranges: [{ from, to, days, type }], daily: [{ date, fillIndex, type, amounts }], rules?: SettlementRules }`；`rules` 只在接口响应中附上，确认时写入 `settlements.detail` 的对象不含它；`type` 为 `normal`、`custody_surcharge`、`disposal_surcharge`、`minimum_fill`（保底补足的天 `date` 为 `null`，带 `fillIndex`）、`pause`（暂停日，各盆金额为 0）；`pauseDays` 与 `pots[].pause` 只在进园日（不含）到出园日（含）之间有暂停日时出现（`src/domain/billing.mjs:24-104`）。

### 页面路由与其他路径（`src/server/routes/pages.mjs`、`src/server/app.mjs`）

| 路径（GET） | 内容 | 未登录时 | 出处 |
| --- | --- | --- | --- |
| `/login` | 登录页；已登录时 302 到 `safeNext(next)` | 正常显示 | `src/server/routes/pages.mjs:32-38` |
| `/` | 302 到 `/orders` | 302 到 `/login?reason=required` | `src/server/routes/pages.mjs:39`、`75-79` |
| `/orders`、`/orders/{id}`、`/orders/{id}/checkout`、`/orders/{id}/settlement`、`/orders/{id}/renew`、`/orders/{id}/transfer`、`/orders/{id}/pauses/new`、`/orders/{id}/pauses/{seq}/edit`、`/orders/{id}/pauses/{seq}/revoke`、`/orders/{id}/void`、`/orders/{id}/move` | 页面骨架（不含寄养单数据，数据由页面脚本经 `/api/v1` 取得） | 302 到 `/login?reason=required&next=…` | `src/server/routes/pages.mjs:1`、`40-50`、`75-79` |
| `/assets/style.css`、`/assets/favicon.svg`、`/assets/js/{名称}.mjs` | 静态文件，不要求登录 | — | `src/server/routes/pages.mjs:53-73`；`src/server/app.mjs:79-83` |
| `/healthz` | 能执行 `SELECT 1` 时 200 `{"status":"ok"}`，否则 503 `{"status":"unavailable"}`；不要求登录 | — | `src/server/app.mjs:65-78` |

`safeNext`：只接受以 `/` 开头、第二个字符不是 `/` 或 `\`、不含控制字符的站内地址，其余一律 `/orders`（`src/web/js/redirect.mjs:1-11`）。

### 业务核心模块 `src/orders.mjs`

导出函数与行为：

- `createStore()`：返回 `{ orders: Map }`，键为寄养单号（`src/orders.mjs:5-7`）。
- `createOrder(store, input)`：先按 `check` 校验，再查单号是否已存在；保存 `input` 的浅拷贝，`checkOut` 强制为 `null`，`pots` 每项再浅拷贝；`input` 中其他字段原样保存；返回保存的对象本身。单号由调用方给出（`src/orders.mjs:41-49`）。
- `findOrder(store, id)`：返回存储中的同一对象，不存在时 `null`（`src/orders.mjs:51-53`）。
- `listOrders(store, nursery)`：`nursery` 为假值时返回全部，否则精确匹配；按插入顺序，返回新数组、元素为存储中的同一对象（`src/orders.mjs:55-57`）。
- `validateOrderInput(input)`：即内部函数 `check`（先查 `id`，再调 `validateOrderFields`），不合要求时抛出 `Error`（`src/orders.mjs:9-14`、`59`）。
- `validateOrderFields(input)`：除单号外的同一套校验（`src/orders.mjs:17-39`）。

错误一律抛出 `Error`，没有错误码。校验自上而下，遇到第一个不合要求的条件即抛出：

| 条件 | 消息 | 出处 |
| --- | --- | --- |
| `id` 为假值（只在 `check`） | `缺少 id` | `src/orders.mjs:10-12` |
| `nursery`、`orderedOn`、`checkIn`、`pickupDate` 任一为假值 | `缺少 {字段名}` | `src/orders.mjs:18-22` |
| `orderedOn`、`checkIn`、`pickupDate` 任一不匹配 `/^\d{4}-\d{2}-\d{2}$/` | `{字段名} 不是 YYYY-MM-DD 格式` | `src/orders.mjs:3`、`23-27` |
| `pickupDate` 按字符串比较小于 `checkIn` | `约定取回日不能早于进园日` | `src/orders.mjs:28-30` |
| `pots` 不是数组或为空 | `至少要有一盆` | `src/orders.mjs:31-33` |
| 任一盆 `diameterCm > 0` 或 `dailyPrice > 0` 不成立 | `每盆要有大于 0 的盆径和日单价` | `src/orders.mjs:34-38` |
| 存储中已有同一 `id`（只在 `createOrder`） | `寄养单 {id} 已存在` | `src/orders.mjs:43-45` |

该模块的数据只在调用方进程内存中，与网页服务的数据库互不相通；网页服务不调用 `createOrder`、`findOrder`、`listOrders`、`createStore`，只复用 `validateOrderInput`、`validateOrderFields`（`src/db/repo.mjs:4`、`78-95`；`README.md:84`）。

### 持久化登记与给号（`src/db/repo.mjs`、`src/domain/numbering.mjs`）

- `createOrder(pool, input)`：供运维脚本 `scripts/orders.mjs` 与测试入口 `POST /api/test/orders`（不带 `id` 时）共用。输入带 `id` 键时抛 `OrderInputError`“单号由系统给出，不能传入单号（请去掉 id）。”；其余先调用 `validateOrderFields`，规则与消息同上表；另外拒绝格式对但不是真实日历日的日期（消息仍为 `{字段名} 不是 YYYY-MM-DD 格式`），要求 `nursery` 为字符串（否则 `缺少 nursery`），盆径、日单价须为非负十进制数或十进制字符串（否则 `每盆要有大于 0 的盆径和日单价`）。通过后在一个事务内按苗圃与下单日期给号并插入，`id_source` 为 `system`；流水编满时抛 `SerialExhaustedError`。返回 `{ id }`（`src/db/repo.mjs:76-126`）。
- `createLegacyOrder(pool, input)`：只供测试入口带 `id` 时使用，按给定单号建 `id_source` 为 `legacy` 的单子，校验用 `validateOrderInput` 加上面的日历、字符串、十进制规则；单号重复时 `寄养单 {id} 已存在`（`src/db/repo.mjs:128-138`）。
- 单号格式：`JY` + 年份后两位 + 苗圃代码（原样，不做大小写或长度处理）+ 四位流水，例如苗圃 `QS`、2027 年第 1 号为 `JY27QS0001`；年份取下单日期（续寄的新单取续寄日，转苗圃取这张单原来的下单日期）（`src/domain/numbering.mjs:3-12`；`src/db/repo.mjs:121`、`355`、`501`）。
- 给号 `allocateOrderId(client, nursery, date)`：在调用方事务内锁住表 `order_serials` 中“苗圃 + 年份”的一行（没有时先插入 0），从已用到的流水 `last_serial` 的下一个号开始找，跳过已被任一寄养单占用或作为转苗圃停用单号记录过的号，找到后把 `last_serial` 更新为该号；编到 9999 仍没有可用号时返回 `serial_exhausted`，不改任何数据。流水不回退：作废、转苗圃停用的号不再给出（`src/db/repo.mjs:42-63`；`src/db/schema.sql:120-125`）。

### 运维脚本（在服务容器内执行，读同样的 `AIDH_DEP_DB_*` 变量，执行前先建表）

| 命令 | 作用 | 出处 |
| --- | --- | --- |
| `node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front\|supervisor` | 新建或更新账号的姓名、角色、密码；密码从标准输入读一行，不进命令行参数、不打印；不改连续输错次数与锁定；成功输出“已新建账号 …”或“已更新账号 …”，参数不对退出码 2，保存失败退出码 1 且只输出错误类名 | `scripts/accounts.mjs:1-58`；`src/db/repo.mjs:525-533` |
| `node scripts/orders.mjs create < order.json` | 从标准输入读一个 JSON 对象（`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`pots`，不能带 `id`），按持久化登记规则登记新寄养单并由系统给号；成功输出“已登记 {系统给出的单号}”；输入不合要求、带了 `id`、流水编满时输出消息、退出码 1；标准输入不是 JSON 对象时退出码 2；其他错误只输出“登记失败：{错误类名}”、退出码 1 | `scripts/orders.mjs:1-45`；`README.md:59-83` |

## 数据模型

网页服务的数据存在 PostgreSQL，全部表定义在 `src/db/schema.sql`（启动时执行，只建不删、可重复执行；`src/db/schema.sql:1`、`67`）。读写都在 `src/db/repo.mjs`。

| 表 | 是什么 | 主要字段与约束 | 出处 |
| --- | --- | --- | --- |
| `orders` | 寄养单 | 主键 `id`（单号）；`nursery`、`ordered_on`、`check_in`、`pickup_date`（`pickup_date >= check_in`）；`check_out` 出园日（空表示未结束）；`renewed_from` 续自的原单号（唯一、外键指向 `orders`）；`transferred_on`、`transferred_by_login`、`transferred_by_name` 转待处置的日期与操作人；`created_at`；`id_source` 单号来源（`legacy` 或 `system`，缺省 `legacy`，加列时已有的行都为 `legacy`）；`voided_on`、`voided_by_login`、`voided_by_name`、`void_reason` 作废日期、操作人与原因（原因 1–200 字，作废日期与原因同时有或同时没有）；按 `nursery` 建索引 | `src/db/schema.sql:3-16`、`69-86` |
| `order_pots` | 寄养单的盆栽 | 主键 `(order_id, seq)`；`diameter_cm`、`daily_price` 为 `numeric` 且大于 0；随寄养单级联删除 | `src/db/schema.sql:18-24` |
| `pickup_notices` | 取回通知记录 | 主键 `(order_id, notice_date)`（同一单同一天只有一条）；`recorded_by_login`、`recorded_by_name`、`recorded_at`；随寄养单级联删除 | `src/db/schema.sql:26-33` |
| `settlements` | 结算结果（每单至多一条） | 主键 `order_id`；`kind` 为 `checkout` 或 `renewal`；`check_out`、`care_days`、`minimum_fill_days`、`surcharge_days`、`pots_sum`、`total`（`numeric(12,1)`）；`detail`（`jsonb`，确认时的完整 `Settlement` 对象，有暂停日时含 `pauseDays`，不含口径版本 `rules`）；`settled_at`、`settled_by_login`、`settled_by_name`；随寄养单级联删除 | `src/db/schema.sql:35-48`；`src/db/repo.mjs:317-326` |
| `order_pauses` | 参展暂停记录（含已撤销） | 主键 `(order_id, seq)`；`starts_on`、`returns_on`（`returns_on >= starts_on` 且相差不超过 13 天）；`registered_on`、`registered_at`、`registered_by_login`、`registered_by_name`；`modified_on`、`modified_by_*` 最近一次修改回园日；`revoked_on`、`revoked_by_*` 撤销（`revoked_on` 非空即已撤销）；随寄养单级联删除、随单号级联更新 | `src/db/schema.sql:88-104` |
| `order_moves` | 转苗圃记录 | 主键 `(order_id, seq)`；`moved_on`、`moved_at`、`moved_by_login`、`moved_by_name`；`from_nursery`、`to_nursery`（两者不同）；`former_id`（停用的原单号，唯一）与 `new_id`（换后的单号）同时有或同时没有（不换号时都为空）；随寄养单级联删除、随单号级联更新 | `src/db/schema.sql:106-118` |
| `order_serials` | 单号流水 | 主键 `(nursery, year)`；`last_serial` 已用到的流水（0–9999） | `src/db/schema.sql:120-125` |
| `accounts` | 登录账号 | 主键 `login`；`name`；`role` 为 `front` 或 `supervisor`；`password_hash`（只存哈希）；`failed_count` 连续输错次数；`locked_until` 锁定到的时刻；`created_at` | `src/db/schema.sql:50-58` |
| `sessions` | 登录会话 | 主键 `token_hash`（会话令牌的 SHA-256）；`login`（外键，随账号级联删除）；`created_at`、`last_seen_at` | `src/db/schema.sql:60-65`；`src/auth/sessions.mjs:9-16` |

- 指向 `orders(id)` 的外键（`order_pots`、`pickup_notices`、`settlements`、`orders.renewed_from`、`order_pauses`、`order_moves`）都是 `ON UPDATE CASCADE`，转苗圃换号时直接改 `orders.id`，关联数据随之改号（`src/db/schema.sql:89`、`107`、`127-142`；`src/db/repo.mjs:506`）。
- 寄养单的状态不存库，每次按“今天”由 `voided_on`、`check_out`、`transferred_on`、`pickup_date` 与有效暂停算出（`src/domain/status.mjs:43-71`）。口径版本也不存库、没有对应的表或列，每次按日期算出（`src/domain/rule-versions.mjs:1-2`；`src/db/schema.sql` 中没有版本列）。续成的新单号由 `renewed_from` 反查得到（`src/db/repo.mjs:147-149`）。有效暂停即 `revoked_on` 为空的暂停（`src/db/repo.mjs:196-198`）。
- 改动单子的事务（记通知、出园、续寄、转待处置、登记／修改／撤销暂停、作废、转苗圃）先 `SELECT … FOR UPDATE` 锁住单子再判断（`src/db/repo.mjs:1-2`、`186`、`289-295`）。
- 业务核心模块 `src/orders.mjs` 另有进程内存中的寄养单集合（`Map`，`createStore()` 创建，不持久化；`src/orders.mjs:5-7`），字段为 `id`、`nursery`、`orderedOn`、`checkIn`、`pickupDate`、`checkOut`（登记时固定为 `null`）、`pots: [{ diameterCm, dailyPrice }]`（`src/orders.mjs:9-46`；示例 `README.md:16-26`）。
- 集成测试在同一库中新建 `it_` 开头的临时模式运行、结束时删除（`tests-integration/helpers.mjs:1-22`；`src/db/pool.mjs:18-26`）。

## 可测性约定

- 关键控件（角色与名称，均出自页面脚本或页面骨架）：
  - 登录页：文本框“账号”（`#login`）、密码框“密码”（`#password`）、按钮“登录”；提示框 `role="alert"`（`src/web/login.html:17-21`；`src/web/js/login.mjs:8-14`）。
  - 顶栏：链接“寄养单”（导航“主导航”）、角色标签、“姓名（账号）”、按钮“退出”（`src/web/js/topbar.mjs:7-27`）。
  - 列表页：状态标签上方一行口径说明 `#status-rules`（“状态按 {版本全称} 判断：约定取回日之后第 1～n 个养护日待取，第 m 个起代管。”，版本名为样式类 `ver v1`／`ver v2` 的标签）（`src/web/js/orders.mjs:127-128`；`src/web/js/rules-text.mjs:13-18`）；标签页组“状态筛选”，标签“全部”“在养”“待取”“代管”“待处置”“已结束”“已作废”（`role="tab"`，带计数）；搜索表单中下拉框“苗圃”、文本框“寄养单号”、按钮“查找”；表格“寄养单列表”，每行单号链接与“查看 {单号}”链接，单号下方可有“按原单号找到：…”“旧单号”“续自 {原单号}”“参展中 · {M 月 D 日}回园”；作废行带样式类 `void`；导航“分页”，链接“第 n 页”（`src/web/js/orders.mjs:11-14`、`29-92`）。
  - 详情页：按钮或链接“查看结算明细”“登记出园”“办理续寄”“转苗圃”“作废”（不能用时为禁用按钮，原因写在 `#action-notes`；已作废时不显示“作废”）；提示 `#pause-banner`（`role="status"`，参展中时）；区域“作废说明”“状态进度”“寄养信息”“盆栽”“待处置”“结算”“转待处置”“参展暂停”（`#pause`）“取回通知（n 次）”；表格“参展暂停记录”，每行链接“修改 {M 月 D 日}起暂停的回园日”“撤销 {M 月 D 日}起的暂停”；链接“登记参展暂停”；日期框“通知日期”（`#notice-date`）、按钮“记录”、错误框 `#notice-error`；表格“取回通知记录”；按钮“转为待处置”（前台为禁用；待取时不显示，改为说明 `#transfer-awaiting`）；口径说明行：状态进度下方 `#status-rules`（未结束“状态按 … 判断”，已结束“这张单已结算，按 … 计算（按出园日判断）。”，已作废不显示）与 `#custody-change`（“按新口径，代管从 {日期} 起算（老口径下为 {日期}）。”），盆栽区下方 `#pots-rules`，结算区合计旁版本简写与 `#settlement-rules`（`src/web/js/order.mjs:30-266`、`104-126`、`179-189`；`src/web/js/order-parts.mjs:57-85`；`src/web/js/rules-text.mjs:15-43`）。
  - 登记出园页：日期框“出园日”（`#checkout-date`）、其下分界说明 `#checkout-boundary`、按钮“重新计算”“确认出园并结算”、链接“取消”、错误框 `#checkout-error`（`src/web/js/checkout.mjs:113`；`src/web/js/checkout.mjs:38-42`、`110-117`）。
  - 结算明细（出园页、结算页、续寄页共用）：区域“口径版本”（`role="region"`，样式类 `rules-note v1`／`v2`，左侧版本全称，右侧两句说明）；表格“逐盆明细”“养护日、加价日与参展暂停”“每日明细”；区域“逐盆明细与合计”“养护日、加价日与参展暂停”；合计旁版本简写标签“第 1 版”／“第 2 版”（`src/web/js/settlement-view.mjs:57-74`、`120-126`；`src/web/js/settlement-view.mjs:27`、`82`、`95`、`123-124`）。
  - 续寄页：日期框“续寄日”（`#renew-on`）、日期框“新约定取回日”（`#new-pickup`），各自错误框 `#renew-on-error`、`#new-pickup-error`；“新寄养单号”只有说明文字“确认续寄后由系统自动给号”，没有输入框；按钮“展开原单结算明细”“确认续寄”；区域“原单结算预览”（标题下为“口径版本”区域，合计旁版本简写）“新单”；续寄日下分界说明 `#renew-boundary`、新单区说明 `#new-order-rules`（`src/web/js/renew.mjs:53`、`117`、`131-133`、`186`；`src/web/js/renew.mjs:49-64`、`118-126`、`176-187`）。
  - 转待处置确认页：当前状态一行 `#transfer-status`（“代管第 n 个养护日（按 {版本全称}，代管从 {日期} 起算）”）；按钮“确认转为待处置”、链接“取消”“返回单子详情”（`src/web/js/transfer.mjs:74`；`src/web/js/transfer.mjs:26-83`）。
  - 登记参展暂停页：日期框“开始日期”（`#pause-start`）、“回园日期”（`#pause-return`）、按钮“登记”、链接“取消”、错误区 `#pause-error`（`src/web/js/pause-new.mjs:21-25`、`38`、`76-77`）。
  - 修改回园日页：日期框“新的回园日期”（`#pause-return`）、按钮“保存”、链接“取消”、错误区 `#pause-error`（`src/web/js/pause-edit.mjs:27-35`、`69`）。
  - 撤销暂停确认页：按钮“确认撤销”、链接“取消”（`src/web/js/pause-revoke.mjs:30-44`、`56`）。
  - 作废页：文本框“作废原因”（`#void-reason`）、字数 `#void-count`、按钮“确认作废”、链接“取消”、错误区 `#void-error`（`src/web/js/void.mjs:21-23`、`29-49`、`63`）。
  - 转苗圃页：下拉框“转入苗圃”（`#move-to`，选项为 `moveTargets`）、按钮“确认转苗圃”、链接“取消”、错误区 `#move-error`（`src/web/js/move.mjs:21-23`、`32-59`、`76`）。
  - 暂停、作废、转苗圃子页面不能办理时只显示 `role="alert"` 的原因与链接“返回单子详情”；按停用单号打开时显示“单号已停用”与链接“查看 {当前单号}”（`src/web/js/sub-page.mjs:13-24`、`39-43`）。
- 造数入口：测试环境中经 `POST /api/test/accounts` 建账号、`POST /api/test/orders` 建寄养单（只能建在 `T` 开头的测试苗圃；不带 `id` 时系统给号，带 `id` 时建 `legacy` 单）、`PUT /api/test/serials/{nursery}/{year}` 设流水（见“只供测试的入口与开关”）；端到端用例的封装 `createAccount`、`createOrder`（带单号建 `legacy` 单）、`createSystemOrder`（系统给号）、`setSerial`，以及每个用例自取测试苗圃的夹具 `test`（`nursery()`）（`e2e/support.mjs:17-30`、`43-75`）。集成测试在临时模式中直接调用 `src/db/repo.mjs` 或在进程内启动服务（`tests-integration/helpers.mjs:7-42`）。单元测试直接导入 `src/domain/` 纯函数、`src/orders.mjs` 与不依赖浏览器的页面模块（`format`、`messages`、`pause-text`、`redirect`、`rules-text`）（`tests/`；`src/web/js/rules-text.mjs:1`；`src/web/js/pause-text.mjs:1-2`；`src/web/js/messages.mjs:1-2`）。
- 清理入口：`DELETE /api/test/nurseries/{code}` 删除测试苗圃下全部寄养单及沿续寄关系续出去的单子（连同盆栽、通知、结算、暂停、转苗圃记录），并清该苗圃的流水；`DELETE /api/test/accounts/{login}` 删除 `test-e2e-` 开头的账号（`src/server/routes/test-hooks.mjs:29-36`、`70-80`；`src/db/repo.mjs:589-605`）；端到端用例的 `cleanup`（按给定顺序清苗圃，再删账号）与夹具 `test` 结束时的自动清理（`e2e/support.mjs:23-30`、`77-80`）。集成测试结束时删除临时模式（`tests-integration/helpers.mjs:14-19`）。
- 测试时钟：请求头 `X-Test-Now`（业务日期，可只写 `YYYY-MM-DD`）与 `X-Test-Auth-Now`（登录锁定与会话空闲，带时区的 ISO 8601 时刻），只在测试令牌一致时生效（`src/server/clock.mjs:18-37`；`src/domain/dates.mjs:75-83`）。未结束单子适用哪一版口径随业务时钟的“今天”变化，出园、续寄的版本随所填日期变化；口径版本本身没有测试开关（`src/domain/rule-versions.mjs:1-2`、`15-23`）。
- 测试身份：核验与冒烟用账号 `test-verify-qiantai`（前台）与 `test-verify-zhuguan`（主管），由 `node scripts/test-env-setup.mjs` 经造数入口建立或更新，密码取自环境变量 `AIDH_SECRET_VERIFY_FRONT_PASSWORD`、`AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD`（`scripts/test-env-setup.mjs:6-9`；`docs/deployment.json` 的 `testIdentities`）。端到端用例自取 `test-e2e-` 开头的一次性账号与 `T` 开头的随机测试苗圃，结束时删除（`e2e/support.mjs:17`、`43-48`；`README.md:96`）。

## 代码约定

- ES 模块、具名导出，源文件 `.mjs`：`package.json:5`。
- 计费、状态、条件、暂停、单号、日期、金额写成不依赖库与网络的纯函数，放在 `src/domain/`：`README.md:10`；`src/domain/*.mjs`。
- 金额用 BigInt 定点十进制计算，不用二进制浮点：`src/domain/decimal.mjs:1`。
- 口径版本的数字与名称集中在一处，只按日期选用，计费、状态、条件、暂停校验都从它取：`src/domain/rule-versions.mjs:1-18`。
- 口径版本相关的页面文字集中在 `rules-text`，版本全称与简写取接口下发的 `rules.name`／`rules.shortName`：`src/web/js/rules-text.mjs:1-3`。
- 日期一律 `YYYY-MM-DD` 字符串，按 UTC 纪元日计算：`src/domain/dates.mjs:1`。
- 库访问集中在 `src/db/repo.mjs`，改动单子的事务先锁单子再判断：`src/db/repo.mjs:1-2`。
- 路由以 `{ method, path, auth, query, handler }` 对象声明，按文件分组：`src/server/routes/*.mjs`；`src/server/app.mjs:14-23`。
- 写操作的结果以 `{ ok: true, … }` 或 `{ error: 代码, … }` 返回，由路由按错误表换成 HTTP 状态：`src/db/repo.mjs:285-286`；`src/server/routes/actions.mjs:11-42`。
- 校验函数返回 `[{ field, code, message, args? }]`，几项同时不合要求时全部列出；页面按 `code` 与 `args` 自己组织提示文字：`src/domain/rules.mjs:1-2`；`src/domain/pauses.mjs:3-4`；`src/web/js/pause-text.mjs:1`。
- 页面骨架不含数据，页面脚本只用 `textContent` 建元素、不拼 HTML：`src/server/routes/pages.mjs:1`；`src/web/js/dom.mjs:1`。
- 日志只经 `createLogger` 输出 JSON 行，不记口令、Cookie、令牌、请求体：`src/server/log.mjs:1`。
- 测试分三层：`tests/`（单元，`*.test.mjs`）、`tests-integration/`（连库）、`e2e/`（`*.spec.mjs`）：`package.json:11-16`；`playwright.config.mjs:6-7`。

## 只供测试的入口与开关

没有选择或切换口径版本的测试入口与开关（`src/domain/rule-versions.mjs:1-2`）。开关是环境变量 `AIDH_SECRET_TEST_HOOK_TOKEN`：服务拿到它、且请求头 `X-Test-Token` 与之一致时，下列入口与测试时钟才生效；否则 `/api/test/` 下一律 404、测试时钟头一律忽略。这些入口不经登录（`src/server/app.mjs:94-98`；`src/server/clock.mjs:1-2`、`11-17`；`src/server/main.mjs:25`）。依赖声明中该项标为只供测试（`docs/dependencies.json` 的 `secrets` 中 `TEST_HOOK_TOKEN`，`testOnly: true`）。入口只能碰 `test-` 开头的账号与 `T` 开头的测试苗圃（`src/server/routes/test-hooks.mjs:1-2`、`10`）。

| 入口 | 作用与限制 | 出处 |
| --- | --- | --- |
| `POST /api/test/accounts` | 建或更新账号，请求 `{ login, name, role, password }`；`login` 必须以 `test-` 开头且不超过 64 字符；新建 201、更新 200，返回 `{ account }`；不合要求 422 | `src/server/routes/test-hooks.mjs:16-28` |
| `DELETE /api/test/accounts/{login}` | 删除账号，只能删 `test-e2e-` 开头的，其他 422；成功 204 | `src/server/routes/test-hooks.mjs:29-36` |
| `POST /api/test/orders` | 建寄养单；`nursery` 必须匹配 `^T[0-9A-Z]{3,15}$`。不带 `id`：与运维脚本同一个 `createOrder`，系统给号，流水编满 409 `serial_exhausted`；带 `id`：按给定单号建 `id_source` 为 `legacy` 的单子。成功 201 `{ order: { id } }`，不合要求 422（消息为登记原消息） | `src/server/routes/test-hooks.mjs:37-57`；`src/db/repo.mjs:117-138` |
| `PUT /api/test/serials/{nursery}/{year}` | 把测试苗圃某一年已用到的流水设为请求体中的 `last`（0–9999 的整数）；`nursery` 须是测试苗圃，`year` 须为 1–9999 的整数，否则 422；成功 200 `{ nursery, year, last }` | `src/server/routes/test-hooks.mjs:58-69`；`src/db/repo.mjs:65-72` |
| `DELETE /api/test/nurseries/{code}` | 一个事务内删除测试苗圃下全部寄养单及沿续寄关系续出去的单子，并清该苗圃的流水，返回 200 `{ deletedOrders }`；要删的单子中有非测试苗圃的单子时整个不删，409 `cleanup_blocked`（带 `blockedCount`）；`code` 不是测试苗圃 422 | `src/server/routes/test-hooks.mjs:70-80`；`src/db/repo.mjs:585-605` |
| 请求头 `X-Test-Now` | 覆盖业务时钟（“今天”与业务记录时刻） | `src/server/clock.mjs:24-29` |
| 请求头 `X-Test-Auth-Now` | 覆盖登录时钟（锁定与会话空闲） | `src/server/clock.mjs:30-35` |

测试时钟头取值不合格式时 400 `invalid_test_clock`，不回显取值（`src/server/app.mjs:100-101`）。测试环境准备命令 `node scripts/test-env-setup.mjs` 只经上面的账号入口工作（`scripts/test-env-setup.mjs:1-2`；`docs/deployment.json` 的 `testEnvironmentSetupCommands`）。

# 二、产品层

## 角色与权限

| 能做的事 | 前台（`front`） | 主管（`supervisor`） | 出处 |
| --- | --- | --- | --- |
| 登录、退出 | 能 | 能 | `src/server/routes/session.mjs:15-50` |
| 查看寄养单列表、详情、结算明细 | 能 | 能 | `src/server/routes/orders.mjs:84-121`（只要求登录） |
| 记录取回通知 | 能 | 能 | `src/server/routes/actions.mjs:66-73`；`src/server/views.mjs:143` |
| 登记参展暂停、修改回园日、撤销暂停 | 能 | 能 | `src/server/routes/actions.mjs:107-130`（不查角色）；`src/server/views.mjs:146-147` |
| 登记出园并结算 | 能 | 能 | `src/server/routes/actions.mjs:78-85`；`src/server/views.mjs:141` |
| 办理续寄 | 能 | 能 | `src/server/routes/actions.mjs:86-94`；`src/server/views.mjs:142` |
| 转苗圃 | 能 | 能 | `src/server/routes/actions.mjs:139-146`（不查角色）；`src/server/views.mjs:102-106`、`151-152` |
| 转待处置 | 不能（接口 403；页面按钮禁用，提示“只有主管可以转待处置。条件满足时请联系主管处理。”） | 能 | `src/server/routes/actions.mjs:102`；`src/server/views.mjs:97-99`；`src/web/js/order-parts.mjs:69-74`；`src/web/js/transfer.mjs:35-39` |
| 作废寄养单 | 不能（接口 403；详情页“作废”按钮禁用，提示“只有主管可以作废单子。需要作废时请联系主管。”；作废页只显示这句说明） | 能 | `src/server/routes/actions.mjs:26`；`src/domain/rules.mjs:94`；`src/web/js/pause-text.mjs:70`；`src/web/js/order.mjs:42-43`、`51`；`src/web/js/void.mjs:17-19` |

- 只有这两种角色，角色名显示为“前台”“主管”（`src/db/schema.sql:53`；`src/server/views.mjs:10`）。
- 未登录时看不到任何寄养单数据：接口一律 401，页面一律跳转登录页并提示“请先登录。登录后才能查看寄养单。”（`src/server/app.mjs:106-112`；`src/web/js/login.mjs:16`）。
- 账号由运维用 `scripts/accounts.mjs` 预设；没有注册、找回密码、改密码或账号管理页面（`scripts/accounts.mjs:1-3`；`src/web/login.html:23`）。
- 登录锁定：同一账号连续输错 5 次，从第 5 次输错的时刻锁定 15 分钟，到整 15 分钟可以再登录；锁定期间不校验密码、不计数、不延长锁定；登录成功后连续输错次数清零。账号不存在、密码错误、锁定中都返回同一提示“账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。”（`src/auth/login.mjs:7-29`；`src/db/repo.mjs:543-561`；`src/server/routes/session.mjs:9`）。
- 会话：登录后每次已登录的请求刷新最近操作时刻，整 12 小时没有已登录请求即失效，按未登录处理（`src/auth/sessions.mjs:6`、`18-20`；`src/server/app.mjs:49-61`）。
- 通知记录人、出园与续寄的结算人、转待处置操作人、暂停的登记人／修改人／撤销人、作废的主管、转苗圃操作人都自动取当前登录账号，页面上不能填写（`src/server/routes/actions.mjs:44-48`；`src/db/repo.mjs:309-311`、`317-326`、`382-385`、`415-419`、`443-446`、`455-458`、`476-479`、`508-512`）。

## 页面与入口

| 页面 | 地址 | 内容与入口 | 出处 |
| --- | --- | --- | --- |
| 登录 | `/login` | 账号、密码、登录按钮；登录成功后回到原来要去的站内页面，否则到寄养单列表 | `src/web/login.html`；`src/web/js/login.mjs` |
| 寄养单列表 | `/orders`（`/` 跳到这里） | 状态标签页上方一行写明状态按哪一版口径判断（第几个养护日起代管）；状态标签页（全部、在养、待取、代管、待处置、已结束、已作废，带数量，代管与待处置醒目显示）；苗圃下拉框；按完整寄养单号查找（原单号也能查到）；表格列：寄养单号（下方按需标“按原单号找到：{原单号} 已于 {日期}转苗圃改为 {当前单号}”“旧单号”“续自 {原单号}”“参展中 · {日期}回园”）、苗圃、进园日、约定取回日、出园日、盆数、状态、进度、最近通知（日期与共几次，没有时“未记录”）、查看；作废的行淡化显示；分页，每页 20 条 | `src/web/js/orders.mjs:11-132`、`127-128`；`src/server/routes/pages.mjs:39-40` |
| 单子详情 | `/orders/{id}` | 单号与状态、转苗圃改号说明；按钮“查看结算明细”（已结束时）“登记出园”“办理续寄”“转苗圃”“作废”，不能用的为禁用按钮并在下方写原因；参展中提示条；作废说明（作废日期、操作的主管、作废原因）；状态进度条，其下一行写明按哪一版口径判断（已结束的写“这张单已结算，按 {版本} 计算（按出园日判断）。”，已作废的不写），符合条件时再一行“按新口径，代管从 {日期} 起算（老口径下为 {日期}）。”；寄养信息（寄养单号及“系统给号”或“旧单号”标记、苗圃、转苗圃记录、下单日期、进园日、约定取回日、出园日、续自、续成）；盆栽（盆径、日单价、大盆标“大盆 ×1.5”，下方一行“按 {版本}：盆径 n 厘米及以上为大盆。”）；待处置说明（转入日期与主管）；结算摘要（有暂停日时写“参展暂停 n 天不计”，合计旁标版本简写，下方“按 {版本} 计算。”）；转待处置条件（待取、代管时显示；待取时注明“现在是待取，转为代管后才能转入待处置。下面的日期按 {版本} 推算。”，不显示转入按钮）；参展暂停（当年已登记次数“x / 2 次”、暂停记录表：开始日、回园日、共几天、登记人、状态（未开始／参展中／已回园／已撤销）、修改与撤销链接，“登记参展暂停”）；取回通知记录与记录表单 | `src/web/js/order.mjs:30-266`；`src/web/js/order-parts.mjs`；`src/web/js/rules-text.mjs:15-43` |
| 登记出园 | `/orders/{id}/checkout` | 出园日（默认今天），其下一行分界说明“出园日在 2027-03-01 及以后的单子按新口径（第 2 版）计算，早于此日按老口径（第 1 版）；与哪天点“确认出园并结算”无关。…”；按出园日算出的结算预览（顶部口径说明）；“确认出园并结算”；确认后跳到结算明细 | `src/web/js/checkout.mjs`；`src/web/js/rules-text.mjs:73-74` |
| 出园结算 | `/orders/{id}/settlement` | 顶部口径说明（按哪一版计算、按出园日或续寄日判断、大盆界线、待取与代管的养护日数、本单代管从哪天起算）；确认时保存的结算原样显示：逐盆明细（盆径、日单价、倍率、普通养护日、加价养护日、保底补足、参展暂停天数、金额）、逐盆金额相加、合计（旁标版本简写）；养护日、加价日与参展暂停分段表；可展开的每日明细（暂停的日子逐日标“参展暂停 · 不计费”，金额为 0）；续寄结算另显示续成的新单 | `src/web/js/settlement.mjs`；`src/web/js/settlement-view.mjs`；`src/web/js/rules-text.mjs:57-71` |
| 办理续寄 | `/orders/{id}/renew` | 续寄日（默认今天，其下一行分界说明：续寄日在 2027-03-01 及以后原单按新口径计算，早于此日按老口径，与哪天点“确认续寄”无关）、原单按续寄日结算的预览（口径说明在折叠明细之外，合计旁标版本简写，可展开明细）、新约定取回日；新寄养单号只说明给号规则（JY + 续寄日年份 + 原单苗圃 + 四位流水），确认前不显示具体单号，不能填写；苗圃、下单日期、盆栽沿用原单且只读；新单区说明“新单是一张独立的单子，日后出园时按它自己的出园日判断口径。”；“确认续寄”后跳到新单详情并提示新单号 | `src/web/js/renew.mjs`；`src/web/js/rules-text.mjs:76-80` |
| 转待处置确认 | `/orders/{id}/transfer` | 当前状态与代管第几个养护日（并写明按哪一版、代管从哪天起算）、转入后的影响说明、三条条件逐条显示、“确认转为待处置”；不是代管（含已作废）或不是主管时只显示说明 | `src/web/js/transfer.mjs` |
| 登记参展暂停 | `/orders/{id}/pauses/new` | 开始日期、回园日期，实时显示首尾共几天与该年已登记次数；登记人（当前账号）；已登记的暂停；规则说明；不受理时列出全部原因、不保存 | `src/web/js/pause-new.mjs` |
| 修改回园日 | `/orders/{id}/pauses/{seq}/edit` | 开始日（不能改）、原回园日、修改人（当前账号）、新的回园日期与共几天；不填原因 | `src/web/js/pause-edit.mjs` |
| 撤销参展暂停 | `/orders/{id}/pauses/{seq}/revoke` | 确认页：暂停日期、登记人、撤销人（当前账号）与撤销后的影响，“确认撤销”；不填原因 | `src/web/js/pause-revoke.mjs` |
| 作废寄养单 | `/orders/{id}/void` | 作废不可恢复的说明、苗圃、进园日、盆数、操作的主管（当前账号）、作废日期（今天）、作废原因（必填，显示已输入字数）、“确认作废” | `src/web/js/void.mjs` |
| 转苗圃 | `/orders/{id}/move` | 当前苗圃、当前单号（系统给号／旧单号）、转入苗圃下拉框（只列系统中已有的其他苗圃）、单号如何处理的说明（确认前不显示具体新单号）、“确认转苗圃”；不填原因 | `src/web/js/move.mjs` |

- 网页中没有“登记寄养单”页面；网页里的新单只由续寄产生（`src/web/js/orders.mjs:131`；`src/server/routes/pages.mjs:31-51`）。其他新寄养单由运维在服务容器内执行 `node scripts/orders.mjs create` 登记（`scripts/orders.mjs:1-5`；`README.md:59-65`）。
- 任何页面上都没有选择或切换口径版本的入口；接口也没有对应的参数（`src/domain/rule-versions.mjs:1-2`；`src/web/js/rules-text.mjs`）。
- 任何页面上都没有修改单号的入口；暂停、作废、转苗圃各页都没有恢复作废的操作（`src/web/js/*.mjs`；`src/server/routes/actions.mjs:65-146` 中没有对应接口）。
- 用停用单号打开详情或子页面时，页面显示“单号已停用”“单号 {原单号} 已于 {日期}转苗圃改为 {当前单号}。”与链接“查看 {当前单号}”（`src/web/js/order.mjs:226-239`；`src/web/js/sub-page.mjs:13-24`；`src/web/js/pause-text.mjs:95-97`）。
- 用 `src/orders.mjs` 的 `createOrder` 登记的单只在调用方进程内存中，不会出现在网页上（`src/orders.mjs:5-7`；`README.md:84`）。
- 页面上不显示客户姓名、电话；寄养单没有这些字段（`src/db/schema.sql:3-15`、`69-73`）。
- 页面上的日期用“7 月 9 日”这类写法时，由浏览器自带的 `Intl.DateTimeFormat`（`zh-CN`）生成（`src/web/js/format.mjs:1-31`）。

## 业务规则

### 日期与“今天”

1. 日期一律是不含时刻的 `YYYY-MM-DD` 日历日；“今天”是服务端当前时刻在配置时区 `AIDH_CONFIG_NURSERY_TIME_ZONE` 下的日历日（`src/domain/dates.mjs:1`、`51-55`；`src/server/clock.mjs:37`；`src/server/main.mjs:18-19`）。状态、出园日、续寄日、通知日期“不晚于今天”、暂停能否修改或撤销都按它判断（`src/domain/rules.mjs:7-24`；`src/domain/pauses.mjs:56-62`）。

### 计费与代管的口径版本（`src/domain/rule-versions.mjs`）

- V1. 有两版口径，只按日期选用：日期早于 2027-03-01 用第 1 版“老口径（第 1 版）”，2027-03-01 当天及以后用第 2 版“新口径（第 2 版，2027 年 3 月 1 日起）”（`src/domain/rule-versions.mjs:4-18`）。两版只差两处：大盆界线（第 1 版盆径 40 厘米及以上，第 2 版 35 厘米及以上）与转代管的养护日数（第 1 版约定取回日之后第 8 个养护日起代管，第 2 版第 6 个起）；“代管满 30 个养护日”两版相同（`src/domain/rule-versions.mjs:7-11`）。
- V2. 结算（出园预览、确认出园、续寄时原单的预览与结算）整张单都按出园日所在的版本计算，续寄时按续寄日，包括 2027-03-01 以前的养护日；与哪天点确认无关（`src/domain/billing.mjs:24-29`、`42`；`src/server/routes/orders.mjs:129`、`140`；`src/db/repo.mjs:336-339`、`357`、`369`；`src/web/js/rules-text.mjs:73-77`）。
- V3. 已出园结算的单子：确认时保存的结算原样显示，倍率、金额与合计不重算；结算页显示的口径版本按保存的出园日选出（`src/server/routes/orders.mjs:112-121`；`src/db/repo.mjs:266-269`；`src/domain/billing.mjs:106-113`）。
- V4. 单子的状态、代管第几个养护日、“n 天后转代管”、状态进度条上的代管开始日、最早可转待处置日期、详情盆栽区的“大盆”标记：已结束的单子按出园日所在的版本，其余（含已作废）按今天所在的版本（`src/domain/rule-versions.mjs:20-23`；`src/domain/status.mjs:56-58`、`78-79`；`src/domain/transfer.mjs:32`；`src/server/views.mjs:93`、`120-121`）。列表的状态筛选与各标签计数按同样算出的状态（`src/server/routes/orders.mjs:84-102`；`src/server/views.mjs:32-49`）。续寄页上新单沿用盆栽的“大盆”标记按今天所在的版本（`src/server/routes/orders.mjs:142`）。
- V5. 今天不早于 2027-03-01 时，约定取回日早于 2027-03-01、未结束、未作废、未转待处置的单子，代管开始日按第 2 版算（比第 1 版提前），详情写“按新口径，代管从 {第 2 版代管开始日} 起算（老口径下为 {第 1 版代管开始日}）。”；2027-03-01 以前不提前提示（`src/domain/status.mjs:32-41`；`src/web/js/order.mjs:117-126`；`src/web/js/rules-text.mjs:25-28`）。
- V6. 页面写明所用版本：结算明细顶部说明这张单按哪一版计算、按出园日（续寄日）判断、大盆界线、待取与代管的养护日数、本单代管从哪天起算，合计旁再标“第 1 版”／“第 2 版”；列表状态标签上方、详情状态进度下方写明状态按哪一版判断（`src/web/js/rules-text.mjs:10-71`；`src/web/js/settlement-view.mjs:57-74`；`src/web/js/orders.mjs:127-128`；`src/web/js/order.mjs:117-126`）。
- V7. 没有把老口径保留成可选项：没有配置项、环境变量、请求参数或页面选项能改变版本（`src/domain/rule-versions.mjs:1-2`）。

### 寄养单状态

2. 状态有六种：在养、待取、代管、待处置、已结束、已作废（`src/domain/status.mjs:8-15`）。按以下顺序判断（`src/domain/status.mjs:43-71`）：
   - 已作废 → 已作废；
   - 已登记出园日 → 已结束；
   - 已转待处置 → 待处置；
   - 今天不早于代管开始日 → 代管，显示“代管第 n 个养护日”，n 为代管开始日到今天之间（首尾都算）不是暂停日的天数；
   - 今天不早于约定取回日 → 待取（约定取回日当天即为待取）；
   - 其余 → 在养。
   代管开始日：从约定取回日的次日开始逐日数，跳过有效暂停的日子，数到的第 n 天，n 取该单适用版本的 `custodyFromDay`（第 1 版 8、第 2 版 6，版本的选用见第 V4 条）；没有暂停时即约定取回日 + 8 天（第 1 版，约定取回日之后第 1～7 天是待取）或 + 6 天（第 2 版，第 1～5 天是待取）（`src/domain/status.mjs:19-25`；`src/domain/rule-versions.mjs:10-11`；`src/domain/pause-days.mjs:12-20`）。
3. 参展暂停不改变约定取回日，不让状态停住：暂停期间照常按日期从在养转待取；暂停的日子只让代管开始日往后顺延。待取的单子列表与详情的进度写“过约定取回日第 k 天，n 天后转代管”（n 为代管开始日减今天，已算上顺延与适用的版本），状态进度条的代管项写“预计 {日期}”与“（因参展暂停顺延 n 天）”（`src/domain/status.mjs:62-68`、`74-108`；`src/web/js/progress.mjs:38-42`、`63-73`）。
4. 状态只能往后走：已结束只由出园或续寄写入出园日产生，待处置只由主管转入产生，已作废只由主管作废产生，系统中没有清除出园日、转入日期或作废记录的操作（`src/db/repo.mjs:317-392`、`466-483`；`src/server/routes/actions.mjs`）。登记暂停或修改回园日时，如果会让已进入代管的单子的代管开始日顺延到今天之后（退回待取），或让待处置单子的最早可转日期顺延到转入日期之后（退回代管），不受理并说明“状态不能退回，不受理。”；这两处判断中的代管开始日与最早可转日期都按今天所在的版本计算，待处置的单子也按今天所在的版本，不按转入日期所在的版本（`src/domain/pauses.mjs:64-89`、`75-76`、`147-151`、`170-179`）。
5. 在养、待取、代管、待处置都可以直接登记出园或续寄；已作废的单子五个状态节点都不高亮（`src/server/views.mjs:94-95`、`141-143`；`src/domain/status.mjs:74-75`）。

### 计费（`src/domain/billing.mjs`）

6. 养护日：进园日当天不计，出园日当天计；同一天进出为 0 个养护日；这段日子中有效暂停的日子（开始日、回园日都算）不计养护日（`src/domain/billing.mjs:26-37`）。
7. 参展暂停的日子不计费、不加价，结算中标为“参展暂停”，金额为 0；撤销的暂停不扣（`src/domain/billing.mjs:13-14`、`55`；`src/db/repo.mjs:196-198`）。
8. 保底：扣除暂停日后整张单养护日不足 3 个时补足到 3 个；补足的天按各盆普通日单价（含大盆倍率）计，不加价，不带日期（`src/domain/billing.mjs:11`、`36-37`、`71-72`、`93`）。
9. 大盆：盆径不小于结算所用版本的大盆界线时日单价乘 1.5，第 1 版为 40 厘米及以上（含 40），第 2 版为 35 厘米及以上（含 35），小于界线按原价；结算所用版本见第 V2 条（`src/domain/billing.mjs:28`、`42-44`、`88`；`src/domain/rule-versions.mjs:10-11`）。
10. 代管加价：代管开始日（按结算所用版本、已按暂停顺延）当天及以后、不是暂停日的养护日为代管加价日，日单价翻倍，与大盆倍率相乘（`src/domain/billing.mjs:13-18`、`28-29`、`45`、`52-55`；`src/domain/status.mjs:19-25`）。
11. 待处置加价：转入待处置当天及以后、不是暂停日的养护日为待处置加价日，同样翻倍并与大盆倍率相乘（`src/domain/billing.mjs:13-18`、`45`）。
12. 节假日没有特殊处理，照常计费（`src/domain/billing.mjs` 中没有节假日判断）。
13. 金额：逐盆按“日单价 × 倍率 × 天数”精确累加、不取整（明细至少显示两位小数）；整单逐盆相加后只取整一次，四舍五入到角（0.05 元进一角），显示一位小数（`src/domain/billing.mjs:20-23`、`74-103`；`src/domain/decimal.mjs:44-54`）。
14. 结算明细能看出每一天的类型（普通、代管加价、待处置加价、保底补足、参展暂停），连续同类的天合并成一段显示；有暂停日时摘要写明“其中参展暂停 n 天不计”（`src/domain/billing.mjs:48-72`；`src/web/js/settlement-view.mjs:8-22`、`48-55`、`81-89`）。

### 出园结算

15. 只支持整单一次出园（`src/web/js/checkout.mjs:29`；`src/db/repo.mjs:317-341` 一次写入整单出园日）。
16. 出园日须为有效日期，不能早于进园日，不能晚于今天，也不能晚于某次有效暂停的开始日且早于其回园日（盆栽不在园）；回园日当天可以出园；默认今天。落在暂停中时提示“盆栽还在参展暂停中（{开始日}外出，{回园日}回园），{开始日次日}至 {回园日前一日}不能作为出园日。请在 {回园日}回园当天或以后登记出园。”（`src/domain/rules.mjs:17-46`；`src/domain/pauses.mjs:33-35`；`src/server/routes/orders.mjs:70`；`src/web/js/pause-text.mjs:37-44`）。
17. 先按出园日显示结算预览，点“确认出园并结算”后才生效；生效后单子为已结束，结算原样保存，不能撤销或修改；已结束、已作废的单子不能再登记出园（`src/web/js/checkout.mjs:45-104`；`src/db/repo.mjs:328-341`；`src/web/js/settlement.mjs:39`）。

### 取回通知

18. 只记日期，记录人自动取当前登录账号并显示（`src/db/repo.mjs:301-315`；`src/web/js/order-parts.mjs:77-85`）。
19. 通知日期须为有效日期，不能晚于今天，不能早于进园日；同一张单同一天只能记一次；几项同时不合要求时全部提示（`src/domain/rules.mjs:7-14`；`src/db/schema.sql:32`）。
20. 已记录的通知不能删除或修改（`src/server/routes/actions.mjs:63`、`74-77`）。已结束、已作废的单子不能再记录通知（`src/db/repo.mjs:305-306`；`src/server/views.mjs:143`）。
21. 早于约定取回日的通知会保存并显示“早于约定取回日，不计入”，不计入转待处置条件；约定取回日当天及以后的显示“计入转待处置条件”（`src/server/views.mjs:127`；`src/web/js/order-parts.mjs:82-83`）。

### 转待处置

22. 只有代管的单子、只有主管可以操作；已作废的不能；先到确认页，确认时系统按当天重新校验条件（`src/server/routes/actions.mjs:95-106`；`src/db/repo.mjs:374-392`；`src/web/js/transfer.mjs`）。详情页在待取、代管时都显示三条条件；待取时“代管满 30 个养护日”显示“还没有进入代管 · 最早可转日期 {日期}”并注明转为代管后才能转入，不显示转入按钮；在养、待处置、已结束、已作废时不显示（`src/domain/transfer.mjs:20-35`；`src/web/js/order-parts.mjs:57-75`；`src/web/js/rules-text.mjs:40-50`）。
23. 三条条件都满足才转（`src/domain/transfer.mjs:9-52`）：
    - 代管满 30 个养护日：今天不早于最早可转日期，即从约定取回日次日开始数、跳过有效暂停的日子，数到的第 `custodyFromDay` + 30 天（第 31 个代管养护日；第 1 版第 38 天，第 2 版第 36 天，版本按第 V4 条）；没有暂停时为约定取回日 + 38 天（第 1 版）或 + 36 天（第 2 版）；未满足时提示最早可转的日期（`src/domain/transfer.mjs:12-18`、`32-35`；`src/domain/rule-versions.mjs:7-8`）；
    - 有效取回通知至少 2 次（约定取回日当天及以后的通知才有效）；
    - 最早与最晚一次有效通知相差不少于 5 天（按日期相减，不受暂停影响）；有效通知不足 2 次时这一条显示“暂无法判断”，不列为未满足。
24. 条件不满足时不转，单子保持代管，提示“没有转为待处置，单子保持“代管”。”并列出全部未满足的条件（`src/server/routes/actions.mjs:18`；`src/web/js/order-parts.mjs:51-56`）。
25. 转入成功时记下转入日期（今天）与操作人，详情页显示“{日期} 由主管 {姓名} 转入待处置。”；不填原因（`src/db/repo.mjs:382-385`；`src/web/js/order.mjs:173-177`）。

### 续寄

26. 在养、待取、代管、待处置的单子可以续寄；已结束、已作废的不能（`src/server/views.mjs:94-95`、`142`；`src/db/repo.mjs:348-349`）。
27. 续寄日即原单出园日，须为有效日期、不能早于原单进园日、不能晚于今天，也不能晚于原单某次有效暂停的开始日且早于其回园日，默认今天；新约定取回日须为有效日期且晚于续寄日；几项不合要求时全部提示（`src/domain/rules.mjs:49-63`；`src/web/js/renew.mjs:49-55`）。
28. 新寄养单号由系统给出：苗圃取原单苗圃、年份取续寄日，接着该苗圃该年的流水；续寄页没有单号输入框，确认前不显示具体单号，接口带了新单号即不受理（`src/db/repo.mjs:355-356`；`src/domain/rules.mjs:56`；`src/web/js/renew.mjs:56-64`）。
29. 确认续寄时在一个事务内完成：给号；原单按续寄日结算并结束（之前的代管、待处置加价照算，暂停日照扣，结算种类为续寄）；建立新单，苗圃、盆栽沿用原单，下单日期与进园日都取续寄日（续寄日在新单中不计养护日），新单记下续自的原单；任一步失败（含流水编满）整体不生效（`src/db/repo.mjs:344-371`）。
30. 新单的状态、保底、代管和待处置天数都按新单自己的进园日、约定取回日与新单自己的暂停单独计算；原单的暂停不带到新单，新单的暂停次数单独计（`src/domain/status.mjs:43-71`；`src/domain/billing.mjs:24-37` 只用本单字段；`src/db/repo.mjs:359-368`）。新单详情显示“续自 {原单号}”，原单详情显示“续成 {新单号}”，列表中续寄单标“续自 {原单号}”（`src/web/js/order.mjs:98-101`；`src/web/js/orders.mjs:89`）。一张原单只能续成一张新单（`src/db/schema.sql:10` `renewed_from` 唯一）。

### 参展暂停（`src/domain/pauses.mjs`）

31. 按整张寄养单登记，记开始日期（盆栽离园当天）、回园日期（盆栽回园当天）与登记人；在养、待取、代管的单子可以登记，待处置、已结束、已作废的不受理并说明原因（`src/db/repo.mjs:401-422`；`src/domain/pauses.mjs:49-53`；`src/web/js/pause-text.mjs:50-54`）。
32. 登记的条件（不合要求时不保存，原因全部列出）：开始日期、回园日期都是有效日期；开始日期不早于进园日；回园日期不早于开始日期；首尾都算共不超过 14 天；与这张单其他有效暂停不重叠；这张单开始日在同一年的有效暂停最多 2 次（跨年的按开始日所在年份计）；不会让状态退回（见第 4 条）。开始日期、回园日期可以是过去或将来的日子（`src/domain/pauses.mjs:14-15`、`116-153`；`src/web/js/pause-new.mjs:75`）。
33. 修改回园日：只能改回园日，开始日不能改；今天早于回园日、暂停没有撤销、单子没有结束也没有作废时才能改；新的回园日可以提前（含今天以前）或推后，仍须不早于开始日、首尾共不超过 14 天、不与另一次暂停重叠、不让状态退回；记下修改日期与修改人（只保留最近一次），不填原因（`src/domain/pauses.mjs:56-62`、`156-181`；`src/db/repo.mjs:436-449`；`src/web/js/pause-edit.mjs:68`）。
34. 撤销暂停：可撤销的条件同修改回园日；在确认页确认一次，不填原因；记下撤销日期与撤销人。撤销的暂停仍留在详情的暂停记录里，标“已撤销”并显示撤销人与日期，不计入一年 2 次，也不再扣养护日、不再顺延代管（`src/db/repo.mjs:451-461`；`src/domain/pauses.mjs:38-46`；`src/web/js/order.mjs:126-152`；`src/web/js/pause-revoke.mjs:52-55`）。
35. 回园日当天及以后不能再修改或撤销，页面上两个操作禁用并写明原因（`src/domain/pauses.mjs:60`；`src/web/js/order.mjs:138-142`；`src/web/js/pause-text.mjs:56-63`）。
36. 今天落在某次有效暂停中（开始日到回园日，首尾都算）、单子未结束未作废时，列表单号下方标“参展中 · {回园日}回园”，详情顶部提示盆栽外出参展、暂停期间不计养护日、回园前不能出园或续寄（`src/server/views.mjs:26-30`；`src/web/js/orders.mjs:90`；`src/web/js/order.mjs:61-66`；`src/web/js/pause-text.mjs:46-48`）。
37. 详情的参展暂停区显示今天所在年份已登记的有效暂停次数“x / 2 次”（`src/web/js/order.mjs:154-159`；`src/server/views.mjs:135`）。

### 寄养单号

38. 系统给出的单号格式为 `JY` + 下单日期年份后两位 + 苗圃代码 + 四位流水；流水按“苗圃 + 年份”各自从 0001 开始，作废的号、转苗圃停用的号都不再给出（`src/domain/numbering.mjs:3-12`；`src/db/repo.mjs:42-63`）。
39. 新单由运维脚本登记与续寄两处产生，都由系统给号；运维登记时传入单号即报错、不登记（`src/db/repo.mjs:111-126`、`344-371`；`scripts/orders.mjs:3-5`）。
40. 单号给出后在网页上不能修改；单号只在转苗圃时由系统更换（`src/server/routes/actions.mjs:65-146`；`src/db/repo.mjs:506`）。
41. `id_source` 为 `legacy` 的单子（建 `id_source` 列时已有的单子）保持原单号，按原单号查找、办理照常，详情与列表标“旧单号”（`src/db/schema.sql:69`；`src/web/js/order.mjs:93-94`；`src/web/js/orders.mjs:88`）。
42. 某苗圃某年的流水编到 9999 后不再给号：运维登记、续寄、转入该苗圃都不受理，提示“苗圃 {苗圃} {年份} 年的流水已编到 {单号}，不能再给新单号，{续寄／转苗圃}没有办理。请联系运维处理。”（运维脚本为“…不能再给号。请联系运维处理。”），单子不变（`src/db/repo.mjs:35-40`、`62`、`122`、`356`、`502`；`src/server/routes/actions.mjs:28-30`）。

### 作废寄养单

43. 只有主管可以作废；可以作废的是没有出园结算、也没有续成新单的单子（在养、待取、代管、待处置）；已结束的、已续成新单的原单不能作废，页面上“作废”按钮禁用并说明原因，直接提交也被拒绝（`src/domain/rules.mjs:90-96`；`src/db/repo.mjs:466-473`；`src/web/js/pause-text.mjs:65-72`）。
44. 作废原因必填，去掉首尾空白后最多 200 字（按字符计）；在作废页确认一次，页面写明作废后不可恢复（`src/domain/rules.mjs:65-76`；`src/db/schema.sql:81`；`src/web/js/void.mjs:10`、`52-53`、`61`）。
45. 作废后记下作废日期（今天）、操作的主管与原因，详情页显示这三项；作废不产生结算、不可恢复；作废的单子不能再记通知、登记／修改／撤销暂停、出园、续寄、转待处置、转苗圃（页面上这些操作不可用，接口返回“这张单子已作废，不能再办理任何业务。”）（`src/db/repo.mjs:476-481`；`src/web/js/order.mjs:68-77`；`src/server/views.mjs:94-109`；`src/server/routes/actions.mjs:14`）。

### 转苗圃

46. 在养、待取、代管的单子可以转苗圃；待处置、已结束、已作废的不受理，页面上“转苗圃”按钮禁用并说明原因（`src/db/repo.mjs:491-495`；`src/server/views.mjs:102-106`；`src/web/js/pause-text.mjs:74-80`）。
47. 转入苗圃只能从现有寄养单中出现过的苗圃代码中选，不含当前苗圃，不能手工输入；在转苗圃页确认一次，不填原因；记下转入日期（今天）与操作人（`src/domain/rules.mjs:79-84`；`src/db/repo.mjs:224-227`、`496`、`508-512`；`src/web/js/move.mjs:21-22`）。
48. 系统给号（`id_source` 为 `system`）的单子在转入苗圃换一个新单号：年份仍取这张单原来的下单日期，接着转入苗圃该年的流水；原单号停用、不再给出，单上记下原单号（转过多次时记下全部曾用单号）。`legacy` 单子转苗圃时单号不变，只改苗圃（`src/db/repo.mjs:498-512`；`src/db/schema.sql:106-118`）。
49. 转过去仍是同一张单：进园日、约定取回日、盆栽、取回通知、暂停、计费都延续，养护日从原进园日连续计算（`src/db/repo.mjs:506`；`src/db/schema.sql:127-142`）。
50. 详情页显示转苗圃记录（“原单号 {原单号}（已停用）；{日期}由 {操作人} 从苗圃 {原苗圃} 转入 {新苗圃}，单号改为 {新单号}”，旧单号写“（旧单号，单号不变）”）；列表按苗圃筛选按当前苗圃；按完整原单号查找能找到这张单并标明它已改为新单号；对停用单号办理写操作返回 409 并给出当前单号（`src/web/js/order.mjs:56-59`、`79-84`；`src/db/repo.mjs:230-258`、`289-295`；`src/web/js/orders.mjs:84-87`）。

### 寄养单列表

51. 状态筛选：全部、在养、待取、代管、待处置、已结束、已作废；“全部”包含已结束和已作废的单子；各标签显示数量，作废的单子只计入“已作废”与“全部”（`src/domain/listing.mjs:6`；`src/server/routes/orders.mjs:93-96`；`src/web/js/orders.mjs:11-14`、`131`）。
52. 默认排序：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；同一状态内未结束的按约定取回日从早到晚，已结束的按出园日从近到远，已作废的按作废日期从近到远；再按单号升序（`src/domain/listing.mjs:8`、`54-72`）。
53. 每页 20 条；页码超出总页数时提示“列表条件不合要求”（`src/domain/listing.mjs:5`、`50-52`；`src/server/routes/orders.mjs:98-99`）。
54. 苗圃筛选只能选现有寄养单中出现过的苗圃代码；寄养单号按完整单号精确查找，与当前单号或任一曾用单号相同即找到（`src/domain/listing.mjs:25-29`；`src/db/repo.mjs:224-264`）。
55. 列表地址上带不认识、重复或空的条件时，不显示列表，提示“列表条件不合要求：…”（`src/web/js/orders.mjs:1`、`120-124`；`src/domain/listing.mjs:10-43`）。

### 登记寄养单（运维脚本与测试入口）

56. 必须给出苗圃代码、下单日期、进园日、约定取回日、至少一盆，不能给单号；日期须是真实日历日的 `YYYY-MM-DD`；约定取回日不能早于进园日（可同一天）；每盆盆径、日单价都须大于 0（`src/orders.mjs:17-39`；`src/db/repo.mjs:78-95`、`117-126`）。苗圃代码取值、日期先后（下单日期与进园日）不校验；盆数、盆径、日单价没有上限（同上出处中没有这些判断）。
57. 内存版 `createOrder` 仍要求调用方给出单号，单号格式不校验；只做 `YYYY-MM-DD` 正则校验，不校验是否为真实日历日（`src/orders.mjs:3`、`9-14`、`23-27`）。

### 用户能感知的限制

58. 没有文件上传。接口请求体上限 64 KB（`src/server/http.mjs:3`、`42`）。
59. 参展暂停单次首尾共不超过 14 天，同一张单同一年最多 2 次；作废原因最多 200 字；每个苗圃每年最多 9999 个单号（`src/domain/pauses.mjs:14-15`；`src/domain/rules.mjs:65`；`src/domain/numbering.mjs:3`）。
60. 没有在线付款、开发票、发短信、部分盆先出园、按盆暂停、修改暂停开始日、撤销结算、恢复作废、修改单号、网页新建寄养单的功能（`src/server/routes/*.mjs` 中只有上文列出的接口）。

## 说明文档与代码的差异（以代码为准）

- `README.md:24` 写日单价为“元，两位小数”；代码不校验小数位数，库中以 `numeric` 保存，显示至少两位小数（`src/orders.mjs:35`；`src/db/repo.mjs:91-94`；`src/db/schema.sql:22`；`src/server/views.mjs:73`）。
- `README.md:28` 写日期“按苗圃所在地的日历日”；内存版 `createOrder` 只做 `YYYY-MM-DD` 正则匹配，不校验日历有效性（`src/orders.mjs:3`、`23-27`）；持久化登记与网页服务校验日历有效性并按配置时区取“今天”（`src/db/repo.mjs:85-87`；`src/server/clock.mjs:37`）。
- `README.md:18` 把寄养单数据中的 `id` 写为“由系统给出”；内存版 `src/orders.mjs` 的 `createOrder` 仍由调用方传入单号，缺少时抛“缺少 id”，不给号（`src/orders.mjs:9-14`、`41-49`）；系统给号只在持久化登记与续寄、转苗圃中（`src/db/repo.mjs:117-126`、`355`、`501`）。
