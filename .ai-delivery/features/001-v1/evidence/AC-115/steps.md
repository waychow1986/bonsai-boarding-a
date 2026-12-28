# AC-115 服务日志检查（只读平台提供的已脱敏日志 QA_SERVICE_LOGS_DIR，不读集群）

- status=ok，读取时刻 2026-12-28T12:48:05.082927217Z，3189 行，时间 2026-12-28T12:28:27.749772394Z ~ 2026-12-28T12:48:02.749553142Z；覆盖本会话全部登录操作（AC16 12:4x、AC-101 锁定、AC-102 空闲，均在 12:47 之前）
- 登录相关事件计数：{"auth.login:ok": 29, "auth.login:rejected": 14}（rejected 含错误密码、不存在账号与锁定期间的尝试）
- 日志中出现前台核验账号密码原文的行数：0
- 日志中出现主管核验账号密码原文的行数：0
- 日志中出现造数令牌原文的行数：0
- 日志中出现本会话输入的错误密码样本「wrong-password-x」的行数：0
- 日志中出现本会话输入的错误密码样本「whatever-123」的行数：0
- 日志中出现本会话输入的错误密码样本「bad-1」的行数：0
- 日志中出现本会话输入的错误密码样本「bad-5」的行数：0
- 日志中出现本会话输入的错误密码样本「x-wrong-1」的行数：0
- 日志中出现字样 password 的行数：0；出现 Cookie 名 boarding_session 的行数：0

## 登录事件样例（原样）
```
2026-12-28T12:45:41.433532659Z {"time":"2026-12-28T12:45:41.433Z","level":"info","event":"auth.login","result":"rejected"}
2026-12-28T12:45:42.750625567Z {"time":"2026-12-28T12:45:42.750Z","level":"info","event":"auth.login","result":"ok"}
2026-12-28T12:45:59.749905685Z {"time":"2026-12-28T12:45:59.749Z","level":"info","event":"auth.login","result":"ok"}
2026-12-28T12:46:06.614845090Z {"time":"2026-12-28T12:46:06.614Z","level":"info","event":"auth.login","result":"rejected"}
2026-12-28T12:46:07.918669595Z {"time":"2026-12-28T12:46:07.918Z","level":"info","event":"auth.login","result":"ok"}
2026-12-28T12:46:24.833258896Z {"time":"2026-12-28T12:46:24.833Z","level":"info","event":"auth.login","result":"ok"}
2026-12-28T12:46:44.284011292Z {"time":"2026-12-28T12:46:44.283Z","level":"info","event":"auth.login","result":"ok"}
2026-12-28T12:47:34.014142412Z {"time":"2026-12-28T12:47:34.013Z","level":"info","event":"auth.login","result":"ok"}
```
