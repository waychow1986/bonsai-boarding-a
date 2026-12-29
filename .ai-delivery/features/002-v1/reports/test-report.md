# 测试报告：参展暂停、正式寄养单号、作废与转苗圃（002-v1，第 3 轮复验）

## 第 3 轮复验（本轮）

- 被测环境：`AIDH_SERVICE_WEB_URL`（候选提交 `32f4c33c90a35a79a30e2ad706a160aec56269c8`，服务 `web` 健康）；苗圃时区 `Asia/Shanghai`；身份同前（核验前台、核验主管，机密已注入）。
- 范围与理由：`recheck.round = 3`、`basis = affected`，`findings` 只有一条：`e2e/numbering.spec.mjs`、`e2e/void.spec.mjs`、`e2e/move.spec.mjs` 的用例共用文件级测试苗圃、部分断言依赖书写顺序。实现报告“修复说明·第 3 轮”写明只改了这三个用例文件与 `e2e/support.mjs`，产品代码未改。按此判断没有产品行为受影响；但候选提交换了，为稳妥起见，重验评审点名的断言所考的条目及与之同一流程的条目：AC-15、AC-16、AC-25（numbering）、AC-21、AC-110（void）、AC-27、AC-28、AC-30（move）。其余条目本轮没有重验，结论由平台沿用上一轮（第 2 轮的 AC-06、AC-26、LF-001 与第 1 轮其余条目）。
- 方法：Playwright 驱动 Chromium（临时脚本在仓库外，用完已删），业务日期用测试时钟 `X-Test-Now`；造数只用 `POST /api/test/orders`、`PUT /api/test/serials/…`，作废、转苗圃在页面上操作，登记暂停、记通知、出园经公开接口；每个场景用新生成的 `T` 开头测试苗圃，测完经清理入口删除（运行记录 `cleanup` 均为 200）。依赖假设同第 1 轮：测试环境只能在测试苗圃造单，用测试苗圃代码代替算例中的 `LS`、`QS`（计划第 7.5 节）。

### 要判定的条目（本轮）

| 条目 | 考什么 | 风险 |
| --- | --- | --- |
| AC-15 | 新单按“苗圃 + 年份”从 0001 起自动给号 | 高 |
| AC-16 | 单号年份取下单日期 | 高 |
| AC-25 | 作废的号不回收 | 高 |
| AC-21 | 主管作废后列表“全部”“已作废”与各状态计数、按单号查找、详情三项 | 高 |
| AC-110 | 作废单在“全部”中排在已结束之后、按作废日期从近到远 | 中 |
| AC-27 | 转苗圃换号、原单号记下、单上信息延续、养护日连续 | 高 |
| AC-28 | 停用的原单号不再给号；按苗圃筛选 | 高 |
| AC-30 | 按原单号查找得到新单并写明改号 | 高 |

### AC-15 新单自动给号 — 达标（依赖假设：测试苗圃代码代替 LS、QS）

- 预期：苗圃 A 2027 年第一、二张 `JY27{A}0001`、`0002`；苗圃 B 2027 年第一张 `JY27{B}0001`；A 2028 年第一张 `JY28{A}0001`。
- 看到的：A=`TYY299JN` 得 `JY27TYY299JN0001`、`JY27TYY299JN0002`；B=`TXZ028M9` 得 `JY27TXZ028M90001`；A 下单 2028-01-05 得 `JY28TYY299JN0001`。列表按 A 筛选显示这些单号，详情标“系统给号”。
- 证据：`evidence/r3-ac15-ac16-list-A.png`、`evidence/r3-ac15-list-B.png`、`evidence/r3-numbering-void-run.json`。

### AC-16 年份取下单日期 — 达标（依赖假设同 AC-15）

- 预期：下单 2027-12-30、进园 2028-01-02 的 A 苗圃新单以 `JY27{A}` 开头。
- 看到的：得 `JY27TYY299JN0003`（接 A 的 2027 年流水），详情下单日期 2027-12-30、进园日 2028-01-02。
- 证据：`evidence/r3-ac16-detail.png`、`evidence/r3-ac15-ac16-list-A.png`、`evidence/r3-numbering-void-run.json`。

### AC-25 作废的号不回收 — 达标（依赖假设同 AC-15）

- 预期：苗圃 C 建 `0001`、`0002`，`0002` 作废后下一张为 `0003`。
- 看到的：C=`T3H7YM4B`，主管 2027-02-03 在作废页填原因作废 `JY27T3H7YM4B0002`（状态“已作废 · 2 月 3 日 作废”，核验主管），再建得 `JY27T3H7YM4B0003`；列表“全部 3、在养 2、已作废 1”。
- 证据：`evidence/r3-ac25-voided-0002.png`、`evidence/r3-ac25-list-C.png`、`evidence/r3-numbering-void-run.json`。

### AC-21 主管作废 — 达标

- 预期：苗圃 N 中在养 2（`0001`、`0002`）、已结束 1（`0003`，6/30 出园）、已作废 1（`0004`，6/10 作废）；7/2 作废前计数全部 4、在养 2、已结束 1、已作废 1。主管 7/2 在作废页填原因作废 `0001` 后：全部仍 4、在养 1、已作废 2，“全部”中 `0001` 显示并标“已作废”，“已作废”标签列 `0001`、`0004`；按完整单号查到 `0001`；详情显示作废日期 2027-07-02、核验主管、原因。
- 看到的：与预期完全一致（作废前 `counts` 全部 4/在养 2/已结束 1/已作废 1，作废后全部 4/在养 1/已结束 1/已作废 2）；列表中作废行淡化、状态“已作废”、进度“7 月 2 日 作废”；按 `JY27T7I3O12O0001` 查找得 1 条；详情页头“已作废 · 7 月 2 日 作废”，作废说明区作废日期 2027-07-02、操作的主管 核验主管、作废原因“核验：客户取消寄养，单子下错”，登记出园、办理续寄、转苗圃禁用。
- 证据：`evidence/r3-ac21-list-before.png`、`evidence/r3-ac21-void-page.png`、`evidence/r3-ac21-voided-detail.png`、`evidence/r3-ac21-ac110-list-all-after.png`、`evidence/r3-ac21-list-voided-tab.png`、`evidence/r3-ac21-search-by-id.png`、`evidence/r3-numbering-void-run.json`。

### AC-110 作废单的排序 — 达标

- 预期：“全部”依次在养 `0002`、已结束 `0003`、7/2 作废的 `0001`、6/10 作废的 `0004`。
- 看到的：列表与接口 `items` 顺序同上。
- 证据：`evidence/r3-ac21-ac110-list-all-after.png`、`evidence/r3-numbering-void-run.json`。

### AC-27 转苗圃换号 — 达标（依赖假设同 AC-15）

- 预期与自算：原苗圃 L 流水设为 4 后建下单 2027-03-01 的单得 `JY27{L}0005`（两盆：40 厘米 6.35 元、25 厘米 3.15 元；约定取回日 2028-03-01；3/10–3/12 暂停；4/1 通知）；转入苗圃 Q 2027 年流水设为 12；前台 2028-01-05 转入 Q 后单号 `JY27{Q}0013`，详情显示苗圃 Q 与原单号；其余照旧；按 2028-01-05 出园：(2027-03-01, 2028-01-05] 310 天扣 3 天 = 307 个养护日，9.525 × 307 + 3.15 × 307 = 3891.225 → 3891.2 元。
- 看到的：L=`T138F4XV`、Q=`THWCRYM5`。转苗圃页下拉只有“请选择”与 `THWCRYM5`，确认前页面上没有具体新单号（只写“形如 JY27THWCRYM5○○○○”）；确认后到 `JY27THWCRYM50013` 详情，提示“已转到苗圃 THWCRYM5，单号改为 JY27THWCRYM50013（系统给出），原单号 JY27T138F4XV0005 已停用。”，页头“原单号 JY27T138F4XV0005，1 月 5 日转苗圃后改为 JY27THWCRYM50013”，寄养信息苗圃 THWCRYM5，“转苗圃：原单号 JY27T138F4XV0005（已停用）；1 月 5 日由 核验前台 从苗圃 T138F4XV 转入 THWCRYM5”。转前后接口：下单日期、进园日、约定取回日、两盆、4/1 通知、3/10–3/12 暂停相同。出园预览进园日 2027-03-01、养护日 307、暂停 3 天、合计 3891.2。
- 证据：`evidence/r3-ac27-move-page-before-confirm.png`、`evidence/r3-ac27-after-move-detail.png`、`evidence/r3-move-run.json`。

### AC-28 停用的原单号不再使用 — 达标（依赖假设同 AC-15）

- 预期：转出后 L 的 2027 年下一张为 `0006`（不回填 0005）；按 Q 筛选能看到这张单，按 L 筛选看不到。
- 看到的：L 新建得 `JY27T138F4XV0006`；按 Q 筛选为 `JY27THWCRYM50013`、`JY27THWCRYM50001`；按 L 筛选只有 `JY27T138F4XV0006`。按停用单号记通知被拒 409 `number_retired`。
- 证据：`evidence/r3-ac28-list-Q.png`、`evidence/r3-ac28-list-L.png`、`evidence/r3-move-run.json`。

### AC-30 按原单号能查到 — 达标

- 预期：列表按 `JY27T138F4XV0005` 查找，结果为 `JY27THWCRYM50013`，并写明已由原单号改为新单号。
- 看到的：共 1 条 `JY27THWCRYM50013`，单号下“按原单号找到：JY27T138F4XV0005 已于 1 月 5 日转苗圃改为 JY27THWCRYM50013”；接口 `foundBy` 同。
- 证据：`evidence/r3-ac30-search-by-former-id.png`、`evidence/r3-move-run.json`。

### 第 3 轮的未申报的自定事项

