# 测试报告：月度对账（财务和苗圃主管）

- 轮次：第 1 轮，`verificationScope: full`（`recheck.items` 为空，全部条目都验）。
- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 web，候选提交 33c4bdf454fd），浏览器为 Playwright 驱动的 Chromium，临时脚本在仓库外（`/workspace/agent/work`），用完即弃。
- 测试身份：`test-verify-qiantai`（前台）、`test-verify-zhuguan`（主管，所属苗圃 TVQS）、`test-verify-zhuguan-wu`（主管，没有所属苗圃）、`test-verify-caiwu`（财务）；四个账号都能登录（`evidence/env-accounts.json`）。
- 业务日期：用测试时钟 `X-Test-Now` 控制（浏览器上下文同样带此请求头）；查看对账单时“今天”为 2027-07-05（与原型演示的“今天”相同）。
- 造数：只经公开接口与可测性约定中的造数入口，在测试苗圃 `TVQS`、`TVLS`、`TVBG` 中造数（步骤见 `evidence/seed-steps.md`）。

## 要判定的条目

- 意图验收标准：AC1～AC13（规格第 5.1 节的细化一并判定）。
- 规格新增验收标准：AC-101～AC-115。
- 观感检查点：LF-001～LF-014。

## 逐条结论

### AC1 财务选苗圃、月份，逐单一行单号与应收，末尾应收合计 = 各行相加（高风险：金额合计）

- 预期（先算）：TVQS 2027 年 1 月收 9 张：JY26TVQS0002 164.0（33 天，其中第 1 版代管 8 天：4×25+8×8）、JY26TVQS0003 144.0、JY27TVQS0001 20.0（7 天扣暂停 3 天 = 4 天×5）、JY27TVQS0004 130.0、JY27TVQS0008 40.0、JY27TVQS0009 45.0、JY27TVQS0011 100.0、旧单号 TVQS-00901 10.0、TVQS-00902 12.0，合计 665.0；6 月 8 张合计 507.7；2 月 2 张（出园 155.0、续寄原单 195.0）合计 350.0；TVLS 1 月 33.0。合计行写“合计（9 张；断号行不计入）”。
- 操作：财务登录，打开“对账单”，选 TVQS 与各月份（浏览器业务日期 2027-07-05）。
- 实得：与预期逐行相同；合计行“合计（9 张；断号行不计入）… 665.0”；旧单号两张在内；6 月 507.7、2 月 350.0（含续寄原单）、TVLS 1 月 33.0；各月逐行相加与合计一致。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`、`evidence/statement-TVQS-2027-02-fin-1440.png`、`evidence/api-statement-TVQS-2027-01.json`、`evidence/AC1-AC2-AC4-rows-vs-settlement.json`（`rowsSum` 与 `statementTotal`）。

### AC2 对账单上每张单的应收 = 这张单“出园结算”页的合计（高风险）

- 预期：每一行应收与 `GET /api/v1/orders/{id}/settlement` 及出园结算页上的“合计”相同。
- 操作：对 6 张对账单（TVQS 2026-12、2027-01、02、06；TVLS 01、06）共 28 行逐行比对接口；页面上从 1 月对账单点单号 JY27TVQS0004 打开结算页（合计 130.0 元，与行内 130.0 相同）；打开 JY27TVQS0012 结算页（合计 88.7 元，与 6 月对账单行内 88.7 相同）。
- 实得：28 行全部相同（`equal: true`）；点单号打开的正是 `/orders/JY27TVQS0004/settlement`。
- 结论：**达标**。
- 证据：`evidence/AC1-AC2-AC4-rows-vs-settlement.json`、`evidence/AC2-settlement-page-JY27TVQS0004-from-statement-1440.png`、`evidence/AC2-settlement-page-JY27TVQS0012-1440.png`。

### AC3 归月：1-31 出园、2-2 确认的单在 1 月不在 2 月；2-10 续寄的原单在 2 月；未结算、作废的不计入（含细化：补登标记与上方提示）

- 预期：JY27TVQS0004（出园日 2027-01-31，测试时钟 2027-02-02 确认）在 1 月对账单，行内标“2 月 2 日补登”，上方提示 1 张补登并写单号、出园日与确认日期；不在 2 月对账单；JY27TVQS0006（续寄日 2027-02-10）在 2 月，写“续寄 · 2027 年 2 月 10 日 续成 JY27TVQS0010”；作废的 JY27TVQS0002、未结算的 JY27TVQS0003/0010 只以断号行出现、不计入；当天确认的单不标补登。
- 实得：全部如预期。1 月上方提示“本月有 1 张月底后补登的单子……JY27TVQS0004　出园 2027 年 1 月 31 日，2027 年 2 月 2 日确认”；2 月对账单只有 0005、0006 两行，合计 350.0；其余行没有补登标记。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/statement-TVQS-2027-02-fin-1440.png`、`evidence/api-statement-TVQS-2027-01.json`（`lateEntries`、`late`）、`evidence/AC1-AC2-AC4-rows-vs-settlement.json`。

### AC4 逐单拆开五项与暂停天数，五项相加 = 应收（高风险：计算）

