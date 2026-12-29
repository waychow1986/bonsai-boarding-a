# 实现报告：参展暂停、正式寄养单号、作废与转苗圃

依据：编码计划 `plan.md`（第 3 版，已批准）、规格 `spec.md`、意图第 3 版、已批准原型 `prototype/`（提交 `0c14316`）、产品负责人的决定 `DC-HT-DLV-20261229-E4F04189F92F-0001`（状态不能退回）。

## 进度

- 已完成：
  - 第 1 步 领域纯函数与单元测试：暂停数天、状态与代管顺延、转待处置最早日期、计费扣暂停与保底、给号格式、输入校验（出园日/续寄日落在暂停中、续寄不收单号、作废原因、转入苗圃、作废拒绝顺序）、列表排序；“状态不能退回”`statusRegression`。
  - 第 2 步 数据结构（`orders` 加单号来源与作废列；`order_pauses`、`order_moves`、`order_serials` 三张表；四个外键改为 `ON UPDATE CASCADE`）、给号 `allocateOrderId`、暂停/作废/转苗圃事务、运维脚本系统给号。
  - 第 3 步 接口：暂停登记/修改回园日/撤销、作废、转苗圃、停用单号（404/409 带当前单号）、`in_pause`、`serial_exhausted`、`order_voided`；造数入口 `PUT /api/test/serials/…`、`POST /api/test/orders` 系统给号与旧单两种、清理入口按续寄关系一起删。
  - 第 4 步 页面：列表（已作废标签、作废行、旧单号、参展中、按原单号找到）、详情（四个按钮与原因、参展中提示、作废说明、转苗圃记录、参展暂停卡片、顺延天数）、登记出园与续寄（暂停中不能办理、续寄去掉单号输入框、流水编满提示）、结算明细三张表的暂停显示；新增登记暂停、修改回园日、撤销确认、作废、转苗圃五个页面。
  - 第 5 步 端到端用例（`pause`、`numbering`、`void`、`move`，改 `renew`）、`docs/api.md`、`README.md`、版本 0.5.0。
  - 截图两轮：第一轮发现并修正 4 处（见“截图清单”下的说明），第二轮为最终截图。
  - 准备测试环境退回（`functionalTests[0]` 中 `e2e/move.spec.mjs` AC-27 用例两次失败）：判定为用例错，已修正用例（见“修复说明”）。
  - 核验退回的三项（AC-06 进度条预计代管日、AC-26 转待处置页“[object Object]”、LF-001 手机宽 390 列表整页横向滚动）：都已在本机复现并修复，见“修复说明”第 2 轮。
  - AI 评审退回（`numbering`、`void`、`move` 三个端到端文件的用例共用文件级测试苗圃，部分断言依赖书写顺序）：改为每个用例自己生成测试苗圃，见“修复说明”第 3 轮。
- 正在做：无。
- 剩余：无（在测试环境上的部署与核验由平台后续步骤执行）。
- 关键决定：见“偏离计划的说明”与结果信封中的自定事项。
- 下一步：平台准备测试环境。

## 偏离计划的说明（非实质）

