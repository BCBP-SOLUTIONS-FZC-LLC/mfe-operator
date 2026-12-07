// The tenant directory (LLD §8.2): filters held in the URL, cursor paging, a row opens a tenant.
import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import DataTable, { type Column } from '../components/DataTable'
import LocalTime from '../components/LocalTime'
import ProblemPanel from '../components/ProblemPanel'
import { codeLabel } from '../components/codeLabel'
import { useDebounced } from '../features/useDebounced'
import { usePlans } from '../features/usePlans'
import { useTenants } from '../features/useTenants'

/** Assumed until IAM confirms the enum (LLD §18 #13). */
const STATUSES = ['trial', 'active', 'past_due', 'cancelled', 'suspended'] as const

export default function TenantsPage({ ownerlessOnly = false }: { ownerlessOnly?: boolean }) {
  const t = useT(APP_ID)
  useRouteTemplate(ownerlessOnly ? '/operator/ownerless' : '/operator/tenants')
  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const [search, setSearch] = useState(urlQ)
  const debounced = useDebounced(search, 300)
  const status = params.get('status') ?? ''
  const plan = params.get('plan') ?? ''
  const ownerless = ownerlessOnly || params.get('ownerless') === '1'

  const setParam = (key: string, value: string) =>
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    }, { replace: true })

  useEffect(() => {
    if (debounced !== urlQ) setParam('q', debounced)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the debounced text writes the URL
  }, [debounced])

  const plans = usePlans()
  const query = useTenants({ ...(urlQ ? { q: urlQ } : {}), ...(status ? { status } : {}), ...(plan ? { plan } : {}), ...(ownerless ? { ownerless: true } : {}) })
  const rows = query.data?.pages.flatMap((p) => p.items) ?? []

  const columns: Column<Tenant>[] = [
    {
      key: 'name',
      header: t('tenants.col.name'),
      render: (r) => (
        <Link className="link" to={`/operator/tenants/${r.id}/flags?slug=${encodeURIComponent(r.slug)}`} state={{ tenant: r }}>
          {r.name}
        </Link>
      ),
    },
    { key: 'slug', header: t('tenants.col.slug'), render: (r) => <code>{r.slug}</code> },
    { key: 'plan', header: t('tenants.col.plan'), render: (r) => codeLabel(t, 'plan', r.plan) },
    { key: 'status', header: t('tenants.col.status'), render: (r) => codeLabel(t, 'status', r.status) },
    { key: 'ownerless', header: t('tenants.col.ownerless'), render: (r) => (r.ownerlessSince ? <LocalTime value={r.ownerlessSince} /> : t('tenants.hasOwner')) },
    { key: 'created', header: t('tenants.col.created'), render: (r) => <LocalTime value={r.createdAt} /> },
  ]

  return (
    <section>
      <h1 className="text-xl font-semibold">{t(ownerlessOnly ? 'page.ownerless.title' : 'page.tenants.title')}</h1>
      <form className="mt-4 flex flex-wrap items-end gap-3" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="flex flex-col">
          {t('tenants.search')}
          <input className="input input-bordered" type="search" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="flex flex-col">
          {t('tenants.status')}
          <select className="select select-bordered" value={status} onChange={(e) => setParam('status', e.target.value)}>
            <option value="">{t('tenants.all')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {codeLabel(t, 'status', s)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          {t('tenants.plan')}
          {plans.isError ? (
            <input className="input input-bordered" value={plan} onChange={(e) => setParam('plan', e.target.value)} />
          ) : (
            <select className="select select-bordered" value={plan} onChange={(e) => setParam('plan', e.target.value)}>
              <option value="">{t('tenants.all')}</option>
              {plans.data?.map((p) => (
                <option key={p.code} value={p.code}>
                  {codeLabel(t, 'plan', p.code)}
                </option>
              ))}
            </select>
          )}
        </label>
        {!ownerlessOnly && (
          <label className="flex items-center gap-2">
            <input type="checkbox" className="checkbox" checked={ownerless} onChange={(e) => setParam('ownerless', e.target.checked ? '1' : '')} />
            {t('tenants.ownerlessOnly')}
          </label>
        )}
      </form>

      <div className="mt-4" aria-busy={query.isPending}>
        {query.isPending && <p role="status">{t('common.loading')}</p>}
        {query.isError && <ProblemPanel error={query.error} onRetry={() => void query.refetch()} />}
        {!query.isPending && (
          <>
            <DataTable caption={t(ownerlessOnly ? 'page.ownerless.title' : 'page.tenants.title')} columns={columns} rows={rows} rowKey={(r) => r.id} empty={t('tenants.empty')} />
            <p className="mt-2 text-sm">{t(ownerlessOnly ? 'tenants.orderNote' : 'tenants.offboardedNote')}</p>
          </>
        )}
        {query.hasNextPage && (
          <button type="button" className="btn mt-3" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {t('common.loadMore')}
          </button>
        )}
      </div>
    </section>
  )
}
