# 测试报告：寄养单查询、分页和导出（004-v1）

## 第 2 轮复验（recheck round 2，basis = affected）

- 测试环境：`https://cand-b7922fa2b9d1.eastus2.cloudapp.azure.com`（服务 web，候选 `b538b3e1ec16`），业务“今天”= 2026-12-29（真实时钟）。身份：前台 `test-verify-qiantai`。Playwright + Chromium，1440×900 与 390×844，脚本放在仓库外，用完已丢弃。操作步骤见 `evidence/r2-steps.md`。
- 起因：AI 评审意见——列表条件不合要求时，查询条件一行的“苗圃”框只剩“全部苗圃”，改正电话再查后苗圃条件被悄悄去掉（违背规格 FR-023“保留所输内容”、组织约定“不合要求的条件不当作没有传”）。实现报告“修复说明”：只改了列表页 `orders.mjs` 查询条件一行的重画（用最近一次取到的苗圃清单，并始终保留、选中地址上的苗圃），新增自定事项一条。
- **范围与理由**：修复只影响列表页查询条件一行在“条件不合要求 / 接口出错”时怎么画，以及之后从这一行再提交时带上哪些条件。据此重验：
  - AC7（电话不合要求 → 改正再查，评审意见的原路径）、AC17（地址条件不合要求时的提示与查询条件一行）、LF-002（查询条件一行）、LF-004（错误提示块）——直接受影响；
  - AC9、AC-111、AC-115（条件在翻页、改条件、从详情返回时的保持）——同一行的重画逻辑，拿不准，一并重验；
  - AC5、AC6、AC19、AC-113（经查询条件一行提交电话，与苗圃、状态、单号叠加）——同一提交路径，一并重验。
  - 不重验：导出（AC12～AC16、AC18、AC-101～AC-104、AC-118、LF-007、LF-008、LF-011、LF-012）、登记与补录（AC1、AC2、AC4、AC-105～AC-110、AC-116、LF-010）、详情（AC3、LF-006、LF-009）、排序本身（AC10、AC11、AC-112）、分页条数（AC8）、AC-114、LF-001、LF-003、LF-005、AC-117：修复没有碰这些页面、接口与数据；结论沿用第 1 轮。
- 造数：苗圃 TQRBA、TQRBB、TQRBC（见 `evidence/r2-steps.md`），测完已清理（`evidence/r2-cleanup.json`）。

### 第 2 轮进度

- 已验：AC5、AC6、AC7、AC9、AC17、AC19、AC-111、AC-113、AC-115、LF-002、LF-004（11 条），结论见下。
- 剩余：无。
- 下一步：无（已提交结果信封）。

### 第 2 轮结果

#### AC7 电话不合要求时提示、不显示列表；改正后再查其他条件不丢（评审意见原路径）
- 预期：前台在 `/orders` 选苗圃 TQRBA，输入“123”查找 → 地址 `?nursery=TQRBA&phone=123`，提示“列表条件不合要求”与“客户电话须为 11 位手机号或手机号后四位数字（条件：客户电话）”，不显示状态标签与表格，电话框保留“123”并标红，**苗圃框仍为 TQRBA**；改为“5678”再查 → 地址 `?nursery=TQRBA&phone=5678`，只列 TQRBA 中后四位 5678 的 JY26TQRBA0001（张三）、JY26TQRBA0003（王五），不出现 TQRBB 的 0001、0003。
- 实际：完全一致。不合要求时苗圃框 `value=TQRBA`，清单中仍有 TQRBA、TQRBB、TQRBC 三项；电话框 `aria-invalid="true"`、旁边红字原因；改正后 2 行、计数“全部 2 在养 1 待取 1”，查找条件标签“苗圃：TQRBA、电话后四位：5678”。直接打开 `?nursery=TQRBA&status=boarding&sort=checkin_asc&pageSize=50&phone=123` 再改正为 5678：地址保留状态、苗圃、排序、每页条数，只列 JY26TQRBA0001，“在养”标签选中、排序“进园日：从旧到新”、每页 50。在页内切换到不合要求的状态后再改苗圃，苗圃框也照选中。手机宽 390 下同样（页面无横向滚动）。
- 结论：**达标**
- 证据：`evidence/r2-t1-invalid-123-nursery-A.png`、`evidence/r2-t1-fixed-5678-nursery-A.png`、`evidence/r2-t2-invalid-multi.png`、`evidence/r2-t2-fixed-multi.png`、`evidence/r2-t5b-inpage-invalid-full-list.png`、`evidence/r2-m390-invalid-nursery-A.png`、`evidence/r2-m390-fixed-5678.png`、`evidence/r2-condition-keep-ui.json`（`t1_*`、`t2_*`、`t5b_*`）、`evidence/r2-regression-ui.json`（`m390_*`）

#### AC17 地址上的每页条数、排序（及页码等）不合要求时提示并指明条件
- 预期：不显示状态标签与表格，提示“列表条件不合要求”并逐条“{原因}（条件：{条件名}）”；地址上带的苗圃在苗圃框中保持选中。
- 实际：`nursery=TQRBA&pageSize=30`、`nursery=TQRBB&sort=`、`nursery=TQRBA&page=9`（“页码超出总页数（共 1 页）”）、`pageSize=20&pageSize=50`（“每页条数重复出现”）、`nursery=TQRBA&foo=1`、四项同时不对（电话、每页条数、排序、页码逐条列出）都如预期，苗圃框都选中地址上的苗圃；地址上的苗圃不存在（`TQZZZ9`）时另列“没有这个苗圃（条件：苗圃）”，框中保留并选中这个代码。电话改正但每页条数仍为 30 时，地址保留 `pageSize=30`，继续提示“每页条数只能是 20、50、100”，没有当作没传。
- 结论：**达标**
- 证据：`evidence/r2-t3-pageSize30.png`、`evidence/r2-t3-combo.png`、`evidence/r2-t3-sortEmpty.png`、`evidence/r2-t3-page9.png`、`evidence/r2-t3-dupPageSize.png`、`evidence/r2-t3-unknown.png`、`evidence/r2-t3b-fix-phone-pageSize30-still.png`、`evidence/r2-t4-unknown-nursery.png`、`evidence/r2-m390-combo.png`、`evidence/r2-condition-keep-ui.json`（`t3_*`、`t3b_*`、`t4`）

#### LF-002 查询条件一行；电话不合要求时标红并写原因
- 实际：依次为苗圃下拉框、寄养单号输入框、客户电话输入框、“查找”、“清除条件”；`phone=123` 时电话框红框、下方红字原因；带苗圃条件时苗圃框显示所选苗圃。390 宽下电话框与“查找”换行，均可见可点。
- 结论：**达标**
- 证据：`evidence/r2-t1-invalid-123-nursery-A.png`、`evidence/r2-m390-invalid-nursery-A.png`

#### LF-004 条件不合要求时的错误提示块
- 实际：表格位置为红色提示块，标题“列表条件不合要求”，逐条“{原因}（条件：{条件名}）”，不显示状态标签与表格（与第 1 轮相同；状态口径说明行不显示，仍列在“未申报的自定事项”第 1 条）。
- 结论：**达标**
- 证据：`evidence/r2-t3-combo.png`、`evidence/r2-t3-pageSize30.png`

