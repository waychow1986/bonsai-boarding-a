# 编码计划：月度对账（财务和苗圃主管）

依据：
- 意图第 2 版（已接受，以下简称“意图”）；
- 规格 `spec.md`（已接受，以下按条目编号引用 FR、BR、ER、SP、LF、A、AC）；
- 已批准的原型 `prototype/`（第 2 轮，提交 fe2056a），以及产品负责人对 R4 的回答（GR-90208ac95ffb4015b98d0151f700255c:answer:1）与批准原型时对 R1～R3、R5～R16 的决定（GR-90208ac95ffb4015b98d0151f700255c:1）；
- 系统现状 `.ai-delivery/system-current.md`（以下简称“现状”，后面跟条号或小节名）；
- 仓库现状（提交 a88d4b2）。

这是第 2 版计划：按第 1 版的计划审查意见与产品负责人对一起结账序号超过 99 的回答（DC-HT-DLV-20261229-472CCB49A93A-0001）修订，逐条处理见第 15 节。

本计划只写本次改什么。现状中的约定全部沿用，不在这里重写：模块划分、路由声明方式、错误体、查询参数的共同校验（`readQuery`）、日志写法、BigInt 定点金额、造数入口与测试时钟、测试分层与命令，都按现状“代码约定”“可测性约定”“只供测试的入口与开关”。

## 1. 总体做法

1. **账号**（FR-001～FR-003、BR-5）：
   - `accounts.role` 增加取值 `finance`；
   - `accounts` 加一列 `nursery`（所属苗圃，可空，只有主管可以有值）；
   - 会话读出账号时一并读出 `nursery`；
   - 运维脚本 `scripts/accounts.mjs` 认 `--role finance` 与 `--nursery <苗圃代码>`。
2. **一起结账**（FR-090～FR-101、BR-4）：
   - 新表 `checkout_groups` 记下每次一起结账的标识；`settlements` 加一列 `group_id` 指向它。每张单的结算对象 `detail` 与单独出园时逐字相同，不写入任何分组信息。
   - 新接口 `POST /api/v1/checkout-groups` 在一个事务内锁住全部单子，逐张重新校验；任一张不满足，整次不写；全部满足时给标识，逐张调用现有的 `settle(order, checkOut, 'checkout')` 并保存（每张单仍按自己计算、各自取整）。
   - 出园页上的预览逐张调用现有的 `GET /api/v1/orders/{id}/checkout-preview`。这样每张单的预览与提示文字，和它单独出园时完全相同（FR-095、FR-096）。
   - 只勾本单时，页面仍调用现有的 `POST /api/v1/orders/{id}/checkout`，行为不变（EX-1）。
3. **对账单是只读的计算结果**（FR-010～FR-066、BR-1）：
   - 新接口 `GET /api/v1/statements?nursery=&month=` 只读 `settlements`、`orders`、`order_moves`、`checkout_groups`，不写库。
   - 逐单拆分由纯函数从保存的 `detail` 中逐盆的日单价、倍率与各类天数精确算出（第 4.3 节）。
   - 应收取保存的 `settlements.total`，取整差按“应收 − 前四项之和”算，所以五项相加按构造恰好等于应收（FR-041）。
   - 断号、分段、合计、补登、一起结账的组总额都由纯函数 `src/domain/statement.mjs` 算出；接口直接返回页面要显示的结构。
4. **导出由浏览器写文件**（FR-070～FR-074）：
   - 沿用 004 的做法（004 计划 D-1、D-2）：页面把**已经显示的那份**对账单数据交给 `src/web/js/xlsx.mjs` 写 .xlsx 并下载，所以文件内容与屏幕逐项相同（AC9）。
   - `xlsx.mjs` 增加三项：表头之前的标题行、按单元格指定的样式（加粗、红色加粗、金额格式）、以十进制文字写入的数值单元格。已有的寄养单导出不传这些选项，输出的工作表不变。
   - 直接打开导出地址 `/statements/export?…` 时，页面取同一个接口的数据，就地写文件并下载。
5. **权限都在服务端判断**（SP-1）：
   - 对账单接口按角色与所属苗圃拒绝（第 4.6 节）；
   - 所有写操作接口在处理函数开头、读请求体之前拒绝财务（第 4.9 节）；
   - 详情接口的 `permissions` 对财务全部为不可用，原因为 `finance`。
6. **不新增外部依赖，不新增 npm 包，不新增造数入口**。只扩展现有的 `POST /api/test/accounts`，让它能建财务账号与带所属苗圃的主管账号（第 5.9 节）。核验所需的其他状态都能经公开接口加测试时钟造出（第 7.4 节）。

## 2. 改哪些文件与顺序

按下面的顺序做。每步完成后，对照第 8.2 节的用例本地提交（编码会话按验收标准逐条提交）。

### 第 1 步：数据模型与领域纯函数（FR-001～FR-003、FR-020～FR-066、FR-090、FR-094、FR-099）

| 文件 | 改什么 |
| --- | --- |
| `src/db/schema.sql` | 按第 3 节在末尾追加：`accounts` 的角色约束与 `nursery` 列；新表 `checkout_groups`；`settlements.group_id` 与两个索引（只加不删，可重复执行） |
| `src/domain/accounts.mjs`（新） | `ROLES = ['front', 'supervisor', 'finance']`、`NURSERY_CODE = /^[0-9A-Z]{2,16}$/`、`accountNurseryProblem(role, nursery)`（第 4.1 节） |
| `src/domain/decimal.mjs` | 新增 `sumDecimals(values, minFraction)`（十进制文字相加，BigInt，不取整）与 `subDecimals(a, b, minFraction)`；已有函数不变 |
| `src/domain/statement.mjs`（新） | 对账单条件 `parseStatementQuery`、月份工具、逐单拆分 `breakdown`、系统单号解析、断号分类、分段与排列、合计与概要、补登判断、对账单上的一起结账组（第 4.2～4.6 节） |
| `src/domain/checkout-group.mjs`（新） | 一起结账请求体校验 `parseGroupBody`、逐张条件 `groupOrderProblems`、标识 `formatGroupId`（第 4.7、4.8 节） |
| `tests/statement.test.mjs`、`tests/checkout-group.test.mjs`、`tests/accounts.test.mjs`（新）；`tests/decimal.test.mjs` 不改，新函数的用例写进 `tests/statement.test.mjs` | 单元测试 |

### 第 2 步：库读写、脚本与接口（FR-003、FR-010～FR-015、FR-020～FR-066、FR-080～FR-083、FR-090～FR-105、FR-110～FR-112）

| 文件 | 改什么 |
| --- | --- |
| `src/db/repo.mjs` | 有以下几处改动：<br>• `getSession` 多读 `a.nursery`；<br>• `upsertAccount` 多一个参数 `nursery`（`undefined` 保留原值，`null` 清除，字符串设定；角色不是主管时一律写 `NULL`，第 4.1 节）；<br>• `saveSettlement` 多一个可选参数 `groupId`，写入 `settlements.group_id`；单张出园、续寄照旧传 `null`；<br>• 新增 `checkoutTogether(pool, { orderIds, checkOut }, ctx)`（一个事务，第 4.7 节）；<br>• 新增 `getCheckoutGroup(pool, groupId)`、`groupOfOrder(pool, orderId)`；<br>• 新增 `listStatementRows(pool, nursery, first, last)`、`lookUpGapNumbers(pool, ids)`、`firstSettlementDate(pool)`（第 4.2、4.4 节）；<br>• `deleteNurseryOrders`（只供测试的清理）在删单之后再删该苗圃的 `checkout_groups` |
| `src/server/app.mjs` | 路由表加入 `statementRoutes`、`checkoutGroupRoutes`；`authenticate` 返回的账号多带 `nursery` |
| `src/server/views.mjs` | `ROLE_LABELS` 加 `finance: '财务'`；`accountView` 只在主管时多带 `nursery`；`orderDetailView` 对财务给出全部不可用的 `permissions`（第 4.9 节），并多一项 `order.checkoutGroup`（第 5.6 节）；新增 `companionView` |
| `src/server/routes/statements.mjs`（新） | `GET /api/v1/statements`（第 5.1 节） |
| `src/server/routes/checkout-groups.mjs`（新） | `POST /api/v1/checkout-groups`、`GET /api/v1/checkout-groups/:groupId`（第 5.3、5.4 节） |
| `src/server/routes/orders.mjs` | 新增 `GET /api/v1/orders/:id/checkout-companions`（第 5.2 节）；结算明细响应多一项 `group`（第 5.5 节）；详情把 `groupOfOrder` 的结果交给 `orderDetailView` |
| `src/server/routes/actions.mjs` | 每个写操作路由的处理函数开头（路由的查询参数检查之后、读请求体之前）加 `denyFinance`（第 4.9 节）；`ERRORS` 不变 |
| `src/server/routes/test-hooks.mjs` | `POST /api/test/accounts` 认 `role: "finance"` 与 `nursery`（第 5.9 节） |
| `src/server/routes/pages.mjs` | 新增页面路由 `/statements`、`/statements/export`、`/checkout-groups/:groupId` |
| `src/server/query.mjs` | `REASON_TEXT` 加三个月份原因（第 5.11 节） |
| `scripts/accounts.mjs` | `--role front\|supervisor\|finance`；可选 `--nursery <苗圃代码>`（只用于主管）；输出加上角色与所属苗圃（第 4.1 节） |
| `docs/api.md` | 按第 5 节补契约 |
| `tests-integration/statement.test.mjs`、`tests-integration/checkout-group.test.mjs`、`tests-integration/finance.test.mjs`（新） | 集成测试（第 8.2 节） |

### 第 3 步：页面（FR-010～FR-016、FR-030～FR-074、FR-080～FR-082、FR-090～FR-112、FR-115、LF-001～LF-014）

| 文件 | 改什么 |
| --- | --- |
| `src/web/statements.html`、`src/web/js/statements.mjs`（新） | 月度对账单页（第 6.1 节） |
| `src/web/js/statement-text.mjs`（新，纯函数） | 对账单页与导出共用的文字：日期与月份显示、断号说明、条件不合要求的原因、导出文件的各行（第 6.1、6.2 节） |
| `src/web/js/statement-export.mjs`（新） | 把一份对账单数据写成 .xlsx 并下载（第 6.2 节） |
| `src/web/statement-export.html`、`src/web/js/statement-export-page.mjs`（新） | 直接打开导出地址时的页面（第 6.3 节） |
| `src/web/js/xlsx.mjs` | 标题行、单元格样式、十进制文字数值（第 4.10 节）；不传新选项时输出的工作表与现在逐字相同 |
| `src/web/js/checkout.mjs` | 出园页加“和同一客户的其他单子一起结账”一块；勾选两张及以上时改为逐张预览与一起确认（第 6.4 节） |
| `src/web/js/checkout-group.mjs`（新） | 出园页中一起结账这一块的渲染、勾选、逐张预览与确认（第 6.4 节） |
| `src/web/js/group-text.mjs`（新，纯函数） | 一起结账的文字、按角累加金额 `sumYuan`（第 6.4 节） |
| `src/web/checkout-group.html`、`src/web/js/checkout-group-done.mjs`（新） | 一起结账结果页（第 6.5 节） |
| `src/web/js/settlement.mjs`、`src/web/js/order.mjs`、`src/web/js/order-parts.mjs` | 一起结账说明条（FR-105、LF-013）；详情页对财务的只读显示（FR-111、LF-014） |
| `src/web/js/orders.mjs` | 财务时列表上方的只读说明 `#finance-note`（FR-110、LF-014） |
| `src/web/js/exports.mjs` | 财务直接打开寄养单导出地址时，说明中的账号类别写“财务账号” |
| `src/web/js/renew.mjs`、`transfer.mjs`、`pause-new.mjs`、`pause-edit.mjs`、`pause-revoke.mjs`、`void.mjs`、`move.mjs`、`sub-page.mjs`、`pause-text.mjs` | 财务打开办理页时只显示不能办理的说明与“返回单子详情”（FR-112） |
| `src/web/js/topbar.mjs` | 财务、主管多一个导航链接“对账单”；角色标签“财务”（LF-001） |
| `src/web/js/format.mjs` | 新增 `fullDate(date)`（“2027 年 6 月 10 日”）、`yearMonth(month)`（“2027 年 6 月”），都用 `Intl.DateTimeFormat('zh-CN')` 生成（FR-115） |
| `src/web/style.css` | 对账单表格（两行表头、固定表头、分段行、断号行、作废断号行、标识标签与标亮、补登标记、合计行）、出园页勾选表、结果页、说明条 |
| `tests/statement-text.test.mjs`、`tests/group-text.test.mjs`、`tests/xlsx-statement.test.mjs`（新） | 单元测试 |

### 第 4 步：端到端用例、测试环境准备、文档与声明

| 文件 | 改什么 |
| --- | --- |
| `e2e/support.mjs` | `createAccount(suffix, role, name, { nursery })` 可建财务与带所属苗圃的主管；新增 `readXlsxCells`（读出单元格的值、类型与样式编号），供导出用例逐格比较 |
| `e2e/statement.spec.mjs`、`e2e/group-checkout.spec.mjs`、`e2e/finance.spec.mjs`（新） | 第 8.2 节 |
| `scripts/test-env-setup.mjs` | 多建两个核验账号，并给核验主管设定所属苗圃（第 7.3 节） |
| `README.md` | 账号脚本的新参数；对账单与一起结账的说明 |
| `docs/deployment.json` | 改 `services[0].description`；`testIdentities` 加两项（第 9.2 节） |
| `.ai-delivery/features/005-v1/runtime/deployment.json` | 开发者命令（第 8.1 节，命令与上一交付相同） |

## 3. 数据模型

写在 `src/db/schema.sql` 末尾，启动时执行，只加不删，可重复执行：

```sql
-- ---------- 财务角色、主管所属苗圃、一起结账（005 编码计划第 3 节） ----------

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS nursery text NULL;

DO $$
DECLARE r record;
BEGIN
  -- 角色约束放宽为三种：按定义找出只认 front/supervisor 的那条（不依赖约束名），删掉后以固定名重加。
  -- 本次新加的三条按约束名排除：accounts_nursery_supervisor 的定义也含 role、不含 finance，
  -- 不排除的话从第二次启动起每次都会被删掉再重建（计划审查意见，见第 15 节）。
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'accounts'::regclass AND contype = 'c'
      AND conname NOT IN ('accounts_role_allowed', 'accounts_nursery_supervisor', 'accounts_nursery_format')
      AND pg_get_constraintdef(oid) LIKE '%role%' AND pg_get_constraintdef(oid) NOT LIKE '%finance%'
  LOOP
    EXECUTE format('ALTER TABLE accounts DROP CONSTRAINT %I', r.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_role_allowed') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_role_allowed CHECK (role IN ('front', 'supervisor', 'finance'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_supervisor') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR role = 'supervisor');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts'::regclass AND conname = 'accounts_nursery_format') THEN
    ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_format CHECK (nursery ~ '^[0-9A-Z]{2,16}$');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS checkout_groups (
  id text PRIMARY KEY,
  nursery text NOT NULL,
  check_out date NOT NULL,
  seq integer NOT NULL CHECK (seq >= 1),
  created_at timestamptz NOT NULL,
  created_by_login text NOT NULL,
  created_by_name text NOT NULL,
  UNIQUE (nursery, check_out, seq)
);

ALTER TABLE settlements ADD COLUMN IF NOT EXISTS group_id text NULL REFERENCES checkout_groups(id);
CREATE INDEX IF NOT EXISTS settlements_group_idx ON settlements (group_id) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS settlements_check_out_idx ON settlements (check_out);
```