- 预期（第 2 版算例）：
  - 算例 1（JY27TVQS0012：40/6.35 + 25/3.15，7 天）：普通 66.50、大盆 22.225、加价 0.00、保底 0 天 · 0.00、取整差 -0.025，应收 88.7。
  - 算例 3（JY27TVQS0014：25/3.15，1 天）：普通 3.15、保底“2 天 · 6.30”、取整差 0.05，应收 9.5。
  - 算例 2 原文（一盆 40/10.00，2 个普通日 + 1 个代管日，应收 60.0）在业务规则下造不出来：第 2 版代管最早从约定取回日后第 6 个养护日起，而约定取回日不能早于进园日，所以有代管日的单至少 6 个养护日。改用同一单价的等价单 JY27TVQS0013（40/10.00，约定取回日 = 进园日，5 个普通日 + 1 个代管日）：按同一公式预期普通 10×6 = 60.00、大盆 10×0.5×6 = 30.00、代管加价 10×1.5×1 = 15.00、应收 105.0。
  - 第 1 版 38 厘米盆（JY27TVQS0008，出园 2027-01-15）：大盆多出来的 0.00。
  - 暂停：JY27TVQS0001 参展暂停扣掉 3 天。
- 实得：与预期逐项相同（页面显示 66.50 / 22.225 / -0.025 / 88.7；3.15 / 2 天 · 6.30 / 0.05 / 9.5；60.00 / 30.00 / 15.00 / 105.0；38 厘米盆 0.00；3 天）。28 行逐行核对五项相加 = 应收（`fiveItemsSum_equals_total: true`）；6 月合计行 396.65 + 89.725 + 15.00 + 6.30 + 0.025 = 507.7。
- 结论：**达标**（算例 2 以等价单验证，见 `assumptions`）。
- 证据：`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`、`evidence/api-statement-TVQS-2027-06.json`、`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/AC1-AC2-AC4-rows-vs-settlement.json`。

### AC5 系统单号按年份分段、从小到大，旧单号在后（含细化：分段标题）

- 预期：1 月对账单先“2026 年系统单号（JY26TVQS0001 起）· 本月 JY26TVQS0002 ～ JY26TVQS0003”，再“2027 年系统单号（JY27TVQS0001 起）· 本月 JY27TVQS0001 ～ JY27TVQS0011”，最后“旧单号（不做断号判断）”，旧单号按单号从小到大（TVQS-00901 在 TVQS-00902 之前，虽然 00902 先建）。
- 实得：与预期相同；2026 年段最小号为 0002，0001（12 月结算）没有出现断号行。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/api-statement-TVQS-2027-01.json`。

### AC6 断号行（含细化）

- 预期：1 月 2027 段 0001～0011 之间：0002 作废（2027 年 1 月 8 日、核验主管、原因“客户取消”，红色醒目、⚠）、0003 尚未结算（当前状态：代管）、0005/0006 在其他月份结算（2027 年 2 月，可点开 2 月对账单）、0007 号码未使用、0010 尚未结算；TVLS 1 月 0002 转苗圃停用（2027 年 1 月 8 日，改为 JY27TVQS0009）；最小号之前、最大号之后没有断号；断号行带删除线、没有金额、不计入合计；旧单号没有断号行。
- 实得：全部如预期；点 0005 行的“2027 年 2 月”打开 `/statements?nursery=TVQS&month=2027-02`，标题“TVQS · 2027 年 2 月 对账单”；6 月对账单的作废断号 0020 同样醒目；合计不含断号行。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/statement-TVLS-2027-01-fin-1440.png`、`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`、`evidence/api-statement-TVQS-2027-01.json`。

### AC7 一起结账（前台、主管各一次；含细化）（高风险：核心流程、金额）

- 预期：出园日 2027-06-20。JY27TVQS0015（30/4.00，进园 06-01，19 天）76.0；JY27TVQS0016（40/5.00，大盆，进园 06-05，15 天 × 7.50）112.5；组总额 188.5；标识 HJ270620TVQS01（同苗圃同日第一组）；同日第二组为 …02。两张单都变为已结束；每张的结算与单独按 06-20 出园的预览相同；结果页写标识、各单应收、组总额、结算明细链接；结算明细页与详情页显示标识、同组单号与组总额；对账单上两行带同一标识、“2 张共 188.5 元”，表下“本月一起结账”列出该组；单独结账的单没有标识。
- 操作：前台在 JY27TVQS0015 的“登记出园”页勾选 JY27TVQS0016，预览写“一起结账 2 张，各单应收相加 188.5 元”，按钮“确认 2 张一起出园并结算”，确认；主管在 JY27TVQS0022 的页面勾选 JY27TVQS0023 确认（各 40.0，组总额 80.0）。确认前用 `checkout-preview?checkOut=2027-06-20` 取各单单独出园的结算。
- 实得：前台得到结果页 `/checkout-groups/HJ270620TVQS01`（“已一起结账：2 张单都已结束……188.5 元”，各单 76.0、112.5 与“查看结算明细”链接）；主管得到 HJ270620TVQS02（80.0）。四张单状态“已结束”、出园日 06-20；保存的结算与单独出园预览逐项相同（只差 `kind`）；结算明细页、详情页有蓝色说明条“这张单与 JY27TVQS0016 一起结账，标识 HJ270620TVQS01，这一组的总额 188.5 元”；单独结账的 JY27TVQS0012 没有说明条、`group` 为 null；6 月对账单上两组各带标识与“2 张共 x 元”，点标识同组标亮，表下两组的式子“76.0 + 112.5 = 188.5”“40.0 + 40.0 = 80.0”。另外两组同时提交同一组：一个 201、一个 409；同时提交同苗圃同日的两个不同组：得到 TVLS01 之后的 02、03，不撞号。
- 结论：**达标**。
- 证据：`evidence/AC7-front-G1G2-checkout-ticked-1440.png`、`evidence/AC7-front-G1G2-result-page-1440.png`、`evidence/AC7-sup-G9G10-checkout-ticked-1440.png`、`evidence/AC7-sup-G9G10-result-page-1440.png`、`evidence/AC7-AC109-api-compare.json`、`evidence/AC7-LF013-settlement-JY27TVQS0015-1440.png`、`evidence/AC7-LF013-detail-JY27TVQS0016-1440.png`、`evidence/AC7-single-settlement-JY27TVQS0012-no-banner-1440.png`、`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`、`evidence/AC7-concurrent-group-submits.json`。

