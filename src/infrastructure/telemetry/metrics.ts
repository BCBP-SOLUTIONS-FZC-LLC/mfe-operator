// The console's metrics (Tier 3, `iam_operator_*`), through the SDK's /metrics only. The SDK names the
// scope from the remote's manifest ownerDomain (`iam`) and name (`operator`), injects domain, service and
// environment, and drops any point that fails its rules. Every label has a closed value set
// (domain/events/operator-events.ts). test/unit/metrics checks these definitions against the SDK registry
// and docs/observability/metrics.md. Never a tenant ID, user ID or slug as a label.
import { getLogger } from '@bcbp-solutions-fzc-llc/frontend-sdk/logging'
import { isProblemError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { getServiceMeter, type Counter, type Histogram } from '@bcbp-solutions-fzc-llc/frontend-sdk/metrics'
import { ACTIONS, LOAD_OUTCOMES, OUTCOMES, RESOURCES, type Measurement, type OperatorTelemetry } from '../../domain/events/operator-events'
import { APP_ID } from '../../shared/constants/app'

export const METRIC_PREFIX = 'iam_operator_'

type Definition = {
  readonly name: string
  readonly type: 'counter' | 'histogram'
  readonly help: string
  readonly labels: Readonly<Record<string, readonly string[]>>
}

export const METRICS = {
  actions: {
    name: 'iam_operator_actions_total',
    type: 'counter',
    help: 'Operator writes that finished. `failure` is a rejection (a rule, a 4xx, a lost race); `error` is a fault or an unknown result (5xx, network, timeout)',
    labels: { action: ACTIONS, outcome: OUTCOMES },
  },
  loads: {
    name: 'iam_operator_loads_total',
    type: 'counter',
    help: 'Data loads that finished, by resource and outcome (`error` is an API, network or timeout fault)',
    labels: { resource: RESOURCES, outcome: LOAD_OUTCOMES },
  },
  loadDuration: {
    name: 'iam_operator_load_duration_seconds',
    type: 'histogram',
    help: 'Time from starting a load to its result',
    labels: { resource: RESOURCES },
  },
} as const satisfies Record<string, Definition>

type Metrics = typeof METRICS
type Labels<K extends keyof Metrics> = { [L in keyof Metrics[K]['labels']]: Metrics[K]['labels'][L] extends readonly (infer V)[] ? V : never }

let warned = false

/** The instrument for `def`, made on each use (the SDK keeps one per name); undefined, with one warning, when the SDK cannot scope it (standalone). */
function instrument(def: Definition): Counter | Histogram | undefined {
  try {
    const meter = getServiceMeter({ mfe: APP_ID })
    const labels = Object.keys(def.labels)
    return def.type === 'counter' ? meter.counter(def.name, def.help, labels) : meter.histogram(def.name, def.help, labels)
  } catch (error) {
    if (!warned) getLogger({ mfe: APP_ID }).warn('operator metrics unavailable', { error, metric: def.name })
    warned = true
    return undefined
  }
}

export function recordMetric<K extends keyof Metrics>(key: K, value: number, labels: Labels<K>): void {
  const def: Definition = METRICS[key]
  const inst = instrument(def)
  if (!inst) return
  if (def.type === 'counter') (inst as Counter).add(value, labels as Record<string, string>)
  else (inst as Histogram).record(value, labels as Record<string, string>)
}

export function resetMetricsWarning(): void {
  warned = false
}

export type Clock = () => number

/** One warning per failed load or write (LLD §13): what it was, the status, the error code and the request ID. No names, values or IDs of tenants or users. */
function logFailure(kind: 'load' | 'action', name: string, error: unknown): void {
  const detail = isProblemError(error) ? { status: error.status, error_code: error.errorCode, request_id: error.requestId } : { error_type: error instanceof Error ? error.name : typeof error }
  try {
    getLogger({ mfe: APP_ID }).warn(`operator ${kind} failed`, { [kind === 'load' ? 'resource' : 'action']: name, ...detail })
  } catch {
    // The SDK cannot scope a logger on the standalone page; nothing is lost that a metric would have kept.
  }
}

function measurement<O extends string>(clock: Clock, record: (outcome: O, seconds: number) => void, onFailure?: (error: unknown) => void): Measurement<O> {
  const started = clock()
  let done = false
  return {
    finish(outcome, error) {
      if (done) return
      done = true
      if (error !== undefined && outcome !== 'success') onFailure?.(error)
      record(outcome, Math.max(0, (clock() - started) / 1000))
    },
  }
}

export function createMetricsTelemetry(clock: Clock = () => performance.now()): OperatorTelemetry {
  return {
    loadStarted: (resource) =>
      measurement(clock, (outcome, secs) => {
        recordMetric('loads', 1, { resource, outcome })
        recordMetric('loadDuration', secs, { resource })
      }, (error) => logFailure('load', resource, error)),
    actionStarted: (action) => measurement(clock, (outcome) => recordMetric('actions', 1, { action, outcome }), (error) => logFailure('action', action, error)),
  }
}

export const metricsTelemetry: OperatorTelemetry = createMetricsTelemetry()
