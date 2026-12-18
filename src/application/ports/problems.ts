// How the screens read a failed call. The adapter (infrastructure/api/problem.ts) implements it, so
// presentation never imports infrastructure or the SDK's problem types.
import type { Outcome } from '../../domain/events/operator-events'

export interface ProblemReader {
  /** The catalogue key for a known error code, or undefined (use a generic message). */
  messageKey(error: unknown): string | undefined
  /** Seconds to wait before trying again, from a `429` (undefined for any other failure or when none was sent). */
  retryAfterSeconds(error: unknown): number | undefined
  /** The trace ID of a failed call, for "Copy details". */
  traceId(error: unknown): string | undefined
  /** `404`: for a trial profile, "this profile can't be edited here". */
  isNotFound(error: unknown): boolean
  isConflict(error: unknown): boolean
  isMfaStale(error: unknown): boolean
  currentRecordVersion(error: unknown): number | undefined
  /** A write that may or may not have taken effect (timeout, network, 5xx): re-read before trying again. */
  isOutcomeUnknown(error: unknown): boolean
  /** The JSON paths of the fields a `400` rejected (`validationErrors[].field`); empty for any other failure. */
  invalidFields(error: unknown): readonly string[]
  /** The metric outcome of a failed write; undefined when the caller aborted. */
  outcomeOf(error: unknown): Exclude<Outcome, 'success'> | undefined
}