- 文件拆分：计划第 4.1 节写在 `src/domain/pauses.mjs` 中的四个数天工具（`isPauseDay`、`nthCountedDayAfter`、`countCountedDays`、`pauseDays`）放在新文件 `src/domain/pause-days.mjs`，`pauses.mjs` 原样再导出。原因：`status.mjs`、`transfer.mjs` 要用它们，而 `pauses.mjs` 的 `statusRegression` 要用 `status.mjs`、`transfer.mjs`，放一个文件会形成模块循环引用。行为与计划相同。
- 页面共用的文字与子页面骨架另放在 `src/web/js/pause-text.mjs`（原因文字、按 `Intl.DateTimeFormat('zh-CN')` 显示日期，可单测）和 `src/web/js/sub-page.mjs`（读详情、面包屑与页头）；计划第 2 节没有列这两个文件。
- 待取状态在代管开始日被暂停顺延时多带只读字段 `postponedDays`（没有顺延时不带，与现有输出逐字相同），页面据此把“n 天后转代管”算对；与进度条代管项的 `postponedDays`（计划第 4.2 节）同一口径。已写进 `docs/api.md`。
- 清理入口成功时的返回字段沿用现有的 `{ deletedOrders: n }`（计划第 7.2 节写作 `{ deleted: n }`），以免改动现有调用方；含义相同（含沿续寄关系一并删掉的单子）。
- 作废的单子在详情按钮区不显示“作废”按钮（原型 `zg-order-JY27QS0006.html` 如此），其余三个按钮禁用；参展暂停卡片在作废单上不显示“{年} 年已登记 n / 2 次”（同一原型）。
- 进度条代管项的预计开始日：在养、待取的单子，接口 `timeline` 代管项（`state: future`、`since: null` 不变）只增只读字段 `expectedOn`，被暂停顺延时另带 `postponedDays`；页面照原型写“预计 {日期}”，下一行“（因参展暂停顺延 n 天）”。计划第 4.2 节只写了代管项 `since` 与 `postponedDays`，这里是照已批准原型补的展示字段，已写进 `docs/api.md`。
- 已结束单子的“登记出园”“办理续寄”按钮同时带 `disabled` 与 `aria-disabled="true"`，原因文字仍为“已结束的单子不能再登记出园或续寄。”，以保持现有端到端用例与冒烟 SMK-001 的断言不变。

## 截图清单

截图在 `reports/screenshots/`，桌面 1366×900（不截整页），演示“今天”为 2027-07-05，数据为测试苗圃 `TLSA`、`TQSA`、`THQA`（原型中的 LS、QS、HQ）。另在 390 宽手机视口查看了列表、详情、登记暂停页与结算页（未保存，按每个检查点至多一张）。

| 文件 | 页面 | 检查点 / 验收标准 |
| --- | --- | --- |
| `LF-001.png` | 寄养单列表“全部”（前台） | LF-001；AC-21 |
| `LF-002.png` | 列表按苗圃筛选，含已作废行 | LF-002；AC-21、AC-110 |
| `LF-003.png` | 列表苗圃 THQA：旧单号、续自 | LF-003；AC-20 |
| `LF-004.png` | 列表“在养”：参展中标签 | LF-004；AC-101 |
| `LF-005.png` | 按原单号查找的结果 | LF-005；AC-30 |
| `LF-006.png` | 详情（前台，在养、参展中）：按钮区与原因、参展中提示、进度条代管项“预计 2027-07-28” | LF-006；AC-24、AC-101、AC-06 |
| `LF-007.png` | 详情（代管）：参展暂停卡片、次数 | LF-007；AC-01 |
| `LF-008.png` | 详情：已撤销的暂停灰色划线 | LF-008；AC-102 |
| `LF-009.png` | 转苗圃后的详情：系统给号、原单号、转苗圃记录 | LF-009；AC-27 |
| `LF-010.png` | 已作废单详情（主管） | LF-010；AC-21、AC-26 |
| `LF-011.png` | 登记参展暂停页：倒置与重叠同时列出 | LF-011；AC-105 |
| `LF-012.png` | 出园结算页：逐盆、分段与每日明细中的参展暂停 | LF-012；AC-08、AC-11 |
| `LF-013.png` | 续寄页“新单”区：系统给号说明，无输入框 | LF-013；AC-17 |
| `LF-014.png` | 作废页（主管） | LF-014；AC-21 |
| `LF-015.png` | 转苗圃页 | LF-015；AC-27、AC-108 |
| `LF-016.png` | 登记出园页：出园日落在暂停中 | LF-016；AC-14 |

与原型逐屏对照后的修改（第一轮）：列表“按原单号找到”说明撑宽单号列，改为限宽换行；作废说明区补间距；作废单的暂停卡片去掉次数标签（照原型）；续寄页“新寄养单号”一项改为标签 + 粗体说明 + 格式说明，与原型一致。另在端到端用例中发现并修正登记暂停、修改回园日页“首尾都算，共 n 天”显示成“共 ,[object HTMLElement], 天”的缺陷（`replaceChildren` 传了数组）。