| 表.列 | 类型 | 含义 | 约束 |
| --- | --- | --- | --- |
| `accounts.role` | `text` | 账号角色，增加 `finance`（显示“财务”） | `role IN ('front','supervisor','finance')`（约束名 `accounts_role_allowed`，替换原来的列约束） |
| `accounts.nursery` | `text`，可空 | 主管的所属苗圃代码；空表示“没有登记所属苗圃” | 只有主管可以有值；`^[0-9A-Z]{2,16}$`（两位大写字母的正式苗圃代码与 `T` 开头的测试苗圃都合格式） |
| `checkout_groups.id` | `text` 主键 | 一起结账标识，如 `HJ270620QS01`（第 4.8 节） | — |
| `checkout_groups.nursery`、`check_out`、`seq` | `text`、`date`、`integer` | 苗圃、出园日、当天该苗圃的序号 | `(nursery, check_out, seq)` 唯一；`seq ≥ 1` |
| `checkout_groups.created_at`、`created_by_login`、`created_by_name` | — | 确认时刻（业务时钟）与操作人 | 非空 |
| `settlements.group_id` | `text`，可空 | 这张单的结算属于哪次一起结账；单独出园与续寄为空 | 外键指向 `checkout_groups(id)` |

- 已有账号不需要改动：前台、主管照常登录；已有主管的 `nursery` 为空，按“没有登记所属苗圃”处理（FR-003）。
- 已有结算的 `group_id` 都为空，即单独结账（AC7“单独结账的单子不带这一标识”）。
- `settlements.detail` 不变，不写入分组信息，所以结算明细页的金额与明细逐字不变（AC13、EX-2）。
- 一组包含哪几张单，由 `settlements.group_id` 反查。组总额每次从各单的 `settlements.total` 相加得到，不另存（BR-4：新增的数据只有标识与它包含哪几张单）。
- 一张单只有一条结算，所以至多属于一组。组内各单同一苗圃、同一出园日，所以一组一定整体落在同一张对账单上。
- 转苗圃只能在结算前办理（现状第 46 条），所以结算之后 `orders.id` 不会再变。`settlements.order_id` 原有的 `ON UPDATE CASCADE` 不受影响。
- `settlements_check_out_idx` 供对账单按月份取数；`settlements_group_idx` 供按标识取组。
- 对账单本身不存库。查看、导出都不写入（BR-1）。

## 4. 规则的实现口径

### 4.1 账号、角色与所属苗圃（`src/domain/accounts.mjs`、`repo.upsertAccount`、`scripts/accounts.mjs`；FR-001～FR-003、A-1）

- `accountNurseryProblem(role, nursery)` 的结果：
  - `nursery` 为 `undefined` 或 `null`：没有问题；
  - 角色不是 `supervisor` 而给了所属苗圃：`'not_supervisor'`；
  - 不匹配 `^[0-9A-Z]{2,16}$`：`'invalid_code'`；
  - 其余没有问题。
- 不要求所属苗圃已在寄养单中出现过。新苗圃可能还没有单子，这时该主管的对账单为空（FR-024）。
- `upsertAccount(pool, { login, name, role, passwordHash, nursery })`：
  - 角色不是主管：`nursery` 一律写 `NULL`（满足约束 `accounts_nursery_supervisor`；主管改为财务、前台时自动清除）；
  - 角色是主管：`nursery === undefined` 时保留原值（新建时为 `NULL`），`null` 时清除，字符串时设定。
  - 运维重设主管密码时不带 `--nursery`，所属苗圃不变。
- `scripts/accounts.mjs`：
  - 用法：`node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front|supervisor|finance [--nursery <苗圃代码>]`；
  - 判断顺序（参数问题退出码 2，不读密码、不连库）：
    1. 子命令与成对参数沿用现在的判断；
    2. `--role` 不是三种之一：输出用法；
    3. `--nursery` 与非主管角色同时出现：“只有主管可以设定所属苗圃（--nursery）。”；
    4. `--nursery` 不合格式：“所属苗圃须为苗圃代码（大写字母或数字，2～16 位）。”；
  - 成功输出：
    - 前台、财务：“已新建账号 {账号}（{角色名}）”或“已更新账号 {账号}（{角色名}）”；
    - 主管：同上，另加“，所属苗圃 {代码}”或“，没有登记所属苗圃”（写的是保存后的值）；
  - 保存失败照旧只输出错误类名、退出码 1。
- 会话（`repo.getSession`）多读 `a.nursery`；`app.authenticate` 的账号对象为 `{ login, name, role, nursery }`。每次请求都从库里读，运维改了角色或所属苗圃后，下一次请求即生效。
- `accountView(account)`：
  - 前台、财务仍为 `{ login, name, role, roleLabel }`，与现在逐字相同；
  - 主管多一项 `nursery: string|null`；
  - `roleLabel` 为“前台”“主管”“财务”。

### 4.2 对账单收哪些单、归哪个月（`listStatementRows`、`statement.mjs`；FR-020～FR-024、FR-033、BR-2、BR-3、A-4）

- 一张对账单由“苗圃 + 月份”确定。月份写作 `YYYY-MM`，范围是该月 1 日到月末，含首尾（BR-3）。月末天数按日历算，闰年 2 月为 29 日。
- 取数（一条语句，即一个快照）：

```sql
SELECT o.id, o.id_source, s.kind, s.check_out, s.settled_at, s.total::text AS total, s.detail, s.group_id,
       (SELECT r.id FROM orders r WHERE r.renewed_from = o.id) AS renewed_to,
       (SELECT coalesce(json_agg(json_build_object('id', m.former_id, 'movedOn', m.moved_on::text) ORDER BY m.seq), '[]')
          FROM order_moves m WHERE m.order_id = o.id AND m.former_id IS NOT NULL) AS former_ids,
       (SELECT count(*)::int FROM settlements g WHERE s.group_id IS NOT NULL AND g.group_id = s.group_id) AS group_size,
       (SELECT sum(g.total)::text FROM settlements g WHERE s.group_id IS NOT NULL AND g.group_id = s.group_id) AS group_total
FROM settlements s JOIN orders o ON o.id = s.order_id
WHERE o.nursery = $1 AND s.check_out BETWEEN $2 AND $3
```

- 收入的单：现在属于该苗圃（`o.nursery`，BR-2），且结算日期（`settlements.check_out`）落在该月的全部已结算单。
  - 出园结算的结算日期是出园日；续寄原单的结算日期是续寄日（现状第 29 条：续寄时原单的出园日即续寄日）。
  - 一张单只有一条结算，所以只出现在一个月份（FR-020）。
  - 没有结算的单（含作废的单）不在 `settlements` 中，不会成为单子行（FR-022）。
  - 本功能上线前的结算同样在内（FR-023）。
- 确认日期 `confirmedOn`：用现有的 `todayIn(config.timeZone, settled_at)`，把 `settled_at` 换成苗圃所在地时区的日历日（A-4）。`settled_at` 是确认那一刻的业务时钟，所以测试时钟 `X-Test-Now` 能造出“2 月 2 日确认、1 月 31 日出园”。
- 补登 `late`：确认日期所在的月份晚于结算日期所在的月份（`confirmedOn.slice(0, 7) > settledOn.slice(0, 7)`），不区分出园与续寄（A-4）。当天出园当天确认、或同月内晚几天确认的，都不标（AC3（细化））。
- 可选的月份（FR-012、R1、A-3）：
  - `months.to` 为本月，即业务时钟今天所在的月份；
  - `months.from` 为 `min(全部苗圃中最早的 settlements.check_out 所在月份, 本月)`。取 `min` 是为了系统里还没有任何结算时，只能选本月（A-3）。
- 缺省月份（FR-013、R2）：上个月。上个月早于 `months.from`（系统里还没有更早的结算）时，取 `months.from`。见 D-6。

### 4.3 逐单拆开（`breakdown(detail, total)`；FR-040～FR-042、AC4）

输入是保存的 `detail`（现状“`Settlement`”形状）与 `settlements.total`（一位小数文字）。逐盆取出：

| 记号 | 取自 `detail.pots[i]` |
| --- | --- |
| `p` 日单价原价 | `dailyPrice` |
| `m` 倍率 | `multiplier`（"1" 或 "1.5"；哪盆算大盆以保存的倍率为准，即结算日期所在的版本，FR-040） |
| `N` 普通养护日 | `normal.days` |
| `C` 代管加价日 | `custodySurcharge.days` |
| `D` 待处置加价日 | `disposalSurcharge.days` |
| `F` 保底补足天 | `minimumFill.days` |

| 输出 | 算法（各盆相加，BigInt 精确，不取整） |
| --- | --- |
| `normal` 普通养护费 | Σ `p × (N + C + D)` |
| `largeExtra` 大盆多出来的 | Σ `p × (m − 1) × (N + C + D)`，`m = 1` 的盆为 0 |
| `surcharge` 代管和待处置加价 | Σ `p × m × (C + D)` |
| `minimumFill` 保底补足 | `{ days: detail.minimumFillDays, amount: Σ p × m × F }` |
| `rounding` 取整差 | `total − (normal + largeExtra + surcharge + minimumFill.amount)`，可以为负 |
| `pauseDays` 参展暂停扣掉的天数 | `detail.pauseDays ?? 0` |

- 恒等式：每盆的金额 `amount = p·m·N + 2·p·m·(C+D) + p·m·F`（现状第 10、11、13 条），等于 `p(N+C+D) + p(m−1)(N+C+D) + p·m(C+D) + p·m·F`。所以前四项之和恰好等于保存的 `potsSum`，取整差即 `total − potsSum`。
  - 取整差按“`total` 减前四项”算，五项相加按构造恰好等于应收（FR-041）。
  - 单元测试另外断言“前四项之和 = 保存的 `potsSum`”（第 8.2 节，对随机造出的结算逐一核对）。
- 输出格式：金额是十进制文字，按实际位数、至少两位小数（`formatAmount` 同一种写法，如 `66.50`、`22.225`、`-0.025`、`0.00`）；应收沿用保存的一位小数文字（如 `88.7`、`60.0`）（FR-031、R5）。
- AC4 的三个算例逐字作为单元测试的期望值：
  - 88.7 → `66.50`、`22.225`、`0.00`、`{0, 0.00}`、`-0.025`；
  - 60.0 → `30.00`、`15.00`、`15.00`、`{0, 0.00}`、`0.00`；
  - 9.5 → `3.15`、`0.00`、`0.00`、`{2, 6.30}`、`0.05`；
  - 第 1 版、盆径 38 的单 → `largeExtra` 为 `0.00`（AC4（细化））。
- `detail` 中缺少 `pots` 或逐盆天数时（不会出现：`settlements` 表自 001 起就以这一形状保存，见风险 TR-3），`breakdown` 返回 `null`。页面这一行的拆分格写“—”，不计入拆分合计；应收照常计入。

### 4.4 排列、分段与断号（`statement.mjs`；FR-050～FR-053、AC5、AC6、A-5）

- 系统单号的解析 `parseSystemId(id, nursery)`：`id_source` 为 `system`，且 `id === 'JY' + yy + nursery + ssss`（`yy` 两位数字，`ssss` 四位数字）时，得到 `{ year: 2000 + yy, serial }`。系统单号的苗圃部分就是单子现在的苗圃，因为转苗圃会换成转入苗圃的号（现状第 48 条）。
- 行的先后：
  1. 系统单号按年份从早到晚分段，段内按流水从小到大；
  2. 之后是“旧单号”一段，按单号文字的码点顺序从小到大（`a < b` 比较，见 D-7）。
- 分段标题（FR-050、AC5（细化））：
  - 系统单号：`{ kind: 'system', year, firstId: formatOrderId(nursery, year, 1), minId, maxId }`；
  - 旧单号：`{ kind: 'legacy' }`；
  - 没有单子的段不出现。
- 断号：每个系统单号段内，在本段最小与最大流水之间，逐个找不在本对账单中的流水，拼成单号 `JY{yy}{nursery}{ssss}`。最小号之前、最大号之后不找，旧单号不找（FR-051）。
- 每个断号号码只标一种原因（FR-052），按下表从上到下取第一个符合的：

| 顺序 | 条件（`lookUpGapNumbers` 一次查出） | `reason` | 随附 |
| --- | --- | --- | --- |
| 1 | `orders.id` 为该号且 `voided_on` 非空 | `voided` | `voided: { on, byName, reason }`（作废日期、操作的主管、作废原因） |
| 2 | `orders.id` 为该号且有结算 | `other_month` | `month`（该单结算日期所在月份 `YYYY-MM`；它不在本对账单中，所以一定是其他月份） |
| 3 | `orders.id` 为该号，没有结算也没有作废 | `unsettled` | `status: { code, label }`（按业务时钟今天，用现有 `orderStatus` 算出，如 `custody`／“代管”） |
| 4 | `order_moves.former_id` 为该号 | `moved` | `moved: { on, currentId }`（转苗圃日期与这张单现在的单号，A-5） |
| 5 | 以上都不是 | `unused` | — |

- 断号行不带金额，不计入任何合计（FR-053）。
- 一段内的断号最多 9998 个（流水 0001～9999），查询为 `WHERE id = ANY($1)` 与 `WHERE former_id = ANY($1)` 各一条，不逐号查库。

### 4.5 合计、概要、补登与对账单上的一起结账（FR-024、FR-033、FR-060、FR-061、FR-065、FR-066）

- 合计行 `totals`：
  - 只累加单子行：五项各自相加；`minimumFillDays` 与 `minimumFill`（金额）分别相加；`pauseDays` 相加；
  - `total` 为各行应收逐行相加，显示一位小数（FR-060）；
  - 拆分为 `null` 的行不计入拆分合计（第 4.3 节）。
- 概要 `summary`（FR-061）：
  - `total` 应收合计；
  - `count`（单子行张数），其中 `checkoutCount`（出园）、`renewalCount`（续寄原单）；
  - `gapCount`（断号个数），其中 `voidGapCount`（作废）；
  - `groupCount`（一起结账组数）、`groupOrderCount`（共几张单）；
  - `pauseDays`。
- 补登 `lateEntries`：本对账单中 `late` 为真的单，按单号排列（同行的先后），每项 `{ id, settledOn, confirmedOn }`（FR-033）。
- 一起结账：
  - 行上的 `group` 为 `{ id, size, total }`，取自第 4.2 节查询中的 `group_size`、`group_total`；单独结账的行为 `null`（FR-065）。
  - `groups`：本对账单中出现的各组，按标识排列；每组为 `{ id, checkOut, orders: [{ id, total }], total }`，`orders` 按单号排列，`total` 为组内各单应收之和（FR-066）。
  - 组内各单同苗圃、同出园日，一定都在这张对账单里（第 3 节）。所以 `groups[].orders` 与行上的 `size` 一致，`total` 与 `group_total` 一致；单元测试与集成测试都核对这一点。
