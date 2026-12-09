import type { OperatorResource, OperatorTelemetry } from '../../domain/events/operator-events'

/** Runs a load and records its outcome and duration once (an aborted load that throws still counts as an error). */
export async function measureLoad<T>(telemetry: OperatorTelemetry, resource: OperatorResource, load: () => Promise<T>): Promise<T> {
  const m = telemetry.loadStarted(resource)
  try {
    const result = await load()
    m.finish('success')
    return result
  } catch (error) {
    m.finish('error', error)
    throw error
  }
}
