// Every write goes through here (LLD §9.2, §11). Step-up is a convenience, never enforcement:
//   needed → save the draft → reauthenticate() → the page returns → the draft is restored → the operator
//   presses Save again. Nothing is submitted on its own. A `403 DENY_MFA_STALE` takes the same path.
// A write that ends in a timeout, a network fault or a 5xx may or may not have happened: the caller is told
// (`unknown`) so it can re-read and show the current state. A lost race is `conflict`.
import { useBeforeAuthRedirect, useOnlineStatus, useStepUp } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { OperatorAction } from '../../domain/events/operator-events'
import { readDraft, removeDraft, saveDraft, type Draft } from '../../shared/draft'
import { useServices } from './services'

export type GuardState =
  | { readonly status: 'idle' }
  | { readonly status: 'pending' }
  | { readonly status: 'success' }
  | { readonly status: 'stepup' }
  | { readonly status: 'conflict'; readonly currentVersion?: number }
  | { readonly status: 'unknown' }
  | { readonly status: 'failed'; readonly error: unknown }

export interface GuardedOptions<V, R> {
  /** The metric action; a function when one form performs several (a department's create, rename, retire, restore). */
  readonly action: OperatorAction | ((values: V) => OperatorAction)
  /** `draft:<screen>:<id>` (shared/draft.draftKey). */
  readonly draftKey: string
  /** The version the form was opened on; saved with the draft. */
  readonly baseVersion?: number
  /** The form's current values, saved if the SDK starts a redirect on its own (a session refresh). */
  readonly currentDraft?: () => V | undefined
  readonly run: (values: V) => Promise<R>
  readonly onSuccess?: (result: R, values: V) => void
  /** A lost race: the caller re-reads (fresh) and shows the conflict. */
  readonly onConflict?: (currentVersion: number | undefined) => void
  /** The result is unknown: the caller re-reads and shows the current state. */
  readonly onUnknown?: () => void
  /** A rejection that is neither a conflict nor an unknown result (a rule, a 4xx). */
  readonly onFailed?: (error: unknown) => void
}

export function useGuardedMutation<V, R>(o: GuardedOptions<V, R>) {
  const { telemetry, problems } = useServices()
  const stepUp = useStepUp()
  const online = useOnlineStatus()
  const [state, setState] = useState<GuardState>({ status: 'idle' })
  const latest = useRef(o)
  useLayoutEffect(() => {
    latest.current = o
  })

  // A draft written before a step-up redirect: handed back once, then removed.
  const [restored] = useState<Draft<V> | undefined>(() => readDraft<V>(o.draftKey))
  useEffect(() => removeDraft(o.draftKey), [o.draftKey])

  useBeforeAuthRedirect(() => {
    const values = latest.current.currentDraft?.()
    if (values !== undefined) saveDraft(latest.current.draftKey, { values, ...(latest.current.baseVersion !== undefined ? { baseVersion: latest.current.baseVersion } : {}) })
  })

  const goStepUp = useCallback(
    (values: V) => {
      const { draftKey, baseVersion } = latest.current
      saveDraft(draftKey, { values, ...(baseVersion !== undefined ? { baseVersion } : {}) })
      setState({ status: 'stepup' })
      void stepUp.reauthenticate()
    },
    [stepUp],
  )

  const submit = useCallback(
    async (values: V) => {
      if (!online) return
      if (stepUp.needed) return goStepUp(values)
      const action = typeof latest.current.action === 'function' ? latest.current.action(values) : latest.current.action
      const measure = telemetry.actionStarted(action)
      setState({ status: 'pending' })
      try {
        const result = await latest.current.run(values)
        measure.finish('success')
        setState({ status: 'success' })
        latest.current.onSuccess?.(result, values)
      } catch (error) {
        if (problems.isMfaStale(error)) {
          measure.finish('failure')
          return goStepUp(values)
        }
        const outcome = problems.outcomeOf(error)
        if (outcome) measure.finish(outcome, error)
        if (problems.isConflict(error)) {
          const currentVersion = problems.currentRecordVersion(error)
          setState(currentVersion === undefined ? { status: 'conflict' } : { status: 'conflict', currentVersion })
          latest.current.onConflict?.(currentVersion)
        } else if (problems.isOutcomeUnknown(error)) {
          setState({ status: 'unknown' })
          latest.current.onUnknown?.()
        } else {
          setState({ status: 'failed', error })
          latest.current.onFailed?.(error)
        }
      }
    },
    [online, stepUp.needed, goStepUp, telemetry, problems],
  )

  const reset = useCallback(() => setState({ status: 'idle' }), [])
  return { state, submit, reset, restored, offline: !online, stepUpNeeded: stepUp.needed }
}
