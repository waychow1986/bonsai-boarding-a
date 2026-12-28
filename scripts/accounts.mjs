// 运维脚本：预设或更新账号（意图假设 7；计划 T-6）。在服务容器内执行，读同样的 AIDH_DEP_DB_* 变量。
//   node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front|supervisor
// 密码从标准输入读一行，不进命令行参数，不回显、不打印。更新账号不会解除锁定，也不改连续输错次数。

import { createInterface } from 'node:readline';
import { createPool } from '../src/db/pool.mjs';
import { migrate } from '../src/db/migrate.mjs';
import { upsertAccount } from '../src/db/repo.mjs';
import { hashPassword } from '../src/auth/passwords.mjs';

const USAGE = '用法：node scripts/accounts.mjs upsert --login <账号> --name <姓名> --role front|supervisor（密码从标准输入读一行）';

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i].startsWith('--') || rest[i + 1] === undefined) return null;
    opts[rest[i].slice(2)] = rest[i + 1];
  }
  return { command, opts };
}

async function readLine() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return '';
}

const args = parseArgs(process.argv.slice(2));
if (!args || args.command !== 'upsert') {
  console.error(USAGE);
  process.exit(2);
}
const { login, name, role } = args.opts;
if (!login || !name || !['front', 'supervisor'].includes(role)) {
  console.error(USAGE);
  process.exit(2);
}
if (process.stdin.isTTY) process.stderr.write('请输入密码（不回显）：');
const password = await readLine();
if (!password) {
  console.error('没有读到密码。');
  process.exit(2);
}
const pool = createPool({ max: 1 });
try {
  await migrate(pool);
  const inserted = await upsertAccount(pool, { login, name, role, passwordHash: await hashPassword(password) });
  console.log(inserted ? `已新建账号 ${login}` : `已更新账号 ${login}`);
} catch (err) {
  console.error(`账号保存失败：${err.constructor?.name ?? 'Error'}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
