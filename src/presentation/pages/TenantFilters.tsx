// The tenant directory's filter form, in the drawer: it edits a copy and applies it on demand; the applied
// filters live in the URL (LLD §8.2), so a link or a reload keeps them.
import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useId, useState } from 'react'
import type { Plan } from '../../domain/entities/plan'
import { APP_ID } from '../../shared/constants/app'
import { codeLabel } from '../components/codeLabel'
import { btnOutline, btnPrimary, filterField, filterGroup, filterLegend, input } from '../theme/styles'

export interface TenantFilter {
  readonly q: string
  readonly status: string
  readonly plan: string
  readonly ownerless: boolean
}

export const EMPTY_TENANT_FILTER: TenantFilter = { q: '', status: '', plan: '', ownerless: false }

/** Assumed until IAM confirms the enum (LLD §18 #13). */
export const STATUSES = ['trial', 'active', 'past_due', 'cancelled', 'suspended'] as const

interface Props {
  filter: TenantFilter
  plans: readonly Plan[] | undefined
  plansFailed: boolean
  /** The ownerless page is already only ownerless tenants: no switch for it. */
  ownerlessOnly: boolean
  onApply: (next: TenantFilter) => void
}

export default function TenantFilters({ filter, plans, plansFailed, ownerlessOnly, onApply }: Props) {
  const t = useT(APP_ID)
  const id = useId()
  const [draft, setDraft] = useState(filter)
  const set = (patch: Partial<TenantFilter>) => setDraft((d) => ({ ...d, ...patch }))

  return (
    <form
      aria-label={t('filters.title')}
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        onApply({ ...draft, q: draft.q.trim() })
      }}
    >
      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
      <div className={filterGroup}>
        <p className={filterLegend}>{t('filters.group.search')}</p>
        <label className={filterField} htmlFor={`${id}-q`}>
          {t('tenants.search')}
          <input id={`${id}-q`} className={input} type="search" maxLength={100} value={draft.q} onChange={(e) => set({ q: e.target.value })} />
        </label>
      </div>
      <div className={filterGroup}>
        <p className={filterLegend}>{t('filters.group.refine')}</p>
        <label className={filterField} htmlFor={`${id}-status`}>
          {t('tenants.status')}
          <select id={`${id}-status`} className={input} value={draft.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">{t('tenants.all')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {codeLabel(t, 'status', s)}
              </option>
            ))}
          </select>
        </label>
        <label className={filterField} htmlFor={`${id}-plan`}>
          {t('tenants.plan')}
          {plansFailed ? (
            <input id={`${id}-plan`} className={input} value={draft.plan} onChange={(e) => set({ plan: e.target.value })} />
          ) : (
            <select id={`${id}-plan`} className={input} value={draft.plan} onChange={(e) => set({ plan: e.target.value })}>
              <option value="">{t('tenants.all')}</option>
              {plans?.map((p) => (
                <option key={p.code} value={p.code}>
                  {codeLabel(t, 'plan', p.code)}
                </option>
              ))}
            </select>
          )}
        </label>
        {!ownerlessOnly && (
          <label className="flex items-center gap-2 text-sm font-medium text-aura-text">
            <input type="checkbox" className="checkbox" checked={draft.ownerless} onChange={(e) => set({ ownerless: e.target.checked })} />
            {t('tenants.ownerlessOnly')}
          </label>
        )}
      </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-aura-border px-5 py-4">
        <button type="button" className={btnOutline} onClick={() => onApply(EMPTY_TENANT_FILTER)}>
          {t('filters.clear')}
        </button>
        <button type="submit" className={btnPrimary}>
          {t('filters.apply')}
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </form>
  )
}
