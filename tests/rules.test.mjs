import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateNotice, validateCheckOut, validateRenewal } from '../src/domain/rules.mjs';

const codes = (errors) => errors.map((e) => `${e.field}:${e.code}`);

test('AC-105：通知日期重复、晚于今天、早于进园日', () => {
  const base = { checkIn: '2027-06-25', today: '2027-07-09', existingDates: ['2027-07-05'] };
  const dup = validateNotice({ ...base, date: '2027-07-05' });
  assert.deepEqual(dup, [{ field: 'date', code: 'duplicate_date', message: '2027-07-05 已经记录过一次通知，同一天不能重复记录。' }]);
  assert.deepEqual(validateNotice({ ...base, date: '2027-07-10' }), [{ field: 'date', code: 'after_today', message: '通知日期 2027-07-10 晚于今天 2027-07-09，不能记录。' }]);
  assert.deepEqual(validateNotice({ ...base, date: '2027-06-24' }), [{ field: 'date', code: 'before_check_in', message: '通知日期 2027-06-24 早于进园日 2027-06-25，不能记录。' }]);
  assert.deepEqual(validateNotice({ ...base, date: '2027-06-26' }), []);
  assert.deepEqual(validateNotice({ ...base, date: '2027-07-09' }), []);
  assert.deepEqual(validateNotice({ ...base, date: '2027-06-25' }), []);
  assert.deepEqual(codes(validateNotice({ ...base, date: '2027-02-30' })), ['date:invalid_date']);
  assert.deepEqual(codes(validateNotice({ ...base, date: undefined })), ['date:invalid_date']);
});

test('进园日晚于今天时，两条一起返回', () => {
  assert.deepEqual(codes(validateNotice({ checkIn: '2027-08-01', today: '2027-07-09', existingDates: [], date: '2027-07-20' })), ['date:after_today', 'date:before_check_in']);
});

test('AC-103：出园日早于进园日、晚于今天；同日可以', () => {
  const base = { checkIn: '2027-06-10', today: '2027-07-09' };
  assert.deepEqual(validateCheckOut({ ...base, checkOut: '2027-06-09' }), [{ field: 'checkOut', code: 'before_check_in', message: '出园日 2027-06-09 早于进园日 2027-06-10，请重新选择。' }]);
  assert.deepEqual(validateCheckOut({ ...base, checkOut: '2027-07-10' }), [{ field: 'checkOut', code: 'after_today', message: '出园日 2027-07-10 晚于今天 2027-07-09，请重新选择。' }]);
  assert.deepEqual(validateCheckOut({ ...base, checkOut: '2027-06-10' }), []);
  assert.deepEqual(validateCheckOut({ ...base, checkOut: '2027-07-09' }), []);
  assert.deepEqual(codes(validateCheckOut({ ...base, checkOut: 'x' })), ['checkOut:invalid_date']);
});

test('AC-108：续寄各项，全部列出', () => {
  const base = { checkIn: '2027-05-25', today: '2027-07-09' };
  const ok = { ...base, renewOn: '2027-07-09', newOrderId: 'JY27QS0042', newOrderIdExists: false, newPickupDate: '2027-08-09' };
  assert.deepEqual(validateRenewal(ok), []);
  const errs = validateRenewal({ ...ok, newOrderId: 'JY27QS0030', newOrderIdExists: true, newPickupDate: '2027-07-09' });
  assert.deepEqual(errs, [
    { field: 'newOrderId', code: 'exists', message: '寄养单 JY27QS0030 已存在，请换一个单号。' },
    { field: 'newPickupDate', code: 'not_after_renew_on', message: '新约定取回日必须晚于续寄日 2027-07-09。' },
  ]);
  assert.deepEqual(codes(validateRenewal({ ...ok, renewOn: '2027-05-24' })), ['renewOn:before_check_in']);
  assert.equal(validateRenewal({ ...ok, renewOn: '2027-05-24' })[0].message, '续寄日 2027-05-24 早于原单进园日 2027-05-25，请重新选择。');
  assert.equal(validateRenewal({ ...ok, renewOn: '2027-07-10', newPickupDate: '2027-08-01' })[0].message, '续寄日 2027-07-10 晚于今天 2027-07-09，请重新选择。');
  assert.deepEqual(codes(validateRenewal({ ...ok, newOrderId: '  ' })), ['newOrderId:required']);
  assert.equal(validateRenewal({ ...ok, newOrderId: '' })[0].message, '请填写新寄养单号。');
  assert.deepEqual(codes(validateRenewal({ ...ok, newPickupDate: '2027-13-01' })), ['newPickupDate:invalid_date']);
  assert.deepEqual(codes(validateRenewal({ ...ok, renewOn: 'bad' })), ['renewOn:invalid_date']);
  assert.equal(validateRenewal({ ...ok, renewOn: 'bad' })[0].message, '续寄日不是有效的日期。');
});
