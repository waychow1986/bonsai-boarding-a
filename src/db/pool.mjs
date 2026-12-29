// 数据库连接池。只从注入的环境变量读取依赖配置（AIDH_DEP_DB_*），不打印连接信息。

import pg from 'pg';

// date 列按原样返回 YYYY-MM-DD 字符串（苗圃日历日，不经时区换算）；numeric 默认就是字符串。
pg.types.setTypeParser(1082, (value) => value);

export function dbConfigFromEnv(env = process.env) {
  const missing = ['AIDH_DEP_DB_ADDRESS', 'AIDH_DEP_DB_DATABASE', 'AIDH_DEP_DB_USER', 'AIDH_DEP_DB_PASSWORD'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`缺少数据库配置：${missing.join('、')}`);
  const address = env.AIDH_DEP_DB_ADDRESS;
  const i = address.lastIndexOf(':');
  const host = i > 0 ? address.slice(0, i) : address;
  const port = i > 0 ? Number(address.slice(i + 1)) : 5432;
  return { host, port, database: env.AIDH_DEP_DB_DATABASE, user: env.AIDH_DEP_DB_USER, password: env.AIDH_DEP_DB_PASSWORD };
}

const SCHEMA_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/** schema 可选：集成测试用临时模式，连接时设 search_path。 */
export function createPool({ env = process.env, schema = null, max = 5 } = {}) {
  const config = { ...dbConfigFromEnv(env), max, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 };
  if (schema) {
    if (!SCHEMA_NAME.test(schema)) throw new Error('模式名不合要求');
    config.options = `-c search_path=${schema}`;
  }
  const pool = new pg.Pool(config);
  // 空闲连接出错时不让进程崩溃；错误由下一次查询暴露
  pool.on('error', () => {});
  return pool;
}