#### AC5 输入完整手机号查到这位客户的全部单子
- 预期：13800005678 → 张三在两个苗圃的 JY26TQRBA0001、JY26TQRBB0001，没有别的电话。
- 实际：恰好这 2 张，“全部 2”。
- 结论：**达标**
- 证据：`evidence/r2-ac5-13800005678.png`、`evidence/r2-regression-ui.json`（`ac5`）

#### AC6 只输后四位
- 预期：5678 → 孙八 13711115678、张三 2 张、王五 13600005678，共 4 张；不出现 1234、9999、2222、3333。
- 实际：恰好这 4 张，姓名、电话可区分，后四位黄色标记。
- 结论：**达标**
- 证据：`evidence/r2-ac6-5678.png`、`evidence/r2-regression-ui.json`（`ac6`）

#### AC19 现有条件照常，与电话叠加同时满足
- 预期：TQRBA + 5678 → 0001、0003（计数 全部 2、在养 1、待取 1）；再点“待取” → 只有 0003，计数不变；单号 JY26TQRBA0001 + 5678 → 1 张，+ 1234 → 0 张。
- 实际：一致。
- 结论：**达标**（“与改动前相同”同第 1 轮，按现状规则口径推算核对）
- 证据：`evidence/r2-ac19-A-5678-awaiting.png`、`evidence/r2-ac19-id-1234-zero.png`、`evidence/r2-regression-ui.json`（`ac19_*`）

#### AC-113 计数按电话条件统计、切换标签时不变
- 实际：phone=5678 时“全部 4、在养 3、待取 1”；TQRBA+5678 切到“待取”后计数仍为“全部 2、在养 1、待取 1”，列表 1 行。
- 结论：**达标**
- 证据：`evidence/r2-ac6-5678.png`、`evidence/r2-ac19-A-5678-awaiting.png`、`evidence/r2-regression-ui.json`（`ac6`、`ac19_A5678_pickup`）

#### AC9 翻页不丢条件
- 做法：`/orders` → 选苗圃 TQRBC → 电话 2222 点“查找” → 点“在养” → 排序选“进园日：从旧到新” → 每页选 50 → 点第 2 页 → 点第 1 页。
- 预期：三次画面控件都是 `TQRBC / 2222 / 在养 / 从旧到新 / 50`；第 1 页 50 行、第 2 页 10 行，全是 TQRBC、13600002222、在养（代管的 JY26TQRBC0001 与 3333 那张都不出现）。
- 实际：一致，地址 `?nursery=TQRBC&phone=2222&status=boarding&sort=checkin_asc&pageSize=50(&page=2)`。
- 结论：**达标**
- 证据：`evidence/r2-ac9-page1-before.png`、`evidence/r2-ac9-page2.png`、`evidence/r2-ac9-page1-after.png`、`evidence/r2-regression-ui.json`（`ac9_*`）

#### AC-111 改任一条件回到第 1 页；刷新保持；退出再登录为缺省
- 实际：在 `?nursery=TQRBC&phone=2222&page=3`（第 41–60 条）分别改状态、苗圃、寄养单号、客户电话、每页条数、排序，六次地址都没有 `page`，其余条件保留；第 3 页刷新后仍为第 41–60 条；点“退出”再登录后 `/orders` 为全部苗圃、进园日从新到旧、每页 20。
- 结论：**达标**
- 证据：`evidence/r2-ac111-after-reload.png`、`evidence/r2-regression-ui.json`（`ac111`、`ac111_reload`、`ac111_relogin`）

#### AC-115 从详情页“寄养单”返回保留条件
- 实际：在 AC9 的第 2 页点第一行进入 `/orders/TQRBC-00051`，点面包屑“寄养单”，回到完全相同的地址，控件与“第 51–60 条”相同。
- 结论：**达标**
- 证据：`evidence/r2-ac115-back.png`、`evidence/r2-regression-ui.json`（`ac115_*`）

### 第 2 轮观察（不影响判定）
- 直接打开不合要求的地址（之前没有取到过苗圃清单）时，苗圃框中只有“全部苗圃”与地址上的苗圃两项，要换别的苗圃须先改正条件；已在自定事项中申报（“用最近一次取到的苗圃清单”）（`evidence/r2-t2-invalid-multi.png`）。
- 列表接口出错（测试一侧让 `/api/v1/orders` 返回 500）时，苗圃框保留并选中 TQRBB、清单完整，提示块显示接口返回的消息与“查看全部寄养单”；之后条件不变再点“查找”不会重新请求（0 次请求），需改条件或刷新页面才重试。规格没写出错后的重试方式，只记录（`evidence/r2-t5-api-500-nursery-B.png`、`evidence/r2-condition-keep-ui.json` 的 `t5_*`、`evidence/r2-regression-ui.json` 的 `sameUrlSubmitRequests`）。

### 第 2 轮汇总
- 本轮重验 11 条全部**达标**：AC5、AC6、AC7、AC9、AC17、AC19、AC-111、AC-113、AC-115、LF-002、LF-004。评审意见指出的问题在测试环境上已不再出现。
- 其余条目沿用第 1 轮结论（下文）：达标 34 条；无法验证（测试缺口）4 条：AC1、AC4、AC12、LF-012。
- 未申报的自定事项：沿用下文第 1 轮两条（第 1 条本轮再次看到，证据 `evidence/r2-t3-combo.png`）；本轮修复的行为已列在输入 `implementation` 的自定事项中，没有新增。
- 冒烟：沿用第 1 轮的挑选与确认（下文）。

---

## 第 1 轮独立核验（记录）

- 测试环境：`https://cand-b7922fa2b9d1.eastus2.cloudapp.azure.com`（服务 web，候选 `1ea54560e3e5`），业务“今天”= 2026-12-29（服务端真实时钟，核验没有改业务时钟）。
- 身份：前台 `test-verify-qiantai`、主管 `test-verify-zhuguan`（机密 `VERIFY_FRONT_PASSWORD`、`VERIFY_SUPERVISOR_PASSWORD` 已注入）。
- 方式：Playwright 驱动 Chromium（桌面 1440×900，手机竖屏 390×844），脚本放在仓库外、用后丢弃；造数只用编码计划 5.6、7.4 节的测试入口（`/api/test/*`，只碰 `T` 开头的测试苗圃）；结果一律从页面与 `/api/v1` 读。
- 依据：意图第 2 版 AC1～AC19；规格 `spec.md` 的细化、AC-101～AC-118 与观感检查点 LF-001～LF-012；人的决定 GR-ead42b2d59d5477ba3fdf52a166c7672:1（R1～R7）；已批准原型 `prototype/`；编码计划第 5～7 节的接口契约与可测性约定。
- 范围：`recheck.round = 1`，`verificationScope = full`，全部条目。

## 要判定的条目

- 意图验收标准：AC1～AC19（规格有细化的 AC1、AC3、AC4、AC7、AC12、AC13、AC16、AC17，原句与细化都满足才算达标）。
- 规格新增验收标准：AC-101～AC-118。
- 观感检查点：LF-001～LF-012。

风险分级：高——AC5～AC7、AC12～AC18、AC-101～AC-104、AC-117、AC-118（数据安全、导出内容、权限）与 AC4、AC-105～AC-108（写入数据）；中——AC1～AC3、AC8～AC11、AC19、AC-109～AC-116；低——无（观感检查点逐条亲手看）。

