// One editable document of the plan catalogue: a plan, or one trial profile (LLD §8.6). Each card has its own
// version, dirty state, Save and conflict, so a lost race on one card never touches another. The fields come
// from a descriptor table in the domain, not from this file.
import { useHasPermission, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { formatNumber } from '@bcbp-solutions-fzc-llc/frontend-sdk/i18n'
import { useState } from 'react'
import type { FieldDescriptor, PlanValue } from '../../domain/entities/plan'
import type { OperatorAction } from '../../domain/events/operator-events'
import type { Planned, VersionedPatch } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import { draftKey, readDraft } from '../../shared/draft'
import { useServices } from '../features/services'
import type { Applied } from '../features/usePlans'
import { useGuardedMutation } from '../features/useGuardedMutation'
import ConfirmDialog from './ConfirmDialog'
import ConflictDialog from './ConflictDialog'
import ProblemPanel from './ProblemPanel'
import { codeLabel } from './codeLabel'
import { btnOutline, btnPrimary, card, input, sectionTitle } from '../theme/styles'

type Values = Record<string, PlanValue | null>

interface Props {
  /** `plan`, `trial_specific` or `reduced_plan`: part of the draft key and the card's element IDs. */
  cardKey: string
  planCode: string
  title: string
  fields: readonly FieldDescriptor[]
  live: Applied
  /** A trial profile's fallback: the plan's values, shown beside each field. Its presence makes null mean "inherit". */
  inherited?: Readonly<Record<string, PlanValue | null>>
  action: OperatorAction
  plan: (base: Applied, draft: Values) => Planned<VersionedPatch, string>
  save: (patch: Values, version: number) => Promise<Applied>
  /** The newest version of this document after a fresh read, or undefined if it is gone. */
  reread: () => Promise<Applied | undefined>
}

export default function EditorCard(props: Props) {
  const [restored] = useState(() => readDraft<Values>(draftKey('plan', `${props.planCode}:${props.cardKey}`)))
  return <Card {...props} restored={restored} />
}

function Card({ cardKey, planCode, title, fields, live, inherited, action, plan, save, reread, restored }: Props & { restored: { values: Values; baseVersion?: number } | undefined }) {
  const t = useT(APP_ID)
  const { problems } = useServices()
  const canManage = useHasPermission('manage', 'platform')
  const key = draftKey('plan', `${planCode}:${cardKey}`)
  const [base, setBase] = useState<Applied>(() => (restored?.baseVersion !== undefined ? { ...live, recordVersion: restored.baseVersion } : live))
  const [draft, setDraft] = useState<Values>(() => restored?.values ?? { ...live.values })
  const [confirming, setConfirming] = useState(false)
  const [conflict, setConflict] = useState<Applied | undefined>()
  const [notice, setNotice] = useState<'saved' | 'unknown' | undefined>()
  const [rereadError, setRereadError] = useState<unknown>()

  const fresh = async (): Promise<Applied | undefined> => {
    setConfirming(false)
    setRereadError(undefined)
    try {
      return await reread()
    } catch (error) {
      setRereadError(error)
      return undefined
    }
  }

  const guard = useGuardedMutation<Values, Applied>({
    action,
    draftKey: key,
    baseVersion: base.recordVersion,
    currentDraft: () => draft,
    run: (values) => {
      const p = plan(base, values)
      if (!p.ok) return Promise.reject(new Error(p.failure))
      const { record_version: version, ...patch } = p.request
      return save(patch as Values, version)
    },
    onSuccess: (saved) => {
      setBase(saved)
      setDraft({ ...saved.values })
      setConfirming(false)
      setNotice('saved')
    },
    onConflict: () => {
      void fresh().then((doc) => setConflict(doc))
    },
    onUnknown: () => {
      setNotice('unknown')
      void fresh().then((doc) => doc && setBase(doc))
    },
  })

  const verdict = plan(base, draft)
  const changedKeys = verdict.ok ? Object.keys(verdict.request).filter((k) => k !== 'record_version') : []
  const stale = live.recordVersion !== base.recordVersion
  const canSave = canManage && verdict.ok && !guard.offline && guard.state.status !== 'pending'
  const fieldError = !verdict.ok && verdict.failure === 'invalid-value' ? verdict.at : undefined
  const idOf = (k: string) => `${planCode}-${cardKey}-${k}`

  const fmt = (f: FieldDescriptor, v: PlanValue | null | undefined): string => {
    if (v === null || v === undefined) return t(inherited ? 'plans.inheritValue' : 'plans.unlimited')
    if (f.type === 'int') return typeof v === 'number' ? formatNumber(v) : String(v)
    if (f.type === 'bool') return t(v ? 'plans.yes' : 'plans.no')
    if (f.type === 'enum') return codeLabel(t, 'plans.option', String(v))
    return String(v)
  }
  const planValue = (f: FieldDescriptor) => {
    const v = inherited?.[f.key]
    return v === null || v === undefined ? t('plans.unlimited') : fmt({ ...f }, v)
  }
  const set = (k: string, v: PlanValue | null) => {
    setDraft((d) => ({ ...d, [k]: v }))
    setNotice(undefined)
    guard.reset()
  }

  const reload = () => {
    setBase(live)
    setDraft({ ...live.values })
    guard.reset()
  }
  const closeConflict = (keepMine: boolean) => {
    if (conflict) {
      const mine = new Set(Object.keys(verdict.ok ? verdict.request : {}))
      setDraft(keepMine ? Object.fromEntries(fields.map((f) => [f.key, mine.has(f.key) ? (draft[f.key] ?? null) : (conflict.values[f.key] ?? null)])) : { ...conflict.values })
      setBase(conflict)
    }
    setConflict(undefined)
    guard.reset()
  }

  const control = (f: FieldDescriptor) => {
    const v = draft[f.key]
    const off = canManage === false || (v === null && f.type === 'int')
    if (f.type === 'bool') return <input id={idOf(f.key)} type="checkbox" className="checkbox" checked={v === true} disabled={!canManage} onChange={(e) => set(f.key, e.target.checked)} />
    if (f.type === 'enum')
      return (
        <select id={idOf(f.key)} className={input} value={String(v ?? '')} disabled={!canManage} onChange={(e) => set(f.key, e.target.value)}>
          {f.options?.map((o) => (
            <option key={o} value={o}>
              {codeLabel(t, 'plans.option', o)}
            </option>
          ))}
        </select>
      )
    if (f.type === 'int')
      return <input id={idOf(f.key)} type="number" inputMode="numeric" min={f.min} className={input} value={v === null || v === undefined ? '' : String(v)} disabled={off} aria-invalid={fieldError === f.key} aria-describedby={fieldError === f.key ? `${idOf(f.key)}-error` : undefined} onChange={(e) => set(f.key, e.target.value === '' ? '' : Number(e.target.value))} />
    return <input id={idOf(f.key)} className={input} value={String(v ?? '')} disabled={!canManage} aria-invalid={fieldError === f.key} aria-describedby={fieldError === f.key ? `${idOf(f.key)}-error` : undefined} onChange={(e) => set(f.key, e.target.value)} />
  }

  return (
    <section className={`${card} p-4`} aria-labelledby={`${planCode}-${cardKey}-title`}>
      <h2 id={`${planCode}-${cardKey}-title`} className={sectionTitle}>
        {title}
      </h2>
      {stale && (
        <div role="status" className="alert alert-warning my-3">
          <span>{t('flags.changedBanner')}</span>
          <button type="button" className={btnOutline} onClick={reload}>
            {t('flags.reload')}
          </button>
        </div>
      )}
      <form className="mt-3 flex flex-col gap-4" onSubmit={(e) => e.preventDefault()}>
        {fields.map((f) => (
          <div key={f.key} className="flex flex-col gap-1">
            <label htmlFor={idOf(f.key)} className="font-medium">
              {t(f.labelKey)}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {control(f)}
              {f.nullable && f.type === 'int' && (
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm"
                    checked={draft[f.key] === null}
                    disabled={!canManage}
                    onChange={(e) => set(f.key, e.target.checked ? null : (inherited?.[f.key] as number | null | undefined) ?? f.min ?? 0)}
                  />
                  {t(inherited ? 'plans.inherit' : 'plans.unlimitedToggle')}
                </label>
              )}
              {inherited && <span className="text-sm">{t('plans.planValue', { value: planValue(f) })}</span>}
            </div>
            {fieldError === f.key && (
              <span id={`${idOf(f.key)}-error`} role="alert" className="text-status-error">
                {t(f.type === 'int' ? 'plans.error.int' : 'plans.error.value', { min: f.min ?? 0 })}
              </span>
            )}
          </div>
        ))}
        <div>
          <button type="button" className={btnPrimary} disabled={!canSave} onClick={() => (guard.stepUpNeeded ? void guard.submit(draft) : setConfirming(true))}>
            {t('plans.save')}
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-3">
        {notice === 'saved' && <p role="status">{t('plans.saved')}</p>}
        {notice === 'unknown' && <p role="alert">{t('outcome.unknown')} {t('outcome.shownBelow')}</p>}
        {guard.state.status === 'stepup' && <p role="status">{t('stepUp.redirecting')}</p>}
        {guard.state.status === 'failed' && (inherited && problems.isNotFound(guard.state.error) ? <p role="alert">{t('plans.profileNotEditable')}</p> : <ProblemPanel error={guard.state.error} />)}
        {rereadError !== undefined && <ProblemPanel error={rereadError} onRetry={() => void fresh().then((d) => d && setBase(d))} />}
      </div>

      <ConfirmDialog open={confirming} title={t('plans.confirm.title', { name: title })} confirmLabel={t('plans.save')} busy={guard.state.status === 'pending'} onCancel={() => setConfirming(false)} onConfirm={() => void guard.submit(draft)}>
        <p>{t('plans.confirm.body')}</p>
        <table className="table table-sm mt-3">
          <caption className="sr-only">{t('plans.confirm.title', { name: title })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('conflict.field')}</th>
              <th scope="col">{t('flags.confirm.before')}</th>
              <th scope="col">{t('flags.confirm.after')}</th>
            </tr>
          </thead>
          <tbody>
            {fields.filter((f) => changedKeys.includes(f.key)).map((f) => (
              <tr key={f.key}>
                <th scope="row">{t(f.labelKey)}</th>
                <td>{fmt(f, base.values[f.key])}</td>
                <td>{fmt(f, draft[f.key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ConfirmDialog>

      <ConflictDialog
        open={conflict !== undefined}
        rows={fields.filter((f) => draft[f.key] !== base.values[f.key]).map((f) => ({ key: f.key, label: t(f.labelKey), yours: fmt(f, draft[f.key]), current: fmt(f, conflict?.values[f.key]) }))}
        onKeep={() => closeConflict(true)}
        onDiscard={() => closeConflict(false)}
      />
    </section>
  )
}