- 没有单子时（FR-024）：`sections`、`groups`、`lateEntries` 为空，`totals` 各项为 `0.00`（天数为 0），`summary.total` 为 `0.0`。
- 本月（FR-014）：`isCurrentMonth` 为真时，页面写明截至 `today`。

### 4.6 对账单的条件、缺省与权限（`parseStatementQuery`、`routes/statements.mjs`；FR-011～FR-015、FR-080～FR-083、R1、R2、A-2、A-8、组织约定）

查询参数只认 `nursery`、`month`，两者都可以不传。判断顺序如下，同一请求有多个问题时返回第一步就拦下的结果：

| 步 | 判断 | 结果 |
| --- | --- | --- |
| 1 | 没有有效会话 | 401 `unauthenticated`（现有） |
| 2 | 角色是前台 | 403 `forbidden`，`reason: "role"`，消息“对账单只有财务和苗圃主管可以查看。”（不查库） |
| 3 | 主管没有登记所属苗圃 | 403 `forbidden`，`reason: "no_nursery"`，消息“你的账号还没有登记所属苗圃，看不到任何苗圃的对账单。所属苗圃由运维设定，请联系运维。” |
| 4 | `readQuery`：出现不认识的参数名（`unknown`）、同一参数不止一次（`duplicated`）、空值（`empty`） | 400 `invalid_query`，`params` 全部列出，不认识的在前，其余按 `nursery`、`month` 的顺序；另带 `options`（同 200 的 `options`） |
| 5 | 主管给了 `nursery` 且不等于本苗圃 | 403 `forbidden`，`reason: "other_nursery"`，另带 `ownNursery`，消息“只能查看本苗圃（{代码}）的对账单。”（FR-081） |
| 6 | 财务给了 `nursery`，但它不是现有寄养单中出现过的苗圃代码（`listNurseries`，A-2，区分大小写） | `params` 加 `{ name: "nursery", reason: "not_found" }` |
| 7 | `month` 不匹配 `^\d{4}-(0[1-9]\|1[0-2])$` | `params` 加 `{ name: "month", reason: "invalid_month" }` |
| 7 | `month` 早于 `months.from` | `params` 加 `{ name: "month", reason: "before_first" }` |
| 7 | `month` 晚于 `months.to`（本月） | `params` 加 `{ name: "month", reason: "after_current" }` |
| 8 | 第 6、7 步有问题 | 400 `invalid_query`，`params` 按 `nursery`、`month` 的顺序全部列出，另带 `options: { nurseries, months: { from, to } }`，供页面填选择框并写明可选范围（AC-101） |

- 错误体与消息都不回显参数原值（组织约定，现状“HTTP 共同约定”）。消息为“对账单条件不合要求：{参数中文名}{原因}”，参数中文名为“苗圃”“月份”。
- 不传时的缺省（FR-013、R2）：
  - 苗圃：主管为本苗圃；财务为 `listNurseries` 的第一个，即按苗圃代码排序（与列表苗圃筛选的排序相同）；系统中还没有任何寄养单时为 `null`，返回一张没有单子的对账单；
  - 月份：见第 4.2 节。
- 不合要求的取值一律返回 400，不改按缺省显示（FR-015）。
- 第 2、3 步在读查询参数之前判断，所以前台、没有所属苗圃的主管不论地址上写什么，都拿不到任何单子、金额或可选苗圃列表（FR-083）。
- 为此路由声明 `query: null`（不让服务在进入处理函数前统一检查查询参数），由处理函数在第 2、3 步之后自己调用 `readQuery(url.searchParams, ['nursery', 'month'])`；与现有 `GET /api/v1/orders`、`GET /api/v1/exports/orders` 的写法相同。

### 4.7 一起结账：校验与事务（`checkout-group.mjs`、`repo.checkoutTogether`；FR-090、FR-093、FR-094、FR-098、FR-101、AC8、A-7）

- 请求体 `parseGroupBody(body)`，422 `validation_failed`，`fields` 全部列出：
  - `orderIds` 不是数组：`{ name: "orderIds", code: "invalid" }`，消息“请勾选要一起结账的单子。”；
  - 数组成员不是非空字符串：同上 `invalid`；
  - 少于 2 张：`{ name: "orderIds", code: "too_few" }`，消息“一起结账至少要有两张单；只结本单请用登记出园。”；
  - 有重复单号：`{ name: "orderIds", code: "duplicate" }`，消息“同一张单不能勾选两次。”；
  - `checkOut` 不是有效日期：`{ name: "checkOut", code: "invalid_date" }`（与单张出园同一消息）。
  - 不设张数上限（FR-093、R14）。请求体上限沿用 64 KB，按每个单号 20 字节估约 3000 张，见风险 TR-2。
- 第一个单号是“本单”（出园页所在的单），其余单子与它比较客户电话与苗圃。
- 事务：
  1. 按单号排序后逐张 `SELECT … FOR UPDATE`（固定的加锁顺序，两次同时提交的一起结账不会互相死锁）；
  2. 逐张判断第 4.7 节下表的条件，收集**全部**问题；
  3. 有任一问题：不写任何数据，返回 409 `group_checkout_rejected`；
  4. 全部满足：给标识（第 4.8 节），插入 `checkout_groups`，然后按请求中的顺序对每张单调用现有的 `settle(order, checkOut, 'checkout')`，并用 `saveSettlement(client, order, settlement, ctx, groupId)` 保存；
  5. 提交。任何一步抛错，整体回滚（意图假设 2）。

逐张条件（每张单按下表顺序只报第一个问题；`message` 写给页面直接显示，不含客户姓名与电话）：

| 顺序 | `code` | 条件 | `message`（`args`） |
| --- | --- | --- | --- |
| 1 | `not_found` | 单号不存在，也不是停用单号 | “寄养单不存在。” |
| 1 | `number_retired` | 是转苗圃停用的单号 | “单号 {原单号} 已于 {日期} 转苗圃改为 {当前单号}，请按新单号办理。”（`{ currentId }`） |
| 2 | `order_voided` | 已作废 | “这张单子已作废，不能一起结账。” |
| 3 | `order_closed` | 已结束（已出园或已续寄，含刚刚被别人结算、重复提交） | “这张单子已经结算，不能再一起结账。” |
| 4 | `no_customer` | 没有客户资料（本单或其他单） | “这张单没有客户资料，不能和其他单子一起结账。” |
| 5 | `phone_mismatch` | 客户电话与本单不同（只对本单以外的单） | “客户电话与本单不同，不能一起结。” |
| 6 | `nursery_mismatch` | 现在的苗圃与本单不同（A-7，只对本单以外的单） | “苗圃不同（{苗圃代码}），不能一起结。”（`{ nursery }`） |
| 7 | `invalid_date`／`before_check_in`／`after_today`／`in_pause` | 按这张单自己的进园日、暂停与今天，用现有 `validateCheckOut` 判断出园日（FR-094、现状第 16 条） | 与单张出园的 422 同一消息与 `args`（如 `in_pause` 带 `{ startsOn, returnsOn }`） |

- 本单没有客户资料时，本单报 `no_customer`，其他单不再比电话（没有可比的电话），只报第 1～3、6、7 条。
- 本单不存在或是停用单号（本单报 `not_found`／`number_retired`）时，没有可比的电话与苗圃：其他单只判断第 1～3 条与第 7 条（出园日），不判断第 4～6 条。`groupOrderProblems` 收到的本单为 `null`，不读取它的任何字段。
- 本单已作废（本单报 `order_voided`）或已结束（`order_closed`）但能读到时，其他单仍按它的客户电话与苗圃比较第 4～6 条。
- 不论哪种情况，只要有任一问题整次都不生效（上面第 3 步），所以这里只决定 409 中逐张列出哪些原因。
- 重复提交（FR-101、AC-109）：第二次提交时每张单都已结束，都报 `order_closed`，整次不生效，不产生第二个标识，已保存的结算不变。
- 计费不变（BR-6、EX-7）：每张单调用的是单张出园同一个 `settle`，参数相同，所以每张单的结算与它单独按同一出园日出园时逐字相同（AC7）。集成测试逐字比较两者的 `detail`（第 8.2 节）。
- 结算人取当前账号，结算种类 `checkout`，结算日期为所填出园日，`settled_at` 为业务时钟（FR-098），与单张出园相同。

### 4.8 一起结账标识（`formatGroupId`；FR-099、R6）

- 写法：`'HJ' + YYMMDD(出园日) + 苗圃代码 + 两位序号`，例如出园日 2027-06-20、苗圃 QS、当天该苗圃第 1 次一起结账为 `HJ270620QS01`。
- 序号：在事务内先取 `pg_advisory_xact_lock(hashtext('checkout_group:' || nursery || ':' || check_out))`，再取 `coalesce(max(seq), 0) + 1`（同一苗圃、同一出园日）。同时提交的两次一起结账因此依次拿到 01、02，不会撞号；表上的唯一约束兜底。
- 序号超过 99 时，第 100 次起写成三位（如 `HJ270620QS100`），照常办理，不拒绝。产品负责人已接受这一做法（DC-HT-DLV-20261229-472CCB49A93A-0001：“手册没有规定，按你的推荐”），见 D-8。
- 苗圃取本单的苗圃（全组相同）。出园日取所填的出园日，不是确认那天（与归月口径一致）。
- 只勾本单时走单张出园，不产生标识（FR-099）。

### 4.9 财务只读（`actions.mjs`、`views.mjs`；FR-110～FR-112、AC10、ER-6）

- `denyFinance(account, res)`：角色为 `finance` 时返回 403 `forbidden`，`reason: "finance_read_only"`，消息“财务账号不能办理寄养单业务。”。
- 它在每个写操作的处理函数开头执行：在路由的查询参数检查之后、读请求体、`Content-Type` 检查与查库之前，所以单子不发生任何变化。
  - 写操作路由都声明“不接受查询参数”（`query: []`），这项检查由服务在进入处理函数之前统一执行。所以财务对写操作地址带上多余的查询参数时，先得到现有的 400 `invalid_query`，不是 403；操作同样被拒绝、单子不变（AC10 不受影响）。
  - 不带查询参数时，财务得到的一定是 403 `finance_read_only`。
  - 新接口 `POST /api/v1/checkout-groups` 同样声明 `query: []`，判断顺序相同。
- 覆盖的接口：
  - `POST …/notices`、`POST …/checkout`、`POST …/renewal`、`POST …/transfer`；
  - `POST …/pauses`、`PATCH …/pauses/{seq}`、`POST …/pauses/{seq}/revoke`；
  - `POST …/void`、`POST …/move`；
  - `POST /api/v1/checkout-groups`。
- `PUT`、`PATCH`、`DELETE …/notices` 仍一律 405（现有），不变。
- 前台、主管经过这些接口时，判断顺序与结果都和现在相同（EX-5）。
- 只读接口（列表、详情、结算明细、出园与续寄预览、一起结账候选、一起结账结果）只要求登录，财务可以读（FR-110）。寄养单导出仍只有主管可以用，财务得到现有的 403“只有主管可以导出寄养单。”（FR-111）。
- 详情的 `permissions`：财务时全部不可用，原因都为 `finance`，先于其他原因：
  - `canCheckout`、`canRenew`、`canNote`、`canTransfer`、`canPause`、`canVoid`、`canMove` 都为 `false`；
  - `actionsDeniedReason`、`transferDeniedReason`、`pauseDeniedReason`、`voidDeniedReason`、`moveDeniedReason` 都为 `"finance"`；
  - 前台、主管的 `permissions` 与现在逐字相同（EX-3）。

### 4.10 .xlsx 的扩展与对账单文件（`xlsx.mjs`、`statement-text.mjs`；FR-071～FR-073、LF-010、R11）

- `createSheetWriter(header, { widths, preamble = [] })`：
  - `preamble` 的各行写在第 1～k 行，表头写在第 k+1 行，冻结窗格 `ySplit = k+1`、`topLeftCell = A{k+2}`；
  - 不传 `preamble` 时 k = 0，与现在逐字相同。
- 单元格可以是原始值（字符串写文字、数字写数值，与现在相同），也可以是对象 `{ v, num?, style? }`：
  - `num: true` 且 `v` 为十进制文字（`^-?\d+(\.\d+)?$`）时，原样写进 `<v>`，不经二进制浮点；
  - `style` 取 `bold`、`boldRed`、`amount`、`amountBold`、`jiao`、`jiaoBold`、`int`、`intBold`。
- `addRow(cells, { style })` 的行样式只作用于没有自带样式的单元格。
- `styles.xml` 扩展：
  - 字体：常规、加粗、加粗红色（`FFC00000`）；
  - 数字格式：`164` 为 `0.0`（应收，一位小数），`165` 为 `0.00########`（拆分金额，至少两位、按实际位数）；
  - `cellXfs` 编号：0 常规、1 加粗、2 加粗红色、3 金额、4 金额加粗、5 应收、6 应收加粗、7 整数加粗。
  - 现有导出只用 0、1 号，显示不变。
  - 各部分按 SpreadsheetML 规定的先后写：`numFmts`、`fonts`、`fills`、`borders`、`cellStyleXfs`、`cellXfs`、`cellStyles`；每部分的 `count` 由实际条数算出，不手写数字。单元测试断言这两点（第 8.2 节 `xlsx-statement.test.mjs`），降低 Excel 提示“文件需要修复”的风险（H-1）。
- 对账单文件（`statementSheet(statement, { exportedAt, exporterName })`，纯函数，返回 `{ fileName, sheetName, preamble, header, rows }`）：
  - 文件名 `对账单_{苗圃代码}_{YYYY-MM}.xlsx`，工作表名“对账单”；
  - 第 1 行 A1“对账单 · {苗圃代码} · {YYYY-MM}”；第 2 行 A2“导出时间 {YYYY-MM-DD HH:mm} · 导出人 {姓名}”（A-6）；第 3 行空；第 4 行为 FR-071 的 17 列表头（加粗、冻结）。
  - 之后按页面行的先后逐行写：
    - 分段行：A 列写分段标题文字，加粗；
    - 单子行：单号、单号类别（系统单号／旧单号）、结算（出园／续寄）、结算日期、确认日期（文字 `YYYY-MM-DD`），五项拆分（金额格式数值，保底补足天数为整数数值），参展暂停扣掉天数（整数），应收（一位小数数值），一起结账标识与组总额（一位小数数值），断号两列空；
    - 断号行：单号、单号类别“系统单号”，断号原因（`voided` 为“作废”，加粗红色）与断号说明（与页面同一句文字，由 `statement-text.mjs` 的同一个函数生成），其余空。
  - 末行为合计行：A 列“合计（{n} 张；断号行不计入）”，各列合计，加粗。
  - 没有单子时（FR-073）：只有第 1～4 行与合计行，合计为 0。
  - 文件中没有客户姓名、客户电话或邮箱（FR-072）：对账单接口本来就不返回客户资料（第 5.1 节），文件只用接口数据。

## 5. 接口契约

