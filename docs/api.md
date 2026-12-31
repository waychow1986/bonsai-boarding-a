# 接口契约：苗圃寄养网页服务 `web`

本文是编码计划第 5 节接口契约的正式文本（计划第 2 节第 5 步），改接口时同步改这里。页面与接口由同一进程提供（`src/server/main.mjs`）。

## 1. 共同约定

- 基础路径 `/api/v1`；请求与响应体都是 `application/json; charset=utf-8`。
- 写操作（POST）只接受 `Content-Type: application/json`，否则 415 `unsupported_media_type`；请求体上限 64 KB，超出 413 `payload_too_large`；不是合法 JSON 或不是对象 400 `invalid_body`。
- 日期一律 `YYYY-MM-DD` 字符串（苗圃所在地的日历日）；金额、单价、盆径一律十进制字符串（如 `"66.675"`、`"88.7"`、`"40"`），不用 JSON 数字。
- “今天”= 服务端当前时刻在配置时区 `AIDH_CONFIG_NURSERY_TIME_ZONE` 下的日历日。
- 登录状态：Cookie `boarding_session`（`HttpOnly`、`SameSite=Lax`、`Path=/`；请求头 `X-Forwarded-Proto: https` 时加 `Secure`）。除 `POST /api/v1/session` 外，`/api/v1` 下所有接口没有有效会话时一律 401 `unauthenticated`，不返回任何寄养单数据、不做任何改动。
- 登录后 12 小时内没有任何已登录请求即失效（整 12 小时失效）；失效后按未登录处理。
- 所有响应带 `Cache-Control: no-store`（`/assets/*` 为 `no-cache`）与 `X-Content-Type-Options: nosniff`；页面另带 `Content-Security-Policy: default-src 'self'`。

### 1.1 错误体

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

- `params` 只在查询参数错误（400 `invalid_query`）时出现；`fields` 只在请求体字段错误（422 `validation_failed`）时出现；`context` 只在出园预览、续寄预览的 400 中出现，只含单子的进园日 `checkIn` 与服务的今天 `today`。
- 查询参数的错误体（`message`、`params`、`context`）一律不回显参数原值；`message` 只写参数名与原因。请求体字段错误的 `fields[].message` 可以带用户填的日期或单号。

### 1.2 查询参数（本服务所有接口一致）

- 每个接口只认本文列出的参数名；出现未列出的参数名时 400，`reason: "unknown"`（拒绝，不忽略）。
- 同一参数出现不止一次 400，`reason: "duplicated"`；空值 400，`reason: "empty"`。
- 没有列出查询参数的接口，出现任何参数都按 `unknown` 返回 400。
- 列表页 `/orders` 把地址栏的查询串原样交给列表接口，所以列表页地址上多出的参数同样显示“列表条件不合要求”。

### 1.3 通用错误码

| 状态 | `code` | 含义 |
| --- | --- | --- |
| 400 | `invalid_query` / `invalid_body` / `invalid_test_clock` | 查询参数、请求体、测试时钟头不合要求 |
| 401 | `unauthenticated` / `invalid_credentials` | 未登录 / 登录失败 |
| 403 | `forbidden` | 没有权限（前台转待处置、前台作废） |
| 404 | `not_found` | 单号不存在、路径不存在 |
| 405 | `method_not_allowed` | 方法不支持（含修改、删除通知） |
| 409 | `order_closed` / `not_in_custody` / `transfer_conditions_unmet` | 单子已结束 / 不是代管 / 转待处置条件不满足 |
| 409 | `order_voided` | 单子已作废：记通知、出园与续寄（含两个预览）、转待处置、登记/修改/撤销暂停、作废、转苗圃一律如此，消息“这张单子已作废，不能再办理任何业务。” |
| 409 | `number_retired` | 对已停用的单号（转苗圃换号前的号）办理写操作；错误体带 `currentId`；消息“单号 {原号} 已于 {日期} 转苗圃改为 {当前单号}，请按新单号办理。” |
| 409 | `pause_not_allowed` / `pause_revoked` / `pause_locked` | 待处置、已结束的单子登记暂停（带 `status`）/ 修改或撤销已撤销的暂停 / 回园日当天及以后修改或撤销 |
| 404 | `pause_not_found` | 本单没有这一序号的暂停 |
| 409 | `void_not_allowed` | 已续成新单（`reason: "renewed"`，带 `renewedTo`）或已出园结算（`reason: "closed"`）的单子作废 |
| 409 | `move_not_allowed` | 待处置、已结束的单子转苗圃（带 `status`） |
| 409 | `serial_exhausted` | 续寄、转苗圃给号时该苗圃该年流水已编到 9999；带 `serial: { nursery, year, lastId }` |
| 403 / 409 | `receipt_not_allowed` | 不能生成凭条（007，第 8 节）或不能重打凭条（008，8.6 节）：`reason` 为 `finance`（只出现在两个读接口）、`no_nursery`、`other_nursery`（403）或 `voided`、`closed`（409）；消息在生成接口与两个读接口为“生成”版原因句，在重打接口为“重打”版原因句，在按记录下载接口（009，8.7 节）为“下载”版原因句 |
| 404 / 409 | `receipt_not_generated` | 读凭条或下载凭条文件时，这张单还没有生成过凭条（007，404）；重打时这张单还没有生成过凭条（008，409） |
| 404 | `receipt_reprint_not_found` | 按记录下载（009，8.7 节）：地址中的第几次不是正整数，或这张单没有第 N 次重打的记录 |
| 404 | `receipt_copy_not_kept` | 按记录下载（009，8.7 节）：第 N 次重打是本功能上线前的重打，当时没有留底；带 `copiesSince` |
| 413 | `payload_too_large` | 请求体超过 64 KB |
| 415 | `unsupported_media_type` | 写操作不是 `application/json` |
| 422 | `validation_failed` | 请求体字段不合要求，`fields` 全部列出 |
| 500 | `internal_error` | 消息固定为“系统出错了，请稍后再试。”，不带细节 |

## 2. 登录与会话

| 方法与路径 | 请求 | 成功 | 失败 |
| --- | --- | --- | --- |
| `POST /api/v1/session` | `{ "login": string, "password": string }`，都必填、非空；不接收跳转地址，其他字段忽略 | 200 `{ "account": Account }`，并设 Cookie | 400 `invalid_body`（`fields` 列出缺的字段名）；401 `invalid_credentials`，消息固定为 `账号或密码不正确。连续输错 5 次，账号将锁定 15 分钟。`——账号不存在、密码错误、处于锁定都返回这一个错误 |
| `DELETE /api/v1/session` | — | 204，删除会话并清 Cookie | 没有会话时也返回 204 |
| `GET /api/v1/me` | — | 200 `{ "account": Account, "today": "YYYY-MM-DD" }` | 401 |

`Account = { "login": string, "name": string, "role": "front" | "supervisor", "roleLabel": "前台" | "主管" }`

锁定：同一账号连续输错 5 次，从第 5 次输错的时刻起锁定 15 分钟（整 15 分钟可以登录）；锁定期间不校验密码、不计数、不延长锁定；一次成功登录后重新计数。

## 3. 寄养单

### 3.0 口径版本（003 起；006 加第 3 版）

三版口径写在服务代码里，只按日期选用，没有任何请求参数、配置项能改变版本：日期早于 `2027-03-01` 为第 1 版，`2027-03-01`～`2027-08-31` 为第 2 版，`2027-09-01` 及以后为第 3 版。结算按出园日（续寄时原单按续寄日）选版本，确认时把所用版本记在库中（`settlements.rules_version`）；已结束的单子按**保存的版本**（本服务 006 上线前保存的结算没有记录，按上一版规则认定：出园日不早于 `2027-03-01` 为第 2 版，否则第 1 版）；其余（含已作废）按今天。

