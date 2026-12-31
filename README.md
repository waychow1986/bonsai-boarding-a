# 盆栽寄养

苗圃的盆栽寄养服务：客户把盆栽寄放在苗圃，按天付养护费，到期取回。本仓库包含业务核心模块和前台、主管、财务使用的网页服务（Node.js，ES 模块）。

## 已有功能

- `src/orders.mjs`：寄养单的登记与查询（`createOrder`、`findOrder`、`listOrders`），数据存在调用方传入的存储对象里（`createStore()`）。行为不变；另把内部校验函数以 `validateOrderInput` 导出，供持久化登记复用同一套规则与消息。
- 网页服务 `src/server/main.mjs`：登录；寄养单列表（状态筛选含“已作废”、苗圃筛选、单号查找（原单号也能查到）、按客户电话查（完整 11 位或后四位）、每页 20／50／100 条、按进园日（缺省从新到旧）或按状态排序，列表与详情显示客户姓名与电话）；主管导出当前查询结果为 Excel（.xlsx，电话脱敏）；单子详情；记录取回通知；参展暂停（登记、修改回园日、撤销）；登记出园与结算；续寄（新单系统给号）；主管转待处置；主管作废；转苗圃；出园时同一客户、同一苗圃的几张单一起结账（每张单各自计算，记一个一起结账标识）；财务与苗圃主管的月度对账单（按苗圃、月份列出结算的单子、逐单拆分、断号、一起结账标识与应收合计，可导出 .xlsx；财务只读，看所有苗圃；主管只看所属苗圃；前台看不到）；寄养单详情页生成交接凭条（76 毫米纸宽，可打印、可下载 `单号_hx.html` 留底；只有登记了所属苗圃的前台、主管能为本苗圃在养、待取、代管、待处置的单子生成，生成和重打的记录全部保留）；生成过凭条的单子可重打（沿用交接时点、印“第 N 次打印”，N 按这张单累计重打次数），每次重打原样留一份底，可在详情页“凭条生成记录”里按记录再下载那一次的凭条（`单号_hx_R{N}.html`，009）。接口见 `docs/api.md`。
  - 页面：`/orders`、`/orders/{id}`、`…/checkout`、`…/settlement`、`…/renew`、`…/transfer`、`…/pauses/new`、`…/pauses/{seq}/edit`、`…/pauses/{seq}/revoke`、`…/void`、`…/move`、`/exports/orders`（直接请求导出）、`/statements`（月度对账单）、`/statements/export`（直接导出对账单）、`/checkout-groups/{标识}`（一起结账结果）、`…/receipt`（交接凭条）、`…/receipt-reprints/{N}`（按记录下载凭条留底，009）。
  - 计费、状态、转待处置条件、日期校验在 `src/domain/`（纯函数，金额用 BigInt 定点计算）。
  - 三版计费与代管口径（`src/domain/rule-versions.mjs`）只按日期选用：2027-09-01 起为第 3 版（35 厘米、约定取回日之后第 4 个养护日起代管），2027-03-01 起为第 2 版（盆径 35 厘米及以上为大盆、第 6 个养护日起代管），此前为第 1 版（40 厘米、第 8 个）。结算按出园日（续寄时按续寄日）选版本并把所用版本记在 `settlements.rules_version`，已结束的单子按记下的版本（006 以前保存的按出园日认定第 1／2 版），未结束的按今天；没有切换口径的配置或选项。
  - 数据存 PostgreSQL（`src/db/`），启动时自动建表（只建不删）。

## 寄养单的数据

```js
{
  id: 'JY26QS0001',          // 寄养单号：JY + 下单日期年份两位 + 苗圃代码 + 四位流水，由系统给出；上线前的单子保持原单号
  nursery: 'QS',             // 苗圃代码
  orderedOn: '2026-04-01',   // 下单日期
  checkIn: '2026-04-02',     // 进园日
  pickupDate: '2026-04-20',  // 约定取回日
  checkOut: null,            // 出园日，取走前为 null
  pots: [{ diameterCm: 32, dailyPrice: 4.5 }], // 每盆的盆径（厘米）和日单价（元，两位小数）
  customerName: '王小明',     // 客户姓名（004 起；库中列 customer_name），去掉首尾空白后 1～50 个字
  customerPhone: '13812345678' // 客户电话（004 起；库中列 customer_phone），11 位数字；两项同时有或同时没有（补录前的旧单没有）
}
```

日期一律是 `YYYY-MM-DD` 字符串，按苗圃所在地的日历日，不含时刻。

## 启动网页服务

```
npm ci
npm start        # 即 node src/server/main.mjs，监听 PORT（缺省 8080）
```

需要的环境变量（由平台注入，不写进代码与日志）：

| 变量 | 用途 |
| --- | --- |
| `AIDH_DEP_DB_ADDRESS`、`AIDH_DEP_DB_DATABASE`、`AIDH_DEP_DB_USER`、`AIDH_DEP_DB_PASSWORD` | PostgreSQL 连接 |
| `AIDH_CONFIG_NURSERY_TIME_ZONE` | 苗圃所在地时区（IANA 名称，如 `Asia/Shanghai`），用来确定“今天”；缺失或不合法时服务不启动 |
| `AIDH_SECRET_TEST_HOOK_TOKEN` | 只在测试环境提供：开放 `/api/test/` 造数入口与测试时钟请求头（009 起含 `POST /api/test/orders/{id}/legacy-receipt-records`：给测试苗圃的单子补“上线前”的凭条记录，见 `docs/api.md` 第 6 节）；正式环境不提供 |
| `PORT` | 可选，缺省 8080 |

