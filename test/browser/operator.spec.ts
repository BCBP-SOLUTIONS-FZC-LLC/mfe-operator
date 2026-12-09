// The production build of the standalone page in real engines under the image's CSP and Trusted Types.
// With no shell around it there is no identity, so the gate shows its notice and nothing is requested:
// what this proves is what only a browser can: no CSP violation or Trusted Types refusal, no request to
// IAM, the base styles meeting colour contrast in the light and dark themes, deep routes that reload, and
// WCAG 2.1 A and AA. The journeys behind an operator session are in test/e2e (a mock API over HTTP) and
// the joint run with web-shell's operator deployment is docs/handoff/web-shell-operator-contract.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { wcagViolations } from './axe'

test.beforeEach(async ({ page, request }) => {
  await request.get('/__test/reset')
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] }
    w.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`))
  })
})

const csp = (page: Page) => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)

test.afterEach(async ({ request }) => {
  const state = await (await request.get('/__test/state')).json()
  expect(state.cspReports, 'reports at /csp-report').toEqual([])
  expect(state.requests, 'any /api or /otel request: the standalone page has no identity').toEqual([])
})

test('loads, says the console is only for the operator deployment, and requests nothing', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  const failed: string[] = []
  page.on('requestfailed', (r) => failed.push(r.url()))

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'This console is available only in the operator deployment' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Nothing was requested.')
  expect(await csp(page)).toEqual([])
  expect(failed).toEqual([])
  expect(problems).toEqual([])
})

test('serves the remote entry the shell loads, and its runtime configuration', async ({ request }) => {
  const config = await request.get('/config/runtime.json')
  expect(config.status()).toBe(200)
  const entry = await request.get('/remoteEntry.js')
  expect(entry.status()).toBe(200)
  expect((await entry.text()).startsWith('var __platform_mfe_operator;')).toBe(true)
  expect((await request.get('/config/nope.json')).status()).toBe(404) // a missing file is a 404, never index.html
})

test('reloads a deep route, and shows the notice on an unknown path', async ({ page }) => {
  await page.goto('/tenants/abc/flags?slug=acme')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await csp(page)).toEqual([])
  await page.goto('/nowhere/at/all')
  await expect(page.getByRole('alert')).toBeVisible()
})

// axe is an injected script, which Trusted Types refuse: these cases load the page without its CSP (?nocsp).
test.describe('axe', () => {
  for (const scheme of ['light', 'dark'] as const) {
  test(`has no WCAG 2.1 A or AA violation, colour contrast included, in the ${scheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/?nocsp')
    await expect(page.getByRole('alert')).toBeVisible()
    expect(await wcagViolations(page)).toEqual([])
  })
  }
})

test('is usable at a narrow width: nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await page.goto('/')
  await expect(page.getByRole('alert')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false)
})
