// O3: a tenant's feature-flag overrides (LLD §8.3). Load, choose Plan default / On / Off per allow-listed flag,
// confirm with a before/after table, send the whole allow-listed set with the version, and on a lost race
// show both sides and never resend by itself.
import { useHasPermission, useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FLAG_KEYS, type FlagChoice, type FlagOverrides } from '../../domain/entities/tenant'
import { choiceOf, planFlagSave } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import { draftKey, readDraft } from '../../shared/draft'
import ConfirmDialog from '../components/ConfirmDialog'
import ConflictDialog from '../components/ConflictDialog'
import LocalTime from '../components/LocalTime'
import ProblemPanel from '../components/ProblemPanel'
import TriStateToggle from '../components/TriStateToggle'
import { useServices } from '../features/services'
import { useGuardedMutation } from '../features/useGuardedMutation'
import { useRememberFlags, useTenantFlags } from '../features/useTenantFlags'
import type { TenantContext } from './TenantPage'
import { btnOutline, btnPrimary, card, sectionTitle } from '../theme/styles'

type Choices = Record<string, FlagChoice>
const choicesOf = (flags: FlagOverrides['flags']): Choices => Object.fromEntries(FLAG_KEYS.map((k) => [k, choiceOf(flags[k])]))

export default function FlagsTab(props: TenantContext) {
  const t = useT(APP_ID)
  useRouteTemplate('/operator/tenants/:tenantId/flags')
  const { problems } = useServices()
  const live = useTenantFlags(props.tenantId)
  // A draft kept across a step-up redirect, read once here; the form removes it once mounted.
  const [restored] = useState(() => readDraft<Choices>(draftKey('flags', props.tenantId)))
  if (live.isPending) return <p role="status">{t('common.loading')}</p>
  if (live.isError) {
    return (
      <>
        <ProblemPanel error={live.error} onRetry={() => void live.refetch()} />
        {problems.messageKey(live.error) === 'errors.tenantNotFound' && (
          <Link className="link mt-2 inline-block" to="/operator/tenants">
            {t('tenant.backToDirectory')}
          </Link>
        )}
      </>
    )
  }
  return <FlagsForm {...props} live={live.data} restored={restored} />
}

interface FormProps extends TenantContext {
  live: FlagOverrides
  restored: { values: Choices; baseVersion?: number } | undefined
}