```text
RulesView = {
  "version": 1 | 2 | 3,
  "name": "老口径（第 1 版）" | "新口径（第 2 版，2027 年 3 月 1 日起）" | "第 3 版口径（2027 年 9 月 1 日起）",
  "shortName": "第 1 版" | "第 2 版" | "第 3 版",
  "effectiveFrom": "2027-03-01",   // 第 2 版的生效日，三版都给，取值不变
  "largePotCm": 40 | 35 | 35,      // 盆径 ≥ 它为大盆（×1.5）
  "custodyFromDay": 8 | 6 | 4      // 约定取回日之后第几个养护日起代管（不含参展暂停的日子）
}
SettlementRules = RulesView + { "custodyStart": "YYYY-MM-DD" }   // 本单在该版下的代管开始日（含暂停顺延）
OrderRules      = RulesView + { "basis": "today" | "checkOut", "custodyStart": "YYYY-MM-DD" }
```

“代管满 30 个养护日”三版相同：最早可转日期为约定取回日之后第 `custodyFromDay + 30` 个养护日。

### 3.1 `GET /api/v1/orders` 列表

查询参数（全部可省略）：

| 参数 | 允许的取值 | 缺省 | 不合要求时 `params[].reason` |
| --- | --- | --- | --- |
| `status` | `all`、`boarding`、`awaiting_pickup`、`custody`、`pending_disposal`、`closed`、`voided` | `all` | `not_allowed`、`empty`、`duplicated` |
| `nursery` | 现有寄养单中出现过的苗圃代码之一（区分大小写） | 全部苗圃 | `not_found`、`empty`、`duplicated` |
| `id` | 非空文字，按完整单号精确匹配，前后空白不去掉；与当前单号或任一曾用单号（转苗圃前的单号）相同即匹配 | 不按单号查找 | `empty`、`duplicated` |
| `phone`（004） | 去掉首尾空白后为 11 位 ASCII 数字（按客户电话完全相等查）或 4 位数字（按客户电话最后 4 位查）；没有客户资料的单子按任何电话都查不到 | 不按电话查 | `invalid_phone`、`empty`、`duplicated` |
| `pageSize`（004） | 字符串 `20`、`50`、`100`（不接受 `020`、`20.0`） | `20` | `not_allowed`、`empty`、`duplicated` |
| `sort`（004） | `checkin_desc`（进园日从新到旧）、`checkin_asc`（进园日从旧到新）、`status`（按状态） | `checkin_desc` | `not_allowed`、`empty`、`duplicated` |
| `page` | 十进制正整数，1 到总页数（没有结果时只有第 1 页） | `1` | `not_integer`、`out_of_range`、`empty`、`duplicated` |

多个参数同时不合要求时 `params` 全部列出，顺序为：不认识的参数在前，其余按上表从上到下。`message` 写“列表条件不合要求：{参数中文名}{原因}”，参数中文名为 状态 / 苗圃 / 寄养单号 / 客户电话 / 每页条数 / 排序 / 页码；`invalid_phone` 的原因文字为“须为 11 位手机号或手机号后四位数字”。页码超出总页数要等查出结果才判断，只在其他条件都合要求时报，这时 `params` 为 `[{ "name": "page", "reason": "out_of_range", "totalPages": n }]`（004 起带 `totalPages`）。错误体不回显任何参数的原值。

200 响应：

```json
{
  "today": "2027-07-09",
  "rules": RulesView,
  "counts": { "all": 27, "boarding": 9, "awaiting_pickup": 3, "custody": 5, "pending_disposal": 2, "closed": 6, "voided": 2 },
  "nurseries": ["LS", "QS"],
  "page": 1, "pageSize": 20, "total": 27, "totalPages": 2, "from": 1, "to": 20,
  "items": [ OrderRow ]
}
```

- 排序（作用于全部筛选结果，再分页）：
  - `checkin_desc`（缺省，004 起）：进园日从晚到早，进园日相同按单号升序；`checkin_asc`：进园日从早到晚，进园日相同按单号升序；
  - `status`（004 前的缺省排序）：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废；同一状态内未结束的按约定取回日升序，已结束的按出园日降序，已作废的按作废日期降序；再按单号升序。
- `pageSize` 为所选的每页条数。
- `counts` 按苗圃、单号、电话条件计算，不受状态条件影响；已作废的单子只计入 `voided` 与 `all`。
- `rules`：今天适用的口径版本（见第 3.0 节），状态、筛选、计数、排序都按这一版算出。

`OrderRow = { "id", "nursery", "checkIn", "pickupDate", "checkOut": string|null, "potCount": number, "renewedFrom": string|null, "status": StatusView, "lastNoticeDate": string|null, "noticeCount": number, "idSource": "system"|"legacy", "activePause": { "startsOn", "returnsOn" }|null, "foundBy": { "formerId", "movedOn", "currentId" }|null, "customerName": string|null, "customerPhone": string|null }`

- `customerName`、`customerPhone`（004）：客户姓名（去掉首尾空白后）与完整 11 位电话（不脱敏）；没有客户资料时都为 `null`。

- `idSource`：`system` 为系统给号，`legacy` 为本次上线前已有的单子（旧单号）。
- `activePause`：今天落在某次有效暂停（开始日到回园日，首尾都算）中时给出；已结束、已作废的单子为 `null`。
- `foundBy`：按曾用单号找到时给出，否则 `null`。

`StatusView = { "code", "label": "在养"|"待取"|"代管"|"待处置"|"已结束"|"已作废", "daysToPickup"?, "overdueDays"?, "postponedDays"?, "daysToCustody"?, "custodyDay"?, "transferable"?, "transferredOn"?, "transferredByName"?, "checkOut"?, "voidedOn"?, "voidedByName"? }`——只带当前状态用到的字段；`transferable` 只在代管时出现，为转待处置三条条件是否全部满足；`postponedDays` 只在待取且代管开始日被参展暂停顺延时出现，为顺延的天数；`daysToCustody` 只在待取时出现，为代管开始日 − 今天（整数，≥ 1），页面显示为“{n} 天后转代管”。

状态规则：已作废 → `voided`（优先于其他状态）；已出园 → `closed`；已转待处置 → `pending_disposal`；从约定取回日次日起数、跳过有效暂停的日子，第 `custodyFromDay` 个日子（代管开始日；按今天适用的版本，第 1 版为 8、第 2 版为 6、第 3 版为 4）及以后 → `custody`（`custodyDay` = 代管开始日到今天不是暂停日的天数，今天是暂停日时不增加）；今天 ≥ 约定取回日 → `awaiting_pickup`（`overdueDays` = 今天 − 约定取回日，按日历天）；其余 → `boarding`（`daysToPickup`）。没有暂停时代管开始日 = 约定取回日 + 8（第 1 版）、+ 6（第 2 版）或 + 4（第 3 版）。

### 3.2 `GET /api/v1/orders/{id}` 详情

没有查询参数。200 响应：

```json
{
  "today": "2027-07-09",
  "order": {
    "id", "nursery", "orderedOn", "checkIn", "pickupDate", "checkOut": null,
    "pots": [ { "seq": 1, "diameterCm": "42", "dailyPrice": "6.00", "isLarge": true } ],
    "rules": OrderRules,
    "custodyStartChange": null | { "current": "2027-02-16", "previous": "2027-02-18" },
    "renewedFrom": null, "renewedTo": null,
    "status": StatusView,
    "timeline": [ { "status": "boarding", "state": "passed"|"current"|"future"|"skipped", "since": "2027-06-10"|null } ],
    "notices": [ { "date": "2027-06-20", "counted": true, "recordedByName": "刘芳" } ],
    "transfer": null | { "allMet": false, "items": [ TransferItem ] },
    "transferInfo": null | { "on": "2027-07-09", "byName": "李建国" },
    "settlementSummary": null | { "careDays": 21, "minimumFillDays": 0, "surchargeDays": 2, "total": "92.0", "pauseDays"?: 3 },
    "idSource": "system" | "legacy",
    "formerIds": [ { "id": "JY27LS0005", "movedOn": "2027-07-05" } ],
    "moves": [ { "seq": 1, "on": "2027-07-05", "byName": "王敏", "fromNursery": "LS", "toNursery": "QS", "formerId": "JY27LS0005"|null, "newId": "JY27QS0013"|null } ],
    "pauses": [ Pause ],
    "pauseCounts": { "2027": 1 },
    "activePause": null | { "startsOn", "returnsOn" },
    "voidInfo": null | { "on": "2027-07-02", "byName": "李建国", "reason": "…" },
    "moveTargets": [ "HQ", "QS" ],
    "customer": null | { "name": "王小明", "phone": "13812345678" }
  },
  "permissions": {
    "canCheckout": true, "canRenew": true, "canNote": true, "canTransfer": false, "transferDeniedReason": "role" | "status" | null,
    "canPause": true, "pauseDeniedReason": null | "status" | "voided",
    "canVoid": false, "voidDeniedReason": null | "voided" | "renewed" | "closed" | "role", "voidRenewedTo"?: "JY27HQ0004",
    "canMove": true, "moveDeniedReason": null | "voided" | "status" | "no_target",
    "actionsDeniedReason": null | "voided" | "closed"
  }
}
```