- 没有发现。

### 第 3 轮的观察（不作为判定依据）

- 转苗圃后的详情按钮区下方写“系统中没有其他苗圃可以转入。”：测试环境此时只有这两个测试苗圃，单子已在 Q 中，属自定事项“没有其他苗圃可选时……”所列行为。

### 第 3 轮冒烟

- 挑选与前两轮相同：作废主流程 `npm ci && npx playwright test e2e/void.spec.mjs`、转苗圃主流程 `npm ci && npx playwright test e2e/move.spec.mjs`。本轮修复后这两个文件的每个用例都生成自己的测试苗圃（实现报告第 3 轮），更适合单独执行。输入 `implementation.smokeUpdates` 为空，没有需要确认的更新或去掉的用例。

### 第 3 轮汇总

- 本轮重验 8 项：AC-15、AC-16、AC-25、AC-21、AC-110、AC-27、AC-28、AC-30，全部达标；没有不达标或无法验证的条目。
- 其余条目沿用上一轮结论。
- 测试数据：苗圃 `TYY299JN`、`TXZ028M9`、`T3H7YM4B`、`T7I3O12O`、`T138F4XV`、`THWCRYM5` 均已经清理入口删除。

## 第 2 轮复验

- 被测环境：`AIDH_SERVICE_WEB_URL`（候选提交 `e38d7743153383f205733d68f68b18682dd67773`，服务 `web` 健康）；苗圃时区沿用 `Asia/Shanghai`。身份同第 1 轮（核验前台、核验主管，机密已注入）。
- 范围：`recheck.round = 2`、`basis = failed`，`items` 为 AC-06、AC-26、LF-001，本轮只重验这三项；其余条目本轮没有重验，结论由平台沿用第 1 轮（见下文“第 1 轮记录”）。
- 方法：Playwright 驱动 Chromium（临时脚本在仓库外，用完即弃），业务日期用测试时钟 `X-Test-Now`；造数只用 `POST /api/test/orders`，其余（登记暂停、记通知、转待处置、出园、续寄、作废、转苗圃）经公开接口；每个场景用自建 `T` 开头测试苗圃，测完经清理入口删除（各运行记录中 `cleanup` 为 200）。

### 要判定的条目（本轮）

| 条目 | 考什么 | 风险 | 依据 |
| --- | --- | --- | --- |
| AC-06 | 代管开始日按暂停顺延；进度条代管项“预计 {日期}（因参展暂停顺延 n 天）” | 高（状态迁移） | 意图 AC-06；团队口径“状态”算例；已批准原型 `qt-order-JY27LS0018.html`、`qt-order-JY27LS0021.html`、`qt-order-JY27QS0013.html`；自定事项“在养、待取的单子在状态进度条代管项显示‘预计 {代管开始日}’…” |
| AC-26 | 作废单不能办理、不能恢复；页面不可用并说明已作废，直接提交被拒 | 高（状态迁移） | 意图 AC-26；计划第 6 节转待处置页“作废单显示‘单子已作废，不能转待处置。’；其余不变” |
| LF-001 | 列表标签顺序与数量；本轮复验 390 下整页横向滚动 | 中 | 规格 LF-001；原型 `qt-orders.html`（390） |

### AC-06 代管开始日顺延 — 达标（第 2 轮）

- 预期（先算）：约定取回日 6/1。无暂停：6/2–6/8 为第 1～7 个，6/9 起代管；进度条在待取时代管项“预计 2027-06-09”，不写顺延。暂停 6/3–6/5（6/2 登记）：6/2、6/6–6/11 为第 1～7 个，6/11 仍待取，6/12 起代管第 1 个养护日，顺延 3 天；待取时代管项“预计 2027-06-12（因参展暂停顺延 3 天）”。在养单（约定取回日 7/20）无暂停：预计 7/28；登记 7/22–7/25 暂停后：预计 8/1，顺延 4 天。
- 看到的：苗圃 `TVKU1AN6`。
  - 无暂停 `JY27TVKU1AN60001`：6/5、6/8 待取，进度条代管“预计 2027-06-09”；6/9 页头“代管 · 代管第 1 个养护日”，代管项 2027-06-09。
  - 有暂停 `JY27TVKU1AN60002`：6/11 页头“待取 · 过约定取回日第 10 天，明天转代管”，进度条代管项“预计 2027-06-12（因参展暂停顺延 3 天）”（1440 与 390 都显示）；6/12 “代管 · 代管第 1 个养护日”，代管项 2027-06-12“（因参展暂停顺延 3 天）”。接口 6/11 `timeline` 代管项 `{state: future, since: null, expectedOn: 2027-06-12, postponedDays: 3}`，6/12 `status.custodyDay = 1`。
  - 在养 `JY27TVKU1AN60003`（7/5）：代管项“预计 2027-07-28”；在养 `JY27TVKU1AN60004`（7/5 登记 7/22–7/25）：“预计 2027-08-01（因参展暂停顺延 4 天）”。与原型 `qt-order-JY27LS0018.html`（“预计 2027-07-13（因参展暂停顺延 4 天）”）、`qt-order-JY27LS0021.html`（“预计 2027-07-28”）的写法一致。
- 证据：`evidence/r2-ac06-A-0605.png`、`evidence/r2-ac06-A-0609.png`、`evidence/r2-ac06-B-0611.png`、`evidence/r2-ac06-B-0611-390.png`、`evidence/r2-ac06-B-0612.png`、`evidence/r2-ac06-C-0705.png`、`evidence/r2-ac06-D-0705.png`、`evidence/r2-ac06-run.json`、`evidence/proto-1440-qt-order-JY27LS0018.png`。

### AC-26 作废后不能办理、不能恢复 — 达标（第 2 轮）

- 预期：已作废的单子在页面上不能记通知、登记或修改暂停、出园、续寄、转待处置、转苗圃，各处说明单子已作废，没有恢复作废的操作；直接提交被拒并说明已作废，单子不变。转待处置页对作废单显示“单子已作废，不能转待处置。”，页面上不出现报错或调试文字（计划第 6 节；规则所列“出现报错或调试信息”）。
- 操作：苗圃 `T7IWTKS3`，主管 7/2 作废 `JY27T7IWTKS30001`（带一条 7/20–7/22 暂停）与 `…0002`；今天 7/12。逐页打开（每页打开一次、刷新一次）后读页面文字、可见的 `role="alert"` 与控制台错误，并截图。
- 看到的：
  - 转待处置页 `/orders/{id}/transfer`：两张作废单在主管 1440、前台 1440、主管 390 下都只有“{单号} 不能转为待处置 / 当前状态 已作废。单子已作废，不能转待处置。/ 返回单子详情”，没有错误框，页面文字中没有“[object Object]”，控制台没有错误。第 1 轮同样出现该现象的在养单、已结束单的转待处置页现为“当前状态 在养/已结束。只有代管的单子可以转待处置。”，也没有调试文字；代管单的转待处置页条件列表与“确认转为待处置”照常。
  - 详情：状态“已作废 · 7 月 2 日 作废”，“登记出园”“办理续寄”“转苗圃”均禁用，没有作废或恢复按钮，暂停行“修改回园日”“撤销”禁用并写“单子已作废，不能修改或撤销”，“登记参展暂停”禁用并说明，取回通知写“单子已作废，不能再记录取回通知。”，没有可用按钮、没有输入框。
  - 其他子页面（登记出园、续寄、转苗圃、登记暂停、修改回园日、撤销暂停、作废）都只显示已作废的原因，没有输入框与确认按钮。
  - 直接提交（两张单）：转待处置、记通知、登记暂停、修改回园日、撤销暂停、出园、续寄、转苗圃、再次作废全部 409 `order_voided`“这张单子已作废，不能再办理任何业务。”；之后接口查得仍为已作废、无出园日、苗圃不变、暂停仍为原 7/20–7/22、通知 0 条、作废信息不变。
- 证据：`evidence/r2-ac26-transfer-voided1.png`、`evidence/r2-ac26-transfer-voided2.png`、`evidence/r2-ac26-transfer-voided1-front.png`、`evidence/r2-ac26-transfer-voided1-390.png`、`evidence/r2-ac26-transfer-boarding.png`、`evidence/r2-ac26-transfer-boarding-front.png`、`evidence/r2-ac26-transfer-closed.png`、`evidence/r2-ac26-transfer-custody.png`、`evidence/r2-ac26-detail-voided1-detail.png`、`evidence/r2-ac26-checkout-voided1-checkout.png`、`evidence/r2-ac26-renew-voided1-renew.png`、`evidence/r2-ac26-move-voided1-move.png`、`evidence/r2-ac26-pauses-new-voided1-pauses-new.png`、`evidence/r2-ac26-pauses-1-edit-voided1-pause-edit.png`、`evidence/r2-ac26-pauses-1-revoke-voided1-pause-revoke.png`、`evidence/r2-ac26-void-voided1-void.png`、`evidence/r2-ac26-run.json`。

### LF-001 列表状态标签 — 达标（第 2 轮）