## 运维脚本（在服务容器内执行，读同样的环境变量）

### 预设账号

账号没有管理页面，由运维预设。密码从标准输入读一行，不进命令行参数、不回显、不打印：

```
node scripts/accounts.mjs upsert --login qiantai01 --name 王敏 --role front
node scripts/accounts.mjs upsert --login zhuguan01 --name 李建国 --role supervisor
```

`--role` 为 `front`（前台）、`supervisor`（主管）或 `finance`（财务）。对已有账号执行会更新姓名、角色和密码（不解除锁定）。

前台与主管的所属苗圃用 `--nursery <苗圃代码>` 设定（财务带 `--nursery` 时提示“只有前台和主管可以设定所属苗圃（--nursery）。”，退出码 2）。主管只能查看所属苗圃的对账单，没有登记所属苗圃的主管看不到任何对账单；前台的所属苗圃只用于交接凭条（只能为所属苗圃的寄养单生成凭条），前台仍看不到对账单。没有登记所属苗圃的前台、主管不能生成凭条。重设密码时不带 `--nursery`，所属苗圃保持不变；前台与主管之间改角色保留所属苗圃，改为财务时自动清除：

```
node scripts/accounts.mjs upsert --login caiwu01 --name 王芳 --role finance
node scripts/accounts.mjs upsert --login zhuguan01 --name 李建国 --role supervisor --nursery QS
node scripts/accounts.mjs upsert --login qiantai01 --name 王敏 --role front --nursery QS
```

### 正式环境登记新寄养单

网页不提供“登记寄养单”页面，网页中新单只通过续寄产生。正式环境的新寄养单由运维在服务容器内执行脚本登记（001 交付人的决定 DC-0003）。单号由系统给出（002 交付）：`JY` + 下单日期年份两位 + 苗圃代码 + 四位流水，流水按“苗圃 + 年份”各自从 0001 起，作废、转苗圃停用的号不再使用：

```
node scripts/orders.mjs create < order.json
```

`order.json` 示例：

```json
{
  "nursery": "QS",
  "orderedOn": "2027-07-08",
  "checkIn": "2027-07-09",
  "pickupDate": "2027-07-30",
  "pots": [ { "diameterCm": 32, "dailyPrice": "4.50" }, { "diameterCm": 42, "dailyPrice": "6.00" } ],
  "customerName": "王小明",
  "customerPhone": "13812345678"
}
```

规则与提示和现有登记 `createOrder` 相同，另外拒绝格式对但不是真实日历日的日期（如 `2027-02-30`，提示“{字段} 不是 YYYY-MM-DD 格式”）。成功时输出 `已登记 {系统给出的单号}`；失败时输出消息并以退出码 1 退出：

- 传入了单号（输入中有 `id`）：`单号由系统给出，不能传入单号（请去掉 id）。`，不登记；
- 该苗圃该年的流水已编到 9999：`苗圃 {苗圃} {年份} 年的流水已编到 JY{yy}{苗圃}9999，不能再给号。请联系运维处理。`，不登记。
- 客户姓名、客户电话必填（004 交付），在其他字段都合要求后检查，只提示遇到的第一项：`没有登记：缺少客户姓名（customerName）`、`没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）`、`没有登记：缺少客户电话（customerPhone）`、`没有登记：客户电话须为 11 位数字（customerPhone）`。输出中不出现所填的姓名与电话。

续寄产生的新单沿用原单的客户姓名与电话；网页上没有填写或修改客户资料的入口。

### 一次性补录已有单子的客户资料

```
node scripts/orders.mjs backfill-customers < customers.csv
```

`customers.csv`：UTF-8（Excel“CSV UTF-8”另存的带 BOM 也可以），第一行表头 `单号,客户姓名,客户电话`，之后每行一张单。行号按表格行号数（表头第 1 行）。

- 只给还没有客户资料的单子写入；已结束、已作废的单子同样写入。一个事务，库出错时什么都不写。
- 逐行判断，每行只报第一个问题：列数不是 3、同一单号在表格中出现多次（这些行都不写）、单号是转苗圃停用的原单号（给出当前单号）、单号不存在、电话不是 11 位数字、姓名为空或超过 50 个字、这张单已有客户资料（不覆盖）。完全空白的行不算数据行。
- 第一行不是上面的表头、文件不是 UTF-8 文字或引号没有配对时，整个文件不处理。
- 输出 `共 {n} 行数据：已写入 {x} 张单，未写入 {y} 行。`，有未写入的行时逐行列出 `第 {行号} 行　{单号}　{原因}`（不回显姓名与电话）。全部写入时退出码 0；有未写入的行或整个文件不处理时 1；用法不对时 2。

注意：如果苗圃另有程序直接调用 `src/orders.mjs` 的 `createOrder` 登记，那样登记的单只在该程序的内存里，不会出现在网页上，需要以后另行接通。

## 测试

```
npm test                    # 单元测试：node --test tests/，几秒内完成，不连库
npm run check               # 静态检查：语法、JSON 声明、src/ 中无写死口令
npm run build               # 构建检查：模块能导入、页面引用的静态文件存在
npm run test:integration    # 集成测试：连 AIDH_DEP_DB_* 指向的库，每个文件在临时模式 it_* 中运行并删除
npm run test:e2e            # 端到端：对着 AIDH_SERVICE_WEB_URL，需要 AIDH_SECRET_TEST_HOOK_TOKEN
```

端到端用例每个文件自取测试苗圃（`T` 开头）和 `test-e2e-` 账号，结束时删除，可以重复执行、并行执行。