`Pause = { "seq", "startsOn", "returnsOn", "days", "state": "upcoming"|"active"|"returned"|"revoked", "registeredOn", "registeredByName", "modifiedOn", "modifiedByName", "revokedOn", "revokedByName", "editDeniedReason": null|"voided"|"closed"|"revoked"|"returned" }`——`pauses` 按开始日、序号排序，含已撤销的；`editDeniedReason` 为 `null` 时可修改回园日、可撤销。

- 单号不存在但是曾用单号时：404 `not_found`，错误体另带 `currentId`、`movedOn`；都不是时照旧 404。
- `customer`（004）：客户姓名与完整 11 位电话；没有客户资料时 `null`。续寄出的新单沿用原单的客户资料；续寄请求体中带客户资料也忽略。
- `pauseCounts`：有效暂停按开始日所在年份计数（不含已撤销）。
- `moveTargets`：现有寄养单中出现过的苗圃代码，去掉当前苗圃，升序。
- `timeline` 各项可带 `postponedDays`（代管项被暂停顺延的天数，只在大于 0 时出现）；在养、待取的单子，代管项（`state` 为 `future`、`since` 为 `null`）另带只读字段 `expectedOn`（预计代管开始日，已按有效暂停顺延），页面显示为“预计 {日期}”；作废的单子五项都为 `{ "state": "inactive", "since": null }`。
- `canCheckout`、`canRenew`、`canNote`：未结束且未作废。`voidDeniedReason` 按 已作废 → 已续成新单 → 已结束 → 不是主管 的顺序取第一个。

- `notices` 按日期升序，`counted = date ≥ pickupDate`。
- `rules`：该单适用的口径版本；已结束的单子 `basis: "checkOut"`、按保存的版本（第 3.0 节），其余 `basis: "today"`。`pots[].isLarge` 按 `rules.largePotCm` 判断。
- `custodyStartChange`：今天适用的版本不是第 1 版、约定取回日早于该版的生效日（第 2 版 2027-03-01、第 3 版 2027-09-01）、未结束、未作废、未转待处置时给出 `{ current, previous }`：今天这一版与它的上一版（第 2 版的上一版为第 1 版，第 3 版的上一版为第 2 版）下的代管开始日（都按有效暂停顺延），否则 `null`。
- `transfer` 在待取、代管时有值，其余为 `null`；待取时 `custody_days` 为 `{ "result": "unmet", "custodyDay": 0, "earliestOn" }`、`allMet` 恒为 `false`。`TransferItem = { "key": "custody_days"|"notice_count"|"notice_span", "result": "met"|"unmet"|"undetermined", "custodyDay"?, "earliestOn"?, "validCount"?, "ignoredDates"?, "first"?, "last"?, "spanDays"? }`。有效通知不足 2 次时 `notice_span` 为 `undetermined`，不算未满足。
- `permissions.canTransfer` 只在“代管且当前账号是主管”时为真；前台看代管单时 `transferDeniedReason = "role"`，单子不是代管时为 `"status"`。

### 3.3 `POST /api/v1/orders/{id}/notices` 记录取回通知

请求 `{ "date": "YYYY-MM-DD" }`。201 `{ "notice": { "date", "counted", "recordedByName" } }`。记录人取当前会话的账号，请求体中其他字段一律忽略。失败：422 `validation_failed`（`date`：`invalid_date`、`after_today`、`before_check_in`、`duplicate_date`）；409 `order_closed`、`order_voided`、`number_retired`；404。

不提供修改、删除通知的接口：对 `…/notices` 或 `…/notices/{date}` 的 PUT、PATCH、DELETE 返回 405 `method_not_allowed`。

### 3.4 `GET /api/v1/orders/{id}/checkout-preview?checkOut=YYYY-MM-DD` 出园预览

`checkOut` 可省略，缺省为今天。只读，不写库。判断顺序：404（曾用单号时带 `currentId`）→ 409 `order_voided` → 409 `order_closed` → 查询参数。不合要求时 400 `invalid_query`：

- `params: [{ "name": "checkOut", "reason": "invalid_date"|"before_check_in"|"after_today"|"in_pause"|"empty"|"duplicated" }]`，或出现其他参数名时 `{ "name": 该参数名, "reason": "unknown" }`；`in_pause`：出园日晚于某次有效暂停的开始日且早于其回园日（盆栽不在园；开始日、回园日当天可以）；
- `context: { "checkIn", "today", "pause"? }`，`in_pause` 时 `pause = { "startsOn", "returnsOn" }`；
- `message` 不带参数原值：`出园日不是有效的日期。` / `出园日早于进园日 {checkIn}，请重新选择。` / `出园日晚于今天 {today}，请重新选择。` / `出园预览条件不合要求：{参数名}{为空|重复|不认识}。`
- 页面用自己出园日框里的值与 `context` 拼出提示，例如 `出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。`
- `in_pause` 的消息：`盆栽还在参展暂停中（{开始日} 外出，{回园日} 回园），{开始日+1} 至 {回园日−1} 不能作为出园日。请在 {回园日} 回园当天或以后登记出园。`

200 `{ "settlement": Settlement }`（`kind: "preview"`），`settlement.rules` 按 `checkOut` 选版本。

### 3.5 `POST /api/v1/orders/{id}/checkout` 确认出园

请求 `{ "checkOut": "YYYY-MM-DD" }`。事务内锁住原单后重新校验、重新计算，写出园日与结算。201 `{ "settlement": Settlement }`（`kind: "checkout"`，带 `rules`；库中保存的结算不含 `rules`）。判断顺序：404 → 409 `number_retired` → 409 `order_voided` → 409 `order_closed` → 422。失败：422（`checkOut`：`invalid_date`、`before_check_in`、`after_today`、`in_pause`（另带 `args: { startsOn, returnsOn }`），消息如 `出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。`）；409 `order_closed`（含同一单重复确认，已有结算不变）。

### 3.6 `GET /api/v1/orders/{id}/settlement` 结算明细

200 `{ "settlement": Settlement }`，原样返回确认时保存的结算，另加 `rules: SettlementRules`（按保存的版本，见第 3.0 节；代管开始日按该版与该单有效暂停读取时现算）；倍率、金额、合计只来自保存的结算，不重算。单子没有结算时 404。

### 3.7 `GET /api/v1/orders/{id}/renewal-preview?renewOn=YYYY-MM-DD` 续寄预览

`renewOn` 可省略，缺省为今天；参数错误的写法同出园预览（参数名 `renewOn`，消息为 `续寄日不是有效的日期。` / `续寄日早于原单进园日 {checkIn}，请重新选择。` / `续寄日晚于今天 {today}，请重新选择。` / `续寄预览条件不合要求：{参数名}{为空|重复|不认识}。`）。

判断顺序与 `in_pause` 同出园预览（消息把“出园日”换成“续寄日”、“登记出园”换成“办理续寄”）。

200 `{ "settlement": Settlement（`rules` 按 `renewOn` 选版本）, "newOrderDefaults": { "nursery", "orderedOn", "checkIn", "pots": [...], "numberRule": { "nursery", "year" } } }`。`numberRule` 为新单号的给号规则（苗圃、年份取续寄日），确认前不给出具体单号。

### 3.8 `POST /api/v1/orders/{id}/renewal` 确认续寄

请求 `{ "renewOn", "newPickupDate" }`；新单号由系统给出，请求体带了 `newOrderId` 键（不论取值）即 422 `not_allowed`。一个事务内：锁住原单 → 校验全部字段（全部列出）→ 给号（`JY` + 续寄日年份两位 + 原单苗圃代码 + 该苗圃该年下一个流水，跳过已占用与已停用的号）→ 原单按 `renewOn` 结算（`kind: "renewal"`）并写出园日 → 插入新单（下单日期、进园日 = `renewOn`，苗圃、盆同原单，续自原单，`idSource: "system"`）。任一步失败整体回滚。201 `{ "settlement": Settlement, "newOrder": { "id" } }`。