### AC8 不能勾进一起结账的单（含细化）（高风险：每类无效输入）

- 预期：JY27TVQS0015（电话 13900001111）的出园页：不同苗圃的 JY27TVLS0004 列出但不可勾，写“苗圃不同（TVLS），不能一起结”；电话不同的 JY27TVQS0017 与没有客户资料的 JY27TVQS0018 不出现；已结算 JY27TVQS0019、已作废 JY27TVQS0020 不在表里，只在表下一句话中；没有客户资料的 JY27TVQS0018 打开出园页写“只能单独出园”；勾选出园日落在暂停中的 JY27TVQS0021 时确认按钮不可用并写原因；直接提交每一类，409、整次不生效、哪张都不结算。
- 实得：全部如预期。页面：JY27TVLS0004 灰色禁用并写原因；表下“这位客户另有 JY27TVQS0019（已结算）、JY27TVQS0020（已作废），已结算或已作废的单子不能一起结。”；勾 0021 后红框“这次一起结账不能办理……JY27TVQS0021：盆栽还在参展暂停中（6 月 18 日外出，6 月 22 日回园）……”，按钮“确认 2 张一起出园并结算”为禁用；0018 的出园页写“这张单没有客户资料，不能和其他单子一起结账，只能单独出园。客户资料由运维补录。”。接口：不同电话、不同苗圃、没有客户资料（作为其他单、作为本单）、已结算、已作废、暂停中、三张混合共 8 种提交都是 409 `group_checkout_rejected` 并逐张写原因；之后 0015、0016、0017、0018、0021、TVLS0004 仍未结算、没有标识，0015 没有结算（404）。
- 结论：**达标**。
- 证据：`evidence/AC8-checkout-G1-initial-1440.png`、`evidence/AC8-checkout-G1-tick-paused-G8-1440.png`、`evidence/AC8-checkout-G5-no-customer-1440.png`、`evidence/AC8-api-rejections.json`。

### AC9 导出 .xlsx 能用 Excel 打开，内容与屏幕逐项相同（含细化）

- 预期：文件名“对账单_TVQS_2027-06.xlsx”等；只有工作表“对账单”；第 1、2 行苗圃、月份、导出时间、导出人；第 4 行 17 列表头加粗、冻结（`A5`）；分段行、断号行位置与屏幕相同；末行合计；日期为 `YYYY-MM-DD` 文本，金额与天数为数值，拆分保留实际位数（22.225、-0.025），应收一位小数格式；作废原因红色加粗；没有客户姓名、电话、邮箱。
- 操作：财务在 TVQS 2027-01、02、03（空月）、06 点“导出 Excel（.xlsx）”，主管在 TVQS 2027-06 导出；用浏览器下载事件取得文件，读出全部单元格，与导出时页面表格逐行逐格比较（单号、结算种类、五项、保底天数与金额、暂停天数、应收、一起结账标识与组总额、断号原因与说明、分段行、合计）。
- 实得：文件名、工作表、标题行、表头、冻结、类型与数字格式（`0.00########`、应收 `0.0`）、作废原因红色加粗、合计行均如预期；5 个文件与页面逐行比较 0 处不同；文件中找不到任何 11 位手机号、邮箱与所造客户姓名。页面导出后提示“已导出 对账单_TVQS_2027-01.xlsx：9 张单、6 行断号、应收合计 665.0 元。文件中没有客户姓名与电话。”。
- 未能做到的：本环境没有 Excel（也没有其他办公软件），“用 Excel 打开”无法亲手验证；文件可由 openpyxl 正常读出。按编码计划第 8.3 节，这一点是测试缺口，请验收时用 Excel 打开 `evidence/AC9-fin-TVQS-2027-06-对账单_TVQS_2027-06.xlsx` 确认（含显示位数）。
- 结论：**无法验证**（测试缺口；其余各项都已验证相同）。
- 证据：`evidence/AC9-fin-TVQS-2027-01-对账单_TVQS_2027-01.xlsx`、`evidence/AC9-fin-TVQS-2027-06-对账单_TVQS_2027-06.xlsx`、`evidence/AC9-sup-TVQS-2027-06-对账单_TVQS_2027-06.xlsx`、`evidence/AC9-fin-TVQS-2027-02-对账单_TVQS_2027-02.xlsx`、`evidence/AC9-fin-TVQS-2027-03-empty-对账单_TVQS_2027-03.xlsx`、对应的 `*.parsed.txt`、`evidence/AC9-screen-table-*.json`、`evidence/AC9-compare-*.json`、`evidence/AC9-fin-TVQS-2027-01-after-export-1440.png`。

### AC10 财务能看能导出对账单、能看寄养单，不能办理（含细化）（高风险：权限）

