# AC-113 操作记录（2026-12-28T12:44:38.950Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 未登录 POST /api/v1/orders/JY27TVHPANA1/checkout → 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
- 未登录 POST /api/v1/orders/JY27TVHPANA1/notices → 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
- 未登录 POST /api/v1/orders/JY27TVHPANA1/renewal → 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
- 未登录 POST /api/v1/orders/JY27TVHPAND1/transfer → 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
- 之后（登录后查看）：JY27TVHPANA1 状态 boarding→boarding，出园日 null→null，通知 0→0，续成 null；新单号查询 404；JY27TVHPAND1 状态 custody、transferInfo null
