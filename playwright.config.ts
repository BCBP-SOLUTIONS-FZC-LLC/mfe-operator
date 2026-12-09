// The production build in Chromium, Firefox and WebKit under the image's CSP plus Trusted Types, and
// WCAG 2.1 AA with axe (LLD §14). test/browser/server.mjs serves dist/ the way nginx does, with the dev
// runtime config (config/runtime.local.json). `npm run test:browser` builds first.
// Browsers: npx playwright install chromium firefox webkit
import { defineConfig, devices } from '@playwright/test'

const CI = !!process.env.CI
const PORT = 5013

export default defineConfig({
  testDir: 'test/browser',
  outputDir: 'test-results',
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: CI ? 'on-first-retry' : 'retain-on-failure',
  },
  workers: 1,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `node test/browser/server.mjs`,
    env: { PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}/config/runtime.json`,
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
})