- 预期：财务能查看、导出任一苗圃对账单（AC1～AC9 已用财务账号做过 TVQS、TVLS、TVBG）；能打开列表与详情；详情上登记出园、办理续寄、转苗圃、作废按钮禁用并写只读说明，没有记通知表单、暂停与转待处置操作，结算明细可看；列表“导出 Excel”不可用；直接打开 8 个办理页只显示“财务账号不能办理寄养单业务。”；直接提交 10 种写操作都被拒绝，单子不变。
- 实得：全部如预期。列表上方蓝条“财务账号可以查看所有苗圃的寄养单（只读），不能办理寄养单业务。”，“导出 Excel”禁用并注“只有主管可以导出”；详情四个按钮禁用、说明“财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃。”，页面上没有表单；已结束单的“查看结算明细”可打开；8 个办理页都只显示拒绝说明与“返回单子详情”；10 种写操作都是 403“财务账号不能办理寄养单业务。”，寄养单导出 403；涉及的 4 张单前后详情逐字相同。
- 结论：**达标**。
- 证据：`evidence/AC10-LF014-finance-orders-list-1440.png`、`evidence/AC10-LF014-finance-order-detail-JY27TVQS0003-1440.png`、`evidence/AC10-finance-direct-checkout-1440.png`（及 `-renew`、`-transfer`、`-pauses-new`、`-pauses-1-edit`、`-pauses-1-revoke`、`-void`、`-move` 同名截图）、`evidence/AC10-finance-api-writes.json`。

### AC13 查看或导出前后结算明细不变（高风险：数据安全）

- 预期：28 张已结算单的结算接口响应在查看与导出前后完全相同；结算明细页显示相同。
- 操作：在 AC2 核对与全部导出之前取全部 40 张单的结算响应；之后查看 6 个苗圃月份、导出 5 次，再取一次比较；结算页 JY27TVQS0012 在导出前后各截一次。
- 实得：40 张单（28 张有结算）前后 0 处不同；结算页前后都是“合计 88.7 元”，逐盆明细相同。
- 结论：**达标**。
- 证据：`evidence/AC13-settlements-before.json`、`evidence/AC13-settlements-after-view-export.json`、`evidence/AC13-compare.json`、`evidence/AC2-settlement-page-JY27TVQS0012-1440.png`、`evidence/AC13-settlement-page-JY27TVQS0012-after-exports-1440.png`。

### AC11 所属苗圃为 QS 的主管只看本苗圃；他苗圃看不到；其他功能不变（含细化）（高风险：权限）

- 预期（测试苗圃 TVQS 代替 QS）：核验主管打开对账单缺省 TVQS、2027 年 6 月，苗圃不可改；能导出 TVQS；用地址打开 TVLS 显示“只能查看本苗圃的对账单”与“查看 TVQS 的对账单”链接，导出不可用，接口 403 不带任何单子与金额；直接打开 `/statements/export?nursery=TVLS…` 不生成文件；没有所属苗圃的主管看到“看不到任何苗圃的对账单”、请联系运维，不能导出；主管在列表（全部苗圃）、详情、寄养单导出、作废、转待处置上照旧，不受所属苗圃限制。
- 实得：全部如预期。主管页面苗圃一栏只有 TVQS 并注“只能查看本苗圃（TVQS）”，6 月数据与财务看到的相同（507.7）；导出得到 `对账单_TVQS_2027-06.xlsx`，与屏幕逐格相同；TVLS 页面为锁图标卡片，导出按钮禁用，接口 403 `other_nursery`（另试 `month=1999-01` 也是 403，没有数据）；直接导出 TVLS 页“不能导出……没有生成文件。”，没有下载事件；没有所属苗圃的主管页面、地址带 TVQS 时、直接导出时都只看到说明，接口 403 `no_nursery`。主管的寄养单列表苗圃筛选有 TVBG、TVLS、TVQS；打开 TVLS 的单详情、在页面上作废 TVLS 的单 JY27TVLS0011 成功；导出寄养单得到 `寄养单_2027-07-05.xlsx`（电话已脱敏，如 139****2222）；造数时主管作废 TVQS 两张单、转待处置一张单均成功。
- 结论：**达标**（“和本次之前相同”按系统现状描述的行为对照）。
- 证据：`evidence/AC11-AC102-sup-statements-default-1440.png`、`evidence/AC11-sup-other-nursery-TVLS-1440.png`、`evidence/AC11-sup-export-other-nursery-TVLS-1440.png`、`evidence/AC11-sup-export-own-TVQS-1440.png`、`evidence/AC9-sup-TVQS-2027-06-对账单_TVQS_2027-06.xlsx`、`evidence/AC9-compare-sup-TVQS-2027-06.json`、`evidence/AC11-sup-no-nursery-statements-1440.png`、`evidence/AC11-sup-no-nursery-statements-TVQS-1440.png`、`evidence/AC11-sup-no-nursery-export-1440.png`、`evidence/AC11-AC12-pages-and-api.json`、`evidence/AC11-sup-existing-functions.json`、`evidence/AC11-sup-detail-other-nursery-JY27TVLS0011-1440.png`、`evidence/AC11-sup-void-other-nursery-JY27TVLS0011-1440.png`、`evidence/AC11-sup-orders-export-寄养单_2027-07-05.xlsx`、`evidence/seed-api-log.json`。

### AC12 前台打不开对账单（含细化）（高风险：不该看到的信息）