判断顺序：404 → 409 `number_retired` → 409 `order_voided` → 409 `order_closed` → 422（全部列出）→ 409 `serial_exhausted`（原单不结算、不结束）。422 的 `fields` 中：`renewOn`（`invalid_date`、`before_check_in`、`after_today`、`in_pause`）、`newOrderId`（`not_allowed` `新寄养单号由系统给出，不能填写。`）、`newPickupDate`（`invalid_date`、`not_after_renew_on` `新约定取回日必须晚于续寄日 {renewOn}。`）。

### 3.9 `POST /api/v1/orders/{id}/transfer` 转待处置

请求体内容忽略（仍须 `application/json`）。判断顺序：未登录 401 → 415 → 单号不存在（也不是曾用单号）404 → 当前账号不是主管 403 `forbidden`（“只有主管可以转待处置。”）→ 409 `number_retired` → 409 `order_voided` → 单子不是代管 409 `not_in_custody`（“只有代管的单子可以转待处置。”）→ 事务内锁住原单按当天重新计算条件 → 不满足 409 `transfer_conditions_unmet`，错误体另带 `"transfer": { "allMet": false, "items": [TransferItem] }`，单子保持代管 → 满足时记下转入日期（今天）与操作人，200 `{ "order": { "id", "status": StatusView, "transferInfo": { "on", "byName" } } }`。

条件（按今天判断，三条都满足才可转）：今天不早于最早可转日期（从约定取回日次日起数、跳过有效暂停的日子，第 38 个日子，即第 31 个代管养护日；没有暂停时为约定取回日 + 38）；约定取回日当天及以后的通知 ≥ 2 次；最早与最晚一次有效通知相差 ≥ 5 天（按日期相减，不受暂停影响）。

### 3.10 参展暂停

都要求登录、`Content-Type: application/json`，没有查询参数（带任何查询参数即 400 `invalid_query`）；登记人、修改人、撤销人取当前账号；“今天”取业务时钟；事务内先锁单子再判断。

| 方法与路径 | 请求体 | 判断顺序 | 成功 |
| --- | --- | --- | --- |
| `POST /api/v1/orders/{id}/pauses` | `{ "startsOn", "returnsOn" }` | 404 → `number_retired` → `order_voided` → 409 `pause_not_allowed`（待处置、已结束，带 `status`）→ 422 | 201 `{ "pause": Pause }` |
| `PATCH /api/v1/orders/{id}/pauses/{seq}` | `{ "returnsOn" }`（其他字段忽略，开始日不能改） | 404 → `number_retired` → 404 `pause_not_found`（`seq` 不是正整数也如此）→ `order_voided` → `order_closed` → 409 `pause_revoked` → 409 `pause_locked` → 422 | 200 `{ "pause": Pause }`，记修改人与修改日期 |
| `POST /api/v1/orders/{id}/pauses/{seq}/revoke` | 忽略 | 同上（没有 422） | 200 `{ "pause": Pause }`（`state: "revoked"`） |

登记的 422 `fields`（几项同时不合要求时全部列出，按此顺序；字段错误另带 `args`，`message` 中日期为 `YYYY-MM-DD`）：

| `name` | `code` | 条件 | `args` |
| --- | --- | --- | --- |
| `startsOn` | `invalid_date` | 开始日不是有效日期 | — |
| `returnsOn` | `invalid_date` | 回园日不是有效日期 | — |
| `startsOn` | `before_check_in` | 开始日早于进园日 | `{ checkIn }` |
| `returnsOn` | `before_start` | 回园日早于开始日 | — |
| `returnsOn` | `too_long` | 首尾共超过 14 天 | `{ days }` |
| `startsOn` | `overlap` | 与某次有效暂停有任一天重叠（每次重叠各一条） | `{ startsOn, returnsOn }`（已登记的那次） |
| `startsOn` | `year_limit` | 本单开始日同一年份的有效暂停已有 2 次 | `{ year }` |
| `startsOn` | `status_regress` | 只在前 6 项都没有问题时才查：加上这次暂停后，代管中的单子会退回待取（状态不能退回） | `{ from: "custody", to: "awaiting_pickup", custodyStart }`；或 `{ from: "pending_disposal", to: "custody", earliestOn, transferredOn }` |

修改回园日的 422（`name` 都是 `returnsOn`）：`invalid_date`、`before_start`、`too_long`、`overlap`，前几项都没有问题时再查 `status_regress`。

`PUT`、`DELETE` `…/pauses/{seq}` 返回 405。

### 3.11 `POST /api/v1/orders/{id}/void` 作废（只有主管）

请求 `{ "reason" }`。判断顺序：415 → 404 → 409 `number_retired` → 409 `order_voided` → 409 `void_not_allowed`（先 `renewed` 后 `closed`）→ 403 `forbidden`（“只有主管可以作废单子。”）→ 422（`reason`：`required` “请填写作废原因。”、`too_long` “作废原因最多 200 字，现在 {n} 字。”；去掉首尾空白后按字符计）。成功 200 `{ "order": { "id", "status": StatusView, "voidInfo": { "on", "byName", "reason" } } }`。作废原因不写进日志。作废不可恢复，没有恢复的接口。

### 3.12 `POST /api/v1/orders/{id}/move` 转苗圃

请求 `{ "toNursery" }`。判断顺序：404 → 409 `number_retired` → 409 `order_voided` → 409 `move_not_allowed`（待处置、已结束，带 `status`）→ 422（`toNursery`：`required` “请选择转入苗圃。”、`same_nursery` “转入苗圃不能是当前苗圃。”、`not_allowed` “只能选择系统中已有的苗圃。”）→ 409 `serial_exhausted`（单子不变）。成功 200 `{ "order": { "id", "nursery", "formerId" } }`：系统给号的单子在转入苗圃换号（年份取这张单的下单日期，接着转入苗圃该年的流水），`formerId` 为原单号（停用、不再使用）；上线前的旧单不换号，`formerId: null`。进园日、约定取回日、盆栽、通知、暂停、计费都延续。

没有修改单号的接口：`PATCH`、`PUT`、`DELETE /api/v1/orders/{id}` 返回 405。

### 3.13 `GET /api/v1/exports/orders` 导出（004，只有主管）

- 判断顺序：未登录 401 `unauthenticated`“请先登录。登录后才能查看寄养单。” → 不是主管 403 `forbidden`“只有主管可以导出寄养单。”（不查库、不返回任何寄养单数据） → 查询参数不合要求 400 `invalid_query`（错误体与列表相同） → 200。
- 查询参数：`status`、`nursery`、`id`、`phone`、`sort`，取值、缺省与原因同第 3.1 节；`page`、`pageSize` 不属于导出条件，出现时与其他未列出的参数名一样为 `unknown`。
- 数据：一条 SQL（一个语句快照）按苗圃、单号、电话条件取出全部行，按状态筛选，再按 `sort` 排序（与列表同一套规则），不分页、不设数量上限。

200 响应：

```text
{
  "exportedOn": "YYYY-MM-DD",            // 业务时钟的今天（苗圃所在地）
  "fileName": "寄养单_YYYY-MM-DD.xlsx",
  "sheetName": "寄养单",
  "total": number,                       // = items.length；为 0 时页面不生成文件
  "items": [ ExportRow ]                 // 与列表同序
}
ExportRow = { "id", "customerName": string|null, "customerPhoneMasked": string|null /* 如 "138****1234" */, "nursery", "checkIn", "pickupDate", "potCount": number }
```

- 电话在服务端写入响应前脱敏（公用函数 `maskPhone`），响应中不含完整手机号；没有客户资料时姓名、电话都为 `null`。
- 日志只有 `http.request`（路由模板，不含查询串）。

