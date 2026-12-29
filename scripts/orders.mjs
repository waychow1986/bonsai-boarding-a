// 运维脚本：在正式环境登记新寄养单（001 计划 RISK-1；002 计划 5.6）。
//   node scripts/orders.mjs create < order.json
// order.json：{ "nursery", "orderedOn", "checkIn", "pickupDate", "pots": [{ "diameterCm", "dailyPrice" }] }。
// 单号由系统按 JY + 两位年份（取下单日期）+ 苗圃代码 + 四位流水给出；传入 id 键即报错、不登记（R12）。
// 该苗圃该年流水已编到 9999 时不登记（R11）。成功时只输出“已登记 {系统给出的单号}”；失败时输出消息并以退出码 1 退出。

import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { createOrder, OrderInputError, SerialExhaustedError } from '../src/db/repo.mjs';

if (process.argv[2] !== 'create' || process.argv.length !== 3) {
  console.error('用法：node scripts/orders.mjs create < order.json');
  process.exit(2);
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
let input;
try {
  input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
} catch {
  console.error('标准输入不是合法的 JSON。');
  process.exit(2);
}
if (input === null || typeof input !== 'object' || Array.isArray(input)) {
  console.error('标准输入须为一个 JSON 对象。');
  process.exit(2);
}

const pool = createPool({ max: 1 });
try {
  await migrate(pool);
  const order = await createOrder(pool, input);
  console.log(`已登记 ${order.id}`);
} catch (err) {
  if (err instanceof OrderInputError || err instanceof SerialExhaustedError) {
    console.error(err.message);
    process.exitCode = 1;
  } else {
    console.error(`登记失败：${err.constructor?.name ?? 'Error'}`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