- 预期：前台顶栏没有“对账单”；打开 `/statements`（带不带条件）只显示“不能查看对账单”；打开 `/statements/export` 显示“不能导出”、没有下载；接口一律 403，不含单子与金额；未登录跳登录页。
- 实得：前台顶栏只有“寄养单”；三种地址都只显示锁图标说明“对账单只有财务和苗圃主管可以查看。当前登录的账号看不到任何对账单中的单子与金额。”与“回到寄养单列表”；导出页“不能导出……没有生成文件。”，没有下载事件；接口带缺省、合法条件、不合要求的条件都是 403 `role`，响应中没有 `sections` 与金额；未登录打开三个新页面都 302 到登录页（`next` 保留原地址），接口 401。
- 结论：**达标**。
- 证据：`evidence/AC12-LF001-front-orders-nav-1440.png`、`evidence/AC12-LF008-front-statements-1440.png`、`evidence/AC12-front-statements-TVQS-1440.png`、`evidence/AC12-front-export-1440.png`、`evidence/AC11-AC12-pages-and-api.json`、`evidence/ER7-unauthenticated-redirects.txt`。

### AC-101 可选月份与不合要求的月份

- 预期：财务（今天 2027-07-05，最早结算 2026-12-15）月份选项 2026 年 12 月～2027 年 7 月，7 月标“本月”，没有 8 月；地址 `month=2027-08` 提示“月份不合要求”（晚于本月）、`1999-12` 提示早于最早有结算的月份，写可选范围，不显示单子与金额，导出不可用。
- 实得：选项正是 8 个月，“2027 年 7 月（本月）”在首位；两种地址都只显示红框“月份不合要求：晚于本月（可选 2026 年 12 月至 2027 年 7 月）（条件：月份）”/“……早于系统中最早有结算的月份……”，没有表格与金额，导出按钮禁用，接口 400 并指明 `month`。
- 结论：**达标**。
- 证据：`evidence/AC-101-108-future-1440.png`、`evidence/AC-101-108-before-first-1440.png`、`evidence/AC-101-102-108-results.json`。

### AC-102 缺省苗圃与月份

- 预期：财务缺省为苗圃代码顺序第一个（现有 TVBG、TVLS、TVQS → TVBG）、上个月 2027-06；核验主管缺省 TVQS、2027-06。
- 实得：财务打开 `/statements` 选中 TVBG、2027 年 6 月；主管选中 TVQS、2027 年 6 月。
- 结论：**达标**。
- 证据：`evidence/AC-102-finance-default-1440.png`、`evidence/AC-101-102-108-results.json`（`defaultFinance`）、`evidence/AC11-AC102-sup-statements-default-1440.png`。

### AC-103 本月截至今天

- 预期：TVQS 2027 年 7 月（本月）写明截至今天 2027 年 7 月 5 日、之后结算的还会加进来；7 月 3 日出园的 JY27TVQS0026（待处置后出园，2.00/天，69 天，其中加价 58 天：2×69 + 2×58 = 254.0）在内。
- 实得：提示“本月还没有结束，对账单截至今天（2027 年 7 月 5 日），之后结算的单子还会加进来。”；行内 138.00、0.00、116.00、254.0。
- 结论：**达标**。
- 证据：`evidence/AC-103-current-month-TVQS-2027-07-1440.png`。

### AC-104 一页列出全部、表头保持可见

- 预期：TVBG 2027 年 5 月 160 张单一页列出，没有翻页；向下滚动时表头可见；合计 160 × 36.0 = 5760.0。
- 实得：表格 160 行单子 + 1 行分段，没有翻页控件；表格在一个滚动区内，滚到第 120 行时表头位置不变、仍在最上层；整页再向下滚时表头固定在区域上沿；合计“合计（160 张；断号行不计入）… 5760.0”。
- 结论：**达标**（表头固定在表格滚动区的上沿，这一做法已在编码交出的自定事项 `selfDecided` 中申报）。
- 证据：`evidence/AC-104-TVBG-160-top-1440.png`、`evidence/AC-104-TVBG-160-scrolled-1440.png`、`evidence/AC-104-TVBG-160-scrolled-more-1440.png`。

### AC-105 对账单页面没有客户姓名与电话

- 预期：TVQS 1、6、7 月与 TVLS 6 月的页面文字、页面 HTML 与接口响应中找不到所造的任何客户姓名、11 位电话或脱敏电话（含“本月一起结账”一节）。
- 实得：4 张对账单 0 处命中。
- 结论：**达标**。
- 证据：`evidence/AC-105-no-customer-data-on-statements.json`、`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`。

### AC-106 出园、续寄的写法与张数

