// 运维脚本（001 计划 RISK-1；002 计划 5.6；004 计划 4.1、4.5）。
//
//   node scripts/orders.mjs create < order.json
//     登记新寄养单。order.json：{ "nursery", "orderedOn", "checkIn", "pickupDate", "pots": [{ "diameterCm", "dailyPrice" }],
//     "customerName", "customerPhone" }。客户姓名（去掉首尾空白后 1～50 个字）与客户电话（11 位数字）必填（004 FR-002）。
//     单号由系统按 JY + 两位年份（取下单日期）+ 苗圃代码 + 四位流水给出；传入 id 键即报错、不登记（R12）。
//     该苗圃该年流水已编到 9999 时不登记（R11）。成功时只输出“已登记 {系统给出的单号}”；失败时输出消息并以退出码 1 退出。
//
//   node scripts/orders.mjs backfill-customers < customers.csv
//     一次性补录已有单子的客户资料（004 FR-010～FR-014）。CSV（UTF-8），第一行表头“单号,客户姓名,客户电话”。
//     全部写入时退出码 0；有未写入的行、整个文件不处理或库出错时 1；用法不对时 2。
//
// 输出都不含客户姓名与电话（004 FR-060）。

import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { createOrder, applyCustomerBackfill, OrderInputError, SerialExhaustedError } from '../src/db/repo.mjs';
import { decodeBackfillBytes, planBackfill, formatResult, dbFailure } from '../src/domain/backfill.mjs';

const USAGE = ['用法：', '  node scripts/orders.mjs create < order.json', '  node scripts/orders.mjs backfill-customers < customers.csv'].join('\n');
const command = process.argv[2];
if (!['create', 'backfill-customers'].includes(command) || process.argv.length !== 3) {
  console.error(USAGE);
  process.exit(2);
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const bytes = Buffer.concat(chunks);

if (command === 'create') await create(bytes);
else await backfill(bytes);

async function create(raw) {
  let input;
  try {
    input = JSON.parse(raw.toString('utf8'));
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
    const order = await createOrder(pool, input, { requireCustomer: true });
    console.log(`已登记 ${order.id}`);
  } catch (err) {
    if (err instanceof OrderInputError || err instanceof SerialExhaustedError) console.error(err.message);
    else console.error(`登记失败：${err.constructor?.name ?? 'Error'}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

async function backfill(raw) {
  const decoded = decodeBackfillBytes(raw);
  const plan = decoded.fatal ? decoded : planBackfill(decoded.text);
  if (plan.fatal) {
    console.log(plan.fatal);
    process.exitCode = 1;
    return;
  }
  const pool = createPool({ max: 1 });
  try {
    await migrate(pool);
    const { written, problems } = await applyCustomerBackfill(pool, plan.rows);
    const out = formatResult(plan.rows.length, written, problems);
    console.log(out.lines.join('\n'));
    process.exitCode = out.exitCode;
  } catch (err) {
    console.log(dbFailure(err));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
