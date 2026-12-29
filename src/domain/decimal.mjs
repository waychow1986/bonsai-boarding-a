// 精确十进制金额（BigInt 定点），不用二进制浮点（团队口径“金额不用二进制浮点”）。

const PLAIN = /^(\d+)(?:\.(\d+))?$/;

/** 把数字或十进制字符串转成 { units, scale }，值 = units × 10^−scale；不是非负十进制数时返回 null。 */
export function parseDecimal(value) {
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    text = value.toString();
    const exp = /^(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
    if (exp) {
      const digits = exp[1] + (exp[2] ?? '');
      const scale = (exp[2] ?? '').length - Number(exp[3]);
      return scale >= 0 ? { units: BigInt(digits), scale } : { units: BigInt(digits) * 10n ** BigInt(-scale), scale: 0 };
    }
  } else if (typeof value === 'string') {
    text = value;
  } else {
    return null;
  }
  const m = PLAIN.exec(text);
  if (!m) return null;
  const frac = m[2] ?? '';
  return { units: BigInt(m[1] + frac), scale: frac.length };
}

/** 换算到 scale 位小数（scale 不小于原小数位）。 */
export function rescale(dec, scale) {
  return dec.units * 10n ** BigInt(scale - dec.scale);
}

function digitsToString(units, scale, minFraction) {
  const neg = units < 0n;
  let s = (neg ? -units : units).toString().padStart(scale + 1, '0');
  let int = s.slice(0, s.length - scale);
  let frac = s.slice(s.length - scale);
  while (frac.length > minFraction && frac.endsWith('0')) frac = frac.slice(0, -1);
  while (frac.length < minFraction) frac += '0';
  return (neg ? '-' : '') + int + (frac ? `.${frac}` : '');
}

/** halfUnits 个“半个 10^−scale 元”的精确值：至少两位小数，去掉多余的 0。 */
export function formatAmount(halfUnits, scale) {
  return digitsToString(halfUnits * 5n, scale + 1, 2);
}

/** 四舍五入到角（0.05 元及以上进一角），输出一位小数。 */
export function roundToJiao(halfUnits, scale) {
  const tenths = halfUnits * 5n; // 单位 10^−(scale+1) 元
  const divisor = 10n ** BigInt(scale); // 换成角
  const jiao = (tenths * 2n + divisor) / (divisor * 2n);
  return digitsToString(jiao, 1, 1);
}

/** 十进制值的显示：去掉多余的 0，至少 minFraction 位小数。 */
export function formatDecimal(value, minFraction = 0) {
  const dec = parseDecimal(value);
  if (!dec) return String(value);
  return digitsToString(dec.units, dec.scale, minFraction);
}

/** 十进制值比较：a 与 b（整数）比较，返回 a ≥ b。 */
export function decimalAtLeast(value, integer) {
  const dec = parseDecimal(value);
  return dec.units >= BigInt(integer) * 10n ** BigInt(dec.scale);
}

// ---------- 带符号的十进制（005 计划 4.3、4.5：对账单拆分与合计） ----------

const SIGNED = /^(-?)(\d+)(?:\.(\d+))?$/;

/** '-0.025' → { units: -25n, scale: 3 }；不是十进制文字时返回 null。 */
export function parseSignedDecimal(value) {
  const m = SIGNED.exec(String(value));
  if (!m) return null;
  const frac = m[3] ?? '';
  const units = BigInt(m[2] + frac);
  return { units: m[1] ? -units : units, scale: frac.length };
}

function align(a, b) {
  const scale = Math.max(a.scale, b.scale);
  return [rescale(a, scale), rescale(b, scale), scale];
}

export function addDec(a, b) {
  const [x, y, scale] = align(a, b);
  return { units: x + y, scale };
}

export function mulDec(a, b) {
  return { units: a.units * b.units, scale: a.scale + b.scale };
}

/** 十进制值的文字：至少 minFraction 位小数，去掉多余的 0。 */
export function decText(dec, minFraction = 2) {
  return digitsToString(dec.units, dec.scale, minFraction);
}

/** 十进制文字逐个相加，精确、不取整；minFraction 为至少几位小数。 */
export function sumDecimals(values, minFraction = 2) {
  let acc = { units: 0n, scale: 0 };
  for (const v of values) acc = addDec(acc, parseSignedDecimal(v));
  return decText(acc, minFraction);
}

/** a − b，精确、不取整。 */
export function subDecimals(a, b, minFraction = 2) {
  const y = parseSignedDecimal(b);
  return decText(addDec(parseSignedDecimal(a), { units: -y.units, scale: y.scale }), minFraction);
}