契约写进 `docs/api.md`（现状约定的位置）。日期为 `YYYY-MM-DD`，月份为 `YYYY-MM`，金额为十进制文字，错误体沿用现有形状 `{ error: { code, message, … } }`。

### 5.1 `GET /api/v1/statements`（新；FR-010～FR-066、FR-080～FR-083）

- 认证：`api`（未登录 401）。
- 查询参数（判断顺序见第 4.6 节）：

| 参数 | 允许的取值 | 不传时 | 不合要求 |
| --- | --- | --- | --- |
| `nursery` | 财务：现有寄养单中出现过的苗圃代码（区分大小写）；主管：本苗圃代码 | 主管为本苗圃；财务为按代码排序的第一个 | 财务：400 `not_found`；主管给了别的苗圃：403 `other_nursery` |
| `month` | `YYYY-MM`，在 `months.from` 与 `months.to` 之间（含） | 上个月（第 4.2 节） | 400 `invalid_month`、`before_first`、`after_current` |
| 其他参数名 | 不认 | — | 400 `unknown` |

- 200 响应：

```jsonc
{
  "today": "2027-07-05",
  "timeZone": "Asia/Shanghai",              // 苗圃所在地时区，页面用它写导出时间（A-6）
  "nursery": "QS",                          // 系统中还没有任何寄养单时财务得到 null
  "month": "2027-06",
  "isCurrentMonth": false,
  "options": { "nurseries": ["LS", "QS"],   // 主管只有本苗圃一项
               "months": { "from": "2026-11", "to": "2027-07" } },
  "summary": { "total": "1234.5", "count": 12, "checkoutCount": 10, "renewalCount": 2,
               "gapCount": 3, "voidGapCount": 1, "groupCount": 1, "groupOrderCount": 2, "pauseDays": 4 },
  "totals": { "normal": "…", "largeExtra": "…", "surcharge": "…", "minimumFillDays": 2,
              "minimumFill": "6.30", "rounding": "…", "pauseDays": 4, "total": "1234.5" },
  "lateEntries": [ { "id": "JY27QS0009", "settledOn": "2027-06-30", "confirmedOn": "2027-07-02" } ],
  "sections": [
    { "kind": "system", "year": 2027, "firstId": "JY27QS0001", "minId": "JY27QS0001", "maxId": "JY27QS0012",
      "rows": [ /* StatementRow 或 GapRow，按单号从小到大 */ ] },
    { "kind": "legacy", "rows": [ /* StatementRow */ ] }
  ],
  "groups": [ { "id": "HJ270620QS01", "checkOut": "2027-06-20",
                "orders": [ { "id": "JY27QS0004", "total": "40.5" }, { "id": "JY27QS0007", "total": "48.0" } ],
                "total": "88.5" } ]
}
```

- `StatementRow`：

```jsonc
{ "type": "order", "id": "JY27QS0004", "idSource": "system",
  "formerIds": [ { "id": "JY27LS0002", "movedOn": "2027-05-03" } ],   // 转苗圃停用的原单号（FR-032），没有时为 []
  "kind": "checkout",                      // checkout（出园）| renewal（续寄原单）
  "settledOn": "2027-06-20",               // 出园日或续寄日
  "confirmedOn": "2027-06-20",             // 确认那天（苗圃所在地时区）
  "late": false,                           // 补登（第 4.2 节）
  "renewedTo": null,                       // 续寄原单续成的新单号
  "breakdown": { "normal": "66.50", "largeExtra": "22.225", "surcharge": "0.00",
                 "minimumFill": { "days": 0, "amount": "0.00" }, "rounding": "-0.025", "pauseDays": 0 },  // 或 null（第 4.3 节）
  "total": "88.7",
  "group": { "id": "HJ270620QS01", "size": 2, "total": "88.5" } }      // 单独结账为 null
```

- `GapRow`：

```jsonc
{ "type": "gap", "id": "JY27QS0002",
  "reason": "voided",                       // voided | other_month | unsettled | moved | unused（第 4.4 节）
  "voided": { "on": "2027-06-03", "byName": "李主管", "reason": "客户取消" },  // 只在 voided
  "month": "2027-05",                       // 只在 other_month
  "status": { "code": "custody", "label": "代管" },                         // 只在 unsettled
  "moved": { "on": "2027-06-01", "currentId": "JY27LS0031" } }              // 只在 moved
```

- 响应中没有客户姓名、客户电话（FR-062、R4）。
- 失败：

| 状态 | `code` | 场合 | 附加字段 |
| --- | --- | --- | --- |
| 401 | `unauthenticated` | 未登录 | — |
| 403 | `forbidden` | 前台 `reason: "role"`；没有所属苗圃的主管 `reason: "no_nursery"`；主管看其他苗圃 `reason: "other_nursery"` | `reason`；`other_nursery` 另带 `ownNursery` |
| 400 | `invalid_query` | 第 4.6 节第 4、8 步 | `params: [{ name, reason }]`；`options: { nurseries, months: { from, to } }`（这时已确认账号有权查看对账单） |

### 5.2 `GET /api/v1/orders/{id}/checkout-companions`（新；FR-091、FR-092、R13）

- 认证 `api`；没有查询参数（出现即 400 `unknown`）。
- 判断顺序与出园预览相同：404（停用单号带 `currentId`）→ 409 `order_voided` → 409 `order_closed`。
- 200 响应：

```jsonc
{
  "customer": { "name": "张三", "phone": "13812341234" },   // 本单没有客户资料时为 null
  "orders": [                                               // 同一客户电话、尚未结算、没有作废的单；本单在第一行，其余按单号排列
    { "id": "JY27QS0004", "self": true, "nursery": "QS", "checkIn": "2027-06-01", "pickupDate": "2027-06-15",
      "potCount": 2, "status": StatusView, "activePause": null, "selectable": true, "deniedReason": null },
    { "id": "JY27LS0009", "self": false, "nursery": "LS", "…": "…", "selectable": false, "deniedReason": "other_nursery" }
  ],
  "excluded": [ { "id": "JY27QS0001", "status": "closed" }, { "id": "JY27QS0002", "status": "voided" } ]  // 同一电话的已结算、已作废单，按单号排列
}
```

- 本单没有客户资料时，`orders` 只有本单一行，`excluded` 为 `[]`。没有客户资料的单子不会出现在别的单的 `orders` 里，因为按电话查不到（FR-092）。
- 取数沿用 `repo.listOrderRows(pool, { phone: { kind: 'full', value } })`，状态按业务时钟今天用 `orderRowView` 算出。
- 这个接口只读。页面只在 `permissions.canCheckout` 为真时调用；财务调用也只能读到他在列表上本来就能看到的数据。

### 5.3 `POST /api/v1/checkout-groups`（新；FR-090、FR-093～FR-101）

- 认证 `api`；不接受查询参数（`query: []`，出现即 400 `invalid_query`，与现有写操作一致）；请求体 `{ "orderIds": ["本单", "其他单", …], "checkOut": "2027-06-20" }`，只认这两个键，其余忽略（与现有写操作一致）。
- 判断顺序：401 → 400 `invalid_query`（路由的查询参数检查，现有）→ 财务 403 `forbidden`（`reason: "finance_read_only"`）→ 415／413／400（读请求体，现有）→ 422 `validation_failed`（第 4.7 节请求体校验）→ 事务内逐张校验，有问题时 409 `group_checkout_rejected` → 201。
- 201 响应：

```jsonc
{ "group": { "id": "HJ270620QS01", "nursery": "QS", "checkOut": "2027-06-20", "total": "88.5",
             "orders": [ { "id": "JY27QS0004", "customerName": "张三", "careDays": 7, "total": "40.5" },
                         { "id": "JY27QS0007", "customerName": "张三", "careDays": 5, "total": "48.0" } ] } }
```

- 409 `group_checkout_rejected`：消息“这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。”；另带 `orders: [{ id, code, message, args? }]`，只列有问题的单，按请求中的顺序（第 4.7 节表）。

### 5.4 `GET /api/v1/checkout-groups/{groupId}`（新；FR-100、R15）

- 认证 `api`；没有查询参数。
- 200 响应 `{ group }`，形状同第 5.3 节的 201。`orders` 按单号排列。
- 标识不存在时 404 `not_found`“没有这次一起结账。”。
- 结果页用它显示；任何登录账号都可以读，它与各单的结算明细是同一类只读信息。

### 5.5 `GET /api/v1/orders/{id}/settlement`（改；FR-105、R16）

- 响应多一项与 `settlement` 并列的 `group`：一起结的单为 `{ id, total, orderIds: [按单号排列的同组全部单号] }`，单独结账与续寄为 `null`。
- `settlement` 对象本身（含现有的 `rules`）不变（AC13、EX-2）。

### 5.6 `GET /api/v1/orders/{id}`（改；FR-105、FR-111）

- `order` 多一项 `checkoutGroup`，形状同第 5.5 节的 `group`，没有时为 `null`。
- `permissions` 对财务按第 4.9 节；前台、主管不变。

### 5.7 `GET /api/v1/me`、`POST /api/v1/session`（改；FR-001、FR-002）

- `account` 按第 4.1 节：主管多一项 `nursery`；财务的 `roleLabel` 为“财务”。前台不变。

### 5.8 写操作接口（改；FR-112）

- 第 4.9 节列出的每个写操作：财务一律 403 `forbidden`，`reason: "finance_read_only"`，消息“财务账号不能办理寄养单业务。”。在路由的查询参数检查之后、读请求体之前判断（第 4.9 节）：不带查询参数时财务一定得到这个 403；带了多余的查询参数时先得到现有的 400 `invalid_query`，同样不改动任何数据。
- 前台、主管不变。

### 5.9 只供测试的造数入口（改一个；只在 `X-Test-Token` 与 `TEST_HOOK_TOKEN` 一致时生效，否则 404，与现有入口相同）

- `POST /api/test/accounts`：
  - `role` 可以为 `finance`；角色不合要求时的消息改为“角色只能是 front、supervisor 或 finance。”；
  - 可选 `nursery`：只能与 `role: "supervisor"` 一起给，取值须匹配测试苗圃 `^T[0-9A-Z]{3,15}$`（只能绑测试苗圃，测试账号看不到真实苗圃的对账单）。不合要求时 422“只有主管可以设定所属苗圃，且只能是测试苗圃（T 开头）。”；
  - `nursery: null` 清除，不带这个键时保留原值（第 4.1 节）；
  - 返回的 `account` 用 `accountView`，主管带 `nursery`。
- 其余入口不变；不新增入口。
- 清理入口 `DELETE /api/test/nurseries/{code}`：在原有删除之后，同一事务内再删 `checkout_groups WHERE nursery = code`。保护范围不变（仍只能删测试苗圃，非测试苗圃的单子仍整个不删）。

### 5.10 页面路由（改）

| 路径（GET） | 页面 | 未登录 |
| --- | --- | --- |
| `/statements` | `statements.html`（对账单；地址上的 `nursery`、`month` 原样交给接口） | 302 到登录页（现有做法） |
| `/statements/export` | `statement-export.html`（直接导出） | 同上 |
| `/checkout-groups/{groupId}` | `checkout-group.html`（一起结账结果页） | 同上 |

页面路由不校验查询参数（现状），条件由接口校验。

### 5.11 错误码（新增）

| 状态 | `code` | 场合 |
| --- | --- | --- |
| 403 | `forbidden`（新原因） | `reason` 为 `role`、`no_nursery`、`other_nursery`（对账单）、`finance_read_only`（财务办理业务） |
| 409 | `group_checkout_rejected` | 一起结账中有单子不满足条件，整次不生效 |
| 404 | `not_found`（新消息） | “没有这次一起结账。” |

`REASON_TEXT`（`src/server/query.mjs`）加 `invalid_month`“须为 YYYY-MM 格式的年月”、`before_first`“早于系统中最早有结算的月份”、`after_current`“晚于本月”。

## 6. 页面

页面写法沿用现状：骨架不含数据，脚本只用 `textContent` 建元素；日期显示用 `format.mjs`（`Intl.DateTimeFormat('zh-CN')`，FR-115）；不引入新的第三方库（AC-114）。

### 6.1 月度对账单 `/statements`（`statements.mjs`、`statement-text.mjs`；FR-010～FR-016、FR-030～FR-066、FR-080～FR-082、LF-002～LF-009）

- 打开时把地址上的查询串原样交给 `GET /api/v1/statements`，按结果显示：

| 接口结果 | 页面 |
| --- | --- |
| 200 | 对账单（下文） |
| 403 `role` | 带锁图标的卡片（LF-008）：标题“不能查看对账单”，说明“对账单只有财务和苗圃主管可以查看。”，链接“回到寄养单列表”；没有苗圃、月份选择与导出按钮（FR-080） |
| 403 `no_nursery` | 卡片：标题“看不到任何苗圃的对账单”，说明所属苗圃由运维设定、请联系运维；导出不可用（FR-082） |
| 403 `other_nursery` | 卡片：标题“只能查看本苗圃的对账单”，链接“查看 {本苗圃} 的对账单”（`/statements?nursery={本苗圃}`）；导出按钮禁用（FR-081） |
| 400 | 苗圃、月份选择照常显示，可以重新选；其下 `role="alert"` 的提示块，标题“对账单条件不合要求”，逐条写原因（下表）；不显示任何单子与金额；导出按钮禁用（FR-015、AC-101、AC-108） |

- 条件不合要求时每条的写法（`paramProblemText`，不回显原值）：

| 参数与原因 | 文字 |
| --- | --- |
| `nursery`：`not_found` / `empty` / `duplicated` | “苗圃不合要求：不是可选的苗圃”／“…：为空”／“…：重复出现”（条件：苗圃） |
| `month`：`invalid_month` | “月份不合要求：须为 YYYY-MM 格式的年月（条件：月份）” |
| `month`：`before_first` / `after_current` | “月份不合要求：早于系统中最早有结算的月份”／“…：晚于本月”，后接“（可选 {yearMonth(from)}至 {yearMonth(to)}）（条件：月份）” |
| `month`：`empty` / `duplicated` | “月份不合要求：为空”／“…：重复出现”（条件：月份） |
| 任意：`unknown` | “条件不合要求：有不认识的条件 {参数名}” |

- 400 时选择框的选项取错误体中的 `options`；选择框不预选任何值（地址上的值不合要求，也不改按缺省显示）。

