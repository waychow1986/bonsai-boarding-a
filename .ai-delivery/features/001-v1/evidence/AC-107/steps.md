# AC-107 操作记录（2026-12-28T12:36:58.529Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 截图：AC-107/1-confirm.png
- 主管在确认页点“取消”，回到 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders/JY27TVCYCE82
- 截图：AC-107/2-after-cancel.png
- 之后状态：custody，transferInfo=null
- 截图：AC-107/3-awaiting-detail.png
- 待取单 JY27TVCYCE87（约定 7/5，今天 7/9），主管详情页“转为待处置”按钮个数：0；页面文字：
```
寄养单 › JY27TVCYCE87
JY27TVCYCE87 待取
过约定取回日第 4 天，4 天后转代管
登记出园
办理续寄
在养
2027-05-20
待取
2027-07-05
代管
待处置
已结束
寄养信息
苗圃
TVCYCE
下单日期
2027-05-20
进园日
2027-05-20
约定取回日
2027-07-05
出园日
—
盆栽（1 盆）
盆	盆径	日单价
第 1 盆	25 厘米	4.00 元
取回通知（0 次）

还没有记录取回通知。

记录一次取回通知
记录

打电话通知客户来取后在这里记下日期，只记日期，记录人自动记为当前登录账号。日期不能晚于今天、不能早于进园日；同一天只能记一次；记录后不能删除或修改。早于约定取回日的通知会保存，但不计入转待处置条件。
```
- 主管直接 POST transfer → 409 {"error":{"code":"not_in_custody","message":"只有代管的单子可以转待处置。"}}
- 之后状态：awaiting_pickup
