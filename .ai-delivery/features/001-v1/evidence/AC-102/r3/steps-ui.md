# AC-102 第 3 轮操作记录（2026-12-28T13:13:33.700Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）
- 造数入口建一次性前台账号 test-verify-idle-e451ad（密码随机，不写入证据）→ 201
- 登录时钟 T1 登录 → /orders
- T1+11h59m 打开列表 → /orders?nursery=TVE740；表格含单号=true
- 截图：AC-102/r3/1-11h59m.png
- 距上次操作 11h59m59s 打开详情 → /orders/JY27TVE740R1；页面含单号=true
- 距上次操作整 12 小时打开详情 → /login?reason=required&next=%2Forders%2FJY27TVE740R1；页面含单号=false；提示：请先登录。登录后才能查看寄养单。
- 截图：AC-102/r3/2-12h-logged-out.png
- 用同一浏览器会话请求详情接口 → 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
- 清理：DELETE /api/test/nurseries/TVE740 → 200 {"deletedOrders":1}