- 200 时的布局（从上到下，LF-002）：
  1. 标题“月度对账单”与一句说明（出园按出园日、续寄原单按续寄日归月，金额取保存的结算、不重算）。
  2. 卡片：
     - 下拉框“苗圃”（`#st-nursery`，选项为 `options.nurseries`；主管为单个禁用选项，旁边说明“只能查看本苗圃”）；
     - 下拉框“月份”（`#st-month`，`options.months.from` 至 `to` 逐月，按从新到旧排列，本月写“{yearMonth}（本月）”）；
     - 按钮“导出 Excel（.xlsx）”（`#st-export`）。
     - 改选苗圃或月份时，用 `history.pushState` 把 `?nursery=&month=` 写进地址，重新取数（FR-015）。
  3. 小标题“{苗圃代码} · {yearMonth(month)} 对账单”。
  4. 本月时，提示 `#st-current-note`（`role="status"`）：“本月还没有结束，对账单截至今天（{fullDate(today)}），之后结算的单子还会加进来。”（FR-014）。
  5. 有补登时，提示 `#st-late`：“本月有 {n} 张月底后补登的单子，如果本月已经对过账，请核对这张单：”，逐张写“{单号}　出园 {fullDate(settledOn)}，{fullDate(confirmedOn)}确认”（续寄写“续寄”）（FR-033）。
  6. 概要五项（区域“对账单概要”，LF-003）：
     - 应收合计（元）为主卡片；
     - 结算的单子“{count} 张（出园 {a}，续寄原单 {b}）”；
     - 断号“{gapCount} 个（其中作废 {c}）”，有断号时为警示样式；
     - 一起结账“{groupCount} 组（共 {d} 张）”；
     - 参展暂停扣掉“{pauseDays} 天”。
  7. 图例与说明，其中写明“对账单按单号对账，不显示客户姓名与电话；查看或导出对账单不改变任何单子的结算。”（FR-062）。
  8. 表格“对账单”（`<table aria-label="对账单">`，LF-004）：
     - 两行表头，“应收拆开（五项相加 = 应收）”横跨五项拆分列；
     - 列依次为：单号、结算、普通养护费、大盆多出来的、代管和待处置加价、保底补足、取整差、参展暂停扣掉、应收（元）、一起结账、结算明细；
     - 表头 `position: sticky` 固定（FR-016）；不分页，一次列出全部行。
  9. “本月一起结账（{n} 组）”区域（FR-066）；本月没有一起结账时不显示。
  10. 页脚“查看或导出对账单不改变任何单子的结算”。
- 行的写法：
  - **分段行**（整行合并，LF-005）：
    - 系统单号段：“{year} 年系统单号（{firstId} 起）· 本月 {minId} ～ {maxId}”；
    - 旧单号段：“旧单号（不做断号判断）”。
  - **单子行**（FR-030～FR-034、FR-040～FR-042）：
    - 单号是链接到 `/orders/{id}/settlement`；旧单号旁标“旧单号”；有 `formerIds` 时，单号下方逐个写“原单号 {id}（转苗圃改号）”。
    - 结算格写“出园 · {fullDate(settledOn)}”，或“续寄 · {fullDate(settledOn)}”加“续成 {renewedTo}”；补登时再加橙色小字“{monthDay(confirmedOn)}补登”。
    - 五项拆分按接口文字原样显示（至少两位小数）；为 0 的格弱化显示；保底补足写“{days} 天 · {amount}”。
    - 参展暂停扣掉写“{n} 天”；应收写一位小数。
    - 一起结账格：标识为按钮标签（`aria-pressed`，可访问名称“一起结账 {标识}”），其下“{size} 张共 {total} 元”；点它时同组各行加样式类 `hl`，再点取消（FR-065、LF-006）。不同组按标识在 6 种颜色中轮换。
    - 末列链接“结算明细”。
  - **断号行**（样式类 `gap`，作废另加 `void`，LF-005）：
    - 单号带删除线，作废的前面加警示标记“⚠”；
    - 其余列合并，写“断号 · {原因} · {说明}”，说明由 `gapText(row)` 生成：

| `reason` | 原因 | 说明 |
| --- | --- | --- |
| `voided` | 作废 | “{fullDate(on)} 由 {byName} 作废，原因：{reason}” |
| `other_month` | 在其他月份结算 | “结算在 {yearMonth(month)}”，月份为链接 `/statements?nursery={n}&month={month}` |
| `unsettled` | 尚未结算 | “当前状态：{label}” |
| `moved` | 转苗圃停用 | “{fullDate(on)} 转苗圃，改为 {currentId}” |
| `unused` | 号码未使用 | “这个号没有给过任何单子” |

  - **合计行**（LF-007）：“合计（{count} 张；断号行不计入）”；各列合计；保底补足写“{days} 天 · {amount}”；应收合计字号更大。
- 没有单子（FR-024、LF-009）：表格位置换成空状态卡片“{yearMonth(month)}这个苗圃没有结算的单子”“应收合计 0.0 元”，说明仍可以导出；导出按钮可用（R12）。
- 导出按钮：只在 200 时可用。点击时用当前页面上已取到的同一份对账单数据调用 `downloadStatement`（第 6.2 节），不再取数，所以文件与屏幕逐项相同（AC9）。

### 6.2 写文件与下载 `statement-export.mjs`（FR-070～FR-073、A-6）

- `downloadStatement(statement, me)`：
  1. 导出时间 `exportedAt`：取浏览器当前时刻，用 `Intl.DateTimeFormat('zh-CN', { timeZone: statement.timeZone, … })` 的 `formatToParts` 拼成 `YYYY-MM-DD HH:mm`（苗圃所在地时区，写到分钟）；
  2. 导出人取 `me.account.name`；
  3. 调用 `statementSheet`（第 4.10 节）生成各行，写入 `createSheetWriter`；
  4. 生成 Blob，以 `fileName` 下载。
- 一张对账单最多几百行，一次写完，不分批，不显示进度。
- 完成后在按钮下方 `#st-export-status`（`role="status"`）写“已导出 {fileName}：{count} 张单、{gapCount} 行断号、应收合计 {total} 元。文件中没有客户姓名与电话。”

### 6.3 直接导出 `/statements/export`（`statement-export-page.mjs`；FR-074、FR-080、FR-081、AC11、AC12）

- 把地址上的查询串原样交给 `GET /api/v1/statements`：
  - 200：标题“导出对账单”，写明苗圃与月份，就地调用 `downloadStatement` 下载，并给出“查看这张对账单”链接；
  - 403、400：标题“不能导出”，原因与第 6.1 节同样的文字，不生成文件，不显示单子与金额；链接“回到寄养单列表”（前台）或“查看本苗圃的对账单”（主管看其他苗圃）。

### 6.4 登记出园页的一起结账（`checkout.mjs`、`checkout-group.mjs`、`group-text.mjs`；FR-090～FR-101、LF-011、AC-113）

- `permissions.canCheckout` 为假时，与现在相同，只显示原因。财务时显示“财务账号不能办理寄养单业务。”与“返回单子详情”（FR-112）。
- 出园日一栏、`#checkout-boundary`、`#checkout-error`、“重新计算”都不变。出园日下方另加一行 `#group-boundary`：“一起结账的每张单都用这个出园日，各自判断口径。”（FR-094）。
- 新增区域“和同一客户的其他单子一起结账”（`role="region"`，`#group-card`），数据来自 `GET …/checkout-companions`：
  - `customer` 为 `null`：只写“这张单没有客户资料，不能和其他单子一起结账，只能单独出园。客户资料由运维补录。”（FR-092）。
  - 否则先写“客户 {姓名}　{电话}”，再列表格“同一客户尚未结算的单子”：
    - 列：勾选、单号、苗圃、进园日、约定取回日、状态、盆数；
    - 参展中的单在单号下方写“参展中 · {monthDay(returnsOn)}回园”；
    - 勾选框的可访问名称为“一起结账 {单号}”；
    - 本单行标“本单”，勾选且禁用；
    - `selectable` 为假的行，勾选框禁用，并写“苗圃不同（{苗圃代码}），不能一起结”。
  - `excluded` 非空时，表下一句：“这位客户另有 {单号（已结算）、单号（已作废）…}，已结算或已作废的单子不能一起结。”
  - 本苗圃没有其他可勾选的单时，写“这位客户在本苗圃没有其他尚未结算的单子，只能单独出园。”（FR-091）。
- 预览（FR-095、FR-096）：
  - **只勾本单**：预览、确认按钮“确认出园并结算”、确认后跳到结算明细，都与现在逐字相同（EX-1）。
  - **勾了两张及以上**：
    - 对每张勾选的单并行调用现有 `GET /api/v1/orders/{id}/checkout-preview?checkOut=`；
    - 区域“结算预览”标题写“结算预览（{n} 张一起结账）”，旁标版本简写（取第一张的 `rules.shortName`；同一出园日，各单版本相同）；
    - 表格“一起结账的结算预览”逐张一行：单号、养护日、其中加价日、参展暂停不计、保底补足“{天} 天 · {金额}”、逐盆相加、应收；每行可展开 `<details>`，内容为现有的 `settlementCards`；
    - 底部 `#group-sum`：“一起结账 {n} 张，各单应收相加 {x} 元”。`x` 由 `sumYuan(totals)` 把一位小数文字换成角的整数相加，再写回一位小数，不用浮点。
  - 有单预览失败（400 的出园日问题，或 409 已作废、已结束）时：
    - 这张单的行写原因，用现有的 `previewErrorMessages('checkOut', error, value)`，与单张出园同一提示文字；
    - 上方 `#group-alert`（`role="alert"`）写“这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。”，逐张列出“{单号}：{原因}”，并提示“可以换一个出园日，或取消勾选这张单。”；
    - 确认按钮禁用。
  - 勾选或出园日改变时重新预览。用请求序号丢弃过时的结果，旧结果不会覆盖新结果。
- 确认（FR-097、FR-098）：
  - 按钮文字：只本单“确认出园并结算”；多张“确认 {n} 张一起出园并结算”；旁边写“确认后结算原样保存，不能撤销或修改。”
  - 多张时 `POST /api/v1/checkout-groups`，`orderIds` 为 `[本单, …按表格顺序的其余勾选单]`：
    - 201：跳到 `/checkout-groups/{id}`；
    - 409 `group_checkout_rejected`：`#group-alert` 逐张写 `orders[].message`，确认按钮禁用，再取一次候选列表与预览；
    - 422：在 `#group-alert` 写各项消息。
  - 重复点击：点下后按钮立即禁用，直到收到响应。

### 6.5 一起结账结果页 `/checkout-groups/{id}`（`checkout-group-done.mjs`；FR-100、LF-012）

- 取 `GET /api/v1/checkout-groups/{id}`，显示：
  - 绿色提示（`role="status"`）：“已一起结账：{n} 张单都已结束”、出园日 `fullDate`、标识标签与“这一组的总额 {total} 元”；
  - 表格“这一组的单子”：单号、客户姓名、养护日、应收、链接“查看结算明细 {单号}”；表尾“一起结账 {n} 张，各单应收相加 {total} 元”；
  - 说明“每张单的应收与单独按同一出园日结账时相同；这几张单会出现在 {苗圃} {yearMonth(出园日所在月份)}的对账单里，并带同一个标识。”；
  - 链接“回到寄养单列表”。
- 标识不存在（404）时，用现有的 `pageError` 显示“没有这次一起结账”。

### 6.6 结算明细页与详情页（`settlement.mjs`、`order.mjs`、`order-parts.mjs`；FR-105、FR-110～FR-112、LF-013、LF-014）

- 一起结账说明条 `groupBanner(group, currentId)`（`role="region"`，名称“一起结账”，`#group-banner`，蓝色）：
  - 写“这张单与 {其他单号（链接）} 一起结账，标识 {标识}，这一组的总额 {total} 元。这张单的金额按它自己计算。”；
  - 结算页上其他单号链接到各自的结算明细，详情页上链接到各自的详情；
  - `group` 为 `null` 时不显示。
  - 结算页的其余内容不变（EX-2）。
- 详情页上，`account.role` 为 `finance`（`permissions` 的原因都为 `finance`）时：
  - 登记出园、办理续寄、转苗圃、作废为禁用按钮；
  - `#action-notes` 写“财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃。”；
  - 不显示“记录通知”表单与“登记参展暂停”链接；暂停记录表不显示“修改”“撤销”链接；不显示“转为待处置”按钮；
  - “查看结算明细”照常可用（FR-111）。
- 前台、主管看到的详情与现在相同（EX-3）。

### 6.7 列表、顶栏、办理页（FR-001、FR-110～FR-112、LF-001、LF-014）

- 顶栏：
  - 财务、主管在“寄养单”后多一个链接“对账单”（`/statements`）；在对账单页时它为当前项；
  - 角色标签：主管样式不变；财务为新样式 `role fin`，文字“财务”；
  - 前台的顶栏不变（AC12）。
- 列表：财务时，标题下方加 `#finance-note`（`role="note"`）“财务账号可以查看所有苗圃的寄养单（只读），不能办理寄养单业务。”。“导出 Excel”按非主管处理（现有逻辑：禁用并写“只有主管可以导出”）。
- `/exports/orders`：非主管时说明中的“当前登录的是前台账号”改为按 `roleLabel` 写“当前登录的是{角色名}账号”。前台看到的文字不变。
- 办理页（续寄、转待处置、登记／修改／撤销暂停、作废、转苗圃）：财务打开时，只显示 `role="alert"` 的“财务账号不能办理寄养单业务。”与链接“返回单子详情”。办理页已有的“不能办理时只显示原因”分支（`sub-page.mjs` 等）多认原因 `finance`；文字集中在 `pause-text.mjs`。

## 7. 可测性约定

现状“可测性约定”“只供测试的入口与开关”中的做法全部沿用：
- 契约位置 `docs/api.md`；
- 测试时钟 `X-Test-Now`（业务日期，也决定 `settled_at`，因而决定“确认日期”与补登）；
- 开关 `AIDH_SECRET_TEST_HOOK_TOKEN`（依赖声明 `TEST_HOOK_TOKEN`，`testOnly: true`，不新增令牌）；
- 测试苗圃 `^T[0-9A-Z]{3,15}$`，账号 `test-` / `test-e2e-`；
- 清理入口 `DELETE /api/test/nurseries/{code}`（本次让它连带删除该苗圃的一起结账标识，第 5.9 节）。

本次只扩展 `POST /api/test/accounts`（财务角色、主管所属苗圃，只能绑测试苗圃），不新增造数入口：
- 对账单的全部状态（出园、续寄、补登、作废、转苗圃停用、尚未结算、号码未使用、一起结账、大盆、代管、保底、暂停）都能经公开接口与测试时钟造出；
- 指定的流水号用现有的 `PUT /api/test/serials`。

现有的数据保护（造数只碰 `test-` 账号与测试苗圃）不变，守护它的测试不改。

### 7.1 公开观察点（产品有意改变行为的状态）

| 观察点 | 从哪里读 | 取值 |
| --- | --- | --- |
| 账号角色与所属苗圃 | `GET /api/v1/me` 的 `account.role`、`roleLabel`、`nursery`；顶栏角色标签与“对账单”链接 | `front`／`supervisor`／`finance`；“前台”／“主管”／“财务”；`nursery` 为代码或 `null`（只主管有） |
| 能否查看对账单 | `GET /api/v1/statements` 的状态码与 `error.reason`；页面卡片标题 | 200；403 `role`／`no_nursery`／`other_nursery`；400 `invalid_query` |
| 对账单内容 | `GET /api/v1/statements` 的 `summary`、`totals`、`sections[].rows`、`groups`、`lateEntries`、`isCurrentMonth`、`options`；页面表格“对账单”的各行 | 第 5.1 节 |
| 断号原因 | `rows[].reason` 与随附字段；页面断号行文字与样式类 `gap`、`gap void` | `voided`／`other_month`／`unsettled`／`moved`／`unused` |
| 逐单拆分 | `rows[].breakdown`；页面单子行五项与暂停天数 | 十进制文字，至少两位小数 |
| 一起结账候选 | `GET /api/v1/orders/{id}/checkout-companions` 的 `customer`、`orders[].selectable`、`deniedReason`、`excluded`；页面区域“和同一客户的其他单子一起结账” | 第 5.2 节 |
| 一起结账结果 | `POST /api/v1/checkout-groups` 的 201／409／422；`GET /api/v1/checkout-groups/{id}`；结算明细 `group`；详情 `order.checkoutGroup`；对账单 `rows[].group` | 标识 `HJ{YYMMDD}{苗圃}{nn}` |
| 财务只读 | 详情 `permissions`（原因 `finance`）；写操作 403 `reason: "finance_read_only"`；页面 `#action-notes`、`#finance-note` | 第 4.9 节 |
| 导出文件 | 浏览器下载事件的文件名；.xlsx 内 `xl/worksheets/sheet1.xml`、`xl/workbook.xml`、`xl/styles.xml` | 第 4.10 节 |