- 预期：标签依次“全部、在养、待取、代管、待处置、已结束、已作废”，各带数量；按 390 宽度看列表页不出现整页横向滚动（原型 `qt-orders.html` 390 下表格与标签在卡片内横向滚动，页面本身不滚）。
- 造数（苗圃 `TCT0VJKS`，今天 7/12）：在养 4（含参展中、续自原单的新单、旧单号）、待取 1、代管 1、待处置 1（主管 6/10 转入）、已结束 2（出园 1、续寄原单 1）、已作废 1；另有 1 张已转到苗圃 `T23V2KMY`。自算该苗圃计数：全部 10、在养 4、待取 1、代管 1、待处置 1、已结束 2、已作废 1。
- 看到的：1440 下标签依次“全部 10、在养 4、待取 1、代管 1、待处置 1、已结束 2、已作废 1”，与接口 `counts` 及自算一致。390 下（前台、主管各一次）打开全部、按苗圃、在养、已作废、按原单号查找、按旧单号查找共 6 种列表：`document.documentElement.scrollWidth` 均为 390（等于视口宽），`window.scrollTo(10000, 0)` 后 `scrollX` 仍为 0，没有伸出视口的元素；标签栏与表格在卡片内横向滚动，与原型 390 的做法相同；标签、单号、“参展中 · 7 月 16 日回园”“续自 …”“旧单号”“按原单号找到：…”都能看到。
- 证据：`evidence/r2-lf001-front-1440-nursery.png`、`evidence/r2-lf001-front-1440-all.png`、`evidence/r2-lf001-front-390-nursery.png`、`evidence/r2-lf001-front-390-nursery-scrolled-right.png`、`evidence/r2-lf001-front-390-all.png`、`evidence/r2-lf001-sup-390-nursery-voided.png`、`evidence/r2-lf001-sup-390-search-former.png`、`evidence/r2-lf001-sup-390-search-former-scrolled-right.png`、`evidence/r2-lf001-run.json`、`evidence/proto-390-qt-orders.png`。

### 第 2 轮的未申报的自定事项

- 没有发现。本轮看到的进度条“预计 {代管开始日}（因参展暂停顺延 n 天）”与接口只读字段 `expectedOn` 已列在输入 `implementation` 的自定事项中，且与已批准原型一致。

### 第 2 轮的观察（不作为判定依据）

- 列表页查找框在 390 下与苗圃下拉、查找按钮同一行，框较窄，占位文字只显示“按完整寄”（1440 下也只显示到“按完整寄养单号查找（原单号”）；原型 390 下查找框单独一行、占位文字完整。框可正常输入与查找（本轮按原单号、旧单号查找都得到结果），与第 1 轮相同，属样式与间距差异，只记观察。
- 第 1 轮“观察”中关于转待处置页“[object Object]”的一条已不再出现。

### 第 2 轮冒烟

- 挑选与第 1 轮相同：作废主流程 `npm ci && npx playwright test e2e/void.spec.mjs`、转苗圃主流程 `npm ci && npx playwright test e2e/move.spec.mjs`。输入 `implementation.smokeUpdates` 为空，没有需要确认的更新或去掉的用例。

### 第 2 轮汇总

- 本轮重验 3 项：AC-06 达标、AC-26 达标、LF-001 达标；本轮没有不达标或无法验证的条目。
- 其余 59 项沿用第 1 轮结论（第 1 轮记录中的达标项，以及测试缺口 AC-18、AC-111、AC-112）。
- 测试数据：苗圃 `TVKU1AN6`、`T7IWTKS3`、`TCT0VJKS`、`T23V2KMY` 均已经清理入口删除。

## 进度

- 已验（第 3 轮）：AC-15、AC-16、AC-25、AC-21、AC-110、AC-27、AC-28、AC-30。
- 剩余：无。
- 下一步：提交结果信封（已提交）。
- 第 2 轮已验：AC-06、AC-26、LF-001。

## 第 1 轮记录（本轮未重验的条目由平台沿用这里的结论；AC-06、AC-26、LF-001 以第 2 轮为准）

- 被测环境：`AIDH_SERVICE_WEB_URL`（候选提交 `fc117ea200cc`，服务 `web` 健康）；苗圃时区 `Asia/Shanghai`。
- 身份：前台 `test-verify-qiantai`（核验前台）、主管 `test-verify-zhuguan`（核验主管），机密均已注入。
- 方法：Playwright 驱动 Chromium（临时脚本在仓库外），日期用测试时钟 `X-Test-Now`（可测性约定，计划第 7 节）；造数只用 `POST /api/test/orders`、`PUT /api/test/serials/…`，其余经页面与公开接口操作；每个场景用自建 `T` 开头测试苗圃，测完经清理入口删除。
- 依据：意图 AC-01～AC-31、规格第 7 节（细化与 AC-101～AC-115）、规格第 9 节观感检查点 LF-001～LF-016、已批准原型 `prototype/`、人的决定（原型批准 `GR-d75ed2e9f000499396bcc8b82376d84f:1`、R11 `GR-d75ed2e9f000499396bcc8b82376d84f:answer:1`、状态不能退回 `DC-HT-DLV-20261229-E4F04189F92F-0001`）、团队口径 plant-boarding-rules。
- 范围：`recheck.round = 1`、`verificationScope = full`，全部条目。

## 要判定的条目

| 类别 | 条目 | 风险 |
| --- | --- | --- |
| 参展暂停登记 | AC-01～AC-04、AC-12、AC-13、AC-101～AC-107 | 高（核心流程、状态迁移） |
| 暂停的状态与计费 | AC-05～AC-11、AC-14 | 高（金额与计算结果） |
| 正式单号 | AC-15～AC-20、AC-25、AC-111、AC-112、AC-113 | 高（核心流程） |
| 作废 | AC-21～AC-24、AC-26、AC-110 | 高（权限、状态迁移） |
| 转苗圃 | AC-27～AC-31、AC-108、AC-109 | 高 |
| 列表条件 | AC-114 | 中 |
| 日志 | AC-115 | 高（数据安全） |
| 观感检查点 | LF-001～LF-016 | 中 |

## 逐条结论

### AC-01 登记参展暂停后详情显示起止日期与登记人 — 达标

- 预期：在养、待取、代管的单子登记后，详情“参展暂停”中显示开始日、回园日、登记人姓名（意图 AC-01；规格 FR-001、FR-002、P-6）。
- 操作与看到的：前台在在养单 `JY27TAB3S9830001`（今天 2027-06-25）登记 7 月 1 日至 7 月 14 日，回到详情，卡片中一行“2027-07-01 / 2027-07-14 / 14 天 / 核验前台 / 未开始”，标题旁“2027 年已登记 1 / 2 次”；接口 `pauses[0]` 同样记 `registeredByName: 核验前台`。前台在待取单 `JY27TELKHVOK0003`（6 月 2 日）、代管单 `JY27TELKHVOK0004`（6 月 20 日）登记都被受理；主管在 `JY27TBPZ4B4X0001` 上登记后登记人显示“核验主管”。
- 证据：`evidence/ac01-ac02-14days-accepted-detail.png`、`evidence/ac01-api-detail-pauses.json`、`evidence/ac01-ac06-register-on-awaiting-pickup.png`、`evidence/ac01-register-on-custody.png`、`evidence/ac03-detail.png`、`evidence/ac05-ac07-status-run.json`。

### AC-02 单次不超过 14 天 — 达标

- 预期：7/1–7/14（14 天）受理；7/1–7/15（15 天）不受理、不保存、显示原因。
- 看到的：15 天提交后页面停留在登记页，错误框“不受理，没有保存：单次暂停不能超过 14 天（首尾都算），现在是 15 天。”，回园日框标红；接口查得 `pauses: []`。随后 7/1–7/14 受理并回到详情。
- 证据：`evidence/ac02-15days-filled.png`、`evidence/ac02-15days-rejected.png`、`evidence/ac02-api-after-reject.json`、`evidence/ac01-ac02-14days-accepted-detail.png`。

### AC-03 同一年最多 2 次、跨年按开始日 — 达标

- 预期：2027 年已有 2 次后第 3 次不受理；2027-12-30～2028-01-02 计入 2027；2028 年开始的仍受理。
- 操作：主管在 `JY27TBPZ4B4X0001`（今天 2027-01-15）依次登记 2027-03-01～03-03（受理）、2027-12-30～2028-01-02（受理）、2027-08-01～08-02（不受理：“这张单开始日在 2027 年的参展暂停已登记 2 次，同一年最多 2 次，不能再登记。”）、2028-02-01～02-03（受理）。接口 `pauseCounts = {2027: 2, 2028: 1}`；直接提交 2027-09-01 的第 3 次返回 422 `year_limit`。
- 证据：`evidence/ac03-p2-cross-year-accepted.png`、`evidence/ac03-p3-third-2027-rejected.png`、`evidence/ac03-p4-2028-accepted.png`、`evidence/ac03-detail.png`、`evidence/ac03-ac105-ac106-run.json`。

### AC-05 暂停不改变状态 — 达标

- 预期：约定取回日 6/1、暂停 5/30–6/4 的单子，6/1 查看为“待取”，约定取回日仍 6/1。
- 看到的：`JY27TELKHVOK0001` 于 5/25 登记暂停，6/1 详情状态“待取”，寄养信息约定取回日 2027-06-01，进度条待取 2027-06-01；接口 `status.code = awaiting_pickup`、`pickupDate = 2027-06-01`。
- 证据：`evidence/ac05-detail-0601.png`、`evidence/ac05-ac07-status-run.json`。

### AC-06 代管开始日顺延 — 不达标（产品缺陷：偏离已批准原型）

