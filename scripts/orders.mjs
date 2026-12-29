// 运维脚本：在正式环境登记新寄养单（计划 RISK-1，按本交付人的决定 DC-0003 采用）。
//   node scripts/orders.mjs create < order.json
// order.json 的字段与现有登记相同：{ "id", "nursery", "orderedOn", "checkIn", "pickupDate", "pots": [{ "diameterCm", "dailyPrice" }] }
// 规则与提示和现有登记相同（另拒绝格式对但不是真实日历日的日期，计划 T-8）。成功时只输出“已登记 {单号}”；失败时输出原消息并以非 0 退出。

import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { createOrder, OrderInputError } from '../src/db/repo.mjs';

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
  if (err instanceof OrderInputError) {
    console.error(err.message);
    process.exitCode = 1;
  } else {
    console.error(`登记失败：${err.constructor?.name ?? 'Error'}`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