## 进度

- 已验：全部 49 条（AC1～AC19、AC-101～AC-118、LF-001～LF-012），结论见下文与“汇总”。
- 剩余：无
- 下一步：无（已提交结果信封）。

## 结果

### 造数（共用）

`/workspace/agent/qa/seed.mjs`（仓库外，已丢弃前把内容要点记在这里）：经 `POST /api/test/orders`（`requireCustomer: true`）在测试苗圃 `TQAVXQ2`（简称 A）建 11 张、`TQBTJ5K`（简称 B）建 2 张，另建旧单号 `TQAVXQ2-OLD1`（带客户资料）；再以主管身份经 `/api/v1` 记通知、出园（`JY26TQAVXQ20003`，2026-12-10）、转待处置（`…0006`）、作废（`…0007`）、转苗圃（`…0009` → `JY26TQBTJ5K0003`）。客户：张丽华 13812345678（A 的 0001、0002，B 的 0001，共 3 张）；李明 13998765678（A 的 0004、0005）；王芳 15000005678（A 的 0006）；钱多 18800005678（B 的 0002）；赵强 13700001234（A 的 0007，已作废）；陈静 13612349999（A 的 0003，已结束）；孙悦 13911112222（转苗圃那张）；周敏 13755556666（A 的 0010）；A 的 0008、0011 没有客户资料。各单的进园日、约定取回日见 `evidence/phone-query-ui.json` 中 `ac19.NA` 的页面行与 `evidence/ac3-list-NA-front-1440.png`。

### AC1 运维登记新单必须填客户姓名与 11 位手机号

- 考什么：登记时填齐姓名与 11 位手机号才登记，列表与详情显示；缺姓名、缺电话、电话不是 11 位数字不登记并提示原因（细化：输出“没有登记：{原因}（{字段名}）”，姓名去空白后为空或超过 50 字同样不登记，输出不含姓名电话）。
- 预期：按规格 FR-002 与编码计划 4.1 的四条消息逐字返回；成功时建单，失败时苗圃中没有新单。
- 做法：脚本本身的命令行在测试环境没有公开入口；按编码计划 7.4/8.3 经同一逻辑的造数入口 `POST /api/test/orders`（`requireCustomer: true`）提交 12 种输入（缺姓名、姓名只有空白、51 字、缺电话、10 位、12 位、含字母、带连字符、全缺、原有字段错、50 字姓名成功、带前后空格成功），再用前台账号打开列表与详情。
- 实际：10 种失败输入都是 422，消息逐字与 FR-002 一致（如“没有登记：客户电话须为 11 位数字（customerPhone）”），消息中不含所填姓名或电话；原有字段错时仍是原消息“缺少 checkIn”（FR-003）。两种成功输入建出 `JY26TQC8P9V0001`、`…0002`，苗圃中只有这 2 张（失败的都没有建单）；列表与详情显示“吴越 / 13822220001”（前后空格已去掉）与 50 字姓名。
- 结论：**无法验证（测试缺口）**。经公开造数入口与页面能看到的部分全部符合（校验规则、四条消息逐字、失败不建单、成功后列表与详情显示）；但原句的对象是“运维登记脚本”，脚本在服务容器内执行，测试环境没有它的公开入口，“脚本提示原因”（输出到终端、退出码）本身没能亲手看到。已批准的编码计划 8.3 第 1 条把这一层列为测试缺口，由 `tests-integration/customers.test.mjs` 第 1 项证明，交验收时确认。
- 证据：`evidence/ac1-register-api.json`、`evidence/ac1-list-NC-front.png`、`evidence/ac1-detail-wuyue.png`、`evidence/ac1-ac3-ui-text.json`

### AC3 列表每行与详情显示客户姓名、电话（细化：11 位连写，没有资料显示“—”）

- 预期：列表每行有“客户姓名”“客户电话”两列，电话为完整 11 位连写；详情有“客户”一块；没有资料的单子两处为“—”。
- 实际：前台打开苗圃 A 列表，11 行都有两列，电话如 `13812345678`；`…0008`、`…0011` 两格为“—”；详情 `JY26TQAVXQ20001` 的“客户”一块为“张丽华 / 13812345678”，`…0008` 为“—”并有“这张单还没有补录客户资料……”说明。手机宽 390 下页面没有横向滚动（`scrollWidth` = 390），表格在卡片内横向滚动，两列可见。
- 结论：**达标**
- 证据：`evidence/ac3-list-NA-front-1440.png`、`evidence/ac3-detail-a1-1440.png`、`evidence/lf006-detail-a8-nocustomer-1440.png`、`evidence/ac3-list-NA-front-390.png`、`evidence/ac3-detail-a1-390.png`、`evidence/ac1-ac3-ui-text.json`

### AC5 输入完整手机号查到这位客户的全部单子

- 预期：输入 13812345678 → 恰好 `JY26TQAVXQ20001`、`JY26TQAVXQ20002`、`JY26TQBTJ5K0001` 三张（跨两个苗圃），没有别的电话。
- 实际：前台在列表的“客户电话”框输入后点“查找”，地址变为 `?phone=13812345678`，结果正好这 3 张，电话都是 13812345678，“全部 3”。
- 结论：**达标**
- 证据：`evidence/ac5-phone-full-13812345678.png`、`evidence/phone-query-ui.json`（`ac5`）

### AC6 只输后四位查到后四位相同的全部单子

- 预期：输入 5678 → 张丽华 3 张、李明 2 张、王芳 1 张、钱多 1 张，共 7 张；不出现 1234、9999、6666 等。
- 实际：结果正好这 7 张，各行姓名与电话可区分是谁的单，“全部 7”。
- 结论：**达标**
- 证据：`evidence/ac6-phone-last4-5678.png`、`evidence/phone-query-ui.json`（`ac6`）

### AC7 电话不合要求时提示、不显示列表（细化：写明原因、输入框保留并标红；前后空格不算错）

- 预期：输入 123、13800、abcd（另加 12 位）→ 不显示表格与状态标签，提示“列表条件不合要求”与“客户电话须为 11 位手机号或手机号后四位数字（条件：客户电话）”，输入框保留原值并 `aria-invalid="true"`；输入“  1234 ”按 1234 查。
- 实际：四种输入都如预期：没有表格与状态标签，`role="alert"` 提示块逐字如上，输入框保留所输内容、标红并有 `#phone-error`；“  1234 ”查出 `JY26TQAVXQ20007`（13700001234），没有提示。
- 结论：**达标**
- 证据：`evidence/ac7-phone-invalid-123.png`、`evidence/ac7-phone-invalid-13800.png`、`evidence/ac7-phone-invalid-abcd.png`、`evidence/ac7-phone-invalid-138123456789.png`、`evidence/ac7-phone-spaces-1234.png`、`evidence/phone-query-ui.json`（`ac7`、`ac7spaces`）

### AC19 现有状态标签、苗圃、单号（含曾用单号）照常，与电话叠加同时满足