- 预期（团队口径算例）：无暂停 6/9 代管；暂停 6/3–6/5 后 6/11 待取、6/12 代管第 1 个养护日。界面按已批准原型：待取（及在养）单子的状态进度条“代管”一项写“预计 {代管开始日}”，有暂停顺延时另写“（因参展暂停顺延 n 天）”（原型 `qt-order-JY27LS0018.html`：待取、暂停中的单子进度条代管项“预计 2027-07-13（因参展暂停顺延 4 天）”；`qt-order-JY27LS0021-revoked.html`、`qt-order-JY27QS0013.html` 的在养单子同样有“预计 …”；原型第 1 轮说明“状态进度条上的代管开始日按暂停顺延并写明顺延了几天”）。
- 状态判断（符合）：无暂停单 `…0002` 6/8 待取、6/9“代管第 1 个养护日”；有暂停单 `…0003` 6/11 “待取 · 过约定取回日第 10 天，明天转代管”，6/12 “代管 · 代管第 1 个养护日”，进度条代管 2027-06-12“（因参展暂停顺延 3 天）”；6/13 为第 2 个。
- 不符合的现象：6/11（待取、已有 6/3–6/5 暂停）详情的进度条“代管”一项只有灰色“代管”二字，没有预计代管开始日 6/12，也没有“因参展暂停顺延 3 天”；接口 `timeline` 代管项为 `{state: future, since: null}`，不带 `postponedDays`。在养单子（如 `JY27TU2H9AR30001`、`JY27TKPQBM9I0013`）进度条同样没有“预计 …”。原型画了这项信息，规格与输入 `implementation` 的自定事项都没有写不画它的理由（自定事项只说明了页头进度文字，没有涉及进度条）。
- 证据：`evidence/ac06-A-nopause-0609.png`、`evidence/ac06-B-0611.png`、`evidence/ac06-B-0612.png`、`evidence/ac06-list-0612.png`、`evidence/ac05-ac07-status-run.json`、`evidence/proto-1440-qt-order-JY27LS0018.png`、`evidence/proto-1440-qt-order-JY27LS0021-revoked.png`、`evidence/proto-1440-qt-order-JY27QS0013.png`、`evidence/ui-1440-sup-detail-paused.png`、`evidence/ac27-lf009-after-move-detail.png`。

### AC-07 转待处置条件顺延 — 达标

- 预期：约定取回日 6/1、暂停 6/3–6/5、通知已满足（6/1、6/10 两次，相差 9 天）的代管单，7/11 转待处置时“代管满 30 个养护日”未满足、最早 7/12、单子保持代管；7/12 可转；无暂停的同样单子最早 7/9。
- 看到的：主管 7/11 在转待处置页确认，回到详情显示“没有转为待处置，单子保持“代管”……今天是第 30 个代管养护日，最早 7 月 12 日 可转”；直接提交 409 `transfer_conditions_unmet`，`earliestOn: 2027-07-12`。7/12 确认后状态“待处置”，转入日期 7/12、核验主管。无暂停单 `…0002` 的 `earliestOn` 为 2027-07-09。
- 证据：`evidence/ac07-B-transfer-page-0711.png`、`evidence/ac07-B-transfer-attempt-0711.png`、`evidence/ac07-B-transfer-page-0712.png`、`evidence/ac07-B-transferred-0712.png`、`evidence/ac07-A-nopause-transfer-page-0708.png`、`evidence/ac05-ac07-status-run.json`。

### AC-105 日期不合要求全部列出 — 达标

- 预期：进园 5/2、已有 6/3–6/5 暂停，登记 6/4–6/2 同时列出“回园日期不能早于开始日期”和与 6/3–6/5 重叠两条，不保存；开始日 5/1 不受理并说明。
- 看到的：错误框两条“回园日期不能早于开始日期。”“与已登记的 6 月 3 日至 6 月 5 日暂停重叠，两次暂停的日期不能重叠。”，两个日期框标红，已填日期保留（6/4、6/2）；5/1 的为“开始日期 5 月 1 日早于进园日 5 月 2 日，不能登记。”；接口只有原有一次暂停。
- 证据：`evidence/ac105-two-reasons.png`、`evidence/ac105-before-checkin.png`、`evidence/ac03-ac105-ac106-run.json`。

### AC-106 过去的日期可以登记 — 达标

- 预期：今天 7/5，在养单（进园 6/1）登记 6/15–6/18 受理；结算扣这 4 天：(6/1, 7/5] 共 34 天，养护日 30 个，3.15 × 30 = 94.5 元。
- 看到的：登记受理；出园预览“共 34 天；其中参展暂停 4 天不计，养护日 30 个”，分段 6/15–6/18 为“参展暂停 · 不计费”，预计合计 94.5 元。
- 证据：`evidence/ac106-past-pause-accepted.png`、`evidence/ac106-checkout-preview.png`、`evidence/ac03-ac105-ac106-run.json`。

### 人的决定 DC-HT-DLV-20261229-E4F04189F92F-0001（状态不能退回）的核对（作为 AC-06 相关场景，不单列结论）

- 约定取回日 6/1、无暂停的代管单 `JY27TELKHVOK0005`，6/10 补登 6/3–6/5：不受理，“按这次暂停，代管开始日将顺延到 6 月 12 日，晚于今天，单子会从“代管”退回“待取”。状态不能退回，不受理。”，暂停没有保存；6/12 登记受理，状态仍为代管第 1 个养护日。与人的决定及计划第 4.2 节一致。
- 证据：`evidence/decision-status-regress-rejected-0610.png`、`evidence/ac05-ac07-status-run.json`。

### AC-08 暂停的天不计养护日 — 达标

- 预期（自算）：进园 3/3、出园 3/10、暂停 3/5–3/7；(3/3, 3/10] 共 7 天，扣 3 天剩 4 个养护日（3/4、3/8、3/9、3/10）；甲 6.35 × 1.5 × 4 = 38.10，乙 3.15 × 4 = 12.60，合计 50.70 → 50.7 元。
- 操作：前台 3/4 在 `JY27TFNEM33L0001` 上登记暂停，3/10 在登记出园页按 3/10 预览并确认。
- 看到的：结算页逐盆 38.10、12.60，逐盆相加 50.70，合计 50.7 元，说明“共 7 天；其中参展暂停 3 天不计，养护日 4 个”；接口 `careDays 4`、`pauseDays 3`、`total "50.7"`。
- 证据：`evidence/ac08-ac11-preview.png`、`evidence/ac08-ac11-settlement.png`、`evidence/ac08-detail-closed.png`、`evidence/ac08-ac11-billing-run.json`。

### AC-09 住得短的单子按扣除后的天数保底 — 达标

- 预期：进园 3/3、出园 3/8、暂停 3/4–3/6，养护日 2 个（3/7、3/8），补 1 个按 3 个：甲 9.525 × 3 = 28.575，乙 3.15 × 3 = 9.45，合计 38.025 → 38.0 元。
- 看到的：`JY27TFNEM33L0004` 结算 `careDays 2`、`minimumFillDays 1`、甲 28.575、乙 9.45、逐盆相加 38.025、合计 38.0 元；页面保底补足 1 天。
- 证据：`evidence/ac09-preview.png`、`evidence/ac09-preview-daily.png`、`evidence/ac09-settlement.png`、`evidence/ac08-ac11-billing-run.json`。

### AC-10 拖着不来取的单子碰上暂停 — 达标

- 预期：进园 5/1、约定取回 6/1、暂停 6/3–6/5（6/2 登记，单子仍待取）、6/13 出园；(5/1, 6/13] 共 43 天，扣 3 天为 40 个养护日；代管开始日 6/12，加价日 6/12、6/13 共 2 个，普通 38 个：3.15 × 38 + 6.30 × 2 = 119.70 + 12.60 = 132.3 元。
- 看到的：`JY27TFNEM33L0005` 结算 “38 天 × 3.15”“2 天 × 6.30”、参展暂停 3 天、合计 132.3 元；分段 5/2–6/2 普通、6/3–6/5 参展暂停 · 不计费、6/6–6/11 普通、6/12–6/13 代管加价 ×2；每日明细中 6/3–6/5 金额 0.00。
- 证据：`evidence/ac10-preview.png`、`evidence/ac10-preview-daily.png`、`evidence/ac10-settlement.png`、`evidence/ac08-ac11-billing-run.json`。

### AC-11 结算明细看得出暂停 — 达标

- 预期：AC-08 那张单的出园预览、出园结算中 3/5–3/7 为“参展暂停”：分段表一段，每日明细逐日标出、金额 0；续寄的原单结算预览与续寄结算同样显示（规格 FR-019、LF-012）。
- 看到的：出园预览与结算页：逐盆明细“参展暂停（不计费）3 天”列；分段表“养护日、加价日与参展暂停”中 3/5 至 3/7 一行“3 天 · 参展暂停 · 不计费”，底色区别；每日明细 3/5、3/6、3/7 三行“参展暂停 · 不计费”，两盆 0.00。另一张同样条件的单 `JY27TFNEM33L0002` 在 3/10 办理续寄：续寄页原单结算预览与确认后的续寄结算页（“本单在 2027-03-10 办理续寄…续成新单 JY27TFNEM33L0003”）显示内容相同，合计 50.7。
- 证据：`evidence/ac08-ac11-preview-daily.png`、`evidence/ac08-ac11-settlement.png`、`evidence/ac11-ac17-renew-preview.png`、`evidence/ac11-renewal-settlement.png`、`evidence/ac08-ac11-billing-run.json`。

### AC-12 修改回园日 — 达标

