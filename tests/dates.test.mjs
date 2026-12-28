import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCalendarDate, addDays, diffDays, todayIn, weekdayIndex, parseClockValue } from '../src/domain/dates.mjs';

test('真实日历日：格式对且日期存在', () => {
  assert.equal(isCalendarDate('2027-02-28'), true);
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isCalendarDate('2027-02-29'), false);
  assert.equal(isCalendarDate('2027-02-30'), false);
  assert.equal(isCalendarDate('2027-13-01'), false);
  assert.equal(isCalendarDate('2027-1-01'), false);
  assert.equal(isCalendarDate(''), false);
  assert.equal(isCalendarDate(null), false);
  assert.equal(isCalendarDate(20270101), false);
});

test('加减天数与相差天数跨月跨年', () => {
  assert.equal(addDays('2027-06-01', 8), '2027-06-09');
  assert.equal(addDays('2027-06-01', 38), '2027-07-09');
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(diffDays('2027-07-09', '2027-06-01'), 38);
  assert.equal(diffDays('2027-05-31', '2027-06-01'), -1);
});

test('今天按苗圃时区取日历日', () => {
  const instant = new Date('2027-07-08T17:30:00Z');
  assert.equal(todayIn('Asia/Shanghai', instant), '2027-07-09');
  assert.equal(todayIn('UTC', instant), '2027-07-08');
});

test('星期：2027-07-09 是周五', () => {
  assert.equal(weekdayIndex('2027-07-09'), 5);
  assert.equal(weekdayIndex('2027-07-11'), 0);
});

test('测试时钟取值：日期取该日中午，时刻须带时区', () => {
  assert.equal(todayIn('Asia/Shanghai', parseClockValue('2027-07-09', 'Asia/Shanghai', true)), '2027-07-09');
  assert.equal(parseClockValue('2027-07-09T10:00:00+08:00', 'Asia/Shanghai', true).toISOString(), '2027-07-09T02:00:00.000Z');
  assert.equal(parseClockValue('2027-07-09', 'Asia/Shanghai', false), null);
  assert.equal(parseClockValue('2027-07-09T10:00:00', 'Asia/Shanghai', true), null);
  assert.equal(parseClockValue('明天', 'Asia/Shanghai', true), null);
  assert.equal(parseClockValue('2027-02-30', 'Asia/Shanghai', true), null);
});