- 预期（按造数推算）：苗圃 A 共 11 张，计数 在养 3（0001、0004、0008）、待取 4（0002、0010、0011、OLD1）、代管 1、待处置 1、已结束 1、已作废 1；A+5678 → 0001、0002、0004、0005、0006 共 5 张；代管+5678 → 只有 0005；按原单号 `JY26TQAVXQ20009` 查 → `JY26TQBTJ5K0003` 并标“按原单号找到……”；单号 0001 + 5678 → 1 张，+1234 → 0 张；B + 13812345678 → B 的 0001；作废行淡化；旧单号标记照常。
- 实际：全部与预期一致；计数不随状态标签变（“已作废”标签下仍是全部 11 的计数），随电话变化；作废行淡化显示（截图）；“旧单号”“按原单号找到：JY26TQAVXQ20009 已于 12 月 29 日转苗圃改为 JY26TQBTJ5K0003”照常。“与改动前相同”无法对照改动前的环境，按现状业务规则 51、54 的口径逐条推算核对。
- 结论：**达标**
- 证据：`evidence/phone-query-ui.json`（`ac19`）、`evidence/ac19-NA.png`、`evidence/ac19-NA+5678.png`、`evidence/ac19-custody+5678.png`、`evidence/ac19-NA+custody+5678.png`、`evidence/ac19-formerId.png`、`evidence/ac19-formerId+13911112222.png`、`evidence/ac19-a1id+5678.png`、`evidence/ac19-a1id+1234.png`、`evidence/ac19-NB+13812345678.png`、`evidence/ac19-voided.png`、`evidence/ac19-legacy_id.png`

### AC-113 计数按电话条件统计、切换标签时不变

- 预期：phone=5678 时“全部 7、在养 4、待取 1、代管 1、待处置 1、已结束 0、已作废 0”；切到“在养”后计数不变，列表 4 行。
- 实际：一致（点“在养”标签后地址 `?phone=5678&status=boarding`，4 行，计数不变）。
- 结论：**达标**
- 证据：`evidence/ac113-phone-5678-tab-boarding.png`、`evidence/phone-query-ui.json`（`ac113`）

### AC-114 / LF-005 电话命中部分有标记

- 预期：输 11 位时整串标记，输后四位时只标最后 4 位。
- 实际：phone=13812345678 时 3 行的 `mark` 都是整串 13812345678；phone=5678 时 7 行的 `mark` 都只是“5678”，截图中为黄色底，与原型 `qt-orders.html#phone=5678` 一致。
- 结论：AC-114 **达标**；LF-005 **达标**
- 证据：`evidence/ac6-phone-last4-5678.png`、`evidence/ac5-phone-full-13812345678.png`、`evidence/phone-query-ui.json`（`marks`）

### AC8 每页条数 20 / 50 / 100

- 造数：`POST /api/test/order-batches` 在苗圃 `TQPAIN6` 建 120 张（同一客户 13600001111、在养），另建 2 张对照（一张同电话但待取，一张别的电话）。条件“苗圃 TQPAIN6 + 在养 + 电话 13600001111”恰好 120 张。
- 预期：下拉框选项 20、50、100，缺省 20（6 页）；选 50 → 第 1 页 50 行、共 3 页；选 100 → 第 1 页 100 行、共 2 页（第 2 页 20 行）。
- 实际：缺省“每页 20”，20 行，页码 1～6；选 50 后 50 行，“共 120 条，第 1–50 条，每页 50 条”，页码 1～3；选 100 后 100 行，页码 1～2，第 2 页 20 行（第 101–120 条）。
- 结论：**达标**
- 证据：`evidence/ac8-per20.png`、`evidence/ac8-per50.png`、`evidence/ac8-per100.png`、`evidence/paging-ui.json`（`ac8`）

### AC9 翻页不丢条件

- 做法：前台从 `/orders` 开始，在页面上依次选苗圃 `TQPAIN6`、输电话 1111 点“查找”、点“在养”标签、排序选“进园日：从旧到新”、每页选 50；点“第 2 页”，再点“第 1 页”。
- 预期：三次画面中苗圃下拉框、电话框、在养标签、排序与每页条数都保持所选值；每页的行都满足苗圃、电话后四位 1111、在养。
- 实际：三次画面控件值都是 `TQPAIN6 / 1111 / 在养 / 进园日：从旧到新 / 50`，地址 `?nursery=TQPAIN6&phone=1111&status=boarding&sort=checkin_asc&pageSize=50(&page=2)`；第 1 页 50 行、第 2 页 50 行，全部满足三个条件。
- 结论：**达标**
- 证据：`evidence/ac9-page1-before.png`、`evidence/ac9-page2.png`、`evidence/ac9-page1-after.png`、`evidence/paging-ui.json`（`ac9`）

### AC10 默认按进园日从新到旧，可切换从旧到新

- 造数：苗圃 `TQEGQYC` 45 张，进园日 2026-10-01～2026-12-14 各不相同（见 `sort-ac17-ui.json` 的 `seq`）。
- 预期：没有选排序时第 1 页第一行为进园日最晚的 `JY26TQEGQYC0045`（2026-12-14），三页连起来进园日不升高；切换“从旧到新”后第一行为 2026-10-01 的 `…0001`，三页连起来不降低。
- 实际：缺省排序下拉框为“进园日：从新到旧”，三页 45 行与按造数推算的顺序逐行相同；切换后同样逐行相同。
- 结论：**达标**
- 证据：`evidence/ac10-desc-page1.png`、`evidence/ac10-desc-page2.png`、`evidence/ac10-desc-page3.png`、`evidence/ac10-asc-page1.png`、`evidence/ac10-asc-page2.png`、`evidence/ac10-asc-page3.png`、`evidence/sort-ac17-ui.json`（`ac10`）

### AC11 排序可选“按状态”

- 预期（苗圃 A，今天 2026-12-29）：待处置 0006 → 代管 0005 → 待取按约定取回日从早到晚 0002（12-25）、OLD1（12-26）、0011（12-27）、0010（12-28）→ 在养 0008（01-15）、0001（01-20）、0004（02-01）→ 已结束 0003 → 已作废 0007。
- 实际：在页面选“按状态”后 11 行顺序与预期逐行相同，下方显示排序说明“排序：待处置 → 代管 → 待取 → 在养 → 已结束 → 已作废，同一状态按约定取回日从早到晚（已结束按出园日、已作废按作废日期从近到远）”。已结束、已作废各只有 1 张，状态内按出园日 / 作废日期的先后在本数据中无从比较，按现状规则 52 的其余口径核对一致。
- 结论：**达标**
- 证据：`evidence/ac11-sort-status-NA.png`、`evidence/sort-ac17-ui.json`（`ac11`）

### AC17 地址上每页条数、排序（及页码等）不合要求时提示并指明条件（细化：页码不是正整数或超出、几项同时不对逐条列出）

- 预期：不显示状态标签与表格；提示“列表条件不合要求”，逐条“{原因}（条件：{条件名}）”。
- 实际：`pageSize=30`、`pageSize=020`、`sort=pickup`、`sort=`、`page=0`、`page=abc`、`pageSize=20&pageSize=50`、苗圃 A 的 `page=9`（“页码超出总页数（共 1 页）（条件：页码）”）、`foo=1`（“有不认识的条件 foo”）都不显示标签与表格并逐条写明；`phone=123&pageSize=30&sort=pickup&page=0` 四条全部列出。接口同样 400 `invalid_query`，`params` 列出四个参数名，不回显原值。
- 结论：**达标**
- 证据：`evidence/ac17-pageSize=30.png`、`evidence/ac17-sort=pickup.png`、`evidence/ac17-page=0.png`、`evidence/ac17-page9-out-of-range.png`、`evidence/ac17-combo.png`、`evidence/ac17-pageSize=020.png`、`evidence/ac17-pageSize_dup.png`、`evidence/ac17-sort_empty.png`、`evidence/ac17-unknown_foo.png`、`evidence/ac17-page=abc.png`、`evidence/sort-ac17-ui.json`（`ac17`）

