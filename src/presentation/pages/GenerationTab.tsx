// O16: restart a generation run that was lost (R&G W-8). The tenant is the page's, never typed. The call is
// recorded as cross-tenant access with the ticket. A repeat while the workflow is live is a 409 on the server,
// so a double click cannot start two workflows.
import { useHasPermission, useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useId, useState } from 'react'
import type { Rematerialised } from '../../domain/repositories/ports'
import { planRematerialise, rematerialiseFailures, REASON_MAX, TICKET_MAX, type RematerialiseRequest } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import { draftKey, readDraft } from '../../shared/draft'
import ConfirmDialog from '../components/ConfirmDialog'
import LocalTime from '../components/LocalTime'
import ProblemPanel from '../components/ProblemPanel'
import { useServices } from '../features/services'
import { useGuardedMutation } from '../features/useGuardedMutation'
import { btnOutline, btnPrimary, card, input } from '../theme/styles'
import type { TenantContext } from './TenantPage'

const FIELD_LABELS: Readonly<Record<string, string>> = { ticket_ref: 'gen.ticket', tenant_id: 'gen.tenant', reason: 'gen.reason' }

export default function GenerationTab(props: TenantContext) {
  useRouteTemplate('/operator/tenants/:tenantId/generation')
  // A request kept across a step-up redirect, read once here; the guarded mutation removes it once mounted.
  // The form comes back filled and the confirmation reopens, but nothing is sent until the operator confirms.
  const [restored] = useState(() => readDraft<RematerialiseRequest>(draftKey('generation', props.tenantId)))
  return <GenerationView {...props} restored={restored?.values} />
}

function GenerationView({ tenantId, tenant, restored }: TenantContext & { restored: RematerialiseRequest | undefined }) {
  const t = useT(APP_ID)
  const { generations, problems } = useServices()
  const canManage = useHasPermission('manage', 'platform')
  const [generationId, setGenerationId] = useState(restored?.generationId ?? '')
  const [ticketRef, setTicketRef] = useState(restored?.ticketRef ?? '')
  const [reason, setReason] = useState(restored?.reason ?? '')
  const [touched, setTouched] = useState(restored !== undefined)
  const [confirming, setConfirming] = useState(restored !== undefined)
  const ids = useId()
  const [done, setDone] = useState<Rematerialised | undefined>()
  // The last failure, kept here because a 5xx (the engine is unreachable) is an "unknown result" to the guard
  // but must still show its own message; a repeat is safe (the server answers 409 while the workflow is live).
  const [error, setError] = useState<unknown>()

  const plan = planRematerialise({ tenantId, generationId, ticketRef, reason })
  const failures = rematerialiseFailures({ tenantId, generationId, ticketRef, reason })

  const guard = useGuardedMutation<RematerialiseRequest, Rematerialised>({
    action: 'rematerialise_generation',
    draftKey: draftKey('generation', tenantId),
    currentDraft: () => (plan.ok ? plan.request : undefined),
    run: (r) => {
      setError(undefined)
      return generations.rematerialise(r.tenantId, r.generationId, r.ticketRef, r.reason).catch((e: unknown) => {
        setError(e)
        throw e
      })
    },
    onSuccess: (result) => {
      setConfirming(false)
      // Cleared so a second press cannot send the same request again (the server would answer 409).
      setGenerationId('')
      setTicketRef('')
      setReason('')
      setTouched(false)
      setDone(result)
    },
  })

  const open = () => {
    setTouched(true)
    guard.reset()
    setError(undefined)
    setDone(undefined)
    if (plan.ok) setConfirming(true)
  }
  const cancel = () => {
    setConfirming(false)
    setError(undefined)
    guard.reset()
  }
  const invalid = error ? problems.invalidFields(error) : []
  const writable = canManage && !!tenant

  return (
    <form className={`${card} p-4`} noValidate onSubmit={(e) => (e.preventDefault(), open())}>
      {!canManage && <p role="status">{t('gen.readOnly')}</p>}
      {guard.offline && <p role="status">{t('common.offline')}</p>}
      <p>{t('gen.intro')}</p>
      <p className="mt-3 text-sm">
        {t('gen.tenant')}: <strong>{tenant?.name ?? tenantId}</strong> {tenant && <code>({tenant.slug})</code>}
      </p>

      <div className="mt-3 max-w-xl">
        <label className="flex flex-col">
          {t('gen.id')}
          <input className={input} value={generationId} autoComplete="off" spellCheck={false} aria-invalid={touched && failures.includes('bad-id')} aria-describedby={`${ids}-id`} onChange={(e) => setGenerationId(e.target.value)} />
        </label>
        {touched && failures.includes('bad-id') && <p id={`${ids}-id`} role="alert" className="text-sm">{t('gen.id.invalid')}</p>}
      </div>
      <div className="mt-3 max-w-xl">
        <label className="flex flex-col">
          {t('gen.ticket')}
          <input className={input} value={ticketRef} autoComplete="off" maxLength={TICKET_MAX + 64} aria-invalid={touched && failures.includes('bad-ticket')} aria-describedby={`${ids}-ticket`} onChange={(e) => setTicketRef(e.target.value)} />
        </label>
        {touched && failures.includes('bad-ticket') && <p id={`${ids}-ticket`} role="alert" className="text-sm">{t('gen.ticket.invalid')}</p>}
      </div>
      <div className="mt-3 max-w-xl">
        <label className="flex flex-col">
          {t('gen.reason')}
          <textarea className={input} rows={3} maxLength={REASON_MAX} value={reason} aria-describedby={`${ids}-reason`} aria-invalid={touched && failures.includes('bad-reason')} onChange={(e) => setReason(e.target.value)} />
        </label>
        {touched && failures.includes('bad-reason') && <p id={`${ids}-reason`} role="alert" className="text-sm">{t('gen.reason.invalid')}</p>}
      </div>

      <div className="mt-4">
        <button type="submit" className={btnPrimary} disabled={!writable || guard.offline}>
          {t('gen.restart')}
        </button>
      </div>

      <div aria-live="polite" className="mt-3">
        {done && (
          <div role="status" className="flex flex-wrap items-center gap-2">
            <span>
              {t('gen.restartedAt')} <LocalTime value={done.rematerialisedAt} /> {t('gen.workflow', { workflow: done.workflowId })}
            </span>
            <button type="button" className={btnOutline} onClick={() => void navigator.clipboard?.writeText(done.workflowId)}>
              {t('gen.copy')}
            </button>
          </div>
        )}
        {guard.state.status === 'stepup' && <p role="status">{t('stepUp.redirecting')}</p>}
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('gen.confirm.title')}
        confirmLabel={t('gen.confirm.action')}
        confirmDisabled={!plan.ok}
        busy={guard.state.status === 'pending'}
        onCancel={cancel}
        onConfirm={() => plan.ok && void guard.submit(plan.request)}
      >
        <p>{t('gen.confirm.body', { id: generationId.trim(), name: tenant?.name ?? tenantId, ticket: ticketRef.trim() })}</p>
        {error !== undefined && <ProblemPanel error={error} />}
        {invalid.length > 0 && (
          <ul className="mt-2 list-disc ps-5 text-sm">
            {invalid.map((f) => (
              <li key={f}>{FIELD_LABELS[f] ? t(FIELD_LABELS[f]!) : f}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
    </form>
  )
}
