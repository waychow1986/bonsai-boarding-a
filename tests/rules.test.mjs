import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateNotice, validateCheckOut, validateRenewal, validateVoidReason, validateMoveTarget, voidDenied } from '../src/domain/rules.mjs';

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

test('AC-108、AC-17：续寄各项，全部列出；带新单号即 not_allowed（计划 8.4 修改）', () => {
  const base = { checkIn: '2027-05-25', today: '2027-07-09' };
  const ok = { ...base, renewOn: '2027-07-09', newPickupDate: '2027-08-09' };
  assert.deepEqual(validateRenewal(ok), []);
  const errs = validateRenewal({ ...ok, newOrderIdGiven: true, newPickupDate: '2027-07-09' });
  assert.deepEqual(errs, [
    { field: 'newOrderId', code: 'not_allowed', message: '新寄养单号由系统给出，不能填写。' },
    { field: 'newPickupDate', code: 'not_after_renew_on', message: '新约定取回日必须晚于续寄日 2027-07-09。' },
  ]);
  assert.deepEqual(codes(validateRenewal({ ...ok, renewOn: '2027-05-24' })), ['renewOn:before_check_in']);
  assert.equal(validateRenewal({ ...ok, renewOn: '2027-05-24' })[0].message, '续寄日 2027-05-24 早于原单进园日 2027-05-25，请重新选择。');
  assert.equal(validateRenewal({ ...ok, renewOn: '2027-07-10', newPickupDate: '2027-08-01' })[0].message, '续寄日 2027-07-10 晚于今天 2027-07-09，请重新选择。');
  assert.deepEqual(codes(validateRenewal({ ...ok, newPickupDate: '2027-13-01' })), ['newPickupDate:invalid_date']);
  assert.deepEqual(codes(validateRenewal({ ...ok, renewOn: 'bad' })), ['renewOn:invalid_date']);
  assert.equal(validateRenewal({ ...ok, renewOn: 'bad' })[0].message, '续寄日不是有效的日期。');
});

test('AC-14：出园日、续寄日 7/2–7/9 落在暂停中不受理，7/1、7/10 可以', () => {
  const pauses = [{ startsOn: '2027-07-01', returnsOn: '2027-07-10' }];
  const base = { checkIn: '2027-06-10', today: '2027-07-12', pauses };
  for (const d of ['2027-07-01', '2027-07-10']) assert.deepEqual(validateCheckOut({ ...base, checkOut: d }), []);
  for (const d of ['2027-07-02', '2027-07-05', '2027-07-09']) {
    assert.deepEqual(codes(validateCheckOut({ ...base, checkOut: d })), ['checkOut:in_pause']);
    assert.deepEqual(codes(validateRenewal({ ...base, renewOn: d, newPickupDate: '2027-08-01' })), ['renewOn:in_pause']);
  }
  const e = validateCheckOut({ ...base, checkOut: '2027-07-05' })[0];
  assert.equal(e.message, '盆栽还在参展暂停中（2027-07-01 外出，2027-07-10 回园），2027-07-02 至 2027-07-09 不能作为出园日。请在 2027-07-10 回园当天或以后登记出园。');
  assert.deepEqual(e.args, { startsOn: '2027-07-01', returnsOn: '2027-07-10' });
});

test('AC-22：作废原因必填、最多 200 字（按字符计）', () => {
  assert.deepEqual(validateVoidReason('  ').errors.map((e) => e.code), ['required']);
  assert.deepEqual(validateVoidReason(undefined).errors.map((e) => e.code), ['required']);
  assert.equal(validateVoidReason('').errors[0].message, '请填写作废原因。');
  const r200 = validateVoidReason(` ${'错'.repeat(200)} `);
  assert.deepEqual([r200.errors, r200.value.length], [[], 200]);
  const r201 = validateVoidReason('错'.repeat(201));
  assert.equal(r201.errors[0].code, 'too_long');
  assert.equal(r201.errors[0].message, '作废原因最多 200 字，现在 201 字。');
});

test('AC-108：转入苗圃必选、不能是当前苗圃、须是已有苗圃', () => {
  const ns = ['HQ', 'LS', 'QS'];
  assert.deepEqual(validateMoveTarget('QS', 'LS', ns), []);
  assert.deepEqual(validateMoveTarget('', 'LS', ns).map((e) => e.code), ['required']);
  assert.deepEqual(validateMoveTarget(undefined, 'LS', ns).map((e) => e.code), ['required']);
  assert.deepEqual(validateMoveTarget('LS', 'LS', ns).map((e) => e.code), ['same_nursery']);
  assert.deepEqual(validateMoveTarget('ZZ', 'LS', ns).map((e) => e.code), ['not_allowed']);
});

test('AC-23、AC-24、D-16：不能作废的原因与判断顺序', () => {
  const open = { voidedOn: null, renewedTo: null, checkOut: null };
  assert.equal(voidDenied(open, 'supervisor'), null);
  assert.deepEqual(voidDenied(open, 'front'), { reason: 'role' });
  assert.deepEqual(voidDenied({ ...open, checkOut: '2027-07-01', renewedTo: 'JY27HQ0004' }, 'supervisor'), { reason: 'renewed', renewedTo: 'JY27HQ0004' });
  assert.deepEqual(voidDenied({ ...open, checkOut: '2027-07-01' }, 'supervisor'), { reason: 'closed' });
  assert.deepEqual(voidDenied({ ...open, checkOut: '2027-07-01' }, 'front'), { reason: 'closed' });
  assert.deepEqual(voidDenied({ ...open, voidedOn: '2027-07-02' }, 'supervisor'), { reason: 'voided' });
});