### 7.2 关键控件的无障碍角色与可见名称（本次新增或改动；其余沿用现状）

| 页面 | 控件 |
| --- | --- |
| 顶栏 | 导航“主导航”中的链接“对账单”（财务、主管）；角色标签文字“财务” |
| 对账单 | 标题 `h1`“月度对账单”；下拉框“苗圃”（`#st-nursery`）、“月份”（`#st-month`）；按钮“导出 Excel（.xlsx）”（`#st-export`，不可用时 `disabled`）；状态 `#st-export-status`；标题 `h2`“{苗圃} · {年月} 对账单”；`#st-current-note`（`role="status"`）；`#st-late`（`role="note"`）；区域“对账单概要”（五项，各为 `term`／`definition`）；表格“对账单”（列标题见第 6.1 节）；分段行为 `rowheader`；单子行的单号链接（名称为单号）、链接“结算明细”；一起结账标识按钮“一起结账 {标识}”（`aria-pressed`）；区域“本月一起结账”；条件不合要求时 `role="alert"` 的提示块“对账单条件不合要求”（每条一个 `listitem`）；不能查看时卡片标题 `h1`“不能查看对账单”／“看不到任何苗圃的对账单”／“只能查看本苗圃的对账单”与其中的链接 |
| 直接导出 | 标题 `h1`“导出对账单”或“不能导出”；`role="alert"` 的原因；链接“查看这张对账单”／“回到寄养单列表”／“查看本苗圃的对账单” |
| 登记出园 | 区域“和同一客户的其他单子一起结账”（`#group-card`）；表格“同一客户尚未结算的单子”；勾选框“一起结账 {单号}”（本单 `checked disabled`，不同苗圃 `disabled`）；`#group-boundary`；提示块 `#group-alert`（`role="alert"`）；区域“结算预览”，其中表格“一起结账的结算预览”、展开项“明细 {单号}”、`#group-sum`；按钮“确认出园并结算”／“确认 {n} 张一起出园并结算” |
| 一起结账结果 | `role="status"` 的成功提示（含“已一起结账：{n} 张单都已结束”）；表格“这一组的单子”；链接“查看结算明细 {单号}”“回到寄养单列表” |
| 结算明细、详情 | 区域“一起结账”（`#group-banner`），其中同组单号链接 |
| 列表（财务） | 说明 `#finance-note`（`role="note"`） |
| 详情（财务） | 禁用按钮“登记出园”“办理续寄”“转苗圃”“作废”；`#action-notes` 中的只读说明 |
| 办理页（财务） | `role="alert"`“财务账号不能办理寄养单业务。”；链接“返回单子详情” |

### 7.3 测试身份（核验与冒烟用）

验收标准涉及四种身份：前台、登记了所属苗圃的主管、没有登记所属苗圃的主管、财务。

- 全部由 `node scripts/test-env-setup.mjs`（`testEnvironmentSetupCommands`，命令不变，脚本内容扩展）经 `POST /api/test/accounts` 建立或更新。可重复执行、只建不清、不输出密码。
- 两个已有账号沿用；`test-verify-zhuguan` 本次设定所属苗圃 `TVQS`。它在对账单以外的功能不变（AC11），已有核验与冒烟用到它的地方不受影响。

| 身份 | 固定登录名 | 姓名 | 所属苗圃 | `testIdentities` 机密名 | 本次用途 |
| --- | --- | --- | --- | --- | --- |
| 前台 | `test-verify-qiantai` | 核验前台 | — | `VERIFY_FRONT_PASSWORD`（已有） | 一起结账（AC7、AC8）；看不到对账单（AC12） |
| 主管（所属苗圃 TVQS） | `test-verify-zhuguan` | 核验主管 | `TVQS` | `VERIFY_SUPERVISOR_PASSWORD`（已有） | 本苗圃对账单与导出（AC11、AC-102）；看 `TVLS` 被拒（AC11）；一起结账；作废造数 |
| 主管（没有所属苗圃） | `test-verify-zhuguan-wu` | 核验主管（未登记苗圃） | — | `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD`（新） | 看不到任何对账单（AC11（细化）、FR-082） |
| 财务 | `test-verify-caiwu` | 核验财务 | — | `VERIFY_FINANCE_PASSWORD`（新） | 任一苗圃的对账单与导出（AC1～AC6、AC9、AC-101～AC-108、AC-111、AC-112）；只读（AC10） |

### 7.4 核验怎么造数（核验会话只经页面与公开接口）

核验在测试苗圃 `TVQS`（核验主管的所属苗圃）与 `TVLS` 中造数，开始前与结束后各调一次 `DELETE /api/test/nurseries/TVQS`、`…/TVLS` 清理。日期一律用 `X-Test-Now` 控制。

- **单号与断号（AC5、AC6、AC-111）**：
  - 用 `POST /api/test/orders`（不带 `id`，系统给号）在 `TVQS` 建下单日期为 2027 年的单，依次得到 `JY27TVQS0001` 起的号；
  - 经 `POST …/checkout` 出园，经 `POST …/void`（主管）作废，留一张不结算；
  - 用 `PUT /api/test/serials/TVQS/2027` 跳过一个号，造出“号码未使用”；
  - 另建一张 2026 年下单的单，造出两个年份分段；
  - 建一张在其他月份出园的单，造出“在其他月份结算”；
  - 转苗圃停用：先在 `TVLS` 建单，经 `POST …/move` 转入 `TVQS`，得到“转苗圃停用”（`TVLS` 的对账单里）与“原单号 …（转苗圃改号）”（`TVQS` 的对账单里）；
  - 旧单号：`POST /api/test/orders` 带 `id`。
- **归月与补登（AC3）**：
  - 带 `X-Test-Now: 2027-02-02` 对一张单 `POST …/checkout`，`checkOut` 为 `2027-01-31`；
  - 带 `X-Test-Now: 2027-02-10` 对另一张单 `POST …/renewal`，`renewOn` 为 `2027-02-10`。
- **拆分（AC4）**：按 AC4 的三个算例建单（盆径、日单价、进园日与出园日照写），代管日用约定取回日与出园日造出；第 1 版的 38 厘米盆用 2027-03-01 以前的出园日。
- **一起结账（AC7、AC8、AC-109、AC-113）**：
  - 用同一个 11 位电话在 `TVQS` 建两张、在 `TVLS` 建一张；另建一张没有客户资料的单与一张不同电话的单；
  - 经出园页勾选确认，或经 `POST /api/v1/checkout-groups`；
  - 再交一次同样的请求，看 409；
  - 出园日落在暂停中：先经 `POST …/pauses` 登记暂停。
- **财务只读（AC10）**：用 `test-verify-caiwu` 对任一张单逐个调用第 4.9 节的写操作，看 403 与单子不变。
- **月份范围（AC-101）**：将来的月份用 `X-Test-Now` 的下一个月；早于最早有结算的月份用 `1999-12`。测试环境中最早的结算日期由各次运行的数据决定，但都不早于 2026 年。
- **没有单子的月份（AC-107）**：`TVQS` 中一个没有结算的月份。
- **导出（AC9）**：财务或核验主管在对账单页点“导出 Excel（.xlsx）”，用浏览器下载事件取得文件，解压后逐格与页面表格比较；保存文件作为证据（第 8.3 节）。
- **日志与日期显示（AC-114、AC-115）**：需要读代码，见第 8.3 节。

### 7.5 端到端用例怎么运行

- 命令：`npm ci && npx playwright test`（`functionalTests`，不变），平台对着测试环境执行；读取 `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_TEST_HOOK_TOKEN`（不变）。
- 新用例文件 `e2e/statement.spec.mjs`、`e2e/group-checkout.spec.mjs`、`e2e/finance.spec.mjs`：
  - 与其他文件一样，用夹具 `test` 的 `nursery()` 自取测试苗圃，用 `createAccount` 建 `test-e2e-` 账号（财务、带所属苗圃的主管），结束时清理，可重复、可并行；
  - 对账单断言一律带 `nursery` 条件，只核对自己造的数据；
  - 财务缺省苗圃（AC-102）这一项不断言具体代码，只断言等于 `options.nurseries[0]`，因为测试环境中同时有别的用例的苗圃；
  - 下载用 `page.waitForEvent('download')` 取得，用 `readXlsxCells` 解开比较。

## 8. 怎么证明做对

### 8.1 开发者命令（本目录 `runtime/deployment.json`，命令与上一交付相同）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
| --- | --- | --- | --- |
| `developerSetupCommands` | `npm ci` | 安装依赖（不新增包） | 约 30 秒 |
| `staticAnalysis` | `node scripts/check.mjs` | 语法、JSON 声明、`src/` 中无写死口令 | 约 3 秒 |
| `build` | `node scripts/build-check.mjs` | 模块可导入（含新的 `statement.mjs`、`checkout-group.mjs`、`accounts.mjs`），页面引用的静态文件与脚本导入都存在（含三个新页面） | 约 2 秒 |
| `developerTests` | `node --test tests/` | 单元测试，不连库 | 约 15 秒 |
| `integrationTests` | `node --test --test-concurrency=1 tests-integration/` | 连 dev 实例 `db`，每个文件独立临时模式，进程内启动服务；含运行账号脚本 | 约 170 秒 |
| `functionalTests` | `npm ci && npx playwright test` | 端到端，对着测试环境 | 约 14 分钟 |

### 8.2 用例与验收标准对应

单元测试（`tests/`，不连库）：

| 文件 | 内容 | 对应 |
| --- | --- | --- |
| `statement.test.mjs`（新） | `breakdown`：<br>• AC4 三个算例逐字核对；第 1 版 38 厘米盆 `largeExtra` 为 `0.00`；<br>• 待处置加价日、暂停日（`pauseDays`）、保底与加价同时出现、日单价四位小数时位数不丢；<br>• 对 200 张随机单（随机盆数、盆径、日单价、进出园日、约定取回日、暂停、转待处置日，两个版本）先用现有 `settle` 算出结算，再断言前四项之和 = `potsSum`、五项之和 = `total`；<br>• `detail` 缺 `pots` 时返回 `null`。<br>`parseSystemId`：正式号、其他苗圃的号、旧单号、`T` 开头的测试苗圃。<br>`parseStatementQuery`：第 4.6 节每一步与每种原因，几项同时不合要求时的顺序，不回显原值，缺省苗圃与月份（含上个月早于 `from`、没有任何结算）。<br>月份工具：月末（闰年 2 月）、跨年。<br>`buildStatement`：<br>• 排列与分段（两个年份、旧单号在后、码点顺序）；<br>• 断号的五种原因与优先顺序（同一号既作废又是停用号时取作废）；最小号之前、最大号之后不列；只有一张单时没有断号；<br>• 合计只加单子行；概要各数；补登判断（1 月 31 日出园、2 月 2 日确认标；同月确认不标；续寄同样）；<br>• 一起结账组的 `size`、`total` 与 `groups` 一致；没有单子时的形状。<br>`sumDecimals`、`subDecimals`：负数、不同位数。 | AC1、AC3～AC6、AC-101、AC-107、AC-108、AC-111、AC-112、FR-012～FR-015、FR-020～FR-066 |
| `checkout-group.test.mjs`（新） | `parseGroupBody` 的每种 422；`groupOrderProblems` 第 4.7 节表的每一行与“每张只报第一个”、本单没有客户资料、本单为 `null`（不存在或停用）、本单已作废时的处理；`formatGroupId`：`HJ270620QS01`、测试苗圃、序号 99 与 100 | AC7、AC8、FR-090、FR-098、FR-099 |
| `accounts.test.mjs`（新） | `accountNurseryProblem` 各情况；`NURSERY_CODE` 对 `QS`、`TVQS`、`qs`、`Q`、17 位 | FR-002、FR-003 |
| `statement-text.test.mjs`（新） | `gapText` 五种原因逐字；`paramProblemText` 逐条对照第 6.1 节表（不含原值）；`fullDate`、`yearMonth`、`monthDay` 的写法（经 `Intl.DateTimeFormat`）；`statementSheet`：<br>• 文件名、工作表名、第 1、2 行、第 4 行 17 列表头；<br>• 分段行、单子行、断号行、合计行的逐格值与样式；<br>• 作废原因加粗红色；金额为数值文字、日期为文字；<br>• 没有单子时只有标题、表头与合计 0；<br>• 文件中没有客户姓名或电话的字段 | AC9、AC-107、FR-071～FR-073、FR-115 |
| `group-text.test.mjs`（新） | `sumYuan`：`["40.5","48.0"]` → `88.5`，100 张 `0.1` → `10.0`（不出现浮点误差）；按钮文字；`#group-sum` 文字 | AC7、AC-113 |
| `xlsx-statement.test.mjs`（新） | 带 `preamble` 时表头在第 4 行、`ySplit="4"`、`topLeftCell="A5"`；`num: true` 的 `22.225`、`-0.025` 原样写入 `<v>`；各样式编号与 `styles.xml` 中的 `numFmt`、字体（红色加粗）对应；`styles.xml` 的结构：<br>• `styleSheet` 下各部分的先后正好是 `numFmts`、`fonts`、`fills`、`borders`、`cellStyleXfs`、`cellXfs`、`cellStyles`；<br>• 每部分的 `count` 等于其中实际的子元素条数；<br>• 每个 `cellXfs/xf` 引用的 `numFmtId`（164 及以上）、`fontId`、`fillId`、`borderId` 都存在；自定义 `numFmtId` 从 164 起；<br>CRC 正确；不带新选项时 `sheet1.xml` 与改动前逐字相同（以固定输入比较哈希） | AC9、LF-010 |

集成测试（`tests-integration/`，连 dev 库）：

