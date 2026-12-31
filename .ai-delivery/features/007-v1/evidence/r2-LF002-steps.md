# 第 2 轮重验 LF-002：操作步骤（可复现）

环境：`AIDH_SERVICE_WEB_URL`（候选 bf3d0fbee639…，镜像 sha256:6077e948…）；Playwright Chromium，locale zh-CN；请求带 `X-Test-Token` 与 `X-Test-Now`。口令只从环境变量或一次性随机值读入，不写入证据。

1. 造数：`POST /api/test/orders` 在新测试苗圃 `TVRQ` 建 4 张在养单 JY27TVRQ0001～0004（2 盆：40、25 厘米；约定取回日 2027-07-20）。`POST /api/test/accounts` 建两个前台：`test-e2e-v007-r2long`（姓名“核验长名字前台账号用于窄屏”，故意取较长的姓名与账号，比第 1 轮的“核验前台（test-verify-qiantai）”更长）、`test-e2e-v007-r2`（“核验二轮”），所属苗圃都是 TVRQ。
2. 在详情页点“生成凭条”产生记录（桌面 1440）：0001 在 14:32（长名）、15:05（短名）、16:18（长名）、16:40（长名）各生成一次（共 4 次）；0002 在 11:11 生成一次；0004 在 11:20 生成一次后，经 `POST /api/v1/orders/JY27TVRQ0004/checkout` 出园（201），变为已结束；0003 不生成。
3. 观察：时钟 2027-06-20 17:00，分别以 `test-e2e-v007-r2long`、`test-verify-qiantai`（别的苗圃 TVQS）、`test-verify-caiwu`（财务）、`test-verify-zhuguan-wu`（主管，没有所属苗圃）登录，在 390×844 与 1440×900 下打开 4 张单的详情页，记录：`documentElement.scrollWidth` 与视口宽、伸出视口的元素、“凭条生成记录”块的位置与前一块标题、表格宽、表头、每行文字、“生成时刻”与“操作人”两格各占几行；390 宽下再执行 `scrollTo(1000,0)`，看 `scrollX`。截全页与块截图。结果见 `r2-LF002-log.txt`。
4. 清理：`DELETE /api/test/nurseries/TVRQ`（200），`DELETE /api/test/accounts/test-e2e-v007-r2long`、`…-r2`（204）。
