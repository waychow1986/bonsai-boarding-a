# AC-106 操作记录（2026-12-28T12:40:36.832Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 通知卡片里的按钮：["记录"]；链接：[]
- 截图：AC-106/1-card.png
- PUT /api/v1/orders/JY27TVDSRG20/notices → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- PATCH /api/v1/orders/JY27TVDSRG20/notices → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- DELETE /api/v1/orders/JY27TVDSRG20/notices → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- PUT /api/v1/orders/JY27TVDSRG20/notices/2027-07-05 → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- DELETE /api/v1/orders/JY27TVDSRG20/notices/2027-07-05 → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- PATCH /api/v1/orders/JY27TVDSRG20/notices/2027-07-05 → 405 {"error":{"code":"method_not_allowed","message":"已记录的通知不能删除或修改。"}}
- 之后 notices：[{"date":"2027-06-26","counted":false,"recordedByName":"核验前台"},{"date":"2027-07-05","counted":true,"recordedByName":"核验前台"}]
- 已结束单 JY27TVDSRG11 的通知卡片：取回通知（0 次） /  / 还没有记录取回通知。 /  / 单子已结束，不能再记录通知。；截图 AC-106/2-closed-card.png
- 已结束单直接 POST notices → 409 {"error":{"code":"order_closed","message":"这张单子已经结束，不能再登记出园、续寄或记录通知。"}}
- 之后 notices：[]
