# AC-115 第 3 轮：日志检查（2026-12-28T13:14:20Z）

平台提供的测试环境服务日志（`QA_SERVICE_LOGS_DIR`，已脱敏）；脚本 python 读取 logs.jsonl，统计各字符串出现次数（只输出次数，不输出机密）。本轮操作时段 13:11–13:14（UTC），日志读到 13:13:48，覆盖本轮全部登录请求（最后一次登录在 13:13:3x）。

```
{"status":"ok","readAt":"2026-12-28T13:13:51.207451232Z","reason":null,"logsReadAt":"2026-12-28T13:13:51.207451232Z","lines":2534,"droppedOldest":0,"pending":false,"refreshSeconds":30,"gaps":[]}
total 2534 round3 894 first/last 2026-12-28T13:11:03.979260324Z 2026-12-28T13:13:48.979683286Z
前台核验密码 0
主管核验密码 0
造数令牌 0
本轮一次性账号密码前缀 Pw- 0
不存在账号密码样本 whatever- 0
字样 password 0
字样 密码 0
Cookie 名 sid 0
账号名 test-verify-lock 0
621 http.request 
261 auth.login rejected
12 auth.login ok
{"time":"2026-12-28T13:13:48.979Z","level":"info","event":"http.request","method":"GET","route":"/healthz","status":200,"ms":0}
```

说明：本轮登录请求中有 12 次成功（与脚本中的成功次数 12 一致），260 余次拒绝（含 100 次、30 次等并发错误密码，锁定期间的尝试，以及不存在账号）。两个核验账号的密码、造数令牌、本轮一次性账号随机密码的公共前缀 `Pw-`、不存在账号的密码样本前缀 `whatever-`、`password`/“密码”字样、Cookie 名、一次性账号名，在全部 2534 行日志中出现 0 次。
