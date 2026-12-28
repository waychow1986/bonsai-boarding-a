// 构建检查（开发者命令 build；项目没有编译步骤）：服务模块与领域模块都能导入；页面引用的静态文件与脚本之间的导入都存在。

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('..', import.meta.url).pathname;
const failures = [];

const modules = [
  'src/server/app.mjs',
  'src/orders.mjs',
  ...readdirSync(join(ROOT, 'src/domain')).filter((f) => f.endsWith('.mjs')).map((f) => `src/domain/${f}`),
];
for (const m of modules) {
  try {
    await import(pathToFileURL(join(ROOT, m)).href);
  } catch (err) {
    failures.push(`无法导入 ${m}：${err.message}`);
  }
}

const WEB = join(ROOT, 'src/web');
const assetPath = (ref) => join(WEB, ref.replace(/^\/assets\//, ''));
for (const page of readdirSync(WEB).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(WEB, page), 'utf8');
  for (const [, ref] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    if (!existsSync(assetPath(ref))) failures.push(`${page} 引用的 ${ref} 不存在`);
  }
}
const JS = join(WEB, 'js');
for (const file of readdirSync(JS).filter((f) => f.endsWith('.mjs'))) {
  const text = readFileSync(join(JS, file), 'utf8');
  for (const [, ref] of text.matchAll(/from '(\.[^']+)'/g)) {
    if (!existsSync(join(dirname(join(JS, file)), ref))) failures.push(`js/${file} 导入的 ${ref} 不存在`);
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`构建检查通过：${modules.length} 个模块可导入，页面引用的静态文件都存在。`);
process.exit(0);
