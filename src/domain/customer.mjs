// 客户姓名与电话的校验、入库前的整理，以及列表按电话查询的条件解析（004 计划 4.1、4.2；规格 FR-001、FR-021、BR-1、S3、A2、A8）。
// 这里的函数都不把取值写进消息或日志（FR-060）。

export const NAME_MAX = 50;
const PHONE = /^[0-9]{11}$/;
const LAST4 = /^[0-9]{4}$/;

/** 'missing' | 'invalid' | null。字数按 Unicode 字符计，与库中 char_length 一致。 */
export function customerNameProblem(v) {
  if (v === undefined || v === null) return 'missing';
  if (typeof v !== 'string') return 'invalid';
  const n = [...v.trim()].length;
  return n === 0 || n > NAME_MAX ? 'invalid' : null;
}

/** 'missing' | 'invalid' | null。只认 ASCII 数字 11 位，前后空白忽略。 */
export function customerPhoneProblem(v) {
  if (v === undefined || v === null) return 'missing';
  if (typeof v !== 'string') return 'invalid';
  return PHONE.test(v.trim()) ? null : 'invalid';
}

export const normalizeCustomerName = (v) => v.trim();
export const normalizeCustomerPhone = (v) => v.trim();

/** 登记脚本的消息（计划 4.1 表）。 */
export const CUSTOMER_MESSAGES = {
  name: {
    missing: '没有登记：缺少客户姓名（customerName）',
    invalid: '没有登记：客户姓名去掉首尾空白后不能为空，最多 50 个字（customerName）',
  },
  phone: {
    missing: '没有登记：缺少客户电话（customerPhone）',
    invalid: '没有登记：客户电话须为 11 位数字（customerPhone）',
  },
};

/**
 * 校验一组客户资料。required 为 false 时两项都没有返回 { customer: null }；
 * 否则先查姓名再查电话，返回 { message } 或 { customer: { name, phone } }。
 */
export function checkCustomer(input, { required }) {
  const name = input.customerName;
  const phone = input.customerPhone;
  const absent = (v) => v === undefined || v === null;
  if (!required && absent(name) && absent(phone)) return { customer: null };
  const nameProblem = customerNameProblem(name);
  if (nameProblem) return { message: CUSTOMER_MESSAGES.name[nameProblem] };
  const phoneProblem = customerPhoneProblem(phone);
  if (phoneProblem) return { message: CUSTOMER_MESSAGES.phone[phoneProblem] };
  return { customer: { name: normalizeCustomerName(name), phone: normalizeCustomerPhone(phone) } };
}

/** 列表地址上的 phone：{ kind: 'full' | 'last4', value } 或 null（不合要求）。 */
export function parsePhoneQuery(raw) {
  const v = String(raw).trim();
  if (PHONE.test(v)) return { kind: 'full', value: v };
  if (LAST4.test(v)) return { kind: 'last4', value: v };
  return null;
}
