// 登录页（FR-001～FR-003；LF-001）。登录成功后跳到 safeNext(next)。

import { h, clear } from './dom.mjs';
import { api } from './api.mjs';
import { safeNext } from './redirect.mjs';
import { forgetListSearch } from './list-memory.mjs';

forgetListSearch(); // 不跨登录记住列表条件（004 A3、D-4）

const params = new URLSearchParams(location.search);
const alertBox = document.getElementById('login-alert');
const form = document.getElementById('login-form');

function showAlert(kind, text) {
  clear(alertBox);
  alertBox.append(h('div', { class: `alert ${kind}`, role: 'alert' }, text));
}

if (params.get('reason') === 'required') showAlert('warn', '请先登录。登录后才能查看寄养单。');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const login = form.elements.login.value.trim();
  const password = form.elements.password.value;
  if (!login || !password) {
    showAlert('err', '请填写账号和密码。');
    return;
  }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  const res = await api('POST', '/api/v1/session', { login, password });
  button.disabled = false;
  if (res.ok) {
    location.assign(safeNext(params.get('next')));
    return;
  }
  form.elements.password.value = '';
  showAlert('err', res.data?.error?.message ?? '登录失败，请稍后再试。');
  form.elements.password.focus();
});
