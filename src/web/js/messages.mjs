// 出园预览、续寄预览 400 时，用页面自己的输入值与错误体 context 拼出提示（计划 4.4、5.3、T-12）。
// 本模块不依赖浏览器接口，单元测试直接导入。

import { inPauseText } from './pause-text.mjs';

const TEXT = {
  checkOut: {
    invalid_date: () => '出园日不是有效的日期。',
    before_check_in: (v, c) => `出园日 ${v} 早于进园日 ${c.checkIn}，请重新选择。`,
    after_today: (v, c) => `出园日 ${v} 晚于今天 ${c.today}，请重新选择。`,
    empty: () => '请选择出园日。',
    in_pause: (v, c) => inPauseText(c.pause, '出园日', '登记出园'),
  },
  renewOn: {
    invalid_date: () => '续寄日不是有效的日期。',
    before_check_in: (v, c) => `续寄日 ${v} 早于原单进园日 ${c.checkIn}，请重新选择。`,
    after_today: (v, c) => `续寄日 ${v} 晚于今天 ${c.today}，请重新选择。`,
    empty: () => '请选择续寄日。',
    in_pause: (v, c) => inPauseText(c.pause, '续寄日', '办理续寄'),
  },
};

/** error：接口错误体的 error 对象；inputValue：页面上该日期框的值。 */
export function previewErrorMessages(name, error, inputValue) {
  const params = (error?.params ?? []).filter((p) => p.name === name);
  const context = error?.context ?? {};
  const texts = params.map((p) => (TEXT[name][p.reason] ? TEXT[name][p.reason](inputValue, context) : null)).filter(Boolean);
  return texts.length ? texts : [error?.message ?? '系统出错了，请稍后再试。'];
}