### AC-111 改任一条件回到第 1 页；刷新保持；退出再登录为缺省

- 实际：在第 3 页（第 41–60 条）分别改状态、苗圃、寄养单号、客户电话、每页条数、排序，六次都回到第 1 页（地址中没有 `page`）；在第 3 页刷新后地址、控件与“第 41–60 条”不变；退出再登录后 `/orders` 为全部、每页 20、进园日从新到旧，详情页面包屑“寄养单”指向 `/orders`。
- 结论：**达标**
- 证据：`evidence/ac111-after-reload.png`、`evidence/ac111-after-relogin.png`、`evidence/paging-ui.json`（`ac111`）

### AC-112 进园日相同时按单号升序、刷新不变

- 实际：苗圃 A 中进园日同为 2026-12-10 的 `JY26TQAVXQ20007`、`…0008` 在两种进园日排序下都是 0007 在前，连续 3 次请求不变；批量单 `TQPAIN6-00001…` 同为 2026-12-01，两种方向下都按单号升序；苗圃 `TQEGQYC` 连续 3 次刷新顺序相同。
- 结论：**达标**
- 证据：`evidence/ac112-ties-api.json`、`evidence/ac3-list-NA-front-1440.png`、`evidence/sort-ac17-ui.json`（`ac112`）

### AC-115 从详情页“寄养单”返回保留条件、排序、每页条数与页码

- 实际：在 `?nursery=TQPAIN6&phone=1111&status=boarding&sort=checkin_asc&pageSize=50&page=2` 点第一行进入详情，再点面包屑“寄养单”，回到完全相同的地址，控件与“第 51–100 条”相同。
- 结论：**达标**
- 证据：`evidence/ac115-back-from-detail.png`、`evidence/paging-ui.json`（`ac115`）

### LF-001 列表列的顺序

- 预期：寄养单号、客户姓名、客户电话、苗圃、进园日、约定取回日、出园日、盆数、状态、进度、最近通知、查看。
- 实际：表头依次为“寄养单号、客户姓名、客户电话、苗圃、进园日、约定取回日、出园日、盆数、状态、进度、最近通知、（操作：查看）”，与原型 `qt-orders.html` 相同。
- 结论：**达标**
- 证据：`evidence/ac3-list-NA-front-1440.png`、`evidence/ac1-ac3-ui-text.json`（`thead`）

### LF-002 查询条件一行；电话不合要求时标红并写原因

- 实际：依次为苗圃下拉框、寄养单号输入框、客户电话输入框（提示文字“客户电话：11 位手机号或后四位”）、“查找”，有条件时另有“清除条件”；`phone=123` 时输入框红框、下方红字原因，与原型 `qt-orders.html#phone=123` 一致。手机宽 390 下电话框与“查找”换到下一行，都可见可点。
- 结论：**达标**
- 证据：`evidence/ac3-list-NA-front-1440.png`、`evidence/ac7-phone-invalid-123.png`、`evidence/ac3-list-NA-front-390.png`

### LF-003 排序与每页条数放在结果行右侧

- 实际：结果行左侧“共 n 张 · 第 a–b 张”与查找条件，右侧“排序 [进园日：从新到旧 ▾] 每页 [20 ▾] 条”，选项文字与规格一致；选“按状态”时下方一行排序说明。手机宽 390 下换行显示，两个下拉框完整可用。
- 结论：**达标**
- 证据：`evidence/ac3-list-NA-front-1440.png`、`evidence/ac11-sort-status-NA.png`、`evidence/lf003-sort-status-NA-390.png`

### LF-004 条件不合要求时的错误提示块

- 实际：表格位置为红色提示块，标题“列表条件不合要求”，逐条“{原因}（条件：{条件名}）”，不显示状态标签与表格。与原型 `qt-orders.html#per=30&sort=pickup&page=0` 相比，没有结果行中的排序、每页条数下拉框（已在自定事项中申报，按编码计划 6.1），也没有状态口径说明行（见“未申报的自定事项”第 1 条）。
- 结论：**达标**（检查点本身要求的标题、逐条原因与条件名、不显示状态标签与表格都满足）
- 证据：`evidence/ac17-combo.png`、`evidence/ac17-pageSize=30.png`

### LF-006 没有客户资料时显示“—”

- 实际：列表 `JY26TQAVXQ20008`、`…0011` 的客户姓名、电话两格为“—”；详情“客户”一块两项为“—”，下方说明“这张单还没有补录客户资料，按客户电话查不到。客户资料由运维补录，网页上不能填写。”，与原型 `qt-order.html#id=JY26LS0004` 一致。
- 结论：**达标**
- 证据：`evidence/lf006-detail-a8-nocustomer-1440.png`、`evidence/ac3-list-NA-front-1440.png`

### LF-009 详情页“客户”一块的位置

- 实际：在单号与状态标题（及操作按钮、作废权限提示）之下、状态进度与“寄养信息”之上，一块“客户”，两行“客户姓名”“客户电话”；与原型 `qt-order.html#id=JY27QS0039` 的位置一致。手机宽 390 下完整显示。
- 结论：**达标**
- 证据：`evidence/ac3-detail-a1-1440.png`、`evidence/ac3-detail-a1-390.png`

### AC2 续寄新单沿用原单客户资料

- 预期：前台对 `JY26TQAVXQ20010`（周敏 13755556666，待取）办理续寄，新单详情与列表的客户姓名、电话为“周敏 / 13755556666”。
- 实际：在续寄页填新约定取回日 2027-02-15、点“确认续寄”，跳到新单 `JY26TQAVXQ20013`；详情“客户”为周敏 / 13755556666，列表该行同样，并标“续自 JY26TQAVXQ20010”；按 13755556666 查出新旧两张。
- 结论：**达标**
- 证据：`evidence/ac116-renew-page-withCustomer.png`、`evidence/ac2-new-order-detail-withCustomer.png`、`evidence/ac2-new-order-list-withCustomer.png`、`evidence/ac2-phone-search-both-orders.png`、`evidence/renew-move-ui.json`

### AC4 一次性补录 10 行：8 行写入、2 行列出（细化：CSV 表头、按表格行号、首行汇总、不回显姓名电话）

