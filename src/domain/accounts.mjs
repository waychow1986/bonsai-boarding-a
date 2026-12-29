// 账号角色与主管所属苗圃（005 计划 4.1；规格 FR-001～FR-003）。

export const ROLES = ['front', 'supervisor', 'finance'];

/** 苗圃代码：大写字母或数字 2～16 位（两位大写字母的正式苗圃代码与 T 开头的测试苗圃都合格式）。 */
export const NURSERY_CODE = /^[0-9A-Z]{2,16}$/;

/** 所属苗圃的问题：null（没有问题）、'not_supervisor'（非主管给了所属苗圃）、'invalid_code'（格式不对）。 */
export function accountNurseryProblem(role, nursery) {
  if (nursery === undefined || nursery === null) return null;
  if (role !== 'supervisor') return 'not_supervisor';
  if (typeof nursery !== 'string' || !NURSERY_CODE.test(nursery)) return 'invalid_code';
  return null;
}