## 4. `Settlement` 结算对象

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
  "daily": [ { "date": "2027-03-04", "fillIndex": null, "type": "normal", "amounts": ["9.525", "3.15"] } ],
  "rules": SettlementRules
}
```

- `rules`（003 起）：只出现在接口响应里，确认时写入库的结算（`detail`）不含它；预览与刚确认的响应按 `checkOut` 选版本，结算明细接口按保存的版本（第 3.0 节）。整张单（包括这一版生效日以前的养护日）都按这一版计算。

- 养护日：进园日次日到出园日（含）；同日进出为 0 个。不足 3 个时补足到 3 个（`minimum_fill`，不带日期，不加价）。
- `type`：`normal`、`custody_surcharge`（代管开始日起，×2）、`disposal_surcharge`（转入待处置当天起，×2）、`minimum_fill`、`pause`（有效暂停的日子，金额 0，不计养护日、不加价）。盆径 ≥ `rules.largePotCm`（第 1 版 40、第 2、3 版 35）厘米倍率 1.5；代管开始日按同一版本。
- 可选字段，只在进园日（不含）到出园日（含）之间有暂停日时出现：顶层 `pauseDays`（暂停日数）、`pots[].pause = { "days" }`、`ranges[]` 中 `type: "pause"` 的段、`daily[]` 中 `type: "pause"` 的行（各盆金额 `"0.00"`）。没有暂停日时不带这些字段，读的一方按 0 处理；上线前保存的结算同样没有这些字段。
- `careDays` 为扣除暂停日后的养护日；保底按扣除后的养护日判断。
- 逐盆金额按精确值（至少两位小数）不取整；`total` 为逐盆相加后四舍五入到角（0.05 元进一角），一位小数。

## 5. 页面路由（全部 GET，返回不含数据的 HTML 骨架）

| 路径 | 页面 | 未登录时 |
| --- | --- | --- |
| `/login` | 登录；`?reason=required` 显示“请先登录。登录后才能查看寄养单。”；登录成功后跳到 `safeNext(next)` | 正常显示。已登录时 302 到 `safeNext(next)`（只接受第 1 个字符为 `/`、第 2 个字符不是 `/` 或 `\`、不含控制字符的站内地址，其余去 `/orders`） |
| `/` | 302 到 `/orders` | 302 到 `/login?reason=required` |
| `/orders`、`/orders/{id}`、`/orders/{id}/checkout`、`/orders/{id}/settlement`、`/orders/{id}/renew`、`/orders/{id}/transfer` | 列表、详情、登记出园、结算、续寄、转待处置确认 | 302 到 `/login?reason=required&next=…` |
| `/orders/{id}/pauses/new`、`/orders/{id}/pauses/{seq}/edit`、`/orders/{id}/pauses/{seq}/revoke`、`/orders/{id}/void`、`/orders/{id}/move` | 登记参展暂停、修改回园日、撤销确认、作废、转苗圃 | 同上 |
| `/orders/{id}/receipt`（007；008 加重打） | 交接凭条：显示这张单最近一次给出的凭条（生成的或重打的；打开不算生成或重打），可打印、下载留底；不能生成或重打、没生成过、生成或重打失败、停用单号时显示相应说明 | 同上 |
| `/orders/{id}/receipt-reprints/{n}`（009） | 按记录下载第 n 次重打的凭条留底：页面请求 8.7 的接口，成功时就地下载并显示“已下载凭条留底”与“再下载一次”；没有下载到时显示原因卡片（没有这条重打记录、不能下载凭条、这次重打没有留底、没有下载到凭条、单号已停用、没有这张寄养单）与“返回寄养单详情”，不显示凭条与寄养信息；不把地址中的任意文字写进提示或标题 | 同上 |
| `/statements`、`/statements/export`、`/checkout-groups/{groupId}`（005） | 月度对账单（地址上的 `nursery`、`month` 原样交给接口）、直接导出对账单、一起结账结果页 | 同上 |
| `/exports/orders`（004） | 直接请求导出：页面检查地址上的 `page`、`pageSize`（合要求的去掉、不合要求的逐条提示且不导出），其余参数原样转给 `GET /api/v1/exports/orders`；主管就地导出并下载，前台显示“不能导出” | 同上 |
| `/assets/*` | CSS、JS、图标（不含数据，不要求登录） | — |
| `/healthz` | 200 `{"status":"ok"}`（能执行 `SELECT 1`），否则 503 `{"status":"unavailable"}` | — |

## 6. 只在测试环境开放的入口（服务拿到 `AIDH_SECRET_TEST_HOOK_TOKEN` 时）

请求头 `X-Test-Token` 与令牌一致时才开放；否则一律 404、测试时钟头一律忽略。这些入口不经登录。

| 方法与路径 | 请求 | 响应与限制 |
| --- | --- | --- |
| `POST /api/test/accounts` | `{ "login", "name", "role", "password", "nursery"? }` | 新建 201 / 更新 200 `{ "account": Account }`；`login` 必须以 `test-` 开头，否则 422；不改连续输错次数与锁定。`role` 为 `front`、`supervisor` 或 `finance`（005），否则 422“角色只能是 front、supervisor 或 finance。”。`nursery`（005；007 起前台也可）：只能与 `front` 或 `supervisor` 一起给、只能是测试苗圃 `^T[0-9A-Z]{3,15}$`，否则 422“只有前台和主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。”；`null` 清除，不带这个键时保留原值（前台与主管之间改角色同样保留，改为财务时清除）。返回的 `account` 仍为 `Account`（前台不带 `nursery`） |
| `DELETE /api/test/accounts/{login}` | — | 204；只删 `test-e2e-` 开头的账号，其他 422 |
| `POST /api/test/orders` | 与运维登记相同的字段；可带 `id`；可带 `customerName`、`customerPhone` 与 `requireCustomer`（布尔，缺省 `false`） | 不带 `id`：与运维登记同一个给号规则，系统给号（`idSource: "system"`），流水编满 409 `serial_exhausted`；带 `id`：按给定单号建“本次上线前已有的单子”（`idSource: "legacy"`）。201 `{ "order": { "id" } }`；不合要求 422，`message` 为现有登记的原消息；`nursery` 必须匹配 `^T[0-9A-Z]{3,15}$`。`requireCustomer: true` 时按登记脚本的规则校验客户资料，422 的 `message` 即脚本的那一行（如“没有登记：缺少客户电话（customerPhone）”）；为 `false` 时两项都不带即建“没有客户资料”的单子，只带一项时按同样规则校验两项；`requireCustomer` 不是布尔值时 422“requireCustomer 须为 true 或 false。” |
| `POST /api/test/order-batches`（004） | `{ "nursery", "count", "checkIn", "pickupDate", "customerName"?, "customerPhone"? }` | 一个事务内建 `count`（1～10000）张 `legacy` 单：单号 `{nursery}-00001` 起，下单日期与进园日为 `checkIn`，每单一盆（盆径 25、日单价 4.00），客户资料都相同或都没有。201 `{ "count", "firstId", "lastId" }`；输入不合要求 422；苗圃中已有其中任一单号时 422“这个测试苗圃中已有同号的单子。”，不建任何单 |
| `POST /api/test/customer-backfills`（004） | `{ "csv": string }` | 与补录脚本 `backfill-customers` 同一套判断与写入；200 `{ "exitCode", "lines" }`，`lines` 与脚本标准输出逐行相同。有一行的单号（或停用单号对应的当前单号）属于非测试苗圃时 422“只能补录测试苗圃中的单子，没有写入任何单子。”，不写入任何单子 |
| `POST /api/test/orders/{id}/legacy-receipt-records`（009） | `{ "records": [ { "kind": "generate" \| "reprint", "at": "带时区的 ISO 8601 时刻", "handoverAt"?: "带时区的 ISO 8601 时刻" } ] }`，1～20 项，按顺序追加 | 给测试苗圃的单子补“上线前”的生成与重打记录（没有留底、没有当时单号），供核验 AC9。操作人 `test-legacy`／“上线前记录”；重打项累计次数加 1，`reprint_no` 取加 1 后的值；交接时点取 `handoverAt`，没给时按现有规则沿用这张单最近一条记录。201 `{ "records": [{ seq, kind, reprintNo }], "reprintCount" }`。任一项不合要求时 422 `validation_failed`、整个不写：单子不存在或不在测试苗圃“只能为测试苗圃中的寄养单补记录。”；已有上线后的记录“这张单已有上线后的凭条记录，不能再补上线前的记录。”；`records` 不是 1～20 项“records 须为 1～20 项的数组。”；`kind` 不对；`at`、`handoverAt` 不是带时区的时刻；`at` 或 `handoverAt` 不早于上线日（`receipt.copiesSince`，苗圃时区）当天 0 点“补的上线前记录，时刻须早于上线日 {如 2027 年 1 月 5 日}。”；`at` 早于已有最新一条记录或不按先后“补的记录时刻须按先后排列，且不早于已有的记录。”；没有可沿用的交接时点“没有可沿用的交接时点，请给出 handoverAt。” |
| `PUT /api/test/serials/{nursery}/{year}` | `{ "last" }` | 把该测试苗圃该年已用到的流水设为 `last`（0～9999 的整数）；`year` 为 1～9999 的整数、`nursery` 须是测试苗圃，否则 422。200 `{ "nursery", "year", "last" }` |
| `DELETE /api/test/nurseries/{code}` | — | 一个事务内删该测试苗圃的单子及沿续寄关系续出去的单子（可能已转到别的测试苗圃），并清该苗圃的流水，连带删除该苗圃的一起结账标识（005）；200 `{ "deletedOrders": n }`。要删的单子中有非测试苗圃的单子时整个不删，409 `cleanup_blocked`（带 `blockedCount`）。`code` 必须是测试苗圃 |

测试时钟：`X-Test-Now`（业务时钟：“今天”与业务记录时刻；可只写 `YYYY-MM-DD`）与 `X-Test-Auth-Now`（登录时钟：锁定与会话空闲；带时区的 ISO 8601 时刻），互不影响，不跨请求保存；取值不合格式时 400 `invalid_test_clock`，不回显取值。

## 7. 月度对账单、一起结账、财务角色（005）

### 7.1 账号与角色

- `Account`：前台、财务为 `{ login, name, role, roleLabel }`；主管多一项 `nursery`（所属苗圃代码，没有登记时 `null`）。007 起前台账号也可由运维登记所属苗圃（只用于凭条的苗圃限制），但 `Account` 形状不变：前台仍不返回 `nursery`，页面需要时从详情的 `receipt.accountNursery` 取。`role` 为 `front`／`supervisor`／`finance`，`roleLabel` 为“前台”“主管”“财务”。`POST /api/v1/session` 与 `GET /api/v1/me` 返回同样的形状。
- 财务只读：下列写操作对财务一律 403 `forbidden`，`reason: "finance_read_only"`，消息“财务账号不能办理寄养单业务。”，在路由的查询参数检查之后、读请求体之前判断（带多余查询参数时先得到 400 `invalid_query`，同样不改任何数据）：`POST …/notices`、`POST …/checkout`、`POST …/renewal`、`POST …/transfer`、`POST …/pauses`、`PATCH …/pauses/{seq}`、`POST …/pauses/{seq}/revoke`、`POST …/void`、`POST …/move`、`POST /api/v1/checkout-groups`、`POST …/receipts`（007 生成凭条）、`POST …/receipt-reprints`（008 重打凭条）。前台、主管不变。
- 详情 `permissions` 对财务全部不可用：`canCheckout`、`canRenew`、`canNote`、`canTransfer`、`canPause`、`canVoid`、`canMove` 都为 `false`，`actionsDeniedReason`、`transferDeniedReason`、`pauseDeniedReason`、`voidDeniedReason`、`moveDeniedReason` 都为 `"finance"`。寄养单导出仍只有主管可用。

### 7.2 `GET /api/v1/statements` 月度对账单（只读，不写库）

查询参数只认 `nursery`、`month`，都可以不传；不认识的参数名 400 `unknown`（与本服务其他接口一致）。判断顺序：

1. 未登录 401；
2. 前台 403 `forbidden`，`reason: "role"`（不读查询参数）；
3. 没有登记所属苗圃的主管 403 `forbidden`，`reason: "no_nursery"`；
4. 不认识的参数、同一参数出现不止一次、空值：400 `invalid_query`，`params` 全部列出（不认识的在前，其余按 `nursery`、`month`），另带 `options`；
5. 主管给了别的苗圃：403 `forbidden`，`reason: "other_nursery"`，另带 `ownNursery`；
6. 财务给的 `nursery` 不是现有寄养单中出现过的苗圃代码（区分大小写）：`params` 加 `{ name: "nursery", reason: "not_found" }`；
7. `month` 不匹配 `YYYY-MM`：`invalid_month`；早于 `options.months.from`：`before_first`；晚于本月：`after_current`；
8. 第 6、7 步有问题时 400 `invalid_query`，`params` 按 `nursery`、`month` 列出，另带 `options: { nurseries, months: { from, to } }`。

错误体不回显参数原值，消息为“对账单条件不合要求：{苗圃|月份}{原因}。”。

| 参数 | 允许的取值 | 不传时 | 不合要求 |
| --- | --- | --- | --- |
| `nursery` | 财务：现有寄养单中出现过的苗圃代码；主管：本苗圃 | 主管为本苗圃；财务为按代码排序的第一个（系统中还没有寄养单时为 `null`，返回没有单子的对账单） | 财务 400 `not_found`；主管给了别的苗圃 403 `other_nursery` |
| `month` | `YYYY-MM`，在 `months.from`（全部苗圃最早有结算的月份，与本月取早者）与 `months.to`（本月）之间 | 上个月；上个月早于 `months.from` 时为 `months.from` | 400 `invalid_month`、`before_first`、`after_current` |

200：

```jsonc
{
  "today": "2027-07-05", "timeZone": "Asia/Shanghai", "nursery": "QS", "month": "2027-06", "isCurrentMonth": false,
  "options": { "nurseries": ["LS", "QS"], "months": { "from": "2026-11", "to": "2027-07" } },   // 主管只有本苗圃
  "summary": { "total": "1234.5", "count": 12, "checkoutCount": 10, "renewalCount": 2, "gapCount": 3, "voidGapCount": 1,
               "groupCount": 1, "groupOrderCount": 2, "pauseDays": 4 },
  "totals": { "normal": "…", "largeExtra": "…", "surcharge": "…", "minimumFillDays": 2, "minimumFill": "6.30", "rounding": "…", "pauseDays": 4, "total": "1234.5" },
  "lateEntries": [ { "id": "JY27QS0009", "kind": "checkout", "settledOn": "2027-06-30", "confirmedOn": "2027-07-02" } ],
  "sections": [
    { "kind": "system", "year": 2027, "firstId": "JY27QS0001", "minId": "JY27QS0001", "maxId": "JY27QS0012", "rows": [ /* StatementRow | GapRow */ ] },
    { "kind": "legacy", "rows": [ /* StatementRow，按单号码点顺序 */ ] }
  ],
  "groups": [ { "id": "HJ270620QS01", "checkOut": "2027-06-20", "orders": [ { "id": "JY27QS0004", "total": "40.5" } ], "total": "88.5" } ]
}
```

- 收入的单：现在属于该苗圃、结算日期（出园日；续寄原单为续寄日）落在该月 1 日至月末的全部已结算单。没有结算的单（含作废的）不成为单子行。
- `StatementRow`：`{ type: "order", id, idSource, formerIds: [{ id, movedOn }], kind: "checkout"|"renewal", settledOn, confirmedOn, late, renewedTo, breakdown, total, group }`。
  - `confirmedOn`：确认结算那一刻（`settled_at`）在苗圃所在地时区的日期；`late` 为确认月份晚于结算月份（月底后补登）。
  - `breakdown`：`{ normal, largeExtra, surcharge, minimumFill: { days, amount }, rounding, pauseDays }`，按保存的逐盆日单价、倍率与天数精确算出：普通养护费 Σp(N+C+D)、大盆多出来的 Σp(m−1)(N+C+D)、代管和待处置加价 Σp·m(C+D)、保底补足 Σp·m·F、取整差 = 应收 − 前四项（可为负）。金额按实际位数、至少两位小数；保存的结算缺逐盆数据时为 `null`。
  - `total`：保存的结算合计（一位小数），不重算。`group`：一起结账的 `{ id, size, total }`，单独结账为 `null`。
- `GapRow`：`{ type: "gap", id, reason }`，每个系统单号年份段内、本对账单最小与最大单号之间缺的号各一行；原因按先后取第一个：`voided`（带 `voided: { on, byName, reason }`）、`other_month`（带 `month`）、`unsettled`（带 `status: { code, label }`，按今天）、`moved`（带 `moved: { on, currentId }`）、`unused`。断号行不计入任何合计；旧单号不做断号判断。
- 响应中没有客户姓名与电话。

### 7.3 `GET /api/v1/orders/{id}/checkout-companions` 一起结账候选

- 没有查询参数；404（停用单号带 `currentId`）→ 409 `order_voided` → 409 `order_closed`，与出园预览相同。
- 200 `{ customer: { name, phone } | null, orders: [{ id, self, nursery, checkIn, pickupDate, potCount, status, activePause, selectable, deniedReason }], excluded: [{ id, status: "closed"|"voided" }] }`：`orders` 为同一客户电话、尚未结算、没有作废的单，本单在第一行，其余按单号；不同苗圃的 `selectable: false`、`deniedReason: "other_nursery"`。本单没有客户资料时 `customer` 为 `null`，`orders` 只有本单，`excluded` 为空。

### 7.4 `POST /api/v1/checkout-groups` 一起结账

- 不接受查询参数；请求体 `{ "orderIds": ["本单", "其他单", …], "checkOut": "YYYY-MM-DD" }`。判断顺序：401 → 400 `invalid_query` → 财务 403 → 415／413／400 → 422 `validation_failed`（`fields`：`orderIds` 的 `invalid`／`too_few`（少于 2 张）／`duplicate`，`checkOut` 的 `invalid_date`）→ 409 `group_checkout_rejected` → 201。不设张数上限。
- 一个事务内按单号顺序锁住全部单，逐张判断（每张只报第一个）：`not_found`／`number_retired`（带 `args.currentId`）→ `order_voided` → `order_closed` → `no_customer` → `phone_mismatch`（与本单电话不同）→ `nursery_mismatch`（带 `args.nursery`）→ 出园日 `invalid_date`／`before_check_in`／`after_today`／`in_pause`（带 `args.startsOn`、`returnsOn`）。本单不存在或停用时其他单不比电话与苗圃；本单没有客户资料时其他单不比电话。
- 有任一问题：409 `group_checkout_rejected`，消息“这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。”，`orders: [{ id, code, message, args? }]` 只列有问题的单；什么都不写。
- 全部满足：给标识 `HJ{出园日 YYMMDD}{苗圃代码}{当天序号}`（两位，第 100 次起三位），每张单按单张出园同一个计算各自结算（结算明细与单独按同一出园日出园时相同），201 `{ group }`：`{ id, nursery, checkOut, total, orders: [{ id, customerName, careDays, total }] }`（`orders` 按请求顺序）。

### 7.5 `GET /api/v1/checkout-groups/{groupId}`

200 `{ group }`（形状同上，`orders` 按单号排列）；不存在 404“没有这次一起结账。”。任何登录账号可读。

### 7.6 改动的只读接口

- `GET /api/v1/orders/{id}/settlement`：多一项与 `settlement` 并列的 `group`：一起结账的单为 `{ id, total, orderIds }`（同组全部单号，按单号排列），其余为 `null`；`settlement` 本身不变。
- `GET /api/v1/orders/{id}`：`order` 多一项 `checkoutGroup`，形状同上。

## 8. 交接凭条（007；008 加重打；009 加重打留底）

读凭条、下载留底的凭条不存库，按记录现算：凭条内容 = 这张单**最近一条**记录（“最近一次给出的凭条”）的交接时点 + 这张单**当前**的单号、盆数、盆径、约定取回日；最近一条是重打记录时另带“第 N 次打印”标记（008）。009 起每次重打另把这一次的下载文件全文原样存为“留底”，可按记录再下载（8.7），不随后来的重打、生成或单子数据变化；生成记录不存留底。生成与重打记录全部保留，不再只留最近 3 条。生成、重打是写操作；读凭条、下载都只读。五个凭条接口都**不接受任何查询参数**：带任何参数（未识别的名字、重复、空值）都返回 400 `invalid_query`，`params: [{ name, reason }]`，不回显原值，在查库与写库之前返回。

能否生成只看当前账号与单子当前状态，按下列先后取第一个成立的原因（与以前是否生成过无关）：财务 `finance` → 没有登记所属苗圃 `no_nursery` → 已作废 `voided` → 已结束 `closed` → 单子当前苗圃不是账号所属苗圃 `other_nursery`。可生成的状态为在养、待取、代管、待处置。原因句：

| `reason` | 状态 | `message` 与附加字段 |
| --- | --- | --- |
| `finance` | 403 | “财务账号只能查看，不能生成凭条。”（只在两个读接口；生成接口对财务返回 403 `forbidden`、`reason: "finance_read_only"`） |
| `no_nursery` | 403 | “你的账号没有登记所属苗圃，不能生成凭条。请联系运维为账号登记所属苗圃。” |
| `voided` | 409 | “这张单已作废，不能生成凭条。” |
| `closed` | 409 | “这张单已结束（{出园日，如 2027年6月2日}出园结算），不能生成凭条。”；带 `checkOut` |
| `other_nursery` | 403 | “这张单在苗圃 {单子苗圃}，你的账号所属苗圃是 {账号苗圃}，只能为本苗圃的寄养单生成凭条。”；带 `orderNursery`、`accountNursery` |

### 8.1 `GET /api/v1/orders/{id}` 详情（改动：加顶层 `receipt`）

响应由 `{ today, order, permissions }` 变为 `{ today, order, permissions, receipt }`，`order`、`permissions` 不变：

```
receipt = {
  canGenerate: boolean,
  deniedReason: null | "finance" | "no_nursery" | "voided" | "closed" | "other_nursery",
  accountNursery: string | null,        // 当前账号的所属苗圃（财务为 null）
  timeZone: string,                     // 苗圃时区（AIDH_CONFIG_NURSERY_TIME_ZONE）
  canReprint: boolean,                  // 008：能否重打
  reprintDeniedReason: null | "finance" | "no_nursery" | "voided" | "closed" | "other_nursery" | "not_generated",  // 008：先后同上，最后是“还没有生成过凭条”
  reprintCount: 0,                      // 008：这张单累计重打次数
  latest: null | { kind: "generate" | "reprint", reprintNo: integer | null, handoverAt: "2027-06-20T06:32:10.000Z" },  // 008：最近一次给出的凭条；从没生成过为 null
  copiesSince: "2027-07-01",            // 009：本功能上线日（迁移第一次执行的时刻，按苗圃时区取日）；此前的重打没有留底
  records: [ {
    at: "2027-06-20T06:32:10.000Z", byName: "王敏", byLogin: "qiantai01", kind: "generate", reprintNo: null,
    idAt: "JY27QS0008",                 // 009：记录发生时的单号（当时单号）；009 之前的记录为 null
    copy: null,                         // 009：重打有留底 "kept"／上线前的重打 "none"／生成记录 null
    copyFileName: null                  // 009：copy 为 "kept" 时为 "{idAt}_hx_R{reprintNo}.html"，否则 null
  } ]
    // 009 起为全部记录，最近的在前；没有为 []。at 为这条记录的时刻（生成或重打时刻）；008 起带 kind 与 reprintNo（重打记录的 N）
}
```

能下载某条留底的条件：`copy === "kept"` 并且 `canGenerate === true`；不能下载的原因取 `deniedReason`，与“下载留底”同一判断（009）。

所有能打开详情的账号（含财务、别的苗圃、没有所属苗圃的账号；已结束、已作废的单子）都返回这些字段。

### 8.2 `Receipt` 对象

```
{
  "orderId": "JY27QS0008", "receiptNo": "PZ-JY27QS0008", "last4": "0008",
  "generatedAt": "2027-06-20T06:32:10.000Z",   // 交接时点（最近一次生成的时刻，业务时钟）
  "timeZone": "Asia/Shanghai", "pickupDate": "2027-07-20", "potCount": 2,
  "pots": [ { "seq": 1, "diameterCm": "40" }, { "seq": 2, "diameterCm": "25" } ],
  "fileName": "JY27QS0008_hx.html",
  "reprintNo": null                              // 008：重打的凭条为 N（第 N 次打印），生成的凭条为 null
}
```

重打的凭条 `generatedAt` 为沿用的交接时点（重打时这张单最近一次给出的凭条的交接时点），不是重打时刻。

不带客户、苗圃、操作人、日单价与任何金额。

### 8.3 `POST /api/v1/orders/{id}/receipts` 生成凭条

请求体须为 `application/json`，内容忽略。成功 201 `{ receipt: Receipt }`，同一事务已记下一条生成记录（时刻为业务时钟，操作人为会话账号，另记当时单号）；009 起不再删除旧记录。判断顺序：401 → 400 `invalid_query` → 403 `forbidden`（财务，`finance_read_only`）→ 415 → 404 `not_found`“寄养单不存在。”／409 `number_retired`（带 `currentId`）→ 403/409 `receipt_not_allowed` → 500 `internal_error`（保存生成记录出错，整个回滚，没有记录也没有凭条）。

### 8.4 `GET /api/v1/orders/{id}/receipt` 读最近一次给出的凭条（生成的或重打的）

200 `{ receipt: Receipt }`，不写库。判断顺序：401 → 400 → 404 `not_found`（停用单号另带 `currentId`、`movedOn`，消息“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}。”）→ 403/409 `receipt_not_allowed`（不带任何寄养信息）→ 404 `receipt_not_generated`“这张单还没有生成过凭条。”。

### 8.5 `GET /api/v1/orders/{id}/receipt/file` 下载凭条文件

判断顺序与错误体同 8.4（错误为 JSON）。成功 200，正文为只含凭条本身的 HTML（样式内嵌，没有脚本与外部资源，可脱离系统打开并打印），不写库。所有响应（含 401、400 与各种拒绝）都带 `X-Receipt-Ver: 1`。成功时的响应头：

| 头 | 值 |
| --- | --- |
| `Content-Type` | `text/html; charset=utf-8` |
| `Content-Disposition` | `attachment; filename="{单号}_hx.html"; filename*=UTF-8''{单号}_hx.html`（ASCII 文件名中 `[^A-Za-z0-9._-]` 换成 `_`） |
| `X-Receipt-Ver` | `1` |
| `Cache-Control` | `no-store` |
| `X-Content-Type-Options` | `nosniff` |
| `Content-Security-Policy` | `default-src 'none'; style-src 'unsafe-inline'` |

重打的凭条在留存联标题后、交接联名称后各有一个“第 N 次打印”标记，`@page` 纸长多 13.5 毫米；文件名、标题、响应头不变。

### 8.6 `POST /api/v1/orders/{id}/receipt-reprints` 重打凭条（008）

重打这张单最近一次给出的凭条：交接时点不变，另印“第 N 次打印”（N 为这张单累计第几次重打）。请求体须为 `application/json`，内容忽略；不接受任何查询参数。成功 201 `{ receipt: Receipt, copyFileName: "{当时单号}_hx_R{N}.html" }`（`copyFileName` 为 009 新加），`receipt.reprintNo` 为本次的 N、`generatedAt` 为沿用的交接时点；同一事务已记下一条重打记录（时刻为业务时钟，操作人为会话账号，另记当时单号），并在同一条记录里存下这一次的下载文件全文作为留底（与这次重打后 8.5 下载到的 `{单号}_hx.html` 逐字节相同），累计次数加 1；009 起不再删除旧记录。同一张单几乎同时的重打按先后排队，N 不会相同。不改寄养单及其他任何数据。

判断顺序：401 → 400 `invalid_query` → 403 `forbidden`（财务，`finance_read_only`）→ 415 → 404 `not_found`“寄养单不存在。”／409 `number_retired`（带 `currentId`）→ 403/409 `receipt_not_allowed`（原因与先后同生成，消息为“重打”版原因句，如“这张单已作废，不能重打凭条。”，不带寄养信息）→ 409 `receipt_not_generated`“这张单还没有生成过凭条。” → 500 `internal_error`（保存重打记录或留底出错，整个回滚：没有记录、没有留底，次数不变，不返回凭条）。

### 8.7 `GET /api/v1/orders/{id}/receipt-reprints/{n}/file` 按记录下载重打留底（009）

- 路径参数：`id` 为寄养单的当前单号；`n` 为第几次重打，须为不超过 9 位、不以 0 开头的正整数。
- 查询参数：不接受任何参数（同本节开头）。请求体：无。要求登录。
- 只读：不写库，不改记录与次数。能否下载按下载那一刻的账号与单子状态判断，与 8.5“下载留底”同一判断（同一个函数）。

成功 200：正文为这一次重打存下的留底原样（UTF-8 HTML，只含凭条本身，样式内嵌，没有脚本与外部资源；标题“〔寄养〕盆栽交接凭条 · {当时单号}”，两处“第 N 次打印”）。响应头同 8.5，只是 `Content-Disposition` 的文件名为 `{当时单号}_hx_R{N}.html`（当时单号即重打时这张单的单号，转苗圃改号后仍为旧号）。

失败按下表先后返回第一个成立的结果。所有响应都带 `X-Receipt-Ver: 1`；错误体为通用 JSON 形状，不带寄养信息与凭条内容：

| 先后 | 状态 | `code` | 场合 | 消息与附加字段 |
| --- | --- | --- | --- | --- |
| 0 | 404 | `not_found` | 路径段百分号编码不合法（解码失败） | “找不到该资源。”（解码失败时连单号也读不出，按 DC-HT-DLV-20261231-EC05077B7041-0003 收窄） |
| 1 | 401 | `unauthenticated` | 未登录 | “请先登录。登录后才能查看寄养单。” |
| 2 | 400 | `invalid_query` | 带任何查询参数 | `params: [{ name, reason }]`，不回显原值 |
| 3 | 404 | `not_found` | 单号不存在／停用单号 | “寄养单不存在。”；停用单号带 `currentId`、`movedOn`，消息“单号 {停用单号} 已于 {日期} 转苗圃改为 {当前单号}。” |
| 4 | 404 | `receipt_reprint_not_found` | `n` 不是正整数，或这张单（只按当前单号查）没有第 `n` 次重打的记录 | `n` 为正整数时“寄养单 {当前单号} 没有第 {n} 次重打的记录。”；否则“寄养单 {当前单号} 没有这一次重打的记录（第几次须为正整数）。”，不回显地址原文（DC-HT-DLV-20261231-EC05077B7041-0002） |
| 5 | 403 | `receipt_not_allowed` | `reason`：`finance`、`no_nursery`、`other_nursery`（带 `orderNursery`、`accountNursery`） | “下载”版原因句，如“财务账号只能查看，不能下载凭条。”“这张单在苗圃 {单子苗圃}，你的账号所属苗圃是 {账号苗圃}，只能为本苗圃的寄养单下载凭条。” |
| 5 | 409 | `receipt_not_allowed` | `reason`：`voided`、`closed`（带 `checkOut`） | “这张单已作废，不能下载凭条。”“这张单已结束（{出园日}出园结算），不能下载凭条。” |
| 6 | 404 | `receipt_copy_not_kept` | 第 `n` 次重打是本功能上线前的重打，没有留底 | “第 {n} 次重打在 {上线日，如 2027 年 7 月 1 日}以前（本功能上线前），当时没有留底，不能下载。”；带 `copiesSince` |
| 7 | 500 | `internal_error` | 读取留底出错 | “系统出错了，请稍后再试。” |

财务账号不先返回 `forbidden`：本接口是只读接口，与 8.4、8.5 相同，返回 `receipt_not_allowed`、`reason: "finance"`。

### 8.8 页面

详情页“凭条生成记录”（标题旁“共 N 条”）：记录表四列“时刻”“类别”“操作人”“留底”。“留底”格：上线后的重打为链接“下载 {当时单号}_hx_R{N}.html”（`href` 为 `/orders/{当前单号}/receipt-reprints/{N}`，点击时在本页取文件并下载，不打开预览、不弹确认；没有下载到时同一标签页打开该地址显示原因），不能下载时为灰掉的“下载”按钮（悬停显示“下载”版原因句）、表下“下载凭条：{原因}”；上线前的重打为“上线前的重打没有留底”；生成记录为“—”。转过苗圃、改过单号的记录在类别下注明“当时单号 {单号}”。超过 8 条时表格在区域内滚动、表头固定。下载页见第 5 节。