- 做法：补录脚本在测试环境没有公开入口；按编码计划 7.4 经同一逻辑的 `POST /api/test/customer-backfills` 提交 CSV（表头“单号,客户姓名,客户电话”+10 行：第 6 行单号不存在，第 9 行电话 10 位，其余 8 行对应 8 张没有资料的单子）。
- 预期：输出“共 10 行数据：已写入 8 张单，未写入 2 行。”“未写入的行：”“第 6 行　{单号}　单号不存在”“第 9 行　{单号}　客户电话须为 11 位数字”，退出码 1；8 张单有资料、能按电话查到；第 9 行那张仍没有资料。
- 实际：`lines` 与预期逐字相同，`exitCode` 1，清单中没有姓名与电话；8 张单详情显示所补姓名电话，前台在列表按各自电话都只查出对应那 1 张（页面截图为 13711110005）；`JY26TQFK43H0009` 仍为“—”。
- 结论：**无法验证（测试缺口）**。可在公开入口看到的部分全部符合；原句的对象是“运维用补录脚本”，脚本本身（读文件、按字节判断 UTF-8、输出到终端、退出码）在测试环境没有入口，编码计划 8.3 第 2 条列为测试缺口，由 `tests-integration/customers.test.mjs` 第 3 项证明。
- 证据：`evidence/backfill-api.json`（`ac4`）、`evidence/ac4-list-after-backfill.png`、`evidence/ac4-phone-search-backfilled.png`

### AC12 主管有导出；文件七列表头、中文不乱码、每单一行（细化：.xlsx、文件名、工作表名、日期写法、苗圃代码、盆数为整数）

- 预期：主管列表标题右侧“导出 Excel”可用；下载文件名“寄养单_2026-12-29.xlsx”，工作表“寄养单”，第 1 行“单号、客户姓名、客户电话、苗圃、进园日、约定取回日、盆数”，没有第 8 列；日期 YYYY-MM-DD，苗圃为代码，盆数为数值整数。
- 实际：苗圃 `TQEGQYC`（45 张）导出：下载事件文件名 `寄养单_2026-12-29.xlsx`；解开 ZIP（6 个部件，CRC 校验通过）：`[Content_Types].xml`、`_rels/.rels`、`xl/workbook.xml`（一个工作表“寄养单”）、关系、样式与 `sheet1.xml`；第 1 行七个表头依次正确，没有 H 列；中文按 UTF-8 读出正常（如“客户44”）；45 行逐行与造数核对：单号、姓名、脱敏电话、苗圃代码、进园日、约定取回日（文本）、盆数（数值单元格 1/2/3）全部相符。
- 结论：**无法验证（测试缺口）**。除“能用 Excel 直接打开”外全部符合；测试环境与本 Pod 都没有 Excel（也没有 LibreOffice），文件结构检查不能代替用 Excel 打开。编码计划 8.3 第 4 条与假设 H-1 已写明由产品负责人在验收时用 Excel 打开核验留下的文件：`evidence/export-NE-45-寄养单_2026-12-29.xlsx`。
- 证据：`evidence/lf007-sup-list-NE-before-export.png`、`evidence/ac14-export-NE-done.png`、`evidence/export-45.json`、`evidence/export-NE-45-寄养单_2026-12-29.xlsx`

### AC13 前台不能导出（细化：按钮旁“只有主管可以导出”；直接请求时的说明）

- 实际：前台列表“导出 Excel”为 `disabled`，`aria-describedby` 指向“只有主管可以导出”，强行点击无反应；前台打开 `/exports/orders?nursery=TQAVXQ2` 显示“不能导出”“只有主管可以导出寄养单。当前登录的是前台账号，没有生成文件。”与“回到寄养单列表”（链接 `/orders?nursery=TQAVXQ2`），没有下载；前台直接请求 `GET /api/v1/exports/orders` 得 403 `forbidden`“只有主管可以导出寄养单。”，响应中没有任何寄养单数据。
- 结论：**达标**
- 证据：`evidence/ac13-front-list-export-disabled.png`、`evidence/ac13-front-direct-export-page.png`、`evidence/export-access-zero.json`（`ac13`）

### AC14 45 张、每页 20、在第 1 页时导出整份

- 预期：文件 45 行（不是 20 行），单号集合与屏幕三页合起来相同，先后相同。
- 实际：屏幕在第 1 页（20 行）时点导出，文件 45 行；与屏幕三页依次读出的 45 个单号逐个相同、顺序相同。另在苗圃 A 选“按状态”排序导出，11 行顺序与屏幕逐行相同。
- 结论：**达标**
- 证据：`evidence/export-45.json`（`compare`）、`evidence/ac14-export-NE-done.png`、`evidence/export-access-zero.json`（`ac14status`）、`evidence/export-NA-sortstatus-寄养单_2026-12-29.xlsx`

### AC15 导出文件中电话脱敏，页面不受影响

- 实际：文件“客户电话”列均为前 3 位 + `****` + 后 4 位（如 `139****0044`、`138****5678`）；在整个文件（全部部件）中搜索连续 11 位数字：0 处；导出接口响应中也没有完整号码（`customerPhoneMasked`，0 处 11 位数字）；导出后同一列表页仍显示完整号码 `13900000044`。
- 结论：**达标**
- 证据：`evidence/export-45.json`（`xlsx.elevenDigitRunsInFile`、`apiResp`、`pagePhonesSample`）、`evidence/export-5000.json`

### AC16 5000 张 60 秒内导出完成，进行中页面可操作（细化：按钮“正在导出…”不能再发起；进行中换条件不影响文件内容）

- 造数：`order-batches` 在苗圃 `TQDGMEX` 建 5000 张。
- 实际：
  - 不降速、不拦截：点“导出 Excel”到下载事件 0.5 秒，文件 5000 行、单号互不相同、都属该苗圃，电话全部脱敏；
  - 点击后按钮立即为“正在导出…”且不可用；进行中滚动（`scrollY` 882）、点“下一页”（129 毫秒变为第 21–40 条）、切到“已结束”标签、改电话条件都照常；文件内容仍是点击时的条件（5000 行）；整个过程没有长任务（`longtask` 0 条）；
  - CPU 降速 4 倍并把导出请求延迟 4 秒：同样的操作都在 0.2 秒内响应，按钮在此期间保持“正在导出…”，最终文件 5000 行，没有长任务；
  - CPU 降速 20 倍：进度条出现（已写入 1000 / 5000 行）后点“下一页”0.5 秒内到第 2 页，最长的长任务 177 毫秒；
  - 浏览器没有出现“页面无响应”。
- 结论：**达标**（数量与时限依据意图假设 A6：5000 张、60 秒）
- 证据：`evidence/export-5000.json`、`evidence/export-5000-throttle20.json`、`evidence/export-5000-progress.json`、`evidence/lf008-export-in-progress-5000.png`、`evidence/ac16-next-page-during-export.png`、`evidence/lf008-export-done-5000.png`

### AC18 未登录拿不到数据与文件，跳转登录页并提示

- 实际：未登录打开 `/orders?nursery=…` 与 `/exports/orders?nursery=…` 都 302 到 `/login?reason=required&next=…`（响应体为空），登录页提示“请先登录。登录后才能查看寄养单。”；`GET /api/v1/orders` 与 `GET /api/v1/exports/orders` 都 401，没有数据；没有下载。
- 结论：**达标**
- 证据：`evidence/ac18-unauth-orders-redirect.png`、`evidence/ac18-unauth-exports-redirect.png`、`evidence/export-access-zero.json`（`ac18`）

### AC-101 0 张时导出

- 实际：主管按电话 8888 查出 0 张，点导出：没有下载，状态块“没有可导出的单子：按当前条件（全部状态；全部苗圃；客户电话后四位 8888；排序：进园日从新到旧）查出 0 张寄养单，没有生成文件。”，按钮仍可用。
- 结论：**达标**
- 证据：`evidence/ac101-zero-export.png`、`evidence/export-access-zero.json`（`ac101`）

