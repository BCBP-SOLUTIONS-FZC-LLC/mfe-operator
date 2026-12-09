// The tenant directory (LLD §8.2): filters held in the URL, cursor paging, a row opens a tenant.
import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import DataTable, { type Column } from '../components/DataTable'
import FilterDrawer from '../components/FilterDrawer'
import LocalTime from '../components/LocalTime'
import ProblemPanel from '../components/ProblemPanel'
import { codeLabel } from '../components/codeLabel'
import { usePlans } from '../features/usePlans'
import { useTenants } from '../features/useTenants'
import TenantFilters, { type TenantFilter } from './TenantFilters'
import { btnOutline, pageSubtitle, pageTitle } from '../theme/styles'

export default function TenantsPage({ ownerlessOnly = false }: { ownerlessOnly?: boolean }) {
  const t = useT(APP_ID)
  useRouteTemplate(ownerlessOnly ? '/operator/ownerless' : '/operator/tenants')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const status = params.get('status') ?? ''
  const plan = params.get('plan') ?? ''
  const ownerless = ownerlessOnly || params.get('ownerless') === '1'

  // The drawer applies its filters in one go; the URL holds them, so a link or a reload keeps them.
  const apply = (next: TenantFilter) =>
    setParams(
      (p) => {
        const out = new URLSearchParams(p)
        const put = (key: string, value: string) => (value ? out.set(key, value) : out.delete(key))
        put('q', next.q)
        put('status', next.status)
        put('plan', next.plan)
        put('ownerless', ownerlessOnly || !next.ownerless ? '' : '1')
        return out
      },
      { replace: true },
    )
  const activeFilters = [q, status, plan].filter(Boolean).length + (!ownerlessOnly && ownerless ? 1 : 0)

  const plans = usePlans()
  const query = useTenants({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(plan ? { plan } : {}), ...(ownerless ? { ownerless: true } : {}) })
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
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className={pageTitle}>{t(ownerlessOnly ? 'page.ownerless.title' : 'page.tenants.title')}</h1>
          <p className={pageSubtitle}>{t(ownerlessOnly ? 'page.ownerless.subtitle' : 'page.tenants.subtitle')}</p>
        </div>
        <FilterDrawer label={t('filters.title')} active={activeFilters}>
          {(close) => (
            <TenantFilters
              filter={{ q, status, plan, ownerless }}
              plans={plans.data}
              plansFailed={plans.isError}
              ownerlessOnly={ownerlessOnly}
              onApply={(next) => {
                apply(next)
                close()
              }}
            />
          )}
        </FilterDrawer>
      </div>

      <div aria-busy={query.isPending}>
        {query.isPending && <p role="status">{t('common.loading')}</p>}
        {query.isError && <ProblemPanel error={query.error} onRetry={() => void query.refetch()} />}
        {!query.isPending && (
          <>
            <DataTable caption={t(ownerlessOnly ? 'page.ownerless.title' : 'page.tenants.title')} columns={columns} rows={rows} rowKey={(r) => r.id} empty={t('tenants.empty')} />
            <p className="mt-2 text-sm">{t(ownerlessOnly ? 'tenants.orderNote' : 'tenants.offboardedNote')}</p>
          </>
        )}
        {query.hasNextPage && (
          <button type="button" className={`${btnOutline} mt-3`} disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {t('common.loadMore')}
          </button>
        )}
      </div>
    </section>
  )
}
