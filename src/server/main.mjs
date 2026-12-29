// 服务入口：读环境变量、建表、监听 PORT（缺省 8080）。配置缺失或非法时写 fatal 日志后退出。

import http from 'node:http';
import { createPool } from '../db/pool.mjs';
import { migrate } from '../db/migrate.mjs';
import { isValidTimeZone } from '../domain/dates.mjs';
import { createApp } from './app.mjs';
import { createLogger } from './log.mjs';

const log = createLogger();

process.on('uncaughtException', (err) => {
  log.fatal('process.uncaught_exception', { errorClass: err?.constructor?.name ?? 'Error', stack: err?.stack });
  process.exit(1);
});

async function start() {
  const timeZone = process.env.AIDH_CONFIG_NURSERY_TIME_ZONE;
  if (!isValidTimeZone(timeZone)) throw new Error('AIDH_CONFIG_NURSERY_TIME_ZONE 缺失或不是合法的 IANA 时区');
  const port = Number(process.env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 不合要求');
  const pool = createPool();
  await migrate(pool);
  log.info('db.migrated', {});
  const app = createApp({ pool, config: { timeZone, testToken: process.env.AIDH_SECRET_TEST_HOOK_TOKEN || null }, log });
  const server = http.createServer(app);
  server.listen(port, () => log.info('server.started', { port }));
  const stop = () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

start().catch((err) => {
  log.fatal('server.start_failed', { reason: err.message, errorClass: err?.constructor?.name ?? 'Error' });
  process.exit(1);
});
