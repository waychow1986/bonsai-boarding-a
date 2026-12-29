# AC-111 操作记录（2026-12-28T12:43:24.542Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 以测试苗圃 TVHPAN 代替 LS（编码计划 7.4：造数入口只接受测试苗圃代码），另一苗圃 TVC2GW 作对照
- 苗圃下拉选 TVHPAN（https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders?nursery=TVHPAN）：7 行，苗圃列 ["TVHPAN"]；标签 ["全部 7","在养 1","待取 2","代管 1","待处置 1","已结束 2"]
```
JY27TVHPANE1 | TVHPAN | 2027-05-20 | 2027-06-01 | — | 1 | 待处置 | 7 月 9 日 转入待处置 | 2027-06-06（共 2 次） | 查看
JY27TVHPAND1 | TVHPAN | 2027-05-20 | 2027-06-01 | — | 1 | 代管 | 代管第 31 个养护日 | 未记录 | 查看
JY27TVHPANC1 | TVHPAN | 2027-05-20 | 2027-07-02 | — | 1 | 待取 | 过约定取回日第 7 天，明天转代管 | 未记录 | 查看
JY27TVHPANB1 | TVHPAN | 2027-05-20 | 2027-07-05 | — | 1 | 待取 | 过约定取回日第 4 天，4 天后转代管 | 未记录 | 查看
JY27TVHPANA1 | TVHPAN | 2027-05-20 | 2027-07-20 | — | 1 | 在养 | 还有 11 天到约定取回日 | 未记录 | 查看
JY27TVHPANG1 | TVHPAN | 2027-05-20 | 2027-07-01 | 2027-07-08 | 1 | 已结束 | 7 月 8 日 出园结算 | 未记录 | 查看
JY27TVHPANF1 | TVHPAN | 2027-05-20 | 2027-05-25 | 2027-06-01 | 1 | 已结束 | 6 月 1 日 出园结算 | 未记录 | 查看
```
- 截图：AC-111/1-nursery.png
- 再点“代管”（https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders?nursery=TVHPAN&status=custody）：1 行
```
JY27TVHPAND1 | TVHPAN | 2027-05-20 | 2027-06-01 | — | 1 | 代管 | 代管第 31 个养护日 | 未记录 | 查看
```
- 截图：AC-111/2-nursery-custody.png
- 单号查找 JY27TVHPANC1（https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders?id=JY27TVHPANC1）：
```
JY27TVHPANC1 | TVHPAN | 2027-05-20 | 2027-07-02 | — | 1 | 待取 | 过约定取回日第 7 天，明天转代管 | 未记录 | 查看
```
- 截图：AC-111/3-search.png
- 单号查找 JY27NOTEXIST99：0 行；页面：
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部 0
在养 0
待取 0
代管 0
待处置 0
已结束 0
全部苗圃
TV5JAB
TVB77L
TVC2GW
TVCYCE
TVDSRG
TVFWWU
TVHPAN
TVKG95
查找
清除条件
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
🪴

没有找到寄养单号为 JY27NOTEXIST99 的单子。请检查单号是否输入完整。

查看全部寄养单
共 0 条，第 0–0 条，每页 20 条
1

“全部”包含已结束的单子。新寄养单按现有登记做法登记，网页中新单只通过续寄产生。
```
- 截图：AC-111/4-search-empty.png