| 文件 | 内容 | 对应 |
| --- | --- | --- |
| `statement.test.mjs`（新） | 经接口造数（测试时钟），核对 `GET /api/v1/statements`：<br>• AC1 合计 = 各行相加；<br>• AC2 每行 `total` 与 `GET …/settlement` 的 `total` 相同；<br>• AC3 归月与补登；续寄原单归续寄月；尚未结算、作废的单不在单子行；<br>• AC4 拆分与结算一致；<br>• AC5、AC6 断号五种原因（含 `PUT /api/test/serials` 跳号、转苗圃停用）；<br>• AC-111 转苗圃改号；AC-112 用上线前结构写入的旧结算也能出拆分；<br>• AC13：取对账单前后 `GET …/settlement` 的响应逐字相同，`settlements` 表行数据不变；<br>• 权限：前台 403 `role`；没有所属苗圃的主管 403 `no_nursery`；主管看他苗圃 403 `other_nursery`；且不论查询参数是什么，前台、没有所属苗圃的主管的响应中都没有 `sections`；<br>• 400 的每种 `params` 与 `options`，不回显原值；未登录 401；<br>• 响应文字中找不到所造单子的客户姓名与电话（AC-105）；<br>• 日志：取对账单、一起结账前后收集到的日志行中找不到客户姓名、电话（沿用 `logs.test.mjs` 的收集做法）（AC-115） | AC1～AC6、AC11～AC13、AC-101、AC-105、AC-107、AC-108、AC-111、AC-112、AC-115 |
| `checkout-group.test.mjs`（新） | • 两张同电话同苗圃的单一起结账：201，两张单都已结束；每张的 `detail` 与在另一个临时模式中同样造数后单独出园得到的 `detail` 逐字相同；`settled_by`、`kind`、`check_out` 正确；<br>• 标识 `HJ…01`，同苗圃同日第二组为 `…02`，另一出园日回到 `01`；<br>• 不同电话、不同苗圃、没有客户资料、已结算、已作废、停用单号、不存在、出园日在暂停中各一例：409，`orders` 列出问题，库中没有任何结算与 `checkout_groups` 行；<br>• 本单（第一个单号）不存在、是停用单号各一例：409，本单报 `not_found`／`number_retired`，其他单（电话、苗圃各不相同）不报 `phone_mismatch`、`nursery_mismatch`、`no_customer`，出园日有问题的照报，服务不出 500；本单已作废但其他单电话不同一例：其他单仍报 `phone_mismatch`；<br>• 重复提交 409 `order_closed`，只有一个标识；<br>• 两个请求同时提交同一组：一个 201、一个 409，库中一组；两个请求同时提交同苗圃同日的不同组：序号 01、02，不撞号；<br>• 422 各项；财务 403；<br>• `GET /api/v1/checkout-groups/{id}`、结算明细的 `group`、详情的 `order.checkoutGroup`；单独出园的单为 `null`；<br>• `checkout-companions` 的 `orders`、`selectable`、`deniedReason`、`excluded`，没有客户资料时的形状；<br>• 测试清理入口连带删除 `checkout_groups` | AC7、AC8、AC-109、FR-091、FR-092、FR-098～FR-101、FR-105 |
| `finance.test.mjs`（新） | • 迁移：先按上线前的 `accounts` 结构建表并写入前台、主管账号，执行 `migrate` 两次；第一次之后上线前的角色约束已不在；第二次执行前后，`accounts_role_allowed`、`accounts_nursery_supervisor`、`accounts_nursery_format` 三条约束在 `pg_constraint` 中的 `oid` 不变（没有被删掉重建）；之后可以写入 `finance`；主管以外写 `nursery` 被约束拒绝；原账号能登录，`/me` 不变（主管多 `nursery: null`）；<br>• 运行 `scripts/accounts.mjs`：`--role finance`；`--nursery QS` 设定；不带 `--nursery` 重设密码时保留；`--nursery` 配前台退出码 2；格式不对退出码 2；输出逐字；<br>• 财务对第 4.9 节每个写操作（不带查询参数）都得到 403 `finance_read_only`，单子（详情、通知、暂停、结算）不变；带多余查询参数时得到 400 `invalid_query`，单子同样不变；财务读列表、详情、结算明细 200；寄养单导出 403；详情 `permissions` 原因都为 `finance`；<br>• 前台、主管的详情 `permissions` 与改动前相同（以固定造数逐字比较）；<br>• `POST /api/test/accounts` 的 `finance`、`nursery` 规则 | AC10、AC-110、FR-001～FR-003、FR-110～FR-112、EX-3、EX-5、EX-6 |

端到端（`e2e/`，对着测试环境）：

| 文件 | 用例 | 对应 |
| --- | --- | --- |
| `statement.spec.mjs`（新） | 财务账号：<br>• 顶栏“财务”与“对账单”；<br>• 选苗圃、月份，看表格各行、合计、五个概要数；<br>• 单号链接打开结算页，合计与行应收相同；<br>• AC3 的补登标记与上方提示；2 月对账单不含那张单，续寄原单在 2 月；<br>• AC4 三个算例的显示（`66.50`、`22.225`、`-0.025`、`2 天 · 6.30`、`0.05`）；<br>• AC5 分段标题与顺序；<br>• AC6 断号行文字、删除线、作废醒目、点“在其他月份结算”的月份跳到那个月；<br>• 点一起结账标识同组标亮；“本月一起结账”一节；<br>• 本月提示截至今天；缺省为第一个苗圃、上个月；月份选项没有将来的月份；<br>• 地址上的将来月份、`1999-12`、`month=2027-13`、`nursery=` 为空、`nursery` 出现两次、`foo=1` 的逐条提示，且没有任何金额、导出按钮禁用；<br>• 没有单子的月份；<br>• 160 行时一页全部列出、滚动后表头仍可见（`boundingBox` 顶端不变）；<br>• 页面上没有客户姓名与电话；<br>• 导出：文件名、工作表名、逐格与屏幕表格相同（单号、顺序、拆分、断号、标识、合计）、表头第 4 行冻结；没有单子的月份也能导出。<br>主管账号（所属苗圃为本用例苗圃）：<br>• 只有本苗圃、不可改；缺省上个月；<br>• 打开他苗圃的地址看到“只能查看本苗圃的对账单”与链接；直接打开 `/statements/export?nursery={他苗圃}` 没有下载、看到“不能导出”；<br>• 寄养单列表、详情、作废、转待处置照旧可用。<br>没有所属苗圃的主管：看到“看不到任何苗圃的对账单”，不能导出。<br>前台：顶栏没有“对账单”；打开 `/statements` 与 `/statements/export` 看到“不能查看对账单”／“不能导出”，没有下载。<br>查看、导出前后结算页金额相同。<br>续寄原单的行写“续寄 · {日期}”与“续成 {新单号}”，概要写出出园、续寄原单各几张 | AC1～AC6、AC9、AC11～AC13、AC-101～AC-108、AC-111 |
| `group-checkout.spec.mjs`（新） | 前台与主管各做一次：<br>• 勾选同电话同苗圃的第二张，预览逐张、`#group-sum` 等于两行之和，按钮“确认 2 张一起出园并结算”；<br>• 确认后到结果页，标识、各单应收、组总额、结算明细链接；<br>• 两张单的结算页、详情页有说明条与同组单号；<br>• 确认前以同一出园日对每张单调用 `GET …/checkout-preview`（即单张出园会得到的结算），确认后各单结算页的合计与逐盆明细与之相同；<br>• 不同苗圃的行禁用并写原因；已结算、已作废的只在表下一句里；没有客户资料的单只能单独出园；<br>• 勾选的一张出园日在暂停中时按钮禁用、逐张原因，两张都没有结算；<br>• 换到 2027-03-01 前后的出园日，预览标出版本；<br>• 只勾本单时预览、按钮、确认后去结算明细与现在相同，没有标识；<br>• 重复提交（再次 `POST` 同一组）409、对账单上只有一个标识 | AC7、AC8、AC-109、AC-113、EX-1 |
| `finance.spec.mjs`（新） | 财务：<br>• 列表只读说明、导出按钮禁用；<br>• 详情办理按钮禁用、只读说明、没有记通知表单与暂停链接，“查看结算明细”可用；<br>• 直接打开出园、续寄、转待处置、登记暂停、修改回园日、撤销暂停、作废、转苗圃各页只看到“财务账号不能办理寄养单业务。”；<br>• 以财务会话直接 `POST` 各写操作（不带查询参数）得 403，单子不变 | AC10、FR-110～FR-112 |

### 8.3 测试缺口（公开入口验证不了，只能由开发者测试证明；核验记为 `test-gap`，验收（G4）时交产品负责人逐条确认）

- **AC9 中“用 Excel 打开”**：核验与开发环境都没有 Excel，只能检查文件结构、单元格值与样式编号。核验保存下载的文件作为证据，**验收时请产品负责人用 Excel 打开这份文件确认**，包括金额与应收的显示位数（数字格式 `0.00########`、`0.0`）。见假设 H-1。
- **AC-110 与 FR-003 中“运维用账号脚本设定”的命令行形态**：参数、输出、退出码与“不带 `--nursery` 时保留”。核验经 `POST /api/test/accounts`（同一个 `upsertAccount`）建财务与带所属苗圃的主管，验证登录后的角色、入口与可见范围；命令行这一层由 `tests-integration/finance.test.mjs` 证明。
- **FR-003 中“已有账号不需重新设定即可照常使用”的迁移**：核验看到的测试环境已是迁移后的库，看不到迁移本身。由 `tests-integration/finance.test.mjs` 的迁移用例证明。
- **AC-114（日期显示用 `Intl.DateTimeFormat`、没有引入第三方日期库）**：需要读代码（规格已注明）。证据是 `package.json` 依赖不变、`format.mjs` 的新函数与单元测试。
- **AC-115（日志中没有客户姓名、电话）**：核验看不到服务日志（规格已注明“需要读代码证明”）。由 `tests-integration/statement.test.mjs` 的日志用例与代码阅读证明：本次不新增日志事件，请求日志只记路由模板。
- **同时提交的一起结账不撞号、不重复结算**：要两个请求在同一毫秒级窗口内到达，经页面不可控。由 `tests-integration/checkout-group.test.mjs` 的并发用例证明。

### 8.4 要修改的已有测试（`testChanges`）

没有。理由：
- 前台的 `accountView` 与详情 `permissions` 逐字不变；
- 结算明细的 `settlement` 对象不变（`group` 是并列的新键）；
- 不传新选项时 `xlsx.mjs` 的工作表不变，`styles.xml` 只多出新样式，已有用例只核对部件名；
- 出园页只勾本单时文字与控件不变；
- `tests-integration/migrate.test.mjs` 的上线前结构中，`accounts.role` 的列约束会被第 3 节的迁移按定义找到并替换，该用例的断言不涉及账号约束。

实现中如发现某个已有测试因本次规格明文改变的行为而失败，按“实质变化”处理：提交已做的改动，以 `replan` 结束，不自行修改已有测试。

## 9. 依赖与部署声明

### 9.1 依赖声明 `docs/dependencies.json`

沿用，不改：
- 外部依赖仍只有 `db`（PostgreSQL，推荐 `container`，dev 与 test 都要真实实例，探测脚本 `scripts/probes/db.sh` 不变）；
- 应用值沿用 `NURSERY_TIME_ZONE`（配置；本次对账单的“确认日期”与导出时间也按它）与 `TEST_HOOK_TOKEN`（机密，`testOnly: true`）。

本次不新增依赖、npm 包、配置项或应用机密。

### 9.2 部署声明 `docs/deployment.json`（本步骤已写出）

- 服务不变：一个服务 `web`，`Dockerfile` 构建，端口 8080，`healthPath` `/healthz`，对外。`Dockerfile` 不变，`scripts/` 已在镜像中，所以账号脚本的新参数在服务容器内可用。
- `services[0].description` 改为“苗圃寄养网页与接口：登录、寄养单列表与详情、主管导出 Excel、取回通知、参展暂停、转待处置、出园结算（按出园日选用第 1／2 版口径，可同一客户几张单一起结账）、续寄、作废、转苗圃、财务与苗圃主管的月度对账单（Node.js，同一进程提供页面与 /api/v1 接口）”。
- `testEnvironmentSetupCommands` 不变（`node scripts/test-env-setup.mjs`，脚本按第 7.3 节扩展）。
- `testIdentities` 在已有两项之后加两项：
  - `VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD`：核验与冒烟用的“主管（没有登记所属苗圃）”账号 `test-verify-zhuguan-wu` 的密码；
  - `VERIFY_FINANCE_PASSWORD`：核验与冒烟用的“财务”账号 `test-verify-caiwu` 的密码；
  - 两项都只给准备命令建账号、给核验登录用，不注入服务。
- 不写 `fullEndToEndCommands`。
- 数据结构的改动（第 3 节）由服务启动时执行的 `schema.sql` 完成，只加不删、可重复执行，没有单独的部署步骤。
- 上线后，由运维在服务容器内为财务建账号、给两位主管设定所属苗圃（不属于部署）：
  - `node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role finance`
  - `node scripts/accounts.mjs upsert --login <主管账号> --name <姓名> --role supervisor --nursery <苗圃代码>`
  - 在设定之前，主管打开对账单看到“看不到任何苗圃的对账单”（FR-003）。

### 9.3 日志写法与 `operations.errorLogRules`

- 不新增日志事件，也不新增会写出错误级别日志的路径。新接口只产生现有的 `http.request`（路由模板，不含查询串与请求体）；未处理异常仍记 `level: "error"` 的 `http.unhandled_error`（只有错误类名与堆栈）。
- 一起结账被拒是业务结果（409），不记错误日志。
- 现有规则（`structured`，`level` 为 `error`、`fatal`，`messageField: "event"`）照常适用，不改。
- 账号脚本的输出写到执行者的终端，不是服务日志，内容见第 4.1 节，不含密码。

## 10. 回退方式

本次改了代码，也改了数据结构：
- `accounts` 的角色约束与新列 `nursery`；
- 新表 `checkout_groups`；
- `settlements.group_id` 与两个索引。

没有配置与外部资源的改动。

回退步骤（按顺序）：

1. **先处理财务账号**（必须在回退代码之前）。上一版代码只认前台、主管：它把不是主管的账号都当作前台，财务账号在上一版里能办理出园等业务。所以先删除财务账号（会话随账号级联删除）：

```sql
DELETE FROM accounts WHERE role = 'finance';
```

   财务账号的姓名与密码哈希随之删除；重新上线后由运维重新建。
2. **回退本交付的合并提交，重新部署上一版镜像。** 上一版代码不读 `accounts.nursery`、`settlements.group_id`、`checkout_groups`；它写 `settlements` 时列出列名，`group_id` 留空，所以不需要先改库，服务即可正常运行。
3. 默认**保留**新列、新表与其中的数据，以便修复后重新上线时，一起结账的标识与主管的所属苗圃直接可用。
   - 注意：保留时约束 `accounts_nursery_supervisor`（只有主管可以有所属苗圃）仍在，而上一版的账号脚本（`repo.upsertAccount`）更新账号时不清除 `nursery`。回退期间运维如果把一位已设定所属苗圃的主管改为前台，保存会被这条约束拒绝（脚本只输出错误类名，退出码 1）。
   - 回退期间需要改这类账号的角色时，先清空它的所属苗圃，再运行上一版账号脚本：
     ```sql
     UPDATE accounts SET nursery = NULL WHERE login = '<账号>';
     ```
   - 或者在第 2 步之后只删除这一条约束（重新上线时第 3 节的迁移会把它加回；加回前若有非主管账号带所属苗圃，按上一条先清空）：
     ```sql
     ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_nursery_supervisor;
     ```
   - 上一版账号脚本改主管密码、新建前台或主管账号不受影响。
