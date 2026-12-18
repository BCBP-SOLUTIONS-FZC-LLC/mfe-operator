// What a failed call means for this remote (LLD §11): the catalogue message for an error code, the
// metric outcome, whether it was a lost race, and whether the result of a write is unknown. The SDK
// parses the response and knows the gateway's deny codes. A server's `detail` is never the main text.
import { isOnline } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import { AbortedError, NetworkError, TimeoutError, gatewayDenyCode, isProblemError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import type { ProblemReader } from '../../application/ports/problems'
import type { Outcome } from '../../domain/events/operator-events'

/** errorCode (compared case-insensitively) → catalogue key. */
const MESSAGE_KEYS: Readonly<Record<string, string>> = {
  DUPLICATE_CODE: 'errors.duplicateCode',
  FIELD_IMMUTABLE: 'errors.fieldImmutable',
  SYSTEM_NAME_IMMUTABLE: 'errors.systemNameImmutable',
  SYSTEM_DEPARTMENT_CANNOT_BE_RETIRED: 'errors.systemDepartment',
  OPTIMISTIC_LOCK_CONFLICT: 'errors.conflict',
  NO_MUTABLE_FIELD: 'errors.noChange',
  INVALID_FEATURE_VALUE: 'errors.invalidFeatureValue',
  UNKNOWN_FEATURE_FLAG: 'errors.unknownFlag',
  VALIDATION_ERROR: 'errors.validation',
  INVALID_OWNER_CANDIDATE: 'errors.invalidOwner',
  TENANT_OFFBOARDED: 'errors.tenantOffboarded',
  TENANT_NOT_FOUND: 'errors.tenantNotFound',
  VALIDATION_FAILED: 'errors.validation',
  OPERATOR_REQUIRED: 'errors.operatorRequired',
  ARTEFACT_NOT_FOUND: 'errors.generationNotFound',
  WORKFLOW_STATE_CONFLICT: 'errors.generationConflict',
  WORKFLOW_ENGINE_UNAVAILABLE: 'errors.engineUnavailable',
  DENY_ROLE_INSUFFICIENT: 'errors.noPermission',
  DENY_UNRESOLVABLE_SUBJECT: 'errors.noPermission',
  DENY_MFA_STALE: 'errors.mfaStale',
  DENY_SERVICE_UNAVAILABLE: 'errors.accessCheckUnavailable',
}

const isTooMany = (error: unknown): boolean => isProblemError(error) && error.status === 429

const codeOf = (error: unknown): string | undefined => (isProblemError(error) ? (gatewayDenyCode(error) ?? error.errorCode)?.toUpperCase() : undefined)

/** The catalogue key for a known problem, or undefined (the caller falls back to the SDK's `problemMessage`). */
export function problemMessageKey(error: unknown): string | undefined {
  if (isTooMany(error)) return 'errors.tooManyRequests'
  const code = codeOf(error)
  return code ? MESSAGE_KEYS[code] : undefined
}

/** The trace ID of a failed call. */
export const traceId = (error: unknown): string | undefined => (isProblemError(error) ? error.traceId : undefined)

/** The wait a `429` asks for, in whole seconds. */
export function retryAfterSeconds(error: unknown): number | undefined {
  if (!isTooMany(error)) return undefined
  const s = (error as { retryAfterSeconds?: number }).retryAfterSeconds
  return typeof s === 'number' && s > 0 ? Math.ceil(s) : undefined
}

/** A `404` answer. */
export const isNotFound = (error: unknown): boolean => isProblemError(error) && error.status === 404

/** A lost optimistic-lock race (`409 optimistic_lock_conflict` or `OPTIMISTIC_LOCK_CONFLICT`). */
export const isConflict = (error: unknown): boolean => codeOf(error) === 'OPTIMISTIC_LOCK_CONFLICT'

/** `403 DENY_MFA_STALE`: run the step-up flow. */
export const isMfaStale = (error: unknown): boolean => isProblemError(error) && gatewayDenyCode(error) === 'DENY_MFA_STALE'

/** The conflict's current `record_version` (a catalogue 409 carries it as a problem extension). */
export function currentRecordVersion(error: unknown): number | undefined {
  if (!isProblemError(error)) return undefined
  const v = error.extensions['record_version']
  return typeof v === 'number' ? v : undefined
}

/** The fields a `400` rejected. Only the paths are used: a server's message is never shown. */
export const invalidFields = (error: unknown): readonly string[] => (isProblemError(error) ? (error.validationErrors ?? []).map((e) => e.field) : [])

const isAbort = (error: unknown): boolean => error instanceof AbortedError || (error instanceof DOMException && error.name === 'AbortError')

/** Whether a failed write may or may not have taken effect (LLD §11): timeout, network (not offline), 5xx other than a gateway deny. */
export function isOutcomeUnknown(error: unknown): boolean {
  if (isAbort(error)) return false
  if (error instanceof TimeoutError) return true
  if (error instanceof NetworkError) return isOnline()
  return isProblemError(error) && error.status >= 500 && gatewayDenyCode(error) === undefined
}

/** The metric outcome of a failed write: `error` for a fault or an unknown result, `failure` for a rejection (a lost race included); undefined when the caller aborted. */
export function outcomeOf(error: unknown): Exclude<Outcome, 'success'> | undefined {
  if (isAbort(error)) return undefined
  if (isProblemError(error) && error.status >= 400 && error.status < 500) return 'failure'
  return 'error'
}

export const problemReader: ProblemReader = { messageKey: problemMessageKey, retryAfterSeconds, traceId, isNotFound, isConflict, isMfaStale, currentRecordVersion, invalidFields, isOutcomeUnknown, outcomeOf }
