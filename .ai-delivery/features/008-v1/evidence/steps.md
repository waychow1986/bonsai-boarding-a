# 操作步骤（可复现）

公共做法：Chromium（Playwright 1.65）、`locale zh-CN`、`timezoneId Asia/Shanghai`；以测试身份经 `POST /api/v1/session` 登录；每个请求带 `X-Test-Token`（`AIDH_SECRET_TEST_HOOK_TOKEN`，值不写出）与 `X-Test-Now`（业务时钟，见各步）。建单用 `POST /api/test/orders`（苗圃 TVQS／TVLS），其余状态经正式接口。“今天”默认 2027-07-05 10:00（+08:00）。账号：前台 test-verify-qiantai（TVQS）、主管 test-verify-zhuguan（TVQS）、test-verify-qiantai-wu、test-verify-zhuguan-wu（没有所属苗圃）、test-verify-caiwu（财务）。

## S1 主流程（单 JY27TVQS0002，在养，3 盆 40/25/30 厘米，约定取回 2027-07-20）
1. 06-20 14:00 前台打开详情页 → `S1-01`；直接开凭条页 → `S1-02`。
2. 06-20 14:32:10 点“生成凭条” → `S1-03`；15:00 回详情页 → `S1-04`，接口快照 `S1-detail-api-before-reprint.json`。
3. 06-21 09:05:30 点“重打凭条”（监听 dialog，0 次）→ `S1-05`、凭条局部 `S1-06`、凭条 HTML `S1-reprint1-receipt-html.html`。
4. 在凭条页点“打印”3 次（`window.print` 被替换为计数，3 次）、点“下载留底”3 次（`S1-download-1..3-*.html`，三份凭条相同）、按打印介质截图 `S1-07` 并打印 PDF `S1-08`（1 页，215.04×288 pt = 75.9×101.6 mm）、刷新 `S1-09`；下载文件在浏览器打开 `S1-10`；之后接口 reprintCount=1、记录 2 条。
5. 详情页 `S1-11`。06-22 10:10 主管重打（第 2 次），06-23 11:11 前台重打（第 3 次），详情页 `S1-12`、`S1-detail-api-after-reprint3.json`。
6. 06-24 12:12 第 4 次重打 → `S1-13`、`S1-14`、下载 `S1-download-reprint4-*.html`；详情页 `S1-15`、`S1-detail-api-after-reprint4.json`。
7. 06-25 15:45 点“生成凭条” → `S1-16`、`S1-17`，刷新看提示；详情页 `S1-18`。
8. 06-26 08:08 再重打 → `S1-19`（第 5 次，交接时点 6 月 25 日 15:45），`S1-detail-api-after-reprint5.json`。
全部页面文字见 `S1-result.json`。

## S2 各状态、并发、查询参数、不改其他数据（`S2-result.json`）
- 待取（JY27TVQS0003，约定取回 07-03）、代管（0004，约定取回 06-20）、待处置（0005，约定取回 05-01，主管记通知 05-02、05-10 后转待处置 200）：先生成，再在详情页点“重打凭条”（待处置用主管）→ `S2-reprint-*.png`。
- 并发（0006）：07-01 08:00 生成；前台与主管两个会话用 `Promise.all` 同时 POST `…/receipt-reprints` 两轮 → N 为 1、2、3、4。
- 查询参数（0007）：`?x=1`、`?copies=SECRETVALUE123`、`?a=1&a=2`、`?a=`、`?reprint=1&x=` 各一次 → 全部 400，前后 reprintCount 0、记录 1 条。
- 不改其他数据（0008，带客户资料、取回通知 07-04、暂停 07-10～07-12）：生成后快照详情 `order`、`permissions`、列表行、出园预览（`S2-ac10-before.json`），点“重打凭条”后同样快照（`S2-ac10-after.json`），两者逐字节相同；详情页前后 `S2-ac10-detail-before/after.png`；下载文件 `S2-ac10-receipt-file.html`。

## S3 不能重打（`S3-result.json`）
已结束（0009，生成＋重打后主管出园 07-05）、已续寄（0010）、已作废（0012，生成＋重打后作废）用前台；财务、没有所属苗圃的前台与主管看 0013；TVLS 新单 JY27TVLS0001；TVQS 单 0014 生成＋重打后转到 TVLS（新号 JY27TVLS0002）。每个都：详情页截图 `S3-*-detail.png`，直接开凭条页 `S3-*-receipt.png`，再以同一会话 GET 读凭条、GET 下载、POST 重打。手机宽 `S3-voided-*-390.png`。

## S4 过期页面与保存出错（`S4-result.json`、`S5-result.json`）
- 0024／0025／0026：生成＋重打一次，前台打开详情页（按钮可点）后主管经接口出园／作废／转苗圃，再在原页面点“重打凭条” → `S4-stale-*.png`。旧单号 TVQS-LEGACY-01（转苗圃不换号）同样做 → `S4-stale-move-legacy.png`。
- 0027（已重打 2 次）：`page.route` 让第一次 POST `…/receipt-reprints` 在浏览器端得到 500（服务没收到）→ `S4-save-error-1440.png`、`-390.png`；另开详情页 `S4-save-error-detail-unchanged.png`；10:20 点“重试” → `S4-save-error-retry-success.png`（第 3 次打印）。

## S5 原型对照与手机宽
原型（file://…/prototype/）截图 `P-proto-*.png`；系统手机宽 `S5-detail-390.png`、`S5-detail-records-390.png`、`S5-receipt-390.png`、`S5-detail-closed-390.png`、列表页 `S5-list-390.png`／`S5-list-1440.png`；页面横向宽度见 `S5-result.json`（都等于视口宽）。