- 预期：7/1–7/10 的暂停，今天 7/5 改回园日为 7/14 受理、详情显示新回园日；改 7/15（15 天）不受理并说明；今天 7/10（回园日当天）不能再修改或撤销。
- 看到的：`JY27TGA6BOTB0001` 7/5 从详情“修改回园日”进入修改页（开始日只读、无原因框），改 7/15：“不受理，回园日没有修改：单次暂停不能超过 14 天（首尾都算），现在是 15 天。”，接口回园日仍 7/10；改 7/14 受理，详情显示 2027-07-14，接口记修改人“核验前台”。另一张 7/1–7/10 的单 `JY27TGA6BOTB0002` 在 7/10 查看：“修改回园日”“撤销”为禁用按钮并写“回园日当天及以后不能再修改或撤销”；直接 PATCH 与 revoke 都返回 409 `pause_locked`。改到 7/14 的那张在 7/14 同样锁定。
- 证据：`evidence/ac12-detail-0705-before.png`、`evidence/ac12-ac104-edit-form.png`、`evidence/ac12-edit-0715-rejected.png`、`evidence/ac12-edit-0714-accepted-detail.png`、`evidence/ac12-0710-locked-detail.png`、`evidence/ac12-detail-on-return-day.png`、`evidence/ac12-edit-page-on-return-day.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-13 撤销暂停 — 达标

- 预期：2027 年已登记 2 次（3/1–3/3、7/1–7/10），7/5 撤销第 2 次后：详情不再列为有效暂停、结算不扣 7/1–7/10、还能再登记 1 次 2027 年的暂停。
- 自算：进园 2/1、按 7/5 出园预览 (2/1, 7/5] 共 154 天，只扣 3/1–3/3 的 3 天，养护日 151 个，3.15 × 151 = 475.65 → 475.7 元。
- 看到的：`JY27TGA6BOTB0004` 撤销确认后回到详情，提示“已撤销 7 月 1 日至 7 月 10 日的参展暂停。2027 年已登记 1 / 2 次，还能再登记 1 次。”，该行灰色划线、状态“已撤销 · 核验前台 7 月 5 日撤销”；`pauseCounts {2027: 1}`；出园预览 `careDays 151`、`pauseDays 3`、`total 475.7`，分段中只有 3/1–3/3 为暂停；随后登记 8/1–8/3 受理，`pauseCounts {2027: 2}`。
- 证据：`evidence/ac13-ac101-detail-0705-before-revoke.png`、`evidence/ac13-ac102-after-revoke-detail.png`、`evidence/ac13-register-again-accepted.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-101 参展中标记 — 达标

- 预期：今天 7/5，7/1–7/10 暂停的单子列表单号下“参展中 · 7 月 10 日回园”，详情顶部同样提示；7/10 仍显示，7/11 不显示；撤销后不显示。
- 看到的：`JY27TGA6BOTB0002` 在 7/5、7/10 的列表标签“参展中 · 7 月 10 日回园”，详情顶部提示“参展中 · 7 月 10 日回园。盆栽 7 月 1 日外出参展……”；7/11 列表与详情都没有。`…0004` 撤销前详情有提示，撤销后（同日 7/5）详情与列表都没有（`activePause: null`）。
- 证据：`evidence/ac101-list-2027-07-05.png`、`evidence/ac101-list-2027-07-10.png`、`evidence/ac101-list-2027-07-11.png`、`evidence/ac101-detail-JY27TGA6BOTB0002-2027-07-05.png`、`evidence/ac101-detail-JY27TGA6BOTB0002-2027-07-10.png`、`evidence/ac101-detail-JY27TGA6BOTB0002-2027-07-11.png`、`evidence/ac13-ac101-detail-0705-before-revoke.png`、`evidence/ac13-ac102-after-revoke-detail.png`、`evidence/ac101-list-0705.png`。

### AC-102 撤销后的记录 — 达标

- 预期：撤销的暂停仍在记录中，标“已撤销”，显示撤销人姓名与撤销日期，次数不含它。
- 看到的：见 AC-13：行灰色划线，“已撤销 核验前台 7 月 5 日撤销”，标题旁“2027 年已登记 1 / 2 次”；接口 `state: revoked`、`revokedByName: 核验前台`、`revokedOn: 2027-07-05`。
- 证据：`evidence/ac13-ac102-after-revoke-detail.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-103 回园日可提前 — 达标

- 预期：7/1–7/10，今天 7/5 改为 7/3 受理、详情回园日 7/3、之后不能再修改或撤销、结算只扣 7/1–7/3；改 6/30 不受理、回园日不变。自算：进园 6/20，按 7/5 预览 (6/20, 7/5] 15 天扣 3 天 = 12 个养护日，37.8 元。
- 看到的：`JY27TGA6BOTB0003` 改 6/30：“回园日期不能早于开始日期。”，回园日仍 7/10；改 7/3 受理，详情回园日 2027-07-03、状态已回园、操作禁用（`editDeniedReason: returned`）；出园预览 `careDays 12`、分段 7/1–7/3 为暂停、合计 37.8。
- 证据：`evidence/ac103-edit-0630-rejected.png`、`evidence/ac103-edit-0703-accepted-detail.png`、`evidence/ac103-checkout-preview-0705.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-104 撤销要确认、不填原因 — 达标

- 预期：点撤销进入确认页，无原因输入框；取消后暂停不变；确认后才撤销；修改回园日表单也无原因框。
- 看到的：确认页只有说明与“确认撤销”“取消”，页面上没有任何输入控件（脚本列出的输入框为空）；点“取消”回到详情，两次暂停状态仍为“已回园 / 参展中”；之后确认才撤销（见 AC-13）。修改页只有“新的回园日期”一个日期框。
- 证据：`evidence/ac104-revoke-confirm-page.png`、`evidence/ac104-after-cancel-detail.png`、`evidence/ac12-ac104-edit-form.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-107 已结束的单子不能修改或撤销暂停 — 达标

- 预期：7/1 出园的单子上有 7/10–7/12 的暂停，今天 7/5 修改、撤销不可用，直接提交被拒。
- 看到的：`JY27TGA6BOTB0005` 详情中该行“修改回园日”“撤销”禁用，写“单子已结束，不能修改或撤销”；PATCH 与 revoke 均 409 `order_closed`，暂停未变。
- 观察：接口拒绝消息沿用“这张单子已经结束，不能再登记出园、续寄或记录通知。”，没有提到暂停；页面上的原因文字是对的，不影响判定。
- 证据：`evidence/ac107-closed-detail.png`、`evidence/ac12-ac13-ac101-ac107-run.json`。

### AC-04 待处置、已结束、已作废的单子不能登记暂停 — 达标

- 预期：三种状态登记暂停都不受理、不保存，说明单子当前状态不能申请（FR-003 第 1 项）。
- 看到的：待处置 `JY27THWJ089J0003`（7/9 主管转入）、已结束 `…0004`（7/1 出园）、已作废 `…0005`（7/1 作废）：详情“登记参展暂停”禁用并写原因；登记页不显示表单，只写“单子当前为“待处置”/“已结束”，不能申请参展暂停（只有在养、待取、代管的单子可以申请）。”、“单子已作废，不能再登记或修改参展暂停。”；直接提交分别 409 `pause_not_allowed`（待处置、已结束）与 409 `order_voided`，三张单 `pauses` 都为空。
- 证据：`evidence/ac04-pending-detail.png`、`evidence/ac04-pending-pause-page.png`、`evidence/ac04-closed-detail.png`、`evidence/ac04-closed-pause-page.png`、`evidence/ac04-voided-detail.png`、`evidence/ac04-voided-pause-page.png`、`evidence/ac04-ac14-run.json`。

### AC-14 盆栽在外时不能出园或续寄 — 达标

- 预期：7/1–7/10 暂停，以 7/5 为出园日或续寄日都不受理并说明盆栽还在参展暂停中；7/10 出园可受理；细化：7/1 可以，7/2–7/9 都不行。
- 看到的（今天 7/12）：出园页选 7/5：上方“不能按这个出园日登记出园。盆栽不在园，不能出园。”，日期框标红并写“盆栽还在参展暂停中（7 月 1 日外出，7 月 10 日回园），7 月 2 日至 7 月 9 日不能作为出园日。请在 7 月 10 日回园当天或以后登记出园。”，“确认出园并结算”禁用；续寄页选 7/5 同样提示、“确认续寄”禁用，单子仍为在养。直接提交出园与续寄 422 `in_pause`。出园、续寄预览逐日：7/1、7/10 为 200，7/2–7/9 为 400 `in_pause`。以 7/10 出园确认成功，单子已结束、出园日 2027-07-10。
- 证据：`evidence/ac14-lf016-checkout-0705-rejected.png`、`evidence/ac14-renew-0705-rejected.png`、`evidence/ac14-checkout-0710-preview.png`、`evidence/ac14-checkout-0710-done.png`、`evidence/ac04-ac14-run.json`。

### AC-15 新单自动给号 — 达标（依赖假设：苗圃代码用测试苗圃代替）

- 预期：苗圃 X 2027 年第一、二张为 `JY27X0001`、`JY27X0002`；另一苗圃 Y 2027 年第一张 `JY27Y0001`；X 2028 年第一张 `JY28X0001`。
- 假设：测试环境只能在 `T` 开头的测试苗圃造单（计划第 7.5 节可测性约定），用测试苗圃代码代替算例中的 `LS`、`QS`；单号中的苗圃部分按 FR-031 原样取苗圃代码。两位代码的原样单号只在开发者集成测试中（计划第 8.3 节）。
- 看到的：经造数入口（与运维脚本同一给号，计划第 7.2 节）在 `TLN40D04` 建 2027 年两张得 `JY27TLN40D040001`、`JY27TLN40D040002`；`TQ3VHIVD` 2027 年第一张 `JY27TQ3VHIVD0001`；`TLN40D04` 下单 2028-01-05 得 `JY28TLN40D040001`。列表与详情显示同样单号，标“系统给号”。
- 证据：`evidence/ac15-ac16-list-nursery-A.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-16 年份取下单日期 — 达标（依赖假设同 AC-15）

