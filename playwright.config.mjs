// 端到端用例（计划 7.5）：被测地址取 AIDH_SERVICE_WEB_URL，造数与测试时钟用 AIDH_SECRET_TEST_HOOK_TOKEN。

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.mjs',
  workers: 4,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.AIDH_SERVICE_WEB_URL,
    locale: 'zh-CN',
    viewport: { width: 1366, height: 900 },
    trace: 'off',
  },
  projects: [{ name: 'chromium' }],
});