- 预期：2 月对账单 JY27TVQS0006 写“续寄 · 2027 年 2 月 10 日”“续成 JY27TVQS0010”，出园行写“出园 · {日期}”；上方“2 张，出园 1，续寄原单 1”。
- 实得：如预期。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-02-fin-1440.png`。

### AC-107 没有单子的月份

- 预期：TVQS 2027 年 3 月显示没有结算的单子、应收合计 0.0 元；能导出，文件只有标题行、表头与合计 0。
- 实得：空状态卡片“2027 年 3 月这个苗圃没有结算的单子”“应收合计 0.0 元”“没有单子时仍可以导出……”；导出得到 `对账单_TVQS_2027-03.xlsx`，内容为第 1、2 行标题、第 4 行表头、第 5 行“合计（0 张；断号行不计入）”与各项 0。
- 结论：**达标**。
- 证据：`evidence/AC-107-LF009-empty-month-TVQS-2027-03-1440.png`、`evidence/AC9-fin-TVQS-2027-03-empty-对账单_TVQS_2027-03.xlsx`、`evidence/AC9-fin-TVQS-2027-03-empty-对账单_TVQS_2027-03.parsed.txt`。

### AC-108 地址上苗圃、月份不合要求

- 预期：`nursery` 不是可选苗圃、为空、出现两次，`month` 格式不对，有不认识的条件名时：逐条写明是哪个条件、什么原因，不回显值，不显示单子与金额，不改按缺省显示，导出不可用。
- 实得：6 种地址都只显示红框“对账单条件不合要求”，逐条“苗圃不合要求：不是可选的苗圃／为空／重复出现（条件：苗圃）”“月份不合要求：须为 YYYY-MM 格式的年月（条件：月份）”“有不认识的条件 foo”；两项都不合要求时两条都列出；页面上没有所填的值（`TVXX`、`qs`、`abc`）；苗圃、月份选择框为“请选择”占位，没有按缺省显示；导出按钮禁用；接口 400 `invalid_query` 带 `params`。
- 结论：**达标**。
- 证据：`evidence/AC-101-108-nursery-unknown-1440.png`、`evidence/AC-101-108-nursery-empty-1440.png`、`evidence/AC-101-108-nursery-twice-1440.png`、`evidence/AC-101-108-month-bad-format-1440.png`、`evidence/AC-101-108-unknown-param-1440.png`、`evidence/AC-101-108-both-bad-1440.png`、`evidence/AC-101-102-108-results.json`。

### AC-109 重复提交一起结账

- 预期：已结的一组再交一次，提示已结算、整次不生效，不产生第二个标识，结算不变。
- 实得：前台、主管确认后在浏览器中“后退”回到出园页，页面显示“这张单子已经结束，不能再登记出园。”；再次提交同一组 409，逐张写“这张单子已经结算，不能再一起结账。”；HJ270620TVQS03 不存在（404），对账单上每张单只有一个标识；JY27TVQS0015 的结算前后逐字相同。两请求同时提交同一组：一个 201、一个 409。
- 结论：**达标**。
- 证据：`evidence/AC-109-front-G1G2-back-after-confirm-1440.png`、`evidence/AC-109-sup-G9G10-back-after-confirm-1440.png`、`evidence/AC7-AC109-api-compare.json`、`evidence/AC7-concurrent-group-submits.json`。

### AC-113 一起结账预览随勾选与出园日变化，按各自口径版本

- 预期：JY27TVQS0024（38/4.00，进园 02-10，约定取回 02-20）勾选 JY27TVQS0025（30/4.00，进园 02-12）：出园日 2027-02-25 时第 1 版，60.0 + 52.0 = 112.0；2027-03-05 时第 2 版（38 厘米算大盆，代管从 02-26 起 8 天），186.0 + 116.0 = 302.0；取消勾选后按钮回到“确认出园并结算”。
- 实得：与预期相同；预览标题标“第 1 版”/“第 2 版”，底部“一起结账 2 张，各单应收相加 112.0 元”/“302.0 元”。
- 结论：**达标**。
- 证据：`evidence/AC-113-V1V2-2027-02-25-1440.png`、`evidence/AC-113-V1V2-2027-03-05-1440.png`、`evidence/AC-113-V1-only-2027-03-05-1440.png`。

### AC-115 日志中不出现客户姓名、电话

- 预期：办理一起结账、查看与导出对账单期间的服务日志中，找不到所造客户的姓名与电话。
- 实得：平台读取的服务日志（`status: ok`，16388 行，13:46:34Z～14:04:35Z，覆盖本次全部一起结账、查看与导出操作；其中涉及对账单 188 行、一起结账 58 行）中 0 处命中；请求日志只记路由模板与状态码。
- 结论：**达标**（规格注“需要读代码证明”，本次以测试环境的服务日志直接观察）。
- 证据：`evidence/AC-115-service-log-scan.json`。

### AC-110 运维设定“财务”与主管所属苗圃后的效果

- 预期：设为财务的账号登录后顶栏显示“财务”、有“对账单”；设所属苗圃 TVQS 的主管只能看 TVQS；本次之前已有的前台、主管账号不需重设即可登录。
- 操作：经 `POST /api/test/accounts`（编码计划第 7.3 节：与账号脚本同一个保存逻辑）新建 `test-e2e-verify-fin`（财务）与 `test-e2e-verify-sup`（主管，再设所属苗圃 TVQS），在登录页登录；用完删除。
- 实得：新财务顶栏“财务 核验新财务”、导航“寄养单 对账单”，能看 TVLS 6 月对账单；新主管设定后 `nursery: "TVQS"`，打开 TVLS 显示“只能查看本苗圃的对账单”；给财务设所属苗圃被拒（422）。已有账号 `test-verify-qiantai`、`test-verify-zhuguan` 直接登录成功，前台、主管在对账单以外的功能见 AC11、AC12、EX-1。
- 未亲手验证的：运维命令行 `scripts/accounts.mjs` 的参数与输出、迁移本身（计划第 8.3 节的测试缺口，由开发者集成测试证明）。
- 结论：**达标**（依赖假设：造数入口与账号脚本用同一保存逻辑）。
- 证据：`evidence/AC-110-new-accounts.json`、`evidence/AC-110-LF001-new-fin-after-login-1440.png`、`evidence/AC-110-new-fin-statements-TVLS-1440.png`、`evidence/AC-110-LF001-new-sup-after-login-1440.png`、`evidence/AC-110-new-sup-statements-TVLS-1440.png`、`evidence/env-accounts.json`。

### AC-111 转过苗圃的单子

- 预期：JY27TVLS0002 于 2027-01-08 转入 TVQS 改为 JY27TVQS0009，1 月 20 日结算：出现在 TVQS 1 月对账单，单号下写“原单号 JY27TVLS0002（转苗圃改号）”；不在 TVLS 的单子行中，TVLS 1 月该号为“转苗圃停用”断号行。
- 实得：如预期。
- 结论：**达标**。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/statement-TVLS-2027-01-fin-1440.png`、`evidence/api-statement-TVQS-2027-01.json`。