- 预期：下单 2027-12-30、进园 2028-01-02 的新单以 `JY27{苗圃}` 开头。
- 看到的：`JY27TLN40D040003`，详情下单日期 2027-12-30、进园日 2028-01-02。
- 证据：`evidence/ac16-detail.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-17 续寄的新单自动给号 — 达标

- 预期：续寄页没有可填写或修改的新单号输入框；确认前不显示具体新单号（细化，R8）；确认后新单号为正式格式，取原单苗圃与续寄日年份，接该苗圃该年流水。
- 操作：苗圃 `TRSCGZNC` 的 2026 年单 `JY26TRSCGZNC0001`，把该苗圃 2027 年流水设为已编到 5（造数入口），前台 2027-01-05 办理续寄。
- 看到的：续寄页“新寄养单号”一项只写“确认续寄后由系统自动给号”与格式说明，页面上的输入控件只有续寄日、新约定取回日两个日期框和三个只读框（苗圃、下单日期、盆栽）；确认前页面上出现的单号只有原单号。确认后跳到新单 `JY27TRSCGZNC0006` 详情（年份取续寄日 2027，接续 0005）。另经接口在续寄请求中带 `newOrderId` 被 422 `not_allowed` 拒绝。AC-11 中 `TFNEM33L` 苗圃续寄得 `JY27TFNEM33L0003` 同样接续。
- 证据：`evidence/ac17-lf013-renew-page-before-confirm.png`、`evidence/ac17-renew-done-new-detail.png`、`evidence/ac11-ac17-renew-preview.png`、`evidence/ac11-ac17-renew-done-newdetail.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-18 运维登记新寄养单由系统给号 — 无法验证（测试缺口）

- 原因：运维登记是在服务容器内执行 `node scripts/orders.mjs create`；本服务有端口，没有挂出镜像目录（未提供 `AIDH_SERVICE_WEB_IMAGE_DIR`），核验会话不能进容器执行脚本（计划第 8.3 节列为测试缺口，由 `tests-integration/orders-script.test.mjs` 证明）。可观察到的旁证：造数入口不带单号时与运维脚本走同一登记函数（计划第 7.2 节），给出的单号符合正式格式（见 AC-15）。
- 证据：`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-112 运维登记不接受传入单号 — 无法验证（测试缺口）

- 原因同 AC-18：拒绝传入单号与提示文字只在运维脚本中，公开入口不能执行；测试造数入口带 `id` 按约定建“上线前旧单”（计划第 7.2 节），不能代替脚本行为。
- 证据：`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-20 旧单子保持原样 — 达标（依赖假设：造数入口带单号建出的单子模拟上线前旧单）

- 预期：上线前旧单（如纯数字单号）单号不变，列表按原单号能找到，详情与各项办理照常。
- 看到的：旧单 `20268688`（`idSource: legacy`）在列表按完整单号查找到 1 条，单号下“旧单号”；详情单号旁“旧单号”；记通知 201、登记暂停受理、出园预览 200。另一旧单 `TO-73050` 续寄后单号不变（见 AC-113）。
- 假设：真实上线前数据的迁移只由 `migrate.test.mjs` 证明（计划第 8.3 节）。
- 证据：`evidence/ac20-lf003-list-search-legacy.png`、`evidence/ac20-legacy-detail.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-25 作废的号不回收 — 达标（依赖假设同 AC-15）

- 预期：第二张 `…0002` 作废后，该苗圃该年下一张为 `…0003`。
- 看到的：`TVVIG2IS` 建 `…0001`、`…0002`，主管在作废页作废 `…0002`（状态“已作废”），再建得 `JY27TVVIG2IS0003`。
- 证据：`evidence/ac25-void-0002-done.png`、`evidence/ac25-list-nursery-C.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-111 流水编满 — 无法验证（测试缺口：运维登记部分）

- 预期：苗圃该年流水编到 9999 时：运维登记不登记并提示；续寄不受理、原单不结算不结束；转入该苗圃不受理、单子不变；次年照常从 0001。
- 看到的（网页与接口部分全部符合）：把 `TXQ6NV9E` 2027 年流水设为 9999 后：前台续寄 `JY26TXQ6NV9E0001`（续寄日 2027-07-05）页面上方“没有办理续寄，原单不变：苗圃 TXQ6NV9E 2027 年的流水已编到 JY27TXQ6NV9E9999，不能再给新单号，续寄没有办理。请联系运维处理。”，原单仍在养、无出园日；把 `JY27TYBCAZ2I0001` 转入该苗圃：“没有转苗圃，单子不变：……请联系运维处理。”，单号与苗圃不变，接口 409 `serial_exhausted`；造数入口登记 2027 年单返回 409 `serial_exhausted`；登记 2028 年单得 `JY28TXQ6NV9E0001`。
- 无法验证的部分：运维脚本 `scripts/orders.mjs create` 的提示与“不登记”只能在容器内执行（同 AC-18）。
- 证据：`evidence/ac111-renew-exhausted.png`、`evidence/ac111-move-into-exhausted.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-113 旧单续寄得正式单号 — 达标

- 预期：旧单以 2027-07-05 为续寄日续寄后新单号为 `JY27{苗圃}` 开头的正式格式，原单单号不变，原单详情显示“续成 {新单号}”。
- 看到的：旧单 `TO-73050` 续寄后跳到新单 `JY27TOQF3ANN0001`；原单详情单号仍 `TO-73050`（旧单号），“续成 JY27TOQF3ANN0001（本单在 2027-07-05 办理续寄）”，结算 246 个养护日 774.9 元（自算 (2026-11-01, 2027-07-05] = 246 天 × 3.15 = 774.9）。
- 证据：`evidence/ac113-renew-legacy-new-detail.png`、`evidence/ac113-legacy-original-detail.png`、`evidence/ac15-ac20-ac25-ac111-ac113-run.json`。

### AC-21 主管作废 — 达标

- 预期：主管填原因作废在养、待取、代管或待处置且未续成新单的单子后：“全部”仍显示并标“已作废”、“已作废”标签中显示、不计入原状态标签；按完整单号能找到；详情显示作废日期、主管姓名、原因；细化：计入“全部”，排在已结束之后。
- 操作：苗圃 `TW936QRF`，7/2 主管在作废页作废在养单 `…0001`（200 字原因）与待处置单 `…0004`，经接口作废待取单 `…0002`（7/1 为待取）、代管单 `…0003`；`…0005` 于 1/20 作废。
- 看到的：作废前计数（7/2）全部 9、在养 3、待取 1、代管 1、待处置 1、已结束 2、已作废 1；作废后（7/5）全部 9、在养 2、待取 0、代管 0、待处置 0、已结束 2、已作废 5。“全部”中作废的 5 张以淡化行显示、状态“已作废”、进度“7 月 2 日 作废 / 1 月 20 日 作废”，排在两张已结束之后；“已作废”标签只列这 5 张；按 `JY27TW936QRF0001` 查找得到该单。详情页头“已作废 · 7 月 2 日 作废”，作废说明区：作废日期 2027-07-02、操作的主管 核验主管、作废原因（全文 200 字）。
- 证据：`evidence/ac21-list-before-void-0702.png`、`evidence/ac21-sup-detail-before-void.png`、`evidence/ac21-lf014-void-page.png`、`evidence/ac21-ac22-200-chars-voided-detail.png`、`evidence/ac21-pending-voided-detail.png`、`evidence/ac21-ac110-lf002-list-all-after.png`、`evidence/ac21-list-voided-tab.png`、`evidence/ac21-search-voided-by-id.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-22 作废原因必填 — 达标

- 预期：不填原因不受理、单子不变、提示要填原因；细化：201 字不受理，200 字受理。
- 看到的：空原因确认：“没有作废：请填写作废原因。”，单子仍在养；201 字：“没有作废：作废原因最多 200 字，现在 201 字。”，仍在养；只填空格经接口提交 422 `required`；200 字确认后作废成功，保存的原因为 200 字。
- 证据：`evidence/ac22-empty-reason-rejected.png`、`evidence/ac22-201-chars-rejected.png`、`evidence/ac21-ac22-200-chars-voided-detail.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-23 已结束、已续成新单的不能作废 — 达标

- 预期：页面上作废不可用并说明原因；直接提交被拒，单子不变。
- 看到的：已结束单 `…0006`：详情“作废”禁用，按钮区下方“已出园结算的单子不能作废。”；作废页只有该原因、无输入框与确认按钮；直接提交 409 `void_not_allowed`（`reason: closed`），仍为已结束。续寄原单 `…0007`：详情与作废页“这张单已续成新单 JY27TW936QRF0009，不能作废。”；直接提交 409 `reason: renewed`，单子不变。
- 证据：`evidence/ac23-closed-detail.png`、`evidence/ac23-closed-void-page.png`、`evidence/ac23-renewed-detail.png`、`evidence/ac23-renewed-void-page.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-24 前台不能作废 — 达标

