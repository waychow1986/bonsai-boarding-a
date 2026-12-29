import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauseFieldText, inPauseText, activePauseLabel, voidDenyText, moveDenyText } from '../src/web/js/pause-text.mjs';
import { previewErrorMessages } from '../src/web/js/messages.mjs';
import { progressText } from '../src/web/js/progress.mjs';

test('AC-105、AC-02：错误框文字（日期按 zh-CN 显示）', () => {
  assert.equal(pauseFieldText({ name: 'startsOn', code: 'overlap', args: { startsOn: '2027-06-03', returnsOn: '2027-06-05' } }),
    '与已登记的 6 月 3 日至 6 月 5 日暂停重叠，两次暂停的日期不能重叠。');
  assert.equal(pauseFieldText({ name: 'returnsOn', code: 'before_start' }), '回园日期不能早于开始日期。');
  assert.equal(pauseFieldText({ name: 'returnsOn', code: 'too_long', args: { days: 15 } }), '单次暂停不能超过 14 天（首尾都算），现在是 15 天。');
  assert.equal(pauseFieldText({ name: 'startsOn', code: 'status_regress', args: { from: 'custody', to: 'awaiting_pickup', custodyStart: '2027-06-12' } }),
    '按这次暂停，代管开始日将顺延到 6 月 12 日，晚于今天，单子会从“代管”退回“待取”。状态不能退回，不受理。');
});

test('AC-14、AC-101：落在暂停中的说明；参展中标签', () => {
  const p = { startsOn: '2027-07-01', returnsOn: '2027-07-10' };
  assert.equal(inPauseText(p, '出园日', '登记出园'), '盆栽还在参展暂停中（7 月 1 日外出，7 月 10 日回园），7 月 2 日至 7 月 9 日不能作为出园日。请在 7 月 10 日回园当天或以后登记出园。');
  const err = { params: [{ name: 'renewOn', reason: 'in_pause' }], context: { checkIn: '2027-06-10', today: '2027-07-12', pause: p } };
  assert.match(previewErrorMessages('renewOn', err, '2027-07-05')[0], /不能作为续寄日/);
  assert.equal(activePauseLabel(p), '参展中 · 7 月 10 日回园');
});

test('AC-23、AC-24、AC-31：不能作废、不能转苗圃的原因', () => {
  assert.equal(voidDenyText('renewed', 'JY27HQ0004'), '这张单已续成新单 JY27HQ0004，不能作废。');
  assert.equal(voidDenyText('closed'), '已出园结算的单子不能作废。');
  assert.equal(voidDenyText('role'), '只有主管可以作废单子。需要作废时请联系主管。');
  assert.equal(moveDenyText('status', '待处置'), '单子当前为“待处置”，不能转苗圃（只有在养、待取、代管的单子可以转）。');
});

test('待取进度文字按顺延后的代管开始日算；没有顺延时与原文相同；作废', () => {
  // 003 计划 8.4：天数改由接口的 daysToCustody 给出，“明天转代管”改为“1 天后转代管”（D-5）
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 4, daysToCustody: 4 }), '过约定取回日第 4 天，4 天后转代管');
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 7, daysToCustody: 1 }), '过约定取回日第 7 天，1 天后转代管');
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 7, postponedDays: 3, daysToCustody: 4 }), '过约定取回日第 7 天，4 天后转代管');
  assert.equal(progressText({ code: 'awaiting_pickup', overdueDays: 10, postponedDays: 3, daysToCustody: 1 }), '过约定取回日第 10 天，1 天后转代管');
  assert.equal(progressText({ code: 'voided', voidedOn: '2027-07-02' }), '7 月 2 日 作废');
});
