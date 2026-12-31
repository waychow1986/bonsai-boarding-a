// 007 计划 4.1、4.3：能否生成凭条（U-1）与凭条内容（U-2）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receiptDenied, receiptView, receiptFileName, RECEIPT_KEEP } from '../src/domain/receipt.mjs';

// 进园 2027-06-01、约定取回 2027-07-20：7/19 在养，7/20 待取，代管从 7/26 起（2027-03-01～08-31 为 +6 天）
const base = {
  id: 'JY27QS0008', nursery: 'QS', checkIn: '2027-06-01', pickupDate: '2027-07-20', checkOut: null, transferredOn: null, voidedOn: null,
  pots: [{ seq: 2, diameterCm: '25.0', dailyPrice: '3.15' }, { seq: 1, diameterCm: '40', dailyPrice: '6.35' }],
  customer: { name: '王小明', phone: '13800001234' },
};
const front = { role: 'front', nursery: 'QS' };
const sup = { role: 'supervisor', nursery: 'QS' };
const voided = { ...base, voidedOn: '2027-06-10' };
const closed = { ...base, checkOut: '2027-06-02' };
const other = { ...base, nursery: 'LS' };

test('保留最近 3 次', () => {
  assert.equal(RECEIPT_KEEP, 3);
});

test('U-1 可生成：本苗圃在养、待取、代管、待处置', () => {
  for (const acc of [front, sup]) {
    assert.equal(receiptDenied(acc, base, '2027-07-19'), null, '在养');
    assert.equal(receiptDenied(acc, base, '2027-07-20'), null, '待取');
    assert.equal(receiptDenied(acc, base, '2027-07-30'), null, '代管');
    assert.equal(receiptDenied(acc, { ...base, transferredOn: '2027-08-30' }, '2027-09-01'), null, '待处置');
  }
});

test('U-1 五种原因各自成立', () => {
  assert.deepEqual(receiptDenied({ role: 'finance', nursery: null }, base, '2027-07-19'), { reason: 'finance' });
  assert.deepEqual(receiptDenied({ role: 'front', nursery: null }, base, '2027-07-19'), { reason: 'no_nursery' });
  assert.deepEqual(receiptDenied({ role: 'supervisor' }, base, '2027-07-19'), { reason: 'no_nursery' });
  assert.deepEqual(receiptDenied(front, voided, '2027-07-19'), { reason: 'voided' });
  assert.deepEqual(receiptDenied(sup, closed, '2027-07-19'), { reason: 'closed', checkOut: '2027-06-02' });
  assert.deepEqual(receiptDenied(front, other, '2027-07-19'), { reason: 'other_nursery', orderNursery: 'LS', accountNursery: 'QS' });
});

test('U-1 同时成立时只返回顺序最前的', () => {
  assert.equal(receiptDenied({ role: 'finance', nursery: null }, { ...voided, nursery: 'LS' }, '2027-07-19').reason, 'finance');
  assert.equal(receiptDenied({ role: 'front', nursery: null }, other, '2027-07-19').reason, 'no_nursery');
  assert.equal(receiptDenied({ role: 'front', nursery: null }, voided, '2027-07-19').reason, 'no_nursery');
  assert.equal(receiptDenied(front, { ...voided, nursery: 'LS' }, '2027-07-19').reason, 'voided');
  assert.equal(receiptDenied(front, { ...closed, nursery: 'LS' }, '2027-07-19').reason, 'closed');
  // 作废优先于已结束（作废的单子不会再出园，这里只验先后）
  assert.equal(receiptDenied(front, { ...closed, voidedOn: '2027-06-10' }, '2027-07-19').reason, 'voided');
});

test('U-1 苗圃代码大小写不同算别的苗圃', () => {
  assert.equal(receiptDenied({ role: 'front', nursery: 'QS' }, { ...base, nursery: 'qs' }, '2027-07-19').reason, 'other_nursery');
});

test('U-2 receiptView：编号、后四位、盆按序号、盆径写法、文件名；不带客户、苗圃、价格', () => {
  const v = receiptView({ ...base, pots: [...base.pots, { seq: 3, diameterCm: '35.50', dailyPrice: '1' }] }, { at: '2027-06-20T06:32:10Z' }, 'Asia/Shanghai');
  assert.deepEqual(v, {
    orderId: 'JY27QS0008',
    receiptNo: 'PZ-JY27QS0008',
    last4: '0008',
    generatedAt: '2027-06-20T06:32:10.000Z',
    timeZone: 'Asia/Shanghai',
    pickupDate: '2027-07-20',
    potCount: 3,
    pots: [{ seq: 1, diameterCm: '40' }, { seq: 2, diameterCm: '25' }, { seq: 3, diameterCm: '35.5' }],
    fileName: 'JY27QS0008_hx.html',
  });
  const json = JSON.stringify(v);
  for (const bad of ['customer', 'nursery', 'Price', '王小明', '13800001234', '6.35']) assert.ok(!json.includes(bad), bad);
});

test('U-2 旧单号取最后 4 个字符', () => {
  const at = { at: new Date('2027-06-20T06:32:10Z') };
  assert.equal(receiptView({ ...base, id: 'QS-7' }, at, 'Asia/Shanghai').last4, 'QS-7');
  assert.equal(receiptView({ ...base, id: 'T001234' }, at, 'Asia/Shanghai').last4, '1234');
  assert.equal(receiptView({ ...base, id: 'T001234' }, at, 'Asia/Shanghai').generatedAt, '2027-06-20T06:32:10.000Z');
  assert.equal(receiptFileName('QS-7'), 'QS-7_hx.html');
});
