// 账号角色与所属苗圃（005 计划 4.1；007 计划 4.7：前台也可登记所属苗圃，财务不能）。

export const ROLES = ['front', 'supervisor', 'finance'];

/** 可以登记所属苗圃的角色（007 FR-050）。 */
export const NURSERY_ROLES = ['front', 'supervisor'];

/** 苗圃代码：大写字母或数字 2～16 位（两位大写字母的正式苗圃代码与 T 开头的测试苗圃都合格式）。 */
export const NURSERY_CODE = /^[0-9A-Z]{2,16}$/;

/** 所属苗圃的问题：null（没有问题）、'role_not_allowed'（财务给了所属苗圃）、'invalid_code'（格式不对）。 */
export function accountNurseryProblem(role, nursery) {
  if (nursery === undefined || nursery === null) return null;
  if (!NURSERY_ROLES.includes(role)) return 'role_not_allowed';
  if (typeof nursery !== 'string' || !NURSERY_CODE.test(nursery)) return 'invalid_code';
  return null;
}