### AC-102 没有客户资料的单子在文件中两格为空

- 实际：`JY26TQEGQYC0039`、`…0028`、`…0017`、`…0006` 在文件中各有一行，客户姓名、客户电话两格为空（单元格不存在），其余五列照常；苗圃 A 导出中 `…0008`、`…0011` 同样。
- 结论：**达标**
- 证据：`evidence/export-45.json`、`evidence/export-access-zero.json`（`ac14status.rows`）

### AC-103 导出中打开详情或退出会取消

- 实际：把导出请求延迟 3 秒（测试一侧条件），点导出后打开第一行详情，等 6 秒没有下载；回到列表再点导出，正常下载 45 行。另一次在写入阶段（已写入 500 / 5000 行）点“退出”，到登录页后等 6 秒没有下载。
- 结论：**达标**
- 证据：`evidence/ac103-detail-after-leaving-export.png`、`evidence/ac103-after-logout.png`、`evidence/export-cancel-fail-5001.json`（`detail`、`logout`）

### AC-104 多于 5000 张照常导出

- 实际：苗圃 `TQDGMEX` 再建 1 张（共 5001 张），导出 0.2 秒得到 5001 行文件，页面没有“上限 / 缩小条件”一类提示。
- 结论：**达标**
- 证据：`evidence/ac104-export-5001-done.png`、`evidence/export-cancel-fail-5001.json`（`ac104`）、`evidence/export-5001-寄养单_2026-12-29.xlsx`

### AC-105 补录：已有资料不覆盖、重复单号、姓名为空或超长

- 实际：6 行 CSV 的输出为“共 6 行数据：已写入 1 张单，未写入 5 行。”，逐行“第 2 行　…0001　这张单已有客户资料，不覆盖”“第 3 行 / 第 4 行　…0002　同一单号在表格中出现多次（第 3、4 行），都不写入”“第 5 行（姓名只有空白）/ 第 6 行（51 字）　客户姓名为空或超过 50 个字”；原有资料仍为“原有客户 / 13822229999”，重复与姓名不对的单子仍没有资料，第 7 行写入。输出中没有姓名或电话。
- 结论：**达标**
- 证据：`evidence/backfill-api.json`（`ac105`）

### AC-106 补录文件表头不对时整个不写入

- 实际：表头“单号,姓名,电话”与只有两列的表头都输出“补录文件第一行须为“单号,客户姓名,客户电话”，没有写入任何单子。”，退出码 1，表中那张单仍没有资料。
- 结论：**达标**（非 UTF-8 文件的判断只在脚本中，属编码计划 8.3 的测试缺口，不在本条原句内）
- 证据：`evidence/backfill-api.json`（`ac106`）

### AC-107 用转苗圃停用的原单号补录

- 实际：`JY26TQGXC170007` 转到苗圃 A 改为 `JY26TQAVXQ20012` 后，用原单号补录：“第 2 行　JY26TQGXC170007　单号 JY26TQGXC170007 已转苗圃改为 JY26TQAVXQ20012，请按新单号补录”，新单号仍没有资料；同一表格的另一行照常写入。
- 结论：**达标**
- 证据：`evidence/backfill-api.json`（`ac107`）

### AC-108 已结束、已作废的单子照常补录

- 实际：出园结算后的 `…0009`（已结束）与作废后的 `…0010`（已作废）补录输出“共 2 行数据：已写入 2 张单，未写入 0 行。”、退出码 0，两张详情显示所补资料，按后四位 0020 查得到已作废那张。
- 结论：**达标**
- 证据：`evidence/backfill-api.json`（`ac108`）

### AC-109 没有资料的单子按电话查不到；它续出的新单同样显示“—”

- 实际：对没有资料的 `JY26TQAVXQ20011` 续寄，续寄页“客户（沿用原单）”写“原单没有客户资料，续寄出的新单同样没有。”；新单 `JY26TQAVXQ20014` 详情与列表的姓名、电话都是“—”。按 0000、0001、1000、1111、1234、5678、6666、8888、9999 与两个完整号码查询，结果中都没有 8 张无资料单子中的任何一张（抽查，不能穷举所有号码）。
- 结论：**达标**
- 证据：`evidence/ac116-renew-page-noCustomer.png`、`evidence/ac2-new-order-detail-noCustomer.png`、`evidence/ac2-new-order-list-noCustomer.png`、`evidence/ac109-and-misc.json`

### AC-110 转苗圃换号后客户资料不变

- 实际：孙悦（13911112222）的 `JY26TQAVXQ20009` 转到苗圃 B 改为 `JY26TQBTJ5K0003`；新单号详情“客户”为孙悦 / 13911112222，按 13911112222 查出这张（新单号）。
- 结论：**达标**
- 证据：`evidence/ac110-moved-detail.png`、`evidence/ac110-moved-phone-search.png`、`evidence/renew-move-ui.json`（`ac110`）

### AC-116 / LF-010 续寄页“客户（沿用原单）”

- 实际：续寄页有区域“客户（沿用原单）”，列出“客户姓名 周敏”“客户电话 13755556666”，下方“续寄产生的新单沿用原单的客户姓名和电话，这里不能修改。”；区域内没有输入框（页面上的输入框只有续寄日与新约定取回日，其余为只读）。位置在“新单”一块下方，原型画在右侧——这一偏离已在自定事项中申报并写明理由（现有新单是占满整行的两栏表单，并排会挤压）。手机宽 390 下完整显示。
- 结论：AC-116 **达标**；LF-010 **达标**（内容全部符合；位置差异属已申报、有理由的偏离，按本步骤规则不判不达标，交验收确认）
- 证据：`evidence/ac116-renew-page-withCustomer.png`、`evidence/proto-qt-renew.png`、`evidence/lf010-renew-page-390.png`、`evidence/renew-move-ui.json`

### AC-117 服务日志中没有客户姓名与完整电话

- 做法：在本轮全部操作（经造数入口登记与补录、按电话查、详情、续寄、导出 5000 张等）之后，读平台提供的测试环境服务日志（`QA_SERVICE_LOGS_DIR`，`status: ok`，8914 行，10:55–11:09 UTC，覆盖本轮操作时段），搜索本轮用到的 25 个姓名与 21 个完整号码、`phone=`、`customerName`、`customerPhone` 以及任意 1 开头的连续 11 位数字。
- 实际：全部 0 处。日志只有 `http.request`（方法、路由模板、状态码、耗时）、`auth.login`、启动事件，没有查询串。
- 结论：**达标**（运维脚本在服务容器内另起进程，它们的终端输出不在服务日志里，本轮没能执行脚本；脚本输出不回显姓名电话由造数入口的 `lines`/`message` 佐证）
- 证据：`evidence/ac117-service-logs-scan.json`

### AC-118 导出出错时不下载、提示、按钮恢复

- 做法：在浏览器一侧让导出请求返回 500、断开连接、返回不完整的数据（测试一侧条件）。
- 实际：三种情况都没有下载，状态块分别为“导出没有完成：系统出错了。/ 网络连接出错。/ 返回的数据不完整。没有下载文件，可以再导出一次。”，按钮恢复为“导出 Excel”且可用；取消拦截后再点导出正常下载。
- 结论：**达标**
- 证据：`evidence/ac118-export-fail-500.png`、`evidence/ac118-export-fail-abort.png`、`evidence/ac118-export-fail-badshape.png`、`evidence/export-cancel-fail-5001.json`

