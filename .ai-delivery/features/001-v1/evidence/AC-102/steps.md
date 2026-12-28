# AC-102 操作记录（2026-12-28T12:44:58.287Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

- 造数入口建一次性前台账号 test-verify-idle-buju9l → 201
- 登录时钟 T1 登录成功
- T1+11h59m 打开列表 → /orders?nursery=TVHPAN，表格行数 7
- 截图：AC-102/1-11h59m.png
- 距上次操作 11h59m59s 再打开 → /orders?nursery=TVHPAN，表格行数 7
- 距上次操作整 12 小时打开详情 → /login?reason=required&next=%2Forders%2FJY27TVHPAND1；页面含单号=false；提示：请先登录。登录后才能查看寄养单。
- 截图：AC-102/2-12h-logged-out.png
- 用原会话 Cookie 请求列表接口（真实时钟）→ 401 {"error":{"code":"unauthenticated","message":"请先登录。登录后才能查看寄养单。"}}
