# AC6 操作记录（2026-12-28T12:40:06.050Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 造数（苗圃 TVDSRG，进园 5/20）：{"boarding":["JY27TVDSRG01","2027-07-20"],"awaiting":["JY27TVDSRG02","2027-07-05"],"custody":["JY27TVDSRG03","2027-06-01"],"pending":["JY27TVDSRG04","2027-06-01"]}；JY27TVDSRG04 由主管 7/9 转待处置 → 200
- 待处置单在今天 2027-07-20 查看：状态 pending_disposal（待处置）
- 待处置单在今天 2027-09-30 查看：状态 pending_disposal（待处置）
- 在待处置单上再记一次通知 → 201；之后状态 pending_disposal
- 对待处置单再提交转待处置 → 409 {"error":{"code":"not_in_custody","message":"只有代管的单子可以转待处置。"}}；之后状态 pending_disposal
- 截图：AC6/pending-detail.png

### boarding JY27TVDSRG01：出园前 boarding
- 详情→登记出园→确认（出园日 7/9）后：状态 closed（已结束），出园日 2027-07-09

### awaiting JY27TVDSRG02：出园前 awaiting_pickup
- 详情→登记出园→确认（出园日 7/9）后：状态 closed（已结束），出园日 2027-07-09

### custody JY27TVDSRG03：出园前 custody
- 详情→登记出园→确认（出园日 7/9）后：状态 closed（已结束），出园日 2027-07-09

### pending JY27TVDSRG04：出园前 pending_disposal
- 详情→登记出园→确认（出园日 7/9）后：状态 closed（已结束），出园日 2027-07-09
- 截图：AC6/closed-detail.png
- 已结束详情页头：
```
寄养单 › JY27TVDSRG04
JY27TVDSRG04 已结束
7 月 9 日 出园结算
查看结算明细
登记出园
办理续寄
已结束的单子不能再登记出园或续寄。
在养
2027-05-20
待取
2027-06-01
代管
2027-06-09
待处置
2027-07-09
已结束
2027-07-09
寄养信息
苗圃
TVDSRG
下单日期
2027-05-20
进园日
2027-05-20
约定取回日
2027-06-01
出园日
2027-07-09
盆栽（1 盆）
盆	盆径	日单价
第 1 盆	25 厘米	4.00 元
结算
50 个养护日，加价 31 天
合计 324.0 元

```
- 页面上“登记出园”链接数 0，不可用按钮 aria-disabled=true
- 截图：AC6/closed-checkout-page.png
- 直接打开已结束单 /checkout：
```
寄养单 › JY27TVDSRG04 › 登记出园
登记出园 · JY27TVDSRG04 已结束
进园 2027-05-20 · 约定取回 2027-06-01 · 1 盆，整单一次出园
这张单子已经结束，不能再登记出园。 查看结算明细
```
- 已结束单直接 POST checkout（7/10）→ 409 {"error":{"code":"order_closed","message":"这张单子已经结束，不能再登记出园、续寄或记录通知。"}}
- 结算前后：checkOut 2027-07-09→2027-07-09，total 324.0→324.0
- 截图：AC6/double-2nd-tab-before.png

### 重复确认 JY27TVDSRG05：两个标签页都打开登记出园页，第 1 页按 7/9 确认，第 2 页改 7/8 后确认
- 截图：AC6/double-2nd-tab-after.png
- 第 2 页确认后：
```
寄养单 › JY27TVDSRG05 › 登记出园
登记出园 · JY27TVDSRG05 代管
进园 2027-06-10 · 约定取回 2027-06-20 · 1 盆，整单一次出园
这张单子已经结束，不能再登记出园。 返回单子详情
出园日
重新计算

出园日默认今天，不能早于进园日，不能晚于今天。下面是按这个出园日算出的结算预览，点“确认出园并结算”后才生效，生效后单子变为“已结束”，不能撤销。

取消
确认出园并结算
```
- 结算：第 1 次后 checkOut 2027-07-09 total 164.0；第 2 次后 checkOut 2027-07-09 total 164.0
- 再直接 POST checkout → 409 order_closed