### LF-007 标题行的导出按钮与说明

- 实际：主管：标题“寄养单”右侧主要按钮“导出 Excel”，旁边“导出当前查询结果的全部 45 张单，不只是这一页”；前台：同一位置不可用的“导出 Excel”与“只有主管可以导出”。与原型 `zg-orders.html`、`qt-orders.html` 一致；手机宽 390 下按钮与说明在标题下方，可见可点。
- 结论：**达标**
- 证据：`evidence/lf007-sup-list-NE-before-export.png`、`evidence/ac3-list-NA-front-1440.png`、`evidence/lf007-008-sup-list-390.png`、`evidence/proto-zg-orders.png`

### LF-008 导出状态块

- 实际：进行中标题行下方“正在导出 5000 张寄养单”、进度条（1000/5000）与“已写入 1000 / 5000 行。……”，按钮“正在导出…”；完成后“导出完成：寄养单_2026-12-29.xlsx，共 5000 行数据”；0 张时“没有可导出的单子……”。与原型 `zg-orders.html#demo=5000`、`#phone=8888` 一致。
- 结论：**达标**
- 证据：`evidence/lf008-export-in-progress-5000.png`、`evidence/lf008-export-done-5000.png`、`evidence/ac101-zero-export.png`、`evidence/proto-zg-5000.png`、`evidence/proto-zg-8888.png`

### LF-011 前台直接请求导出的页面

- 实际：标题“不能导出”，红色提示“只有主管可以导出寄养单。当前登录的是前台账号，没有生成文件。”，下面按钮样式的“回到寄养单列表”；与原型 `export-denied.html` 一致。手机宽 390 下完整显示。
- 结论：**达标**
- 证据：`evidence/ac13-front-direct-export-page.png`、`evidence/lf011-front-direct-export-390.png`、`evidence/proto-export-denied.png`

### LF-012 导出文件用 Excel 打开时的样子

- 实际：文件中一个名为“寄养单”的工作表，第 1 行七列表头（加粗、冻结首行），客户电话列为 `138****5678` 的样子（结构检查）。没有 Excel，无法看到“用 Excel 打开时”的样子。
- 结论：**无法验证（测试缺口）**：编码计划 8.3 第 4 条；验收时请产品负责人用 Excel 打开 `evidence/export-NE-45-寄养单_2026-12-29.xlsx` 或 `evidence/export-NA-sortstatus-寄养单_2026-12-29.xlsx` 确认。
- 证据：`evidence/export-45.json`、`evidence/export-NE-45-寄养单_2026-12-29.xlsx`、`evidence/proto-export-preview.png`

## 未申报的自定事项

1. **列表条件不合要求时不显示状态口径说明行。** 原型 `qt-orders.html#per=30&sort=pickup&page=0`、`#phone=123` 在错误提示上方保留“状态按 新口径（第 2 版……）判断……”一行；实现中这一行与状态标签一起不显示，只剩标题行、查询条件一行与错误提示块。规格 LF-004 只要求“不显示状态标签与表格”，自定事项只申报了“不显示结果行中的排序、每页条数下拉框”。出自编码计划 6.1“条件不合要求”一条（“不显示状态标签、结果行与表格，只保留查询条件一行”）。证据：`evidence/ac17-combo.png`、`evidence/proto-bad-params.png`。
2. **主管直接打开导出地址会就地导出并下载。** 主管打开 `/exports/orders?nursery=…&pageSize=50&page=2` 时，页面标题“导出寄养单”，写明条件后立即导出并下载整份文件（45 行），给出“导出完成”与“回到寄养单列表”；地址上 `pageSize=abc` 时先在页面上列出“每页条数只能是 20、50、100（条件：每页条数）”并且不导出。规格只写了前台（FR-041）与未登录（FR-042）直接请求时的结果，原型只画了前台的拒绝页；主管直接请求的行为出自编码计划 6.3 与第 12 节 D-15。证据：`evidence/sup-direct-export-page-1440.png`、`evidence/sup-direct-export-bad-param.png`、`evidence/ac109-and-misc.json`（`supDirect`、`supDirectBad`）。

## 观察（不影响判定）

- 手机竖屏 390：列表页整体没有横向滚动，表格与状态标签在卡片内横向滚动；结果行右侧的查找条件标签贴住卡片右边缘（`evidence/ac3-list-NA-front-390.png`）。属没有出处的观感，只记录。
- 导出完成提示中的脱敏示例固定写“如 138****5678”，与本次文件中实际号码无关（`evidence/lf008-export-done-5000.png`）。
- 不降速时 5000 张导出约 0.5 秒、5001 张约 0.2 秒，远低于 60 秒。
- 页面上的日期“12 月 29 日 作废”“12 月 10 日 出园结算”等写法与现状一致。

## 冒烟的挑选与确认

- 候选（本次端到端用例中的主路径，命令按实现报告中的用例标题过滤，单独运行时间短）：
  - 按客户电话查询（完整号码与后四位、命中标记、计数）：`npm ci && npx playwright test e2e/list-query.spec.mjs -g "AC5、AC6、AC-114、AC-113"`
  - 主管导出 45 张（整份、顺序、表头、脱敏、无资料两格为空）：`npm ci && npx playwright test e2e/export.spec.mjs -g "AC12、AC14、AC15、AC-102"`
  - 说明：本工作区副本中没有 `e2e/` 目录，过滤用的标题取自实现报告“怎么证明”一节的引文，未能对着用例文件核对。
- 更新确认：`SMK-003`（作废主流程）——本次需求确实有意把列表默认排序改为进园日从新到旧（意图“范围”5、规格 FR-033），原用例“作废单排在已结束之后”的断言只在“按状态”排序下成立，前置条件含义随之改变；本轮亲手核对了“按状态”排序下已作废排在已结束之后（AC11）。确认更新，命令不变：`npm ci && npx playwright test e2e/void.spec.mjs`。
- 去掉：无。

## 汇总

| 结论 | 条目 |
| --- | --- |
| 达标（45） | AC2、AC3、AC5、AC6、AC7、AC8、AC9、AC10、AC11、AC13、AC14、AC15、AC16、AC17、AC18、AC19（16 条）；AC-101～AC-118（18 条）；LF-001～LF-011（11 条） |
| 不达标 | 无 |
| 无法验证（测试缺口，4） | AC1（登记脚本命令行没有公开入口）、AC4（补录脚本命令行没有公开入口）、AC12（没有 Excel，不能亲手确认“用 Excel 直接打开”）、LF-012（同上） |

- 这 4 条中能经公开入口看到的部分都符合，详见各条；它们都是已批准编码计划 8.3 预先列出的测试缺口，交验收（G4）由产品负责人确认，其中 AC12、LF-012 请用 Excel 打开 `evidence/` 下留下的 .xlsx。
- 造数已在测完后经 `DELETE /api/test/nurseries/{code}` 清理（8 个测试苗圃，共 5205 张单），见 `evidence/cleanup.json`。
- 依赖假设的条目：AC16（意图假设 A6：5000 张、60 秒）。

