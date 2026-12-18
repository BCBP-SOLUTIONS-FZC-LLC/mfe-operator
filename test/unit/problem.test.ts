import { createApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import { AbortedError, NetworkError, PlatformProblemTypes, TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { mockProblem } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import { invalidFields, retryAfterSeconds, currentRecordVersion, isConflict, isNotFound, isMfaStale, isOutcomeUnknown, outcomeOf, problemMessageKey } from '../../src/infrastructure/api/problem'

afterEach(() => rs.unstubAllGlobals())

type Extra = Parameters<typeof mockProblem>[1]
/** The error the real ApiClient throws for a problem answer. */
async function failure(type: keyof typeof PlatformProblemTypes, extra?: Extra): Promise<unknown> {
  rs.stubGlobal('fetch', async () => mockProblem(PlatformProblemTypes[type], extra))
  try {
    await createApiClient({ mfe: 'operator' }).patch('/v1/operator/plans/:code', { params: { code: 'pro' }, body: {}, retry: false })
  } catch (e) {
    return e
  }
  throw new Error('expected a failure')
}

describe('problem reading', () => {
  it('reads a lost race in either case, with the current version', async () => {
    for (const errorCode of ['optimistic_lock_conflict', 'OPTIMISTIC_LOCK_CONFLICT']) {
      const e = await failure('Conflict', { errorCode, record_version: 9 } as Extra)
      expect(isConflict(e)).toBe(true)
      expect(currentRecordVersion(e)).toBe(9)
      expect(problemMessageKey(e)).toBe('errors.conflict')
      expect(outcomeOf(e)).toBe('failure')
    }
  })

  it('has no current version when the extension is missing or not a number', async () => {
    expect(currentRecordVersion(await failure('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT' }))).toBeUndefined()
    expect(currentRecordVersion(await failure('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT', record_version: 'x' } as Extra))).toBeUndefined()
    expect(currentRecordVersion(new Error('x'))).toBeUndefined()
  })

  it('maps operator codes to catalogue keys and leaves unknown codes to the SDK message', async () => {
    expect(problemMessageKey(await failure('BusinessRuleViolation', { errorCode: 'invalid_owner_candidate' }))).toBe('errors.invalidOwner')
    expect(problemMessageKey(await failure('Conflict', { errorCode: 'tenant_offboarded' }))).toBe('errors.tenantOffboarded')
    expect(problemMessageKey(await failure('BusinessRuleViolation', { errorCode: 'SYSTEM_DEPARTMENT_CANNOT_BE_RETIRED' }))).toBe('errors.systemDepartment')
    expect(problemMessageKey(await failure('Conflict', { errorCode: 'SOMETHING_NEW' }))).toBeUndefined()
    expect(problemMessageKey(new Error('x'))).toBeUndefined()
  })

  it('recognises a stale MFA deny and gives other denies their own message', async () => {
    const stale = await failure('Forbidden', { errorCode: 'DENY_MFA_STALE' })
    expect(isMfaStale(stale)).toBe(true)
    expect(problemMessageKey(stale)).toBe('errors.mfaStale')
    expect(isMfaStale(await failure('Forbidden', { errorCode: 'DENY_ROLE_INSUFFICIENT' }))).toBe(false)
    expect(isMfaStale(new Error('x'))).toBe(false)
    expect(problemMessageKey(await failure('Forbidden', { errorCode: 'DENY_ROLE_INSUFFICIENT' }))).toBe('errors.noPermission')
  })
})

describe('not found', () => {
  it('is a 404 problem only', async () => {
    expect(isNotFound(await failure('NotFound'))).toBe(true)
    expect(isNotFound(await failure('Conflict'))).toBe(false)
    expect(isNotFound(new Error('x'))).toBe(false)
  })
})