4. 只有在明确决定要彻底撤掉时，才在第 2 步之后执行：

```sql
ALTER TABLE settlements DROP COLUMN IF EXISTS group_id;
DROP TABLE IF EXISTS checkout_groups;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_nursery_supervisor,
  DROP CONSTRAINT IF EXISTS accounts_nursery_format,
  DROP COLUMN IF EXISTS nursery;
-- 角色约束可以留着（多认一种取值不影响上一版）；要还原时：
-- ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_role_allowed,
--   ADD CONSTRAINT accounts_role_check CHECK (role IN ('front', 'supervisor'));
```

   必须先回退代码再删：本版代码在没有这些列与表时会出错。删除后一起结账的分组信息无法恢复。

回退后会留下的：
- 一起结账办理过的各张单的结算：它们是正常的出园结算，回退后照常显示，只是不再显示一起结账标识；
- 新列、新表与其中的数据（除非按第 4 步删除）。

撤不回的：
- 一起结账已经结算的单子不会因回退而变回未结算。结算确认后不能撤销是现有规则（现状第 17 条），回退不改这一点；
- 财务与主管已经下载的对账单文件留在他们自己的电脑上，系统无法收回。文件中没有客户姓名与电话。

本次没有对外发送的通知。

## 11. 风险

### 11.1 规格本身的问题

没有发现与意图矛盾、做不到或缺少必须规则的地方。逐条对照了意图 AC1～AC13、规格细化与 AC-101～AC-115、R1～R16，每一条在第 8.2 节都有用例或在第 8.3 节列为测试缺口。下面几点不需要退回规格，批准时请技术负责人知悉：

- **RS-1（一起结账是口径以外的做法）**：团队口径没有合并结账的条文。意图 Q1 由人决定采用“各单分别计算、只记一个标识”，规格第 12 节写明留待 G4 复核。本计划按此实现，每张单的计费调用同一个 `settle`，没有新增任何计费规则。
- **RS-2（一起结账标识超过 99 的写法规格没有写）**：R6 定为“当天两位序号”，没有写同一苗圃同一天超过 99 次一起结账时怎么办。已由产品负责人决定（DC-HT-DLV-20261229-472CCB49A93A-0001）：第 100 次起写成三位序号（如 `HJ270620QS100`），照常办理（D-8）。按现在两位主管、一个前台的规模不会发生。
- **RS-3（导出时间取浏览器时钟）**：A-6 要求导出时间写到分钟、按苗圃所在地时区。文件在浏览器中写成（D-1），导出时间取浏览器当前时刻再换成苗圃所在地时区。用户电脑时钟不准时，这一格会跟着不准；对账单内容不受影响。
- **RS-4（财务能读一起结账候选接口）**：这个接口只读，返回的同电话单子与客户资料，财务在寄养单列表上本来就能看到（FR-110），所以不拒绝财务读取。页面上财务不会走到这一步。

### 11.2 技术风险

- **TR-1（断号多时的取数量）**：一段内断号最多 9998 个。取数为两条 `= ANY($1)` 查询，返回行数不超过断号个数；页面一次列出。正常月份断号几个到几十个，不构成问题。
- **TR-2（一次一起结账的张数）**：
  - 不设上限（R14）；请求体 64 KB 的现有上限约容纳 3000 个单号，远超同一客户在同一苗圃同时寄养的单数；
  - 事务按单号顺序逐张锁定、计算，几十张在 1 秒内；
  - 页面预览按张数并行请求，几十张可以接受。
- **TR-3（旧结算的 `detail` 形状）**：拆分依赖 `detail.pots[]` 的逐盆天数与倍率。这一形状自 001 交付建 `settlements` 表起就没有变过（`src/domain/billing.mjs` 注释 D-17：“没有暂停日时输出与上线前逐字相同”），所以历史结算都能拆分。万一遇到缺字段的行，按第 4.3 节显示“—”，应收照常计入，不让整张对账单出错。
- **TR-4（一起结账的并发）**：
  - 两个请求同时结同一张单：都先按单号顺序 `FOR UPDATE`，后到的在前者提交后看到已结束，整次 409；
  - 同苗圃同出园日的两组同时提交：咨询锁使序号依次分配；
  - 由集成测试的并发用例覆盖。
- **TR-5（角色约束的迁移）**：上线前的约束是列约束，自动命名。迁移按约束定义找出它（含 `role`、不含 `finance`），不依赖约束名；本次新加的三条约束按约束名排除在查找之外（`accounts_nursery_supervisor` 的定义同样含 `role`、不含 `finance`）。迁移可重复执行：第二次执行时，旧约束已不在，新加的三条被排除且已存在，什么也不删、什么也不加，不对账号表加排他锁、不重新校验全表。由 `finance.test.mjs` 的迁移用例覆盖，断言第二次执行前后三条约束的 `oid` 不变。

### 11.3 拆分建议

不建议拆分。改动集中在两张表（加列）、一张新表、三个新接口、一个页面主体（对账单）与出园页的一块，没有新依赖，在一次交付中能完成。

如果技术负责人仍希望缩小单次交付，可以拆成两个，先后进行：
1. **账号与月度对账单**：第 4.1～4.6、4.9、4.10 节，第 5.1、5.5～5.10 节，第 6.1～6.3、6.6、6.7 节。这时对账单上的一起结账标识与“本月一起结账”恒为空。
2. **一起结账**：第 4.7、4.8 节，第 5.2～5.4 节，第 6.4、6.5 节，以及对账单上的标识显示。

第 2 个依赖第 1 个的财务只读拒绝（一起结账接口也要拒绝财务）与对账单页面。

## 12. 自行决定的技术做法与理由

这些做法都不改变已确认的产品行为：

| 编号 | 决定 | 理由 |
| --- | --- | --- |
| D-1 | 对账单导出由页面用已显示的那份数据在浏览器写 .xlsx，不在服务端生成文件，不为导出另设接口 | AC9 要求文件与“导出时屏幕上的对账单”逐项相同；用同一份数据写，就不会因两次取数之间有人结账而不同。写文件沿用 004 的 `xlsx.mjs`，不加依赖（004 计划 D-1、D-2）。权限仍在服务端取数时判断（SP-1） |
| D-2 | 对账单不存库，每次按 `settlements` 现算 | 对账单只读、不重算金额（BR-1）；补登的单子要能出现在已对过的月份（FR-021），现算天然满足；不需要“月结快照”（意图不做月结锁定） |
| D-3 | 一起结账用新表 `checkout_groups` 加 `settlements.group_id`，结算的 `detail` 不动 | BR-4 只新增标识与成员关系；`detail` 不动，所以结算明细与单独出园逐字相同（AC7、AC13）；一张单只有一条结算，`group_id` 放在结算上天然保证“至多属于一组” |
| D-4 | 出园页的逐张预览复用现有 `checkout-preview`，不新增批量预览接口 | 每张单的预览与提示文字就是它单独出园时的那一份（FR-095、FR-096），不用再写一套；确认时服务端在事务内重新校验（FR-098），预览只是显示 |
| D-5 | 财务的拒绝放在写操作处理函数的开头：路由的查询参数检查之后，读请求体与查库之前 | 不论请求体内容如何，财务都不会改动任何数据，也不会因单号不存在等先得到别的错误（AC10）；查询参数检查由服务在进入处理函数前统一执行，不为财务改动这一共同顺序，带多余查询参数时得到 400，同样不改动数据；前台、主管的判断顺序不变 |
| D-6 | 缺省月份“上个月”早于最早有结算的月份时，取最早有结算的月份 | R2 定为上个月；只在系统刚开始使用、上个月还没有任何结算时会遇到。这时上个月不在可选范围（R1），取范围内最接近的一个，而不是显示“月份不合要求” |
| D-7 | 旧单号段按单号文字的码点顺序排列 | 旧单号是任意文字，没有年份与流水可解析；码点顺序确定、与数据库排序规则无关，页面与导出一致 |
| D-8 | 一起结账序号超过 99 时，第 100 次起写成三位，照常办理（产品负责人已接受，DC-HT-DLV-20261229-472CCB49A93A-0001） | 见 RS-2；拒绝会让一起结账在极端情况下办不了，三位不会与两位撞号（标识整体唯一由主键保证） |
| D-9 | 对账单接口 400 时也带 `options` | 页面在条件不合要求时仍要显示苗圃、月份选择，让用户重新选（ER-1），而不必再请求一次；这时已经确认过账号有权查看 |
| D-10 | 账号脚本不带 `--nursery` 时保留主管原来的所属苗圃；改为非主管时自动清除 | 运维给主管重设密码时不会误清所属苗圃；约束保证只有主管有所属苗圃（FR-002） |
| D-11 | 测试造数入口给主管设定的所属苗圃只能是测试苗圃 | 测试账号不应看到真实苗圃的对账单；与现有入口“只碰测试苗圃”的保护一致 |
| D-12 | 给已有的核验主管 `test-verify-zhuguan` 设定所属苗圃 `TVQS`，另建一个没有所属苗圃的核验主管 | 验收标准需要两种主管；所属苗圃只影响对账单（AC11），已有用途不受影响；不新增“有苗圃的主管”这一身份，少一个机密 |
| D-13 | 路径用 `/api/v1/statements`、`/api/v1/checkout-groups`、`/api/v1/orders/{id}/checkout-companions` 与页面 `/statements`、`/statements/export`、`/checkout-groups/{id}` | 与现有路径风格一致；避开 `/orders/:id` 的路由重叠（旧单号可以是任意文字，004 计划 D-9） |
| D-14 | .xlsx 中的金额以十进制文字原样写入数值单元格，再用数字格式控制显示位数 | 不经二进制浮点，值与页面完全相同；Excel 中仍是数值，可以求和（R11“金额与天数为数值”） |
| D-15 | 取整差按“应收 − 前四项之和”算，而不是“应收 − 保存的 `potsSum`” | 两者在数学上相等（第 4.3 节恒等式），前者保证五项之和按构造恰好等于应收；单元测试另断言两者相等 |
| D-16 | 一起结账按单号顺序加锁，序号用事务级咨询锁 | 固定加锁顺序避免两次一起结账互相死锁；咨询锁让同苗圃同日的序号依次分配，不必靠唯一约束冲突后重试 |
| D-17 | 对账单接口对不认识的查询参数返回 400 `unknown` | 与同一服务全部现有接口一致（现状“HTTP 共同约定”）；规格 A-8 要求与列表一致 |

## 13. 待验证假设与后备做法

- **H-1（Excel 能打开带数字格式与红色字体的不压缩 .xlsx）**：
  - 依据：004 已用同样的不压缩写法与行内字符串导出寄养单；本次只在 `styles.xml` 增加标准的 `numFmts`、字体颜色与 `cellXfs`，都是 SpreadsheetML 的基本部件。
  - 本环境没有 Excel，开发者测试只能核对文件结构、CRC、单元格值与样式编号；本版另加 `styles.xml` 各部分先后、`count` 与实际条数一致、样式引用都存在的断言（第 4.10、8.2 节），这是 Excel 最常报“需要修复”的几处。
  - 依赖它的决定：D-1、D-14。
  - 后备做法：验收时如果 Excel 提示文件有问题，先去掉数字格式（显示位数交给 Excel 的“常规”格式），再不行就沿用 004 H-1 的后备做法（压缩部件、共享字符串表）。只改 `xlsx.mjs`，接口与页面不变。

没有其他待验证的技术事实：迁移、计费复用、时区换算与并发控制所依赖的都是现有代码与 PostgreSQL 文档中明确的行为，由第 8.2 节的集成测试在 dev 库上证明。

## 14. 需要决定的事项

没有。本计划没有改变产品行为、体验要求或范围的地方；规格层面的几点提醒见第 11.1 节，批准时请技术负责人知悉。

## 15. 计划审查意见与人的决定怎么处理的

### 15.1 第 1 版的计划审查意见（全部接受，没有不同意的）

| 意见 | 怎么改的 |
| --- | --- |
| 一起结账序号超过 99 的做法交人决定 | 产品负责人回答“手册没有规定，按你的推荐”（DC-HT-DLV-20261229-472CCB49A93A-0001）。第 4.8 节、RS-2、D-8 改为已决定：第 100 次起写成三位序号（如 `HJ270620QS100`），照常办理 |
| 角色约束的迁移每次启动都会删掉再重建 `accounts_nursery_supervisor` | 核对属实（该约束定义含 `role`、不含 `finance`）。第 3 节查找旧约束时按约束名排除本次新加的三条；TR-5 改写；`finance.test.mjs` 的迁移用例断言第二次执行前后三条约束的 `oid` 不变 |
| 回退后保留新约束时，旧版账号脚本把有所属苗圃的主管改成前台会失败 | 核对属实（现有 `upsertAccount` 的 `ON CONFLICT … DO UPDATE` 不碰 `nursery`）。第 10 节第 3 步写明这一情况，以及两种处理：先清空该账号的所属苗圃，或在回退第 2 步之后只删这一条约束 |
| AC9“能用 Excel 打开”补一条样式文件结构的单元测试 | 第 4.10 节写明各部分先后与 `count` 由实际条数算出；`xlsx-statement.test.mjs` 断言先后、数量与样式引用；H-1 相应补充。AC9 中“用 Excel 打开”仍是测试缺口（第 8.3 节） |
| 一起结账的本单不存在或已停用时，其他单怎样比电话与苗圃 | 第 4.7 节补写：本单不存在或停用时其他单只判断第 1～3 条与出园日；本单已作废或已结束但能读到时仍按它的电话与苗圃比较。单元测试与集成测试各补用例 |
| “财务拒绝最先判断”与现有的查询参数检查先后不符 | 核对属实（`app.mjs` 在进入处理函数前统一检查 `route.query`）。第 1、2、4.9、5.3、5.8 节与 D-5 改为“在路由的查询参数检查之后、读请求体之前”；集成测试只在不带查询参数时断言 403，带多余查询参数时断言 400 且单子不变 |

顺带修正（同一类问题）：对账单接口的权限判断要早于读查询参数（第 4.6 节第 2、3 步），所以第 4.6 节写明该路由声明 `query: null`、在处理函数内自己调用 `readQuery`，与现有列表、导出接口相同。

### 15.2 用到的人的决定

- 一起结账序号超过 99（DC-HT-DLV-20261229-472CCB49A93A-0001）：第 4.8 节、D-8；
- R4 的回答（对账单页面和导出文件都不显示客户姓名和电话）：第 5.1 节响应中没有客户资料，第 4.10 节文件中没有客户列，第 6.1 节页面说明；
- 批准原型时的 R1～R3、R5～R16：
  - R1、R2：第 4.2、4.6 节；
  - R3：第 6.1 节固定表头、不分页；
  - R5：第 4.3 节输出格式；
  - R6：第 4.8 节；
  - R7、R9、R10：第 4.5、6.1 节；
  - R8：第 4.4 节 `unsettled`；
  - R11、R12：第 4.10、6.2 节；
  - R13：第 5.2、6.4 节；
  - R14：第 4.7 节；
  - R15：第 6.5 节；
  - R16：第 5.5、5.6、6.6 节。
