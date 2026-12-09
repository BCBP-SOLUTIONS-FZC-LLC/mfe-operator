import { act, renderHook, waitFor } from '@testing-library/react'
import { createApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import { PlatformProblemTypes, TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { mockProblem } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({
  stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> },
  online: true,
  beforeRedirect: undefined as undefined | (() => void),
}))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({
  ...actual,
  useStepUp: () => sdk.stepUp,
  useOnlineStatus: () => sdk.online,
  useBeforeAuthRedirect: (save: () => void) => void (sdk.beforeRedirect = save),
}))

import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { useGuardedMutation } from '../../src/presentation/features/useGuardedMutation'
import { startOperatorPlatform } from '../fixtures/platform'
import { stubServices, withServices } from '../fixtures/services'

const KEY = draftKey('flags', 't1')

afterEach(() => {
  sdk.stepUp.needed = false
  sdk.online = true
  rs.unstubAllGlobals()
})

/** The error the real client throws for a problem answer. */
async function problem(type: keyof typeof PlatformProblemTypes, extra?: Parameters<typeof mockProblem>[1]) {
  rs.stubGlobal('fetch', async () => mockProblem(PlatformProblemTypes[type], extra))
  try {
    await createApiClient({ mfe: 'operator' }).patch('/v1/operator/plans/:code', { params: { code: 'p' }, body: {}, retry: false })
  } catch (e) {
    return e
  }
  throw new Error('expected a failure')
}

function setup(run: (v: { n: number }) => Promise<string>, extra: { baseVersion?: number; currentDraft?: () => { n: number } | undefined; onSuccess?: (r: string) => void; before?: () => void } = {}) {
  const reauthenticate = rs.fn(async () => undefined)
  sdk.stepUp.reauthenticate = reauthenticate
  const { Wrapper: Outer } = startOperatorPlatform()
  const services = stubServices()
  extra.before?.()
  const options = { ...extra }
  delete options.before
  const hook = renderHook(() => useGuardedMutation<{ n: number }, string>({ action: 'save_flags', draftKey: KEY, run, ...options }), { wrapper: withServices(services, Outer) })
  return { ...hook, services, reauthenticate }
}

describe('useGuardedMutation', () => {
  it('runs the write, reports success and meters it', async () => {
    const onSuccess = rs.fn()
    const { result, services } = setup(async () => 'done', { onSuccess })
    await act(() => result.current.submit({ n: 1 }))
    expect(result.current.state).toEqual({ status: 'success' })
    expect(onSuccess).toHaveBeenCalledWith('done', { n: 1 })
    expect(services.finished).toEqual([{ kind: 'action', name: 'save_flags', outcome: 'success' }])
  })

  it('does not submit on its own after a step-up: it saves the draft and reauthenticates', async () => {
    sdk.stepUp.needed = true
    const run = rs.fn(async () => 'x')
    const { result, reauthenticate } = setup(run, { baseVersion: 7 })
    await act(() => result.current.submit({ n: 2 }))
    expect(run).not.toHaveBeenCalled()
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(result.current.state).toEqual({ status: 'stepup' })
    expect(readDraft(KEY)).toEqual({ values: { n: 2 }, baseVersion: 7 })
  })

  it('restores a draft saved before the redirect, once, and does not run the write', async () => {
    const run = rs.fn(async () => 'x')
    const { result, unmount } = setup(run, { before: () => saveDraft(KEY, { values: { n: 5 }, baseVersion: 3 }) })
    expect(result.current.restored).toEqual({ values: { n: 5 }, baseVersion: 3 })
    expect(result.current.state).toEqual({ status: 'idle' })
    expect(run).not.toHaveBeenCalled()
    await waitFor(() => expect(readDraft(KEY)).toBeUndefined())
    unmount()
  })

  it('saves the form when the SDK starts a redirect by itself', () => {
    setup(async () => 'x', { currentDraft: () => ({ n: 9 }), baseVersion: 2 })
    sdk.beforeRedirect?.()
    expect(readDraft(KEY)).toEqual({ values: { n: 9 }, baseVersion: 2 })
  })

  it('saves nothing for a redirect when the form has nothing to keep', () => {
    setup(async () => 'x', { currentDraft: () => undefined })
    sdk.beforeRedirect?.()
    expect(readDraft(KEY)).toBeUndefined()
    setup(async () => 'x')
    sdk.beforeRedirect?.()
    expect(readDraft(KEY)).toBeUndefined()
  })

  it('treats a 403 DENY_MFA_STALE like a step-up', async () => {
    const error = await problem('Forbidden', { errorCode: 'DENY_MFA_STALE' })
    const { result, reauthenticate, services } = setup(async () => Promise.reject(error))
    await act(() => result.current.submit({ n: 3 }))
    expect(result.current.state).toEqual({ status: 'stepup' })
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(readDraft(KEY)).toEqual({ values: { n: 3 } })
    expect(services.finished[0]).toMatchObject({ outcome: 'failure' })
  })

  it('reports a lost race with the current version, or without one', async () => {
    const withVersion = await problem('Conflict', { errorCode: 'optimistic_lock_conflict', record_version: 9 } as never)
    const a = setup(async () => Promise.reject(withVersion))
    await act(() => a.result.current.submit({ n: 1 }))
    expect(a.result.current.state).toEqual({ status: 'conflict', currentVersion: 9 })
    const without = await problem('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT' })
    const b = setup(async () => Promise.reject(without))
    await act(() => b.result.current.submit({ n: 1 }))
    expect(b.result.current.state).toEqual({ status: 'conflict' })
    expect(b.services.finished[0]).toMatchObject({ outcome: 'failure' })
  })

  it('says the outcome is unknown after a timeout or a 5xx', async () => {
    const a = setup(async () => Promise.reject(new TimeoutError('t' as never)))
    await act(() => a.result.current.submit({ n: 1 }))
    expect(a.result.current.state).toEqual({ status: 'unknown' })
    expect(a.services.finished[0]).toMatchObject({ outcome: 'error' })
    const b = setup(async () => Promise.reject(await problem('InternalError')))
    await act(() => b.result.current.submit({ n: 1 }))
    expect(b.result.current.state).toEqual({ status: 'unknown' })
  })

  it('keeps a rejection as a failure with its error, and lets the form reset', async () => {
    const error = await problem('BusinessRuleViolation', { errorCode: 'FIELD_IMMUTABLE' })
    const { result } = setup(async () => Promise.reject(error))
    await act(() => result.current.submit({ n: 1 }))
    expect(result.current.state).toEqual({ status: 'failed', error })
    act(() => result.current.reset())
    expect(result.current.state).toEqual({ status: 'idle' })
  })

  it('records nothing for an abort', async () => {
    const { result, services } = setup(async () => Promise.reject(new DOMException('x', 'AbortError')))
    await act(() => result.current.submit({ n: 1 }))
    expect(services.finished).toEqual([])
    expect(result.current.state.status).toBe('failed')
  })

  it('does nothing while offline', async () => {
    sdk.online = false
    const run = rs.fn(async () => 'x')
    const { result } = setup(run)
    await act(() => result.current.submit({ n: 1 }))
    expect(run).not.toHaveBeenCalled()
    expect(result.current.offline).toBe(true)
  })
})
