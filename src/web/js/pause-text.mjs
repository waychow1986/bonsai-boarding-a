// 参展暂停、作废、转苗圃各页共用的文字（计划第 6 节、D-12）：按接口给出的代码与 args 组织文字，日期用 Intl.DateTimeFormat 显示。
// 本模块不依赖浏览器接口，单元测试直接导入。

import { monthDay, dateRange } from './format.mjs';

export const MAX_PAUSE_DAYS = 14;
export const MAX_PAUSES_PER_YEAR = 2;
export const PAUSE_RULES = '可以登记在养、待取、代管的单子；单次首尾共不超过 14 天；同一张单同一年最多 2 次，跨年的按开始日所在年份计。';
export const PAUSE_EFFECT = '暂停不改变状态，约定取回日不顺延；暂停的天（开始日、回园日都算）不计养护日，数代管第几天、代管满 30 天时也不算这些天。撤销的暂停不计次数，也不再扣养护日。';

/** 暂停登记、修改回园日的字段错误 → 页面文字。values：页面上的 { startsOn, returnsOn }。 */
export function pauseFieldText(f, values = {}) {
  const a = f.args ?? {};
  switch (f.code) {
    case 'invalid_date':
      return f.name === 'startsOn' ? '开始日期不是有效的日期。' : '回园日期不是有效的日期。';
    case 'before_check_in':
      return `开始日期 ${monthDay(values.startsOn)}早于进园日 ${monthDay(a.checkIn)}，不能登记。`;
    case 'before_start':
      return '回园日期不能早于开始日期。';
    case 'too_long':
      return `单次暂停不能超过 ${MAX_PAUSE_DAYS} 天（首尾都算），现在是 ${a.days} 天。`;
    case 'overlap':
      return `与已登记的 ${dateRange(a.startsOn, a.returnsOn)}暂停重叠，两次暂停的日期不能重叠。`;
    case 'year_limit':
      return `这张单开始日在 ${a.year} 年的参展暂停已登记 ${MAX_PAUSES_PER_YEAR} 次，同一年最多 ${MAX_PAUSES_PER_YEAR} 次，不能再登记。`;
    case 'status_regress':
      return a.from === 'custody'
        ? `按这次暂停，代管开始日将顺延到 ${monthDay(a.custodyStart)}，晚于今天，单子会从“代管”退回“待取”。状态不能退回，不受理。`
        : `按这次暂停，代管满 30 个养护日的最早日期将顺延到 ${monthDay(a.earliestOn)}，晚于转待处置的日期 ${monthDay(a.transferredOn)}，单子会从“待处置”退回“代管”。状态不能退回，不受理。`;
    default:
      return f.message;
  }
}

/** 出园日、续寄日落在暂停中的说明。what：“出园日”/“续寄日”；act：“登记出园”/“办理续寄”。 */
export function inPauseText(pause, what, act) {
  const lastOut = new Date(`${pause.returnsOn}T00:00:00Z`);
  lastOut.setUTCDate(lastOut.getUTCDate() - 1);
  const firstOut = new Date(`${pause.startsOn}T00:00:00Z`);
  firstOut.setUTCDate(firstOut.getUTCDate() + 1);
  const iso = (d) => d.toISOString().slice(0, 10);
  return `盆栽还在参展暂停中（${monthDay(pause.startsOn)}外出，${monthDay(pause.returnsOn)}回园），${dateRange(iso(firstOut), iso(lastOut))}不能作为${what}。请在 ${monthDay(pause.returnsOn)}回园当天或以后${act}。`;
}

export function activePauseLabel(p) {
  return `参展中 · ${monthDay(p.returnsOn)}回园`;
}

/** 财务只读（005 FR-112）。 */
export const FINANCE_DENIED_TEXT = '财务账号不能办理寄养单业务。';
export const FINANCE_NOTE = '财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条、下载凭条。';

export function pauseDenyText(reason, statusLabel) {
  if (reason === 'finance') return FINANCE_DENIED_TEXT;
  if (reason === 'voided') return '单子已作废，不能再登记或修改参展暂停。';
  if (reason === 'status') return `单子当前为“${statusLabel}”，不能申请参展暂停（只有在养、待取、代管的单子可以申请）。`;
  return '';
}

export function pauseEditDenyText(reason) {
  return {
    returned: '回园日当天及以后不能再修改或撤销',
    closed: '单子已结束，不能修改或撤销',
    voided: '单子已作废，不能修改或撤销',
    revoked: '这次暂停已撤销',
  }[reason] ?? '';
}

export function voidDenyText(reason, renewedTo) {
  return {
    voided: '单子已作废，作废不可恢复。',
    renewed: `这张单已续成新单 ${renewedTo}，不能作废。`,
    closed: '已出园结算的单子不能作废。',
    role: '只有主管可以作废单子。需要作废时请联系主管。',
    finance: FINANCE_DENIED_TEXT,
  }[reason] ?? '';
}

export function moveDenyText(reason, statusLabel) {
  return {
    voided: '单子已作废，不能转苗圃。',
    status: `单子当前为“${statusLabel}”，不能转苗圃（只有在养、待取、代管的单子可以转）。`,
    no_target: '系统中没有其他苗圃可以转入。',
    finance: FINANCE_DENIED_TEXT,
  }[reason] ?? '';
}

export function actionsDenyText(reason) {
  return {
    voided: '单子已作废，不能再办理任何业务；作废不可恢复。',
    closed: '已结束的单子不能再登记出园或续寄。',
    finance: FINANCE_DENIED_TEXT,
  }[reason] ?? '';
}

/** 流水编满（续寄、转苗圃 409 serial_exhausted）。 */
export function serialExhaustedText(serial, act) {
  return `苗圃 ${serial.nursery} ${serial.year} 年的流水已编到 ${serial.lastId}，不能再给新单号，${act}没有办理。请联系运维处理。`;
}

/** 按停用单号打开时的说明。 */
export function retiredText(id, movedOn, currentId) {
  return `单号 ${id} 已于 ${monthDay(movedOn)}转苗圃改为 ${currentId}。`;
}
