// 登录后跳转地址的判断（计划 5.5）：只接受站内路径，其余一律回到 /orders。纯函数，浏览器与服务端共用。

export function safeNext(value) {
  if (typeof value !== 'string' || value.length === 0) return '/orders';
  if (value[0] !== '/') return '/orders';
  if (value.length > 1 && (value[1] === '/' || value[1] === '\\')) return '/orders';
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return '/orders';
  }
  return value;
}