## 改了哪个用例与理由

核验退回后（第 2 轮修复）改动的用例，都只加断言、不改原有断言的含义：

- `e2e/pause.spec.mjs`（AC-05～AC-07 用例）：6/11 待取时断言进度条代管项为“代管预计 2027-06-12（因参展暂停顺延 3 天）”。理由：核验指出的原型偏离，补上回归断言。
- `e2e/void.spec.mjs`（AC-26 用例）：打开作废单的转待处置页，断言只说明“单子已作废，不能转待处置。”，没有错误框、没有“[object Object]”。
- `e2e/void.spec.mjs` 新增“LF-001：手机宽 390 下列表页没有整页横向滚动”用例（只看本文件的测试苗圃）。
- `tests/status.test.mjs` 新增 AC-06 进度条 `expectedOn` 单元测试；`tests-integration/pauses.test.mjs`（AC-05～AC-07 用例）加 6/11 代管项断言。

计划第 8.4 节列出的五个文件按计划修改：`tests/rules.test.mjs`（续寄带 `newOrderId` 改为 `not_allowed`）、`tests-integration/repo.test.mjs`（固定单号改用 `createLegacyOrder`；续寄断言系统给号，其中 `JY27QS0001` 被同文件的旧单占用，断言给号跳过它得到 `JY27QS0002`；“撞号”改为并发续寄得到不同且连续的号）、`tests-integration/orders-script.test.mjs`（不再传 `id`，断言系统单号；“单号已存在”改为“传入 id 被拒”）、`tests-integration/api.test.mjs`（续寄不带单号；`numberRule`、`permissions`、`counts` 整体相等加上新字段；并发同号改为并发得到不同号）、`e2e/renew.spec.mjs`（去掉填写单号与“单号已存在”步骤，断言没有输入框、确认后跳到系统给号的新单）。

计划第 8.4 节以外改动的已有用例：

- `e2e/checkout.spec.mjs`：分段表的定位名由“养护日与加价日”改为“养护日、加价日与参展暂停”。理由：计划第 7.3 节与 LF-012 把这张表的名字改了；只改定位，断言内容与含义不变（属于冒烟 SMK-001 的文件，但只是写法变化，不列为冒烟更新）。
- `tests-integration/logs.test.mjs`：只加了 AC-115 用例，原用例未改。

准备测试环境退回后改动的用例（用例错，不是产品错）：

- `e2e/move.spec.mjs`（AC-27、AC-28、AC-30、AC-108 用例）：点“转苗圃”后先 `await expect(select).toBeVisible()`，再读下拉框选项。理由：`allTextContents()` 不自动等待，测试环境里在页面画出下拉框之前就读了，得到空数组（连固定的第一项“请选择”都没有，说明不是苗圃清单缺项，而是下拉框还不存在）。断言内容与含义不变。
- `e2e/list.spec.mjs`（AC-109、AC5 用例）：打开列表后立即用 `allTextContents()` 读行的一处，改为会自动等待的 `toHaveText([...])`（同一根因，测试环境这次碰巧通过；同文件其余各处已用 `expect.poll`）。断言内容与含义不变。

AI 评审退回后（第 3 轮）改动的用例（用例错，不是产品错；断言内容与含义不变）：

- `e2e/support.mjs`：新增 Playwright 夹具 `test`（`base.extend`）的 `nursery`：每调用一次生成一个只属于本用例的测试苗圃，用例结束（不论通过与否）后按生成顺序清理。
- `e2e/numbering.spec.mjs`：AC-15/16/25 用例自己生成苗圃 A、B；AC-19、AC-111 各用自己的苗圃。理由：原来 AC-19 也在 A 建 2027 年的单、AC-111 把 B 的 2027 年流水设成 9999，AC-15 的“从 0001 起”只在它最先执行时成立。
- `e2e/void.spec.mjs`：5 个用例各自生成苗圃 N。理由：AC-21/AC-110 用例核对 N 的“全部 3、已作废 2”与整列行顺序，其余用例也在 N 中建单、作废。
- `e2e/move.spec.mjs`：3 个用例各自生成原苗圃与转入苗圃（`nurseryPair`：在转入苗圃建一张单，让它成为“已有苗圃”；原来放在 `beforeAll`）。理由：AC-28 断言原苗圃下一张是 0002，AC-31 用例也在同一苗圃建 2027 年的单。
- 三个文件的 `beforeAll`/`afterAll` 只剩建、删测试账号（账号不影响任何计数或流水断言）。