describe('outcome of a failed write', () => {
  it('is a plain failure for a rejection', async () => {
    const e = await failure('BusinessRuleViolation', { errorCode: 'FIELD_IMMUTABLE' })
    expect(isOutcomeUnknown(e)).toBe(false)
    expect(outcomeOf(e)).toBe('failure')
  })

  it('is unknown after a 5xx, but not for a gateway deny', async () => {
    const e = await failure('InternalError')
    expect(isOutcomeUnknown(e)).toBe(true)
    expect(outcomeOf(e)).toBe('error')
    expect(isOutcomeUnknown(await failure('ServiceUnavailable', { errorCode: 'DENY_SERVICE_UNAVAILABLE' }))).toBe(false)
  })

  it('is unknown after a timeout or a network error, unless the browser is offline', () => {
    expect(isOutcomeUnknown(new TimeoutError('t' as never))).toBe(true)
    const nav = vi_navigator()
    expect(isOutcomeUnknown(new NetworkError('n' as never))).toBe(true)
    nav.offline()
    expect(isOutcomeUnknown(new NetworkError('n' as never))).toBe(false)
    nav.restore()
  })

  it('is nothing when the caller aborted', () => {
    expect(isOutcomeUnknown(new AbortedError('a' as never))).toBe(false)
    expect(outcomeOf(new AbortedError('a' as never))).toBeUndefined()
    expect(outcomeOf(new DOMException('x', 'AbortError'))).toBeUndefined()
  })

  it('is an error for anything else', () => {
    expect(outcomeOf(new Error('x'))).toBe('error')
  })
})

function vi_navigator() {
  const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
  return {
    offline: () => Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false }),
    restore: () => (original ? Object.defineProperty(Navigator.prototype, 'onLine', original) : undefined),
  }
}

describe('429', () => {
  const tooMany = async (headers: Record<string, string>) => {
    rs.stubGlobal('fetch', async () => new Response(JSON.stringify({ type: 'https://errors.company.com/platform/rate-limit-exceeded', title: 'Too many', status: 429, errorCode: 'RATE_LIMIT_EXCEEDED' }), { status: 429, headers: { 'content-type': 'application/problem+json', ...headers } }))
    try {
      await createApiClient({ mfe: 'operator' }).patch('/v1/operator/plans/:code', { params: { code: 'pro' }, body: {}, retry: false })
    } catch (e) {
      return e
    }
    throw new Error('expected a failure')
  }

  it('has its own message and honours Retry-After, rounded up', async () => {
    const e = await tooMany({ 'retry-after': '7' })
    expect(problemMessageKey(e)).toBe('errors.tooManyRequests')
    expect(retryAfterSeconds(e)).toBe(7)
  })

  it('says no wait when none was sent, and for any other failure', async () => {
    expect(retryAfterSeconds(await tooMany({}))).toBeUndefined()
    expect(retryAfterSeconds(await failure('Conflict'))).toBeUndefined()
    expect(retryAfterSeconds(new Error('x'))).toBeUndefined()
  })
})

describe('W-8 (generations) problems', () => {
  it.each([
    ['BadRequest', 'VALIDATION_FAILED', 'errors.validation'],
    ['Forbidden', 'OPERATOR_REQUIRED', 'errors.operatorRequired'],
    ['NotFound', 'ARTEFACT_NOT_FOUND', 'errors.generationNotFound'],
    ['Conflict', 'WORKFLOW_STATE_CONFLICT', 'errors.generationConflict'],
    ['ServiceUnavailable', 'WORKFLOW_ENGINE_UNAVAILABLE', 'errors.engineUnavailable'],
  ] as const)('%s %s → %s, in either case', async (type, errorCode, key) => {
    expect(problemMessageKey(await failure(type, { errorCode }))).toBe(key)
    expect(problemMessageKey(await failure(type, { errorCode: errorCode.toLowerCase() }))).toBe(key)
  })

  it('a 503 is an unknown result (re-check before relying on it) and counts as an error, a 4xx as a failure', async () => {
    const down = await failure('ServiceUnavailable', { errorCode: 'WORKFLOW_ENGINE_UNAVAILABLE' })
    expect(isOutcomeUnknown(down)).toBe(true)
    expect(outcomeOf(down)).toBe('error')
    expect(outcomeOf(await failure('Conflict', { errorCode: 'WORKFLOW_STATE_CONFLICT' }))).toBe('failure')
  })

  it('reads the rejected field paths of a 400, and none for other failures', async () => {
    const bad = await failure('BadRequest', { errorCode: 'VALIDATION_FAILED', validationErrors: [{ field: 'ticket_ref', message: 'SECRET' }, { field: 'tenant_id', message: 'y' }] })
    expect(invalidFields(bad)).toEqual(['ticket_ref', 'tenant_id'])
    expect(invalidFields(await failure('BadRequest', { errorCode: 'VALIDATION_FAILED' }))).toEqual([])
    expect(invalidFields(await failure('NotFound'))).toEqual([])
    expect(invalidFields(new Error('x'))).toEqual([])
  })
})