- 预期：前台详情上作废不可用并说明只有主管可以作废；直接提交被拒，单子不变。
- 看到的：前台看在养单 `…0008`，“作废”为禁用按钮，按钮区下方“只有主管可以作废单子。需要作废时请联系主管。”；前台打开作废页只有这句说明，无输入框；前台直接提交 403 `forbidden`“只有主管可以作废单子。”，单子仍在养。
- 证据：`evidence/ac24-front-detail-void-disabled.png`、`evidence/ac24-front-void-page.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-26 作废后不能办理、不能恢复 — 不达标（产品缺陷）

- 预期：已作废的单子不能再记通知、登记或修改暂停、出园、续寄、转待处置、转苗圃；这些操作在页面上不可用，直接提交被拒并说明单子已作废；没有恢复作废的操作。
- 符合的部分：作废单 `…0001`（带一条 7/10–7/12 暂停）详情：“登记出园”“办理续寄”“转苗圃”“修改回园日”“撤销”“登记参展暂停”都禁用，没有作废、恢复按钮，取回通知表单不显示并写“单子已作废，不能再记录取回通知。”，按钮区下方“单子已作废，不能再办理任何业务；作废不可恢复。”。记通知、登记暂停、修改回园日、撤销暂停、出园、出园预览、续寄、转待处置、转苗圃、再次作废的直接提交全部 409 `order_voided`“这张单子已作废，不能再办理任何业务。”，单子未变。登记出园、续寄、转苗圃、登记暂停、修改回园日、撤销暂停、作废各页都只显示“单子已作废……”的原因。
- 不符合的现象：打开作废单的转待处置页 `/orders/JY27TW936QRF0001/transfer`，页面红色错误框中显示调试文字“[object Object]”，下方才是“当前状态 已作废。单子已作废，不能转待处置。”；刷新后仍出现，另一张作废单 `…0002` 同样。页面上出现报错/调试信息，属规则所列影响使用的问题。同一现象在不是代管的在养、已结束单子的转待处置页（前台、主管都一样）也出现，即现有“转待处置”页（规格 IMP-3“条件不满足时提示不变”）对非代管单子的提示也受影响。
- 证据：`evidence/ac26-lf010-voided-detail-sup.png`、`evidence/ac26-voided-page-transfer.png`、`evidence/ac26-transfer-page-voided2.png`、`evidence/ac26-transfer-page-closed.png`、`evidence/ac26-transfer-page-boarding.png`、`evidence/ac26-transfer-page-boarding-front.png`、`evidence/ac26-transfer-page-check.json`、`evidence/ac26-voided-page-checkout.png`、`evidence/ac26-voided-page-renew.png`、`evidence/ac26-voided-page-move.png`、`evidence/ac26-voided-page-pauses-new.png`、`evidence/ac26-voided-page-pauses-1-edit.png`、`evidence/ac26-voided-page-pauses-1-revoke.png`、`evidence/ac26-voided-page-void.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-110 作废单的排序 — 达标

- 预期：“全部”中顺序为……已结束的单、7 月 2 日作废的单、1 月 20 日作废的单。
- 看到的：`TW936QRF` 全部列表依次：在养 `…0008`、`…0009`，已结束 `…0006`、`…0007`（7/1），7/2 作废 `…0001`–`…0004`（同日按单号），1/20 作废 `…0005` 最后。
- 证据：`evidence/ac21-ac110-lf002-list-all-after.png`、`evidence/ac21-ac26-ac110-void-run.json`。

### AC-27 转苗圃换号 — 达标（依赖假设同 AC-15）

- 预期：下单 2027-03-01、单号 `JY27{原苗圃}0005` 的在养单，转入苗圃 2027 年流水已编到 0012，前台在 2028 年某日转入后单号 `JY27{转入苗圃}0013`；详情显示新苗圃与原单号；进园日、约定取回日、盆栽、取回通知、暂停照旧；出园结算养护日从原进园日连续计算。细化：确认前转苗圃页不显示具体新单号；记录写明日期、操作人、从哪个苗圃转入哪个。
- 自算：按 2028-01-05 出园，(2027-03-01, 2028-01-05] 共 310 天，扣暂停 3/10–3/12 共 3 天为 307 个养护日；甲 9.525 × 307 + 乙 3.15 × 307 = 3891.225 → 3891.2 元。
- 操作：原苗圃 `TSY1CGIU`（流水先设为 4）建得 `JY27TSY1CGIU0005`，登记 3/10–3/12 暂停、记 4/1 通知；转入苗圃 `TKPQBM9I` 2027 年流水设为 12。前台 2028-01-05 从详情点“转苗圃”，选 `TKPQBM9I` 确认。
- 看到的：转苗圃页只写“形如 JY27TKPQBM9I○○○○”，没有具体号；确认后跳到 `JY27TKPQBM9I0013` 详情，提示“已转到苗圃 TKPQBM9I，单号改为 JY27TKPQBM9I0013（系统给出），原单号 JY27TSY1CGIU0005 已停用。”；页头“原单号 JY27TSY1CGIU0005，1 月 5 日转苗圃后改为 JY27TKPQBM9I0013”；寄养信息苗圃 TKPQBM9I，“转苗圃：原单号 JY27TSY1CGIU0005（已停用）；1 月 5 日由 核验前台 从苗圃 TSY1CGIU 转入 TKPQBM9I”。转前后接口对比：下单日期、进园日、约定取回日、两盆、4/1 通知、3/10–3/12 暂停完全相同。按 2028-01-05 出园预览：进园 2027-03-01、养护日 307、暂停 3、合计 3891.2。
- 证据：`evidence/ac27-detail-before-move.png`、`evidence/ac27-ac108-lf015-move-page.png`、`evidence/ac27-move-page-selected-before-confirm.png`、`evidence/ac27-lf009-after-move-detail.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-28 停用的原单号不再使用 — 达标（依赖假设同 AC-15）

- 预期：原苗圃 2027 年后续新单接续流水，不回填 0005；转后按转入苗圃筛选能看到这张单，按原苗圃筛选看不到。
- 看到的：转出后原苗圃建 2027 年新单得 `JY27TSY1CGIU0006`；按 `TKPQBM9I` 筛选列出 `…0001`、`JY27TKPQBM9I0013`；按 `TSY1CGIU` 筛选只有 `…0006`。按停用单号记通知被拒 409 `number_retired`。
- 证据：`evidence/ac28-list-filter-Q.png`、`evidence/ac28-list-filter-L.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-29 旧单转苗圃不换号 — 达标（依赖假设同 AC-20）

- 预期：旧单转到另一苗圃后单号不变，详情与列表显示新苗圃。
- 看到的：旧单 `TSY1CGIU-LEG70` 转苗圃页写“旧单号转苗圃后单号不变”；确认后单号仍 `TSY1CGIU-LEG70`，详情苗圃 TKPQBM9I，转苗圃记录没有原单号；按 `TKPQBM9I` 筛选列出该单、苗圃列 TKPQBM9I。
- 证据：`evidence/ac29-legacy-move-page.png`、`evidence/ac29-legacy-after-move-detail.png`、`evidence/ac29-list-Q-with-legacy.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-30 按原单号能查到 — 达标

- 预期：转出后列表按完整原单号查找，结果中出现新单号的这张单，并写明已由原单号改为新单号。
- 看到的：查找 `JY27TSY1CGIU0005` 得 1 条 `JY27TKPQBM9I0013`，单号下“按原单号找到：JY27TSY1CGIU0005 已于 1 月 5 日转苗圃改为 JY27TKPQBM9I0013”；直接打开停用单号的详情显示已改号说明与新单号链接。
- 证据：`evidence/ac30-lf005-search-by-former-id.png`、`evidence/ac30-open-retired-id.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-31 可转苗圃的状态 — 达标

- 预期：在养、待取、代管可转；待处置、已结束、已作废不受理（页面不可用并说明，直接提交也拒绝），苗圃与单号不变。
- 看到的：在养见 AC-27；待取单 `…0007`、代管单 `…0008` 经接口转入 `THNPBEW9` 成功（换号 `JY27THNPBEW90011`、`…0012`）。待处置 `…0009`、已结束 `…0010`：详情“转苗圃”禁用，转苗圃页无下拉框，只写“单子当前为“待处置”/“已结束”，不能转苗圃（只有在养、待取、代管的单子可以转）。”，直接提交 409 `move_not_allowed`；已作废 `…0011`：页面“单子已作废，不能转苗圃。”，提交 409 `order_voided`；三张单单号与苗圃不变。
- 证据：`evidence/ac31-pending-detail.png`、`evidence/ac31-pending-move-page.png`、`evidence/ac31-closed-detail.png`、`evidence/ac31-closed-move-page.png`、`evidence/ac31-voided-detail.png`、`evidence/ac31-voided-move-page.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-108 转入苗圃只能选已有的 — 达标

- 预期：转入苗圃只能从下拉选（系统已有苗圃代码、不含当前苗圃），没有可输入苗圃代码的文本框；不选就确认不受理并提示；没有原因输入框。
- 看到的：下拉首项“请选择”，其余为环境中已有的 18 个苗圃代码，不含当前苗圃 `TSY1CGIU`；页面上没有任何文本框或多行输入框；不选点确认：“没有转苗圃：请选择转入苗圃。”。经接口提交当前苗圃 422 `same_nursery`、不存在的代码 422 `not_allowed`。
- 证据：`evidence/ac27-ac108-lf015-move-page.png`、`evidence/ac108-no-target-rejected.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-109 多次转苗圃 — 达标（依赖假设同 AC-15）

- 预期：AC-27 的单再转到第三苗圃（该苗圃 2027 年流水已编到 0009）后为 `…0010`；详情列出两个曾用单号与两次记录；按任一曾用单号都能查到并写明已改为新号；第二个曾用号不再给新单。
- 看到的：`JY27TKPQBM9I0013` 转到 `THNPBEW9` 后为 `JY27THNPBEW90010`；页头两行“原单号 … 改为 …”，寄养信息“转苗圃”列出两条记录（各自原单号标“已停用”）；按 `JY27TSY1CGIU0005`、`JY27TKPQBM9I0013` 查找都得到 `JY27THNPBEW90010`，`foundBy` 写明对应原单号；`TKPQBM9I` 再建 2027 年新单得 `…0014`。
- 证据：`evidence/ac109-after-second-move-detail.png`、`evidence/ac109-search-by-second-former-id.png`、`evidence/ac27-ac31-ac108-ac109-move-run.json`。

### AC-19 单号不能手改 — 达标

- 预期：前台、主管在任何页面都没有修改已有单号的入口（FR-037）。
- 看到的：对列表、详情（在养暂停中、转过苗圃、已作废、已结束、旧单）、登记/修改/撤销暂停、登记出园、结算、续寄、转苗圃、作废、转待处置各页，在主管 1440、前台 1440/390 下逐页列出可输入控件：只有列表的“寄养单号”查找框（查找用）、通知日期、出园日、暂停日期、续寄日、新约定取回日、转入苗圃下拉、作废原因；续寄页三个只读框为苗圃、下单日期、盆栽；没有任何显示或修改单号的输入框，也没有“修改单号”一类的按钮或链接。详情中的单号为纯文本。
- 证据：`evidence/ui-sweep-ac19-ac114-run.json`、`evidence/ui-1440-sup-detail-paused.png`、`evidence/ui-1440-sup-renew.png`、`evidence/ui-1440-sup-move.png`、`evidence/ac17-lf013-renew-page-before-confirm.png`。