## 怎么证明（验收标准 → 测试）

本会话实际运行（全部通过）：

| 命令 | 结果 | 用时 |
| --- | --- | --- |
| `node scripts/check.mjs` | 96 个 .mjs 语法正确、4 个 JSON 合法 | 约 1 秒 |
| `node scripts/build-check.mjs` | 12 个模块可导入、静态文件都存在 | 约 1 秒 |
| `node --test tests/` | 102 通过 / 0 失败 | 约 2 秒 |
| `node --test --test-concurrency=1 tests-integration/` | 62 通过 / 0 失败（dev 库临时模式） | 约 10 秒 |
| `npx playwright test`（全部 11 个文件，对着本机 `localhost:8080`、dev 库临时模式） | 50 通过 / 0 失败，连续两次 | 约 15 秒 |

新写的单元测试先在旧代码上运行确认失败（7 个文件中 11 个失败），实现后通过。

| 验收标准 | 单元（`tests/`） | 集成（`tests-integration/`） | 端到端（`e2e/`） |
| --- | --- | --- | --- |
| AC-01、AC-101 | `pauses`：暂停状态与参展中 | `pauses`：AC-01、AC-101 | `pause`：AC-01、AC-101 |
| AC-02、AC-03 | `pauses`：AC-02；AC-03、AC-13 | `pauses`：AC-02、AC-03 | `pause`：AC-02、AC-03、AC-105 |
| AC-04、AC-107 | `pauses`：AC-04、AC-12、AC-107 | `pauses`：AC-04、AC-107 | `pause`：AC-04 |
| AC-05～AC-07 | `status`：AC-05、AC-06、A-2；`transfer`：AC-07 | `pauses`：AC-05～AC-07 | `pause`：AC-05～AC-07 |
| 状态不能退回 | `pauses`：代管补登 6/9–6/11 被拒、6/8 与 6/12 受理；只在前几项无误时查；推后回园日与撤销不退回；待处置一支直接构造输入 | `pauses`：6/10 登记 422、6/12 受理、代管单推后回园日照常受理 | `pause`：状态不能退回 |
| AC-08～AC-11 | `billing`：50.7、38.0、132.3；没有暂停日时逐字相同 | `pauses`：AC-08～AC-11（预览、结算、续寄预览与续寄结算） | `pause`：AC-08、AC-11 |
| AC-12、AC-13、AC-103、AC-104、AC-102 | `pauses`：AC-12、AC-103 | `pauses`：AC-12、AC-103、AC-13、AC-102 | `pause`：AC-12…AC-102 |
| AC-14 | `rules`：AC-14；`pauses`：AC-14 | `pauses`：AC-14 | `pause`：AC-14 |
| AC-15、AC-16、AC-25 | `numbering` | `numbering`：两位苗圃代码原样单号（LS、QS） | `numbering`：测试苗圃上同样规则 |
| AC-17 | `rules`：带新单号 `not_allowed` | `repo`、`api`、`void-move`（旧单续寄得正式号） | `renew`：无输入框、确认后系统给号 |
| AC-18、AC-112、AC-111（运维） | — | `orders-script` | 测试缺口：运维脚本在服务容器内执行 |
| AC-19 | — | `void-move`：AC-19（改单号接口 405/404） | `numbering`：AC-19 |
| AC-20、AC-29、AC-113 | — | `void-move`：AC-29、AC-20、AC-113；`migrate` | `move`：AC-29 |
| AC-21、AC-22、AC-110、AC-114 | `listing`：AC-110、AC-114；`rules`：AC-22 | `void-move`：AC-21、AC-22、AC-110、AC-114 | `void`：AC-21、AC-22、AC-110 |
| AC-23、AC-24 | `rules`：判断顺序（续成新单先于已结束） | `void-move`：AC-23、AC-24 | `void`：AC-23；AC-24 |
| AC-26 | `status`：作废状态与进度条 | `void-move`：AC-26（各写接口与两个预览 409） | `void`：AC-26 |
| AC-27、AC-28、AC-30、AC-108、AC-109 | `rules`：转入苗圃三种错误 | `numbering`、`void-move` | `move`：AC-27、AC-28、AC-30、AC-108 |
| AC-31 | — | `void-move`：AC-31 | `move`：AC-31 |
| AC-111（续寄、转入） | — | `void-move`、`numbering` | `numbering`：AC-111 |
| AC-115 | — | `logs`：AC-115（作废原因、单号不进日志） | 测试缺口：核验看不到服务日志 |
| IMP-1～IMP-10 | 已有单元测试原样通过（除计划 8.4 的 `rules`） | 已有集成用例通过；`migrate`：旧结构迁移、重复执行不重建外键 | 已有端到端 32 个全部通过 |

