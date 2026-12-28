// 静态检查（开发者命令 staticAnalysis）：
// 1. src/ scripts/ tests/ tests-integration/ e2e/ 下每个 .mjs 执行 node --check；
// 2. docs/*.json 与当前 Feature 目录的 runtime/deployment.json 是合法 JSON；
// 3. src/ 中没有疑似写死的口令。

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const failures = [];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const sources = ['src', 'scripts', 'tests', 'tests-integration', 'e2e'].flatMap((d) => walk(join(ROOT, d)));
let checked = 0;
for (const file of sources.filter((f) => f.endsWith('.mjs'))) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    checked += 1;
  } catch (err) {
    failures.push(`语法错误：${file.slice(ROOT.length)}\n${err.stderr?.toString() ?? ''}`);
  }
}

const context = JSON.parse(readFileSync(join(ROOT, '.ai-delivery/context.json'), 'utf8'));
const jsonFiles = [
  ...walk(join(ROOT, 'docs')).filter((f) => f.endsWith('.json')),
  join(ROOT, context.activeFeatureDirectory, 'runtime/deployment.json'),
  join(ROOT, 'package.json'),
];
for (const file of jsonFiles) {
  try {
    JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    failures.push(`JSON 不合法：${file.slice(ROOT.length)}（${err.message}）`);
  }
}

const HARDCODED = /password\s*[:=]\s*['"][^'"]+['"]/i;
for (const file of walk(join(ROOT, 'src'))) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (HARDCODED.test(line)) failures.push(`疑似写死的口令：${file.slice(ROOT.length)}:${i + 1}`);
  });
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`静态检查通过：${checked} 个 .mjs 文件语法正确，${jsonFiles.length} 个 JSON 文件合法，src/ 中没有写死的口令。`);
