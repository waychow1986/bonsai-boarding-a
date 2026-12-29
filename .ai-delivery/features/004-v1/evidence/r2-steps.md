# 第 2 轮复验：操作步骤（可复现）

测试环境 `AIDH_SERVICE_WEB_URL`；前台账号 `test-verify-qiantai`；Playwright + Chromium，桌面 1440×900、手机 390×844。

## 造数（`POST /api/test/orders`、`POST /api/test/order-batches`，带 `X-Test-Token`）
- 苗圃 TQRBA：JY26TQRBA0001 张三 13800005678（在养，进园 2026-12-01）；0002 李四 13900001234（在养，12-05）；0003 王五 13600005678（待取，进园 11-20，约定取回 12-27）；0004 没有客户资料（在养，12-10）。
- 苗圃 TQRBB：JY26TQRBB0001 张三 13800005678（12-03）；0002 钱七 13712349999（12-04）；0003 孙八 13711115678（12-08），都在养。
- 苗圃 TQRBC：批量 60 张 TQRBC-00001…00060（周九 13600002222，进园 12-01，在养）；JY26TQRBC0001（周九 13600002222，进园 11-01，约定取回 12-20，代管）；JY26TQRBC0002（吴十 13600003333）。
- 测完 `DELETE /api/test/nurseries/{code}` 清理（`r2-cleanup.json`）。

## 评审意见原路径（T1）
1. 打开 `/orders`，苗圃下拉框选 TQRBA；
2. 客户电话输入 `123`，点“查找” → 截图 `r2-t1-invalid-123-nursery-A.png`；
3. 把电话改为 `5678`，点“查找” → 截图 `r2-t1-fixed-5678-nursery-A.png`。

## 其他条件一起带着（T2）
直接打开 `/orders?nursery=TQRBA&status=boarding&sort=checkin_asc&pageSize=50&phone=123`，改电话为 `5678` 点“查找”。

## 其他不合要求的地址（T3、T4）、接口出错（T5）
见 `r2-condition-keep-ui.json` 中各键的 `url`；T5 用 `page.route` 让 `/api/v1/orders?…` 返回 500（测试一侧条件）。

## 回归（AC5、AC6、AC9、AC19、AC-111、AC-113、AC-115、手机宽）
见 `r2-regression-ui.json` 各键；每一步都在页面上操作（选下拉框、输入后点“查找”、点状态标签与分页链接、点详情页面包屑“寄养单”、点“退出”再登录）。