没有运行的：在测试环境上的端到端与冒烟（由平台准备测试环境时执行）；`npm ci` 之外的 `developerSetupCommands`（无）。

## 修复说明

准备测试环境退回：`functionalTests[0]` 两次（首次与重跑，重跑时没有别的命令同时在跑）都只有 `e2e/move.spec.mjs:19` 失败，`Expected value: "T…"`、`Received array: []`。

- 根因：用例写法问题，不是产品缺陷。转苗圃页由脚本读详情接口后才画出下拉框，下拉框的第一项“请选择”是固定的；读到空数组说明读的时候下拉框还不存在。用例在点链接后直接调用不自动等待的 `allTextContents()`，测试环境稍慢时就先于渲染执行。
- 复现：在本机把 `/api/v1/orders/*` 人为延迟 500 ms（临时用例副本，已删除），修改前的用例失败，报错与测试环境相同（`Received array: []`）；修改后的用例通过。
- 修改：只改用例，产品代码未改，见“改了哪个用例与理由”。同一写法在 `e2e/list.spec.mjs` 有一处，一并改。
- 可能影响的验收标准：无（产品行为不变）；涉及的用例覆盖 AC-27、AC-28、AC-30、AC-108、AC-109、AC5。
- 修改前后的测试结果（本机 localhost）：修改前，在延迟条件下 AC-27 用例失败（无延迟时通过）；修改后，`move.spec.mjs` 与 `list.spec.mjs` 8 条全部通过，延迟条件下 AC-27 用例也通过；全量端到端 50 条全部通过（约 15 秒）。

### 第 2 轮：核验退回的三项

1. AC-06 进度条（界面偏离已批准原型）
   - 根因：`timeline()` 对还没到的状态一律返回 `since: null`，代管项没有预计开始日，页面也没有显示“预计”的写法；原型在在养、待取的单子上画了“预计 {代管开始日}”，顺延时再写“（因参展暂停顺延 n 天）”。
   - 修改：`src/domain/status.mjs` 在代管项为未来状态时只增 `expectedOn`（按有效暂停顺延后的代管开始日）与 `postponedDays`（大于 0 时）；`src/web/js/progress.mjs` 显示“预计 {日期}”，顺延说明换行显示（与原型一致，当前、已过的代管项也改为换行）。
   - 修改前后：新单元测试、集成断言与端到端断言在旧代码上失败（端到端 `Received: "代管"`），修改后通过。
   - 可能影响：AC-05、AC-06、AC-07 的详情页显示；状态与计费不变。
2. AC-26 转待处置页“[object Object]”
   - 根因：`src/web/js/transfer.mjs` 用 `loadTopbar().then(render)`，`render` 的第一个参数是被拒后的提示文字，于是顶栏返回的当前账号对象被当成提示画进红色错误框。所有非代管单子（作废、在养、已结束等）的转待处置页都有此症状；其余页面的 `render` 不以第一个参数作提示，不受影响。
   - 修改：改为 `loadTopbar().then(() => render())`。
   - 修改前后：AC-26 端到端用例新加的断言在旧代码上失败（错误框数量 1），修改后通过。
   - 可能影响：AC-26、AC-107（待取单子的转待处置页）、IMP（现有转待处置页）。
