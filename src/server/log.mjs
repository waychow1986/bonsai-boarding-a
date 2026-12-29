// JSON 行日志（计划 9.3）：{"time","level","event",…}。不接受口令、Cookie、令牌、请求体作为字段。

const FORBIDDEN = /pass|cookie|token|secret|body|authorization/i;

export function createLogger(write = (line) => process.stdout.write(line)) {
  const emit = (level, event, fields = {}) => {
    const entry = { time: new Date().toISOString(), level, event };
    for (const [key, value] of Object.entries(fields)) {
      if (!FORBIDDEN.test(key)) entry[key] = value;
    }
    write(`${JSON.stringify(entry)}\n`);
  };
  return {
    info: (event, fields) => emit('info', event, fields),
    warn: (event, fields) => emit('warn', event, fields),
    error: (event, fields) => emit('error', event, fields),
    fatal: (event, fields) => emit('fatal', event, fields),
  };
}
