# AC12 操作记录（2026-12-28T12:36:57.285Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 前台，今天 2027-07-09，打开 JY27TVCYCE82（代管第 31 天、通知 6/1+6/6，条件全满足）
- 截图：AC12/1-front-detail.png
- 按钮 disabled=true；卡片：
```
转待处置 可转
✓
满足：
代管满 30 个养护日（第 31 个代管养护日起可转）
今天是第 31 个代管养护日
✓
满足：
有效取回通知至少 2 次（约定取回日当天及以后）
有效通知 2 次
✓
满足：
最早与最晚一次有效通知相差不少于 5 天
6 月 1 日 至 6 月 6 日，相差 5 天
转为待处置
只有主管可以转待处置。条件满足时请联系主管处理。
```
- 截图：AC12/2-front-transfer-page.png
- 前台直接打开 /transfer：
```
寄养单 › JY27TVCYCE82 › 转为待处置
把 JY27TVCYCE82 转为待处置？
只有主管可以转待处置。条件满足时请联系主管处理。
返回单子详情
```
- 前台直接 POST /api/v1/orders/JY27TVCYCE82/transfer → 403 {"error":{"code":"forbidden","message":"只有主管可以转待处置。"}}
- 之后状态：custody，transferInfo=null
