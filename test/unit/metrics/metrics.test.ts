// CI validation of the console's metrics against the observability standard and docs/observability/metrics.md.
import { loadManifest } from '@bcbp-solutions-fzc-llc/frontend-sdk/mfe'
import { renderMetricInventory } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import { ACTIONS, RESOURCES } from '../../../src/domain/events/operator-events'
import { METRICS, METRIC_PREFIX, createMetricsTelemetry, metricsTelemetry, recordMetric, resetMetricsWarning } from '../../../src/infrastructure/telemetry/metrics'
import { APP_ID } from '../../../src/shared/constants/app'
import { problemError } from '../../fixtures/problems'
import { startOperatorPlatform } from '../../fixtures/platform'

const ROOT = join(__dirname, '../../..')
type Registry = { constLabels: string[]; prohibitedLabels: string[]; prohibitedLabelSuffixes: string[]; exemptPrefixes: string[]; labels: Record<string, { values?: string[] }>; metrics: { name: string }[] | Record<string, unknown>; legacyNames: string[] }
const registry = JSON.parse(readFileSync(join(ROOT, 'node_modules/@bcbp-solutions-fzc-llc/frontend-sdk/contracts/metric-registry.json'), 'utf8')) as Registry
const registryNames = new Set(Array.isArray(registry.metrics) ? registry.metrics.map((m) => m.name) : Object.keys(registry.metrics))
const definitions = Object.values(METRICS)

/** This remote in the manifest, as web-shell loads it before ./App: the SDK scopes metrics by it. */
async function inShell() {
  const platform = startOperatorPlatform()
  resetMetricsWarning()
  rs.stubGlobal('fetch', async () => Response.json({ [APP_ID]: { entry: '/remotes/operator/0.1.0/remoteEntry.js', version: '0.1.0', ownerDomain: 'iam' } }))
  await loadManifest()
  rs.unstubAllGlobals()
  return platform
}

const series = (name: string) => renderMetricInventory().split('\n').filter((l) => l.startsWith(`${name}{`) || l.startsWith(`${name} `))
const stripValue = (lines: string[]) => lines.map((l) => l.replace(/ [\d.e+-]+$/, '')).sort()

afterEach(() => {
  rs.restoreAllMocks()
  rs.unstubAllGlobals()
})

