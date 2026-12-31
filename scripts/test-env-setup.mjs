// 测试环境准备命令（部署声明 testEnvironmentSetupCommands；计划 7.4；005 计划 7.3；007 计划 7.3）：经造数入口建（或更新）核验用的五个账号，
// 核验前台 test-verify-qiantai 与核验主管 test-verify-zhuguan 的所属苗圃设为测试苗圃 TVQS；-wu 结尾的两个没有登记所属苗圃。
// 可重复执行、只建不清、不输出密码。只用 Node 内置 fetch。

const BASE = process.env.AIDH_SERVICE_WEB_URL;
const TOKEN = process.env.AIDH_SECRET_TEST_HOOK_TOKEN;
const ACCOUNTS = [
  { login: 'test-verify-qiantai', name: '核验前台', role: 'front', nursery: 'TVQS', secret: 'AIDH_SECRET_VERIFY_FRONT_PASSWORD' },
  { login: 'test-verify-qiantai-wu', name: '核验前台（未登记苗圃）', role: 'front', nursery: null, secret: 'AIDH_SECRET_VERIFY_FRONT_NO_NURSERY_PASSWORD' },
  { login: 'test-verify-zhuguan', name: '核验主管', role: 'supervisor', nursery: 'TVQS', secret: 'AIDH_SECRET_VERIFY_SUPERVISOR_PASSWORD' },
  { login: 'test-verify-zhuguan-wu', name: '核验主管（未登记苗圃）', role: 'supervisor', nursery: null, secret: 'AIDH_SECRET_VERIFY_SUPERVISOR_NO_NURSERY_PASSWORD' },
  { login: 'test-verify-caiwu', name: '核验财务', role: 'finance', secret: 'AIDH_SECRET_VERIFY_FINANCE_PASSWORD' },
];

const missing = ['AIDH_SERVICE_WEB_URL', 'AIDH_SECRET_TEST_HOOK_TOKEN', ...ACCOUNTS.map((a) => a.secret)].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`缺少环境变量：${missing.join('、')}`);
  process.exit(1);
}

async function upsert(account) {
  const url = new URL('/api/test/accounts', BASE);
  let lastError = '';
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-test-token': TOKEN },
        body: JSON.stringify({
          login: account.login, name: account.name, role: account.role, password: process.env[account.secret],
          ...(account.nursery !== undefined ? { nursery: account.nursery } : {}),
        }),
      });
      if (res.status === 200 || res.status === 201) return res.status === 201 ? '新建' : '更新';
      lastError = `HTTP ${res.status}`;
      if (res.status < 500) break;
    } catch (err) {
      lastError = err.cause?.code ?? err.name;
    }
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  throw new Error(`账号 ${account.login} 准备失败：${lastError}`);
}

try {
  for (const account of ACCOUNTS) {
    const result = await upsert(account);
    console.log(`账号 ${account.login}（${account.name}）已${result}`);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