### AC-112 上线前已有的结算

- 预期：本功能上线前保存的出园、续寄结算出现在结算月份的对账单，应收与拆分取当时保存的结算。
- 实得：测试环境的库在本次部署时是空的（会话开始时对账单 `options.nurseries` 为 `[]`），所有结算都是在新版本上造出的，经公开接口造不出“上线前结构保存的结算”。
- 结论：**无法验证**（测试缺口；编码计划第 8.2 节由集成测试 `tests-integration/statement.test.mjs` 用上线前结构写入旧结算证明）。
- 证据：`evidence/AC-112-environment-note.json`。

### AC-114 日期显示用 Intl.DateTimeFormat、不引入第三方日期库

- 实得：页面日期写法为“2027 年 6 月 20 日”“2 月 2 日补登”“2027 年 6 月”，与 `Intl.DateTimeFormat('zh-CN')` 的写法一致；但用了哪个接口、有没有引入库需要读代码，规格已注明。
- 结论：**无法验证**（测试缺口）。
- 证据：`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/AC7-front-G1G2-result-page-1440.png`。

## 观感检查点

各页在 1440 宽各看过；本次改动的页面与共用顶栏在 390 宽各看过（`evidence/m390-*.png`，13 页；页面宽度都等于视口，没有横向滚动；宽表格在自己的滚动区内横向滚动，滚到右侧内容完整，`evidence/m390-statement-table-scrolled-right.png`、`evidence/m390-statement-groups-section-scrolled-right.png`）。与已批准原型（第 2 轮）逐屏对照，原型截图在仓库外临时生成。

| 编号 | 考什么 | 结论 | 看到的与证据 |
| --- | --- | --- | --- |
| LF-001 | 顶栏：财务、主管有“对账单”，前台没有；财务标签“财务” | **达标** | 财务、主管、没有所属苗圃的主管导航“寄养单 对账单”，前台只有“寄养单”；紫色“财务”标签。`evidence/AC10-LF014-finance-orders-list-1440.png`、`evidence/AC12-LF001-front-orders-nav-1440.png`、`evidence/AC-110-LF001-new-fin-after-login-1440.png`、`evidence/m390-statement-fin.png` |
| LF-002 | 对账单页从上到下的顺序 | **达标** | 标题与说明 → 苗圃、月份与右侧导出按钮的卡片（主管苗圃选择灰色不可改，旁注“只能查看本苗圃（TVQS）”）→ “TVQS · 2027 年 1 月 对账单” → 补登提示 / 本月提示 → 五个数字卡片 → 图例与说明 → 表格 → “本月一起结账” → 页脚。`evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/AC11-AC102-sup-statements-default-1440.png`、`evidence/AC-103-current-month-TVQS-2027-07-1440.png` |
| LF-003 | 应收合计为主卡片；有断号时断号卡片警示 | **达标** | 应收合计卡片绿色底、数字最大；断号卡片红框红字。同上截图 |
| LF-004 | 两行表头、金额右对齐、0 弱化 | **达标** | “应收拆开（五项相加 = 应收）”横跨五列；金额右对齐；0.00 灰色。`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png` |
| LF-005 | 分段行、断号行、作废醒目 | **达标** | 分段行灰底横跨整行；断号行灰色、删除线、“断号 · 原因 · 说明”；作废行红底红字、⚠。`evidence/statement-TVQS-2027-01-fin-1440.png` |
| LF-006 | 一起结账标签颜色、点击标亮；补登橙色小字 | **达标** | 两组蓝、紫两色标签；点 HJ270620TVQS01 后两行黄底（`aria-pressed=true`）；“2 月 2 日补登”橙色小字。`evidence/statement-TVQS-2027-06-fin-1440-group-highlight.png`、`evidence/statement-TVQS-2027-01-fin-1440.png` |
| LF-007 | 合计行在最下、应收合计字号更大 | **达标** | `evidence/statement-TVQS-2027-01-fin-1440.png`、`evidence/AC-104-TVBG-160-scrolled-more-1440.png` |
| LF-008 | 不能查看、不能导出时的锁图标卡片 | **达标** | 前台、主管看其他苗圃、没有所属苗圃的主管都是居中卡片（锁、标题、原因、链接），没有单子与金额；导出页同样只有说明。`evidence/AC12-LF008-front-statements-1440.png`、`evidence/AC11-sup-other-nursery-TVLS-1440.png`、`evidence/AC11-sup-no-nursery-statements-1440.png`、`evidence/AC12-front-export-1440.png` |
| LF-009 | 没有单子的月份空状态卡片 | **达标** | `evidence/AC-107-LF009-empty-month-TVQS-2027-03-1440.png`（与原型 LS 2027 年 3 月一致） |
| LF-010 | 导出文件在 Excel 中的样子 | **无法验证**（测试缺口） | 本环境没有 Excel。文件层面已核：只有工作表“对账单”、第 1、2 行标题、第 4 行表头加粗并冻结（`A5`）、分段行加粗、作废断号原因红色（FFC00000）加粗、合计行加粗。`evidence/AC9-fin-TVQS-2027-06-对账单_TVQS_2027-06.parsed.txt`、`evidence/AC9-fin-TVQS-2027-01-对账单_TVQS_2027-01.parsed.txt` |
| LF-011 | 出园登记页的一起结账样子 | **达标** | 出园日下口径说明；带勾选框的表格，本单勾选且禁用，已勾行底色标亮，不同苗圃行灰色禁用；“结算预览（2 张一起结账）”旁标“第 2 版”，底部合计条；不能办理时红框、按钮禁用。`evidence/AC7-front-G1G2-checkout-ticked-1440.png`、`evidence/AC8-checkout-G1-tick-paused-G8-1440.png`、`evidence/m390-checkout-group.png` |
| LF-012 | 一起结账结果页 | **达标** | 顶部绿色提示含标识标签与组总额；“这一组的单子”表格与表尾合计；“回到寄养单列表”。`evidence/AC7-front-G1G2-result-page-1440.png`、`evidence/m390-group-result.png` |
| LF-013 | 结算明细页、详情页蓝色说明条 | **达标** | `evidence/AC7-LF013-settlement-JY27TVQS0015-1440.png`、`evidence/AC7-LF013-detail-JY27TVQS0016-1440.png` |
| LF-014 | 财务详情页按钮禁用与小字说明；列表只读提示 | **达标** | `evidence/AC10-LF014-finance-order-detail-JY27TVQS0003-1440.png`、`evidence/AC10-LF014-finance-orders-list-1440.png`、`evidence/m390-detail-finance.png` |

