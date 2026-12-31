# 核验证据说明（可复现的操作步骤）

环境：`AIDH_SERVICE_WEB_URL`；所有页面与接口请求带 `X-Test-Token`（`AIDH_SECRET_TEST_HOOK_TOKEN`）与 `X-Test-Now`（测试时钟，苗圃时区 Asia/Shanghai）。浏览器为 Playwright Chromium，locale zh-CN，桌面 1440×900，手机 390×844。登录经登录页（账号、密码、“登录”）。口令不写入证据。

## 造数（setup-orders.json、setup-orders-2.json）

1. `POST /api/test/orders` 建单：TVQS 苗圃（核验前台、主管所属）0001～0014，TVLS 苗圃 0001～0003，`TV7LONGNURSERY01` 苗圃 1 张（24 位单号，13 盆）。默认 2 盆（盆径 40、25），约定取回日 2027-07-20，客户“王小明 / 13812345678”。
2. 状态：待取 0005（取回日 6/15，今天 6/20）；代管 0006（取回日 6/10，第 2 版第 6 个养护日 6/16 起代管）；待处置 0008（取回日 5/20，记通知 5/20、5/26，6/25 主管转待处置）；已结束 0003（前台先生成 1 次，再出园 6/20）；已作废 0004（先生成 1 次，再主管作废）；TVLS0002 已作废。
3. 一次性账号 `test-e2e-v007-long`（前台，所属苗圃 TV7LONGNURSERY01）、`test-e2e-v007-ls`（前台，TVLS）、`test-e2e-v007-reg`（前台，先无所属苗圃再登记 TVQS）经 `POST /api/test/accounts` 建立。
4. 测完 `DELETE /api/test/nurseries/{TVQS,TVLS,TV7LONGNURSERY01}`、`DELETE /api/test/accounts/test-e2e-v007-*` 已清理。

## 各组操作（结果见同名日志）

- `AC1-AC2-flow-log.txt`：前台登录 → 打开 /orders/JY27TVQS0002（6/20 14:32:10）→ 看按钮行 → 点“生成凭条”→ 记录地址、新开页数、`window.print` 调用次数（页面载入前替换为计数函数）→ 读凭条 → 点“打印”→ 点“下载留底”并保存 → 刷新 → 回详情看记录 → 打印成 PDF（`preferCSSPageSize`）。
- 离线打开下载文件的结果在 `AC1-AC2-flow-log.txt` 的 step7（新浏览器上下文、未登录、拦截全部 http(s) 请求）。
- PDF 边距测量：`pdftoppm -r 300 -gray` 渲染后统计墨迹外框（结果写在测试报告 AC8 一条）。
- `AC9-AC16-regenerate-log.txt`：在 JY27TVQS0001（已有 14:32 一次）上于 14:40、15:05、16:18 各点一次“生成凭条”，17:00 刷新与重新打开凭条页，再看详情记录与接口。
- `deny-matrix.json`：11 种账号 × 单子组合，各自打开详情页、凭条页，再直接请求三个凭条接口，前后用主管读记录条数。
- `AC1-AC11-states-log.txt`：待取、代管、待处置单由前台生成；主管为 13 盆单生成、打印、下载、打印 PDF；长单号单由长苗圃前台生成、下载、打印 PDF。
- `AC-102-103-107-108-115-AC16-log.txt`：没生成过的单打开凭条页；浏览器端拦截第一次生成请求返回 500 再点“重试”；未登录访问；带查询参数请求；下载接口响应头；财务与没有所属苗圃的账号看记录。
- `AC-106-AC-111-AC-112-AC-113-AC13-log.txt`：生成前后详情与列表计数比较；登记所属苗圃的前台与未登记前台对对账单与别的苗圃单子的操作比较；造数入口登记所属苗圃前后；改角色；转苗圃改号。
- `mobile390-*.txt/png`：390 宽打开各页，比较 `scrollWidth` 与视口宽，找出伸出视口的元素。
- `service-logs-receipt-check.txt`：服务日志中凭条路由的行与是否出现测试客户资料。
