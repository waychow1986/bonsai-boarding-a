// 导出文件中手机号脱敏的公用函数（组织约定“导出文件中的手机号、邮箱一律脱敏”；004 计划 4.6、D-14）。
// 各个导出都调用它，不在每个导出里各写一遍。

export class MaskingError extends Error {}

/** 13812341234 → 138****1234；null → null；其他取值抛错（不原样返回，防止把完整号码写出）。 */
export function maskPhone(phone) {
  if (phone === null || phone === undefined) return null;
  if (typeof phone !== 'string' || !/^[0-9]{11}$/.test(phone)) throw new MaskingError('手机号不是 11 位数字，不能脱敏');
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}