### 已有功能（规格第 8 节）抽查

- EX-1 单张出园：主管对 JY27TVQS0026 只结本单，按钮“确认出园并结算”，预计合计 254.0，确认后到 `/orders/JY27TVQS0026/settlement`，没有一起结账说明条。`evidence/EX1-single-checkout-JY27TVQS0026-before-1440.png`、`evidence/EX1-single-checkout-JY27TVQS0026-after-settlement-1440.png`
- EX-4 寄养单导出：主管导出成功，电话脱敏；前台、财务按钮禁用、接口 403。见 AC10、AC11。
- EX-5 作废、转待处置、记通知、暂停、转苗圃：前台、主管在造数中经接口办理均成功（`evidence/seed-api-log.json`）。

## 未申报的自定事项

1. 出园登记页“和同一客户的其他单子一起结账”表格的行序：原型把同苗圃可勾选的单排在前、不同苗圃的单排在最后（原型 `checkout.js`：JY27QS0021、0024、0026，最后 JY27LS0040）；实现除本单外按单号排列，不同苗圃的 JY27TVLS0004 排在同苗圃的 JY27TVQS0016、0021 之前。规格与 `selfDecided` 都没有写；出自编码计划第 5.2 节“本单在第一行，其余按单号排列”。证据：`evidence/AC8-checkout-G1-initial-1440.png`。

## 观察

- 结算明细页、详情页的一起结账说明条只列同组的其他单号（“这张单与 JY27TVQS0016 一起结账”），原型写全组单号（“HJ270620QS01（JY27QS0008、JY27QS0010）”）；信息相同，属于用词不同。`evidence/AC7-LF013-detail-JY27TVQS0016-1440.png`
- 出园登记页同一客户表格中的进园日、约定取回日写成 `2027-06-01`，原型写“2027 年 6 月 1 日”（显示口径，不判定）。
- 导出文件第 2 行“导出时间”取真实时间（如 2026-12-29 21:58，苗圃所在地时区），不随测试时钟 `X-Test-Now` 变化；导出人写账号姓名“核验财务”（规格 A-6 只要求姓名）。
- 导出文件没有“原单号（转苗圃改号）”与“续成 {新单号}”的说明：规格 FR-071 的 17 列中没有这两项，AC9 列出的比对项也不含，不作判定。
- 移动端（390）对账单表格与“本月一起结账”在各自区域内横向滚动，原型在手机宽度同样是横向滚动的表格。

## 冒烟的挑选与确认

- 编码没有交出冒烟用例更新（`smokeUpdates` 为空），没有需要确认的更新与去掉。
- 候选（本次端到端用例中的主流程，单独运行）：
  - 一起结账主流程：`npm ci && npx playwright test e2e/group-checkout.spec.mjs`
  - 月度对账单主流程：`npm ci && npx playwright test e2e/statement.spec.mjs`
  （用时未单独测量；按编码计划两文件分别是 3 例与 4 例。）

## 汇总

- 达标：AC1～AC8、AC10～AC13、AC-101～AC-111、AC-113、AC-115、LF-001～LF-009、LF-011～LF-014。
- 无法验证（测试缺口）：AC9（只差“用 Excel 打开”，其余与屏幕逐格相同）、AC-112（库中没有上线前的结算）、AC-114（要读代码）、LF-010（要用 Excel 看）。
- 不达标：无。
- 未申报的自定事项：1 项（一起结账候选表的行序）。
- 测试数据：结束时调 `DELETE /api/test/nurseries/{TVQS,TVLS,TVBG}` 清理（`evidence/cleanup.json`）。

## 进度

- 已验：全部条目（AC1～AC13、AC-101～AC-115、LF-001～LF-014）
- 剩余：无
- 下一步：清理测试数据，提交结果信封