3. LF-001 手机宽 390 列表整页横向滚动
   - 根因：列表表头“操作”一列是视觉隐藏的 `.sr-only`（`position: absolute`），它所在的横向滚动区 `.table-wrap` 没有定位，绝对定位元素以页面为包含块、不被滚动区裁切，于是把整页撑到 ~900 px。
   - 修改：`src/web/style.css` 给 `.table-wrap` 加 `position: relative`，表格只在自己的区域内横向滚动。
   - 修改前后：新端到端用例在旧样式上失败（页面宽 844），修改后通过；另用临时脚本在 390 宽逐页量了列表、详情、出园、续寄、转待处置、转苗圃、作废、登记暂停页，页面宽都是 390（脚本已删）。
   - 可能影响：LF-001 及所有带横向滚动表格的页面的手机宽显示；桌面显示不变。
   - 截图：重拍 `LF-006.png`（进度条代管项“预计 2027-07-28”）；390 宽列表已查看，未另存（每个检查点至多一张，`LF-001.png` 保留桌面图）。

本轮本机运行（全部通过）：`node scripts/check.mjs`（约 2 秒）、`node scripts/build-check.mjs`（约 1 秒）、`node --test tests/` 103 通过（约 2 秒）、`node --test --test-concurrency=1 tests-integration/` 62 通过（约 10 秒）、`npx playwright test` 全部 51 条对着本机 `localhost:8080`（dev 库临时模式）连续两次通过（各约 15 秒）。第一次全量端到端时新用例 LF-001 失败一次：它查看了未筛选的“全部”列表，被其他文件的数据挤到第 2 页——属用例写法错，已改为只看本文件的测试苗圃后通过。没有运行：测试环境上的端到端与冒烟（由平台执行）。

### 第 3 轮：AI 评审退回（端到端用例依赖执行顺序）

- 根因：`numbering`、`void`、`move` 三个文件在模块顶层生成测试苗圃，同一文件的所有用例都在其中造数；AC-15、AC-21/AC-110、AC-28 的流水与计数断言只在该用例先于同文件其他用例执行时成立。同一根因的三个文件一并修改；其他端到端文件的断言只核对本用例造的单号，或只读 `beforeAll` 造的数据（`list.spec.mjs` 的用例不改数据），不受影响。
- 修改：只改用例与 `e2e/support.mjs`（见“改了哪个用例与理由”第 3 轮），产品代码未改。
- 复现：修改前的三个文件在本机以默认、`--fully-parallel`（2、3、4 个 worker）、`--workers=1 --repeat-each=2` 运行都通过——Playwright 在这些设置下仍按书写顺序把同文件的用例排在同一 worker 中，没能在本机触发失败；依赖顺序由代码审读确认（评审指出的行号与原因核对属实）。
- 修改后（本机 localhost:8080，dev 库临时模式）：三个文件默认 11 条通过（约 4 秒）；`--fully-parallel --repeat-each=2` 22 条通过（约 8 秒）；`--workers=1 --repeat-each=2` 22 条通过（约 10 秒）；11 条用例按倒序逐条单独执行各自通过。
- 可能影响的验收标准：无（产品行为不变）；涉及的用例覆盖 AC-15、AC-16、AC-19、AC-21～AC-31、AC-108、AC-110、AC-111、LF-001。
- 本轮本机运行（全部通过）：`node scripts/check.mjs`、`node scripts/build-check.mjs`（各约 1 秒）、`node --test tests/` 103 通过（约 2 秒）、`node --test --test-concurrency=1 tests-integration/` 62 通过（约 10 秒）、`npx playwright test` 51 条通过（约 15 秒），再以 `--fully-parallel` 51 条通过（约 15 秒）。没有运行：测试环境上的端到端与冒烟（由平台执行）。