function FlagsForm({ tenantId, tenant, live, restored }: FormProps) {
  const t = useT(APP_ID)
  const { admin } = useServices()
  const canManage = useHasPermission('manage', 'platform')
  // `base` is the version this form was opened on; a background refetch never replaces it (LLD §10).
  const [base, setBase] = useState<FlagOverrides>(() => (restored?.baseVersion !== undefined ? { ...live, recordVersion: restored.baseVersion } : live))
  const [choices, setChoices] = useState<Choices>(() => restored?.values ?? choicesOf(live.flags))
  const [confirming, setConfirming] = useState(false)
  const [conflict, setConflict] = useState<FlagOverrides | undefined>()
  const [current, setCurrent] = useState<FlagOverrides | undefined>()
  const [rereadError, setRereadError] = useState<unknown>()

  const remember = useRememberFlags(tenantId)
  /** The re-read after a lost race or an unknown result: newest document, request sharing off. */
  const reread = async (): Promise<FlagOverrides | undefined> => {
    setConfirming(false)
    setRereadError(undefined)
    try {
      const doc = await admin.getFlags(tenantId, new AbortController().signal, true)
      remember(doc)
      return doc
    } catch (error) {
      setRereadError(error)
      return undefined
    }
  }

  const guard = useGuardedMutation<Choices, FlagOverrides>({
    action: 'save_flags',
    draftKey: draftKey('flags', tenantId),
    baseVersion: base.recordVersion,
    currentDraft: () => choices,
    run: (values) => {
      const plan = planFlagSave(base, values)
      if (!plan.ok) return Promise.reject(new Error(plan.failure))
      return admin.saveFlags(tenantId, plan.request.feature_flags, plan.request.record_version)
    },
    onSuccess: (saved) => {
      remember(saved)
      setBase(saved)
      setChoices(choicesOf(saved.flags))
      setConfirming(false)
    },
    onConflict: () => {
      void reread().then((doc) => setConflict(doc))
    },
    onUnknown: () => {
      void reread().then((doc) => {
        if (!doc) return
        setCurrent(doc)
        setBase(doc)
      })
    },
  })

  const plan = planFlagSave(base, choices)
  const stale = live.recordVersion !== base.recordVersion
  const canSave = canManage && !!tenant && plan.ok && !guard.offline && guard.state.status !== 'pending'
  const extraKeys = Object.keys(base.flags).filter((k) => !(FLAG_KEYS as readonly string[]).includes(k))
  const choiceText = (c: FlagChoice) => t(`flags.choice.${c}`)
  const changed = FLAG_KEYS.filter((k) => choices[k] !== choiceOf(base.flags[k]))

  const reload = () => {
    setBase(live)
    setChoices(choicesOf(live.flags))
    guard.reset()
  }
  const closeConflict = (keep: boolean) => {
    if (conflict) {
      // Keep only what I changed; every other flag takes the value someone else saved, so theirs is not undone.
      const mine = new Set(changed)
      setChoices(keep ? Object.fromEntries(FLAG_KEYS.map((k) => [k, mine.has(k) ? (choices[k]!) : choiceOf(conflict.flags[k])])) : choicesOf(conflict.flags))
      setBase(conflict)
    }
    setConflict(undefined)
    guard.reset()
  }

  return (
    <div className={`${card} p-4`}>
      {base.updatedAt && (
        <p>
          {t('flags.updated')}: <LocalTime value={base.updatedAt} />
        </p>
      )}
      {!canManage && <p role="status">{t('flags.readOnly')}</p>}
      {guard.offline && <p role="status">{t('common.offline')}</p>}
      {stale && (
        <div role="status" className="alert alert-warning my-3">
          <span>{t('flags.changedBanner')}</span>
          <button type="button" className={btnOutline} onClick={reload}>
            {t('flags.reload')}
          </button>
        </div>
      )}

      <form className="mt-3 flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        {FLAG_KEYS.map((k) => (
          <TriStateToggle
            key={k}
            label={t(`flags.key.${k}`)}
            value={choices[k]!}
            disabled={!canManage || !tenant}
            onChange={(v) => {
              setChoices((c) => ({ ...c, [k]: v }))
              guard.reset()
            }}
          />
        ))}
        <div>
          <button
            type="button"
            className={btnPrimary}
            disabled={!canSave}
            onClick={() => (guard.stepUpNeeded ? void guard.submit(choices) : setConfirming(true))}
          >
            {t('flags.save')}
          </button>
        </div>
      </form>

      {extraKeys.length > 0 && (
        <section className="mt-6">
          <h2 className={sectionTitle}>{t('flags.other')}</h2>
          <p className="text-sm">{t('flags.otherNote')}</p>
          <dl>
            {extraKeys.map((k) => (
              <div key={k} className="flex gap-2">
                <dt>
                  <code>{k}</code>
                </dt>
                <dd>{String(base.flags[k])}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className="mt-4" aria-live="polite">
        {guard.state.status === 'success' && <p role="status">{t('flags.saved')}</p>}
        {guard.state.status === 'stepup' && <p role="status">{t('stepUp.redirecting')}</p>}
        {guard.state.status === 'failed' && <ProblemPanel error={guard.state.error} />}
        {guard.state.status === 'unknown' && (
          <div role="alert" className="alert alert-warning">
            <span>{t('outcome.unknown')}</span>
            {current && <span>{t('outcome.shownBelow')}</span>}
          </div>
        )}
        {rereadError !== undefined && <ProblemPanel error={rereadError} onRetry={() => void reread().then((d) => d && setBase(d))} />}
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('flags.confirm.title')}
        busy={guard.state.status === 'pending'}
        confirmLabel={t('flags.save')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void guard.submit(choices)}
      >
        <p>{t('flags.confirm.tenant', { name: tenant?.name ?? '', slug: tenant?.slug ?? '' })}</p>
        <table className="table table-sm mt-3">
          <caption className="sr-only">{t('flags.confirm.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('conflict.field')}</th>
              <th scope="col">{t('flags.confirm.before')}</th>
              <th scope="col">{t('flags.confirm.after')}</th>
            </tr>
          </thead>
          <tbody>
            {changed.map((k) => (
              <tr key={k}>
                <th scope="row">{t(`flags.key.${k}`)}</th>
                <td>{choiceText(choiceOf(base.flags[k]))}</td>
                <td>{choiceText(choices[k]!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3">{t('flags.confirm.audit')}</p>
      </ConfirmDialog>

      <ConflictDialog
        open={conflict !== undefined}
        rows={FLAG_KEYS.map((k) => ({ key: k, label: t(`flags.key.${k}`), yours: choiceText(choices[k]!), current: choiceText(choiceOf(conflict?.flags[k])) }))}
        onKeep={() => closeConflict(true)}
        onDiscard={() => closeConflict(false)}
      />
    </div>
  )
}