### AC-114 列表条件不合要求 — 达标

- 预期：列表地址上状态条件给一个不存在的取值时不显示列表，提示列表条件不合要求并指明是状态条件，不显示该取值；“已作废”作为条件时正常显示作废单（组织约定“查询参数不合要求时返回 400 并指明参数名”）。
- 看到的：`/orders?status=bogus` 不显示列表，红框“列表条件不合要求：状态不在允许的取值中。”，页面上没有 bogus；接口 400 `invalid_query`，`params: [{name: status, reason: not_allowed}]`，不回显原值。`status=voided` 列出该苗圃的作废单；状态条件重复时提示“状态重复出现”。
- 证据：`evidence/ac114-status-bogus.png`、`evidence/ac114-status-voided.png`、`evidence/ui-sweep-ac19-ac114-run.json`。

### AC-115 作废原因不进日志 — 达标

- 预期：作废后服务日志中不出现作废原因的内容（SEC-2）。
- 看到的：平台读取的测试环境服务日志（`status: ok`，读取时刻 05:51:21Z，覆盖本次 05:41–05:49 的全部作废请求）中，作废请求只记 `http.request`（方法、路由模板 `/api/v1/orders/:id/void`、状态码、耗时）；本会话用过的 9 种作废原因文字（含 200 字原因的片段“展展展”）在日志中出现 0 次；日志中没有 error/fatal 行。
- 说明：日志由平台脱敏后提供；本条按日志观察判定。规格写“需要读代码证明”的代码层面保证不在核验范围内。
- 证据：`evidence/ac115-service-logs-check.txt`。

### 观感检查点

已批准原型逐屏对照（原型截图为 evidence 目录下以 proto- 开头的文件），实现截图见各条。

| 编号 | 考什么 | 结论 | 证据 / 不达标的现象 |
| --- | --- | --- | --- |
| LF-001 | 列表标签依次“全部、在养、待取、代管、待处置、已结束、已作废”，各带数量 | 不达标（产品缺陷） | 1440 下标签顺序与数量正确（`evidence/ac21-ac110-lf002-list-all-after.png`）。390 下列表页可以横向滚动：页面宽 892～957 px（视口 390），向右滚出的部分是空白（`evidence/ui-390-front-list.png`、`evidence/ui-390-front-list-scrolled-right.png`、`evidence/ui-390-list-overflow-check.json`）；原型 390 下列表页没有整页横向滚动（`evidence/proto-390-qt-orders.png`），详情等其他页在 390 下也没有。属规则所列“常用视口下出现横向滚动”。 |
| LF-002 | 作废行淡化、状态“已作废”、进度“{日期} 作废” | 达标 | `evidence/ac21-ac110-lf002-list-all-after.png`、`evidence/proto-1440-qt-orders.png` |
| LF-003 | 旧单号下“旧单号”；续寄单“续自 {原单号}” | 达标 | `evidence/ac20-lf003-list-search-legacy.png`、`evidence/ac21-ac110-lf002-list-all-after.png`（`…0009` 续自 `…0007`） |
| LF-004 | 参展中标签“参展中 · {日期} 回园” | 达标 | `evidence/ac101-list-2027-07-05.png`、`evidence/ui-390-front-list.png` |
| LF-005 | 按原单号找到的行写明“按原单号找到：…已于…转苗圃改为…” | 达标 | `evidence/ac30-lf005-search-by-former-id.png`、`evidence/proto-1440-qt-orders-search-JY27LS0005.png` |
| LF-006 | 详情按钮依次“登记出园、办理续寄、转苗圃、作废”，不能用为禁用样式，下方写原因 | 达标 | `evidence/ac01-ac02-14days-accepted-detail.png`、`evidence/ac107-closed-detail.png`、`evidence/ac31-pending-detail.png`、`evidence/ui-390-front-detail-paused.png` |
| LF-007 | 参展暂停卡片：标题旁次数、表格列、行操作、登记按钮与规则说明 | 达标 | `evidence/ui-1440-sup-detail-paused.png`、`evidence/ac03-detail.png`、`evidence/proto-1440-qt-order-JY27LS0021-revoked.png` |
| LF-008 | 已撤销行灰色划线、“已撤销”附撤销人与日期 | 达标 | `evidence/ac13-ac102-after-revoke-detail.png` |
| LF-009 | 单号旁“系统给号”；“转苗圃”项写原单号（已停用）及日期、操作人、转出转入；页头“原单号…改为…” | 达标 | `evidence/ac27-lf009-after-move-detail.png`、`evidence/ac109-after-second-move-detail.png`、`evidence/proto-1440-qt-order-JY27QS0013.png` |
| LF-010 | 作废详情页头“已作废”，作废说明区三项，进度条不高亮 | 达标 | `evidence/ac26-lf010-voided-detail-sup.png`、`evidence/ui-390-sup-detail-voided.png`、`evidence/proto-1440-zg-order-JY27QS0006.png` |
| LF-011 | 登记暂停页两个日期框、首尾共几天、登记人、该年次数、已登记暂停；错误框逐条、日期框错误样式 | 达标 | `evidence/ac105-two-reasons.png`、`evidence/ui-390-front-pause-new.png`、`evidence/proto-1440-qt-pause-new-JY27LS0012-error2.png` |
| LF-012 | 结算明细“参展暂停（不计费）”列；分段表标题与暂停段底色；每日明细暂停日 0.00 | 达标 | `evidence/ac08-ac11-settlement.png`、`evidence/ac11-ac17-renew-preview.png`、`evidence/ac10-settlement.png`、`evidence/ui-390-front-settlement.png` |
| LF-013 | 续寄页新寄养单区“确认续寄后由系统自动给号”及格式说明，没有输入框 | 达标 | `evidence/ac17-lf013-renew-page-before-confirm.png`、`evidence/ui-390-front-renew.png`、`evidence/proto-1440-qt-renew-JY27HQ0007.png` |
| LF-014 | 作废页警示“作废后不可恢复。”、主管与日期、“作废原因”多行框、“确认作废”“取消” | 达标 | `evidence/ac21-lf014-void-page.png`、`evidence/ui-390-sup-void.png`、`evidence/proto-1440-zg-void-JY27LS0014.png` |
| LF-015 | 转苗圃页当前苗圃与单号、“转入苗圃”下拉、换号规则与“同一张单”说明、“确认转苗圃”“取消” | 达标 | `evidence/ac27-ac108-lf015-move-page.png`、`evidence/ui-390-front-move.png`、`evidence/proto-1440-qt-move-JY27LS0005.png` |
| LF-016 | 出园日落在暂停中：上方错误提示、日期框错误样式与说明、确认按钮禁用 | 达标 | `evidence/ac14-lf016-checkout-0705-rejected.png`、`evidence/proto-1440-qt-checkout-JY27LS0021.png` |

## 未申报的自定事项

没有发现意图、规格与输入 `implementation` 自定事项都没有写、而实现中多出的功能、规则或影响结果的数值。（进度条缺“预计代管开始日”是偏离原型，按不达标记在 AC-06；暂停、作废、转苗圃的提示文字均在自定事项中列出。）

## 观察（不作为判定依据）

- 页面上的日期在详情、结算、表格中多以 `2027-07-01` 形式显示，提示文字中以“7 月 1 日”形式显示；与原型一致，未另判。
- 列表页副标题为“状态按“今天”的日期自动算出；转待处置只能由主管操作。”，原型为“今天 2027 年 7 月 5 日”（不带操作的标题文字）。
- 已结束单子修改或撤销暂停被拒时，接口消息沿用“这张单子已经结束，不能再登记出园、续寄或记录通知。”，没有提到暂停；页面上原因文字正确。
- 登记出园页在出园日落在暂停中时，按钮为“取消”且保留“重新计算”，原型为“返回”且无“重新计算”（措辞与沿用现有元素）。
- 转待处置页出现“[object Object]”的现象在非代管的在养、已结束单子上也存在，属现有“转待处置”页对非代管单子的说明受影响（规格 IMP-3），已在 AC-26 写明。

## 冒烟的挑选与确认

- 挑选：本次端到端用例中挑 2 条主流程：作废主流程 `npm ci && npx playwright test e2e/void.spec.mjs`；转苗圃主流程 `npm ci && npx playwright test e2e/move.spec.mjs`（两者覆盖作废、列表标签、换号与按原单号查找；单独执行，不依赖其他用例）。
- 冒烟用例更新：输入 `implementation.smokeUpdates` 为空，没有需要确认的更新或去掉的用例。

## 汇总

- 共判定 62 项：意图 AC-01～AC-31、规格 AC-101～AC-115、观感 LF-001～LF-016。
- 达标 56 项；不达标 3 项（AC-06、AC-26、LF-001，均为产品缺陷）；无法验证 3 项（AC-18、AC-111、AC-112，测试缺口：运维脚本只能在服务容器内执行）。
- 金额算例（50.7、38.0、132.3、94.5、37.8、475.7、774.9、3891.2）全部与按团队口径自算的结果一致。
- 依赖假设：AC-15、AC-16、AC-25、AC-27、AC-28、AC-109 用测试苗圃代码代替两位苗圃代码；AC-20、AC-29 用造数入口带单号建出的单子模拟上线前旧单。
- 测试数据：均在自建 `T` 开头测试苗圃中，结束前经清理入口删除。

### 第 1 轮进度

- 第 1 轮已验全部 62 项；第 2 轮复验见文首。