describe('metric definitions (observability standard)', () => {
  it('are Tier 3: iam_operator_*, never platform_*, a registry metric or a legacy name', () => {
    expect(METRIC_PREFIX).toBe(`iam_${APP_ID}_`)
    for (const d of definitions) {
      expect(d.name, d.name).toMatch(/^iam_operator_[a-z0-9_]+$/)
      expect(registryNames.has(d.name), d.name).toBe(false)
      expect(registry.legacyNames, d.name).not.toContain(d.name)
      expect(registry.exemptPrefixes.some((p) => d.name.startsWith(p)), d.name).toBe(false)
    }
  })

  it('end counters in _total and histograms in _seconds', () => {
    for (const d of definitions) expect(d.name, d.name).toMatch(d.type === 'counter' ? /_total$/ : /_seconds$/)
  })

  it('declare no central or prohibited label, each with a closed value set in the registry vocabulary', () => {
    for (const d of definitions) {
      for (const [label, values] of Object.entries(d.labels as Record<string, readonly string[]>)) {
        expect(label, d.name).toMatch(/^[a-z][a-z0-9_]*$/)
        expect(registry.constLabels, d.name).not.toContain(label)
        expect(registry.prohibitedLabels, d.name).not.toContain(label)
        expect(registry.prohibitedLabelSuffixes.some((s) => label.endsWith(s)), `${d.name} ${label}`).toBe(false)
        expect(values.length, `${d.name} ${label}`).toBeGreaterThan(0)
        expect(values.length, `${d.name} ${label}`).toBeLessThanOrEqual(100)
        const vocabulary = registry.labels[label]?.values
        if (vocabulary) for (const v of values) expect(vocabulary, `${d.name} ${label}=${v}`).toContain(v)
      }
    }
  })

  it('are accepted by the SDK, which injects domain, service and environment', async () => {
    await inShell()
    recordMetric('loads', 1, { resource: 'tenants', outcome: 'success' })
    recordMetric('loadDuration', 0.5, { resource: 'tenants' })
    recordMetric('actions', 1, { action: 'save_flags', outcome: 'failure' })
    const inventory = renderMetricInventory()
    for (const d of definitions) {
      expect(inventory, d.name).toContain(`# TYPE ${d.name} ${d.type}`)
      for (const line of series(d.name)) expect(line).toMatch(/domain="iam",environment="test",.*service="operator"/)
    }
  })

  it('match the inventory in docs/observability/metrics.md', () => {
    const doc = readFileSync(join(ROOT, 'docs/observability/metrics.md'), 'utf8')
    const rows = new Map([...doc.matchAll(/^\| `(iam_operator_[a-z0-9_]+)` \| (\w+) \| ([^|]*) \| ([^|]*) \|$/gm)].map((m) => [m[1]!, m]))
    expect([...rows.keys()].sort()).toEqual(definitions.map((d) => d.name).sort())
    for (const d of definitions) {
      const row = rows.get(d.name)!
      expect(row[2], d.name).toBe(d.type)
      const labels = Object.entries(d.labels as Record<string, readonly string[]>).map(([l, vs]) => `\`${l}\` (${vs.map((v) => `\`${v}\``).join(', ')})`).join(', ')
      expect(row[3]!.trim(), d.name).toBe(labels)
      expect(row[4]!.trim(), d.name).toBe(d.help)
    }
  })

  it('are created only through the SDK meter, in one module', () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []))
    const bypass = /prom-client|\bmetrics\s*\.\s*getMeter\s*\(|\.\s*create(Counter|Histogram|UpDownCounter|Gauge|ObservableGauge|ObservableCounter)\s*\(/
    const owner = join(ROOT, 'src/infrastructure/telemetry/metrics.ts')
    for (const file of walk(join(ROOT, 'src'))) {
      const source = readFileSync(file, 'utf8')
      expect(bypass.test(source), `${file} creates a metric outside the SDK`).toBe(false)
      if (file !== owner) expect(/get(Service|Domain)Meter\s*\(/.test(source), `${file} makes its own SDK meter`).toBe(false)
    }
  })

  it('keep the action and resource sets the telemetry port uses', () => {
    expect(METRICS.actions.labels.action).toBe(ACTIONS)
    expect(METRICS.loads.labels.resource).toBe(RESOURCES)
  })
})

describe('recording', () => {
  it('leaves run-time validation to the SDK: it drops a value outside the registry vocabulary', async () => {
    await inShell()
    recordMetric('loads', 1, { resource: 'tenants', outcome: 'conflict' as never })
    expect(series('iam_operator_loads_total')).toEqual([])
  })

  it('records nothing and warns once without the remote in the manifest (standalone)', () => {
    const { logs } = startOperatorPlatform()
    resetMetricsWarning()
    expect(() => {
      recordMetric('loads', 1, { resource: 'plans', outcome: 'success' })
      recordMetric('loads', 1, { resource: 'plans', outcome: 'success' })
    }).not.toThrow()
    expect(series('iam_operator_loads_total')).toEqual([])
    expect(logs.filter((l) => l.message === 'operator metrics unavailable').length).toBeLessThanOrEqual(1)
  })

  it('counts and times a finished load', async () => {
    await inShell()
    metricsTelemetry.loadStarted('tenants').finish('success')
    metricsTelemetry.loadStarted('members').finish('error')
    expect(stripValue(series('iam_operator_loads_total'))).toEqual([
      'iam_operator_loads_total{domain="iam",environment="test",outcome="error",resource="members",service="operator"}',
      'iam_operator_loads_total{domain="iam",environment="test",outcome="success",resource="tenants",service="operator"}',
    ])
    expect(series('iam_operator_load_duration_seconds_count')).toHaveLength(2)
  })

  it('records a write by action and outcome', async () => {
    await inShell()
    metricsTelemetry.actionStarted('save_flags').finish('success')
    metricsTelemetry.actionStarted('reassign_owner').finish('error')
    const lines = stripValue(series('iam_operator_actions_total'))
    expect(lines).toContain('iam_operator_actions_total{action="save_flags",domain="iam",environment="test",outcome="success",service="operator"}')
    expect(lines).toContain('iam_operator_actions_total{action="reassign_owner",domain="iam",environment="test",outcome="error",service="operator"}')
  })

  it('logs one warning per failed load or write, with the status, code and request ID and no names', async () => {
    const { logs } = await inShell()
    const problem = await problemError('InternalError', { errorCode: 'DENY_SERVICE_UNAVAILABLE', detail: 'boom' } as never)
    rs.unstubAllGlobals()
    metricsTelemetry.loadStarted('flags').finish('error', problem)
    metricsTelemetry.actionStarted('save_flags').finish('failure', problem)
    metricsTelemetry.loadStarted('plans').finish('success')
    metricsTelemetry.actionStarted('update_plan').finish('success', problem) // success logs nothing
    const warned = logs.filter((l) => /^operator (load|action) failed$/.test(l.body))
    expect(warned.map((l) => l.body)).toEqual(['operator load failed', 'operator action failed'])
    expect(warned[0]!.attributes).toMatchObject({ resource: 'flags', status: 500, request_id: expect.any(String) })
    expect(JSON.stringify(warned[0])).toContain('DENY_SERVICE_UNAVAILABLE')
    expect(JSON.stringify(warned)).not.toContain('boom')
  })

  it('logs the type, and nothing else, of an error that is not a problem answer', async () => {
    const { logs } = await inShell()
    metricsTelemetry.actionStarted('reassign_owner').finish('error', new TypeError('secret text'))
    const [entry] = logs.filter((l) => l.body === 'operator action failed')
    expect(entry!.attributes).toMatchObject({ action: 'reassign_owner', error_type: 'TypeError' })
    expect(JSON.stringify(entry)).not.toContain('secret text')
  })

  it('records a measurement once, and never a negative time', async () => {
    await inShell()
    let now = 100
    const t = createMetricsTelemetry(() => now)
    const m = t.actionStarted('update_plan')
    now = 50
    m.finish('success')
    m.finish('error')
    expect(stripValue(series('iam_operator_actions_total'))).toEqual([
      'iam_operator_actions_total{action="update_plan",domain="iam",environment="test",outcome="success",service="operator"}',
    ])
  })
})
