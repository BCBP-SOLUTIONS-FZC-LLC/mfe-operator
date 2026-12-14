// The tenant directory (LLD §8.2): filters held in the URL, cursor paging, a row opens a tenant.
import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import DataTable, { nextSort, type Column, type SortState } from '../components/DataTable'
import FilterDrawer from '../components/FilterDrawer'
import Pagination, { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '../components/Pagination'
import LocalTime from '../components/LocalTime'
import ProblemPanel from '../components/ProblemPanel'
import { codeLabel } from '../components/codeLabel'
import { usePlans } from '../features/usePlans'
import { useTenants } from '../features/useTenants'
import TenantFilters, { type TenantFilter } from './TenantFilters'
import { pageSubtitle, pageTitle } from '../theme/styles'

/** The columns the rows can be sorted by (`?sort=`). */
const SORTABLE: readonly string[] = ['name', 'slug', 'plan', 'status', 'ownerless', 'created']

export default function TenantsPage({ ownerlessOnly = false }: { ownerlessOnly?: boolean }) {
  const t = useT(APP_ID)
  useRouteTemplate(ownerlessOnly ? '/operator/ownerless' : '/operator/tenants')
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const status = params.get('status') ?? ''
  const plan = params.get('plan') ?? ''
  const ownerless = ownerlessOnly || params.get('ownerless') === '1'
  const asked = Number(params.get('limit'))
  const pageSize = (PAGE_SIZES as readonly number[]).includes(asked) ? asked : DEFAULT_PAGE_SIZE
  // Which loaded page is on screen; it goes back to the first when the filters or the page size change.
  const [paging, setPaging] = useState({ key: '', index: 0 })
  const key = JSON.stringify([q, status, plan, ownerless, pageSize])
  const index = paging.key === key ? paging.index : 0
  const toFirstPage = () => setPaging({ key: '', index: 0 })
  // The sort is of the rows on this page (the API has no sort, LLD §6) and lives in the URL: `?sort=name&dir=desc`.
  const sortKey = params.get('sort') ?? ''
  const sort: SortState | undefined = SORTABLE.includes(sortKey) ? { key: sortKey, direction: params.get('dir') === 'desc' ? 'desc' : 'asc' } : undefined
  const changeSort = (key: string) =>
    setParams(
      (p) => {
        const out = new URLSearchParams(p)
        const next = nextSort(sort, key)
        if (next) {
          out.set('sort', next.key)
          out.set('dir', next.direction)
        } else {
          out.delete('sort')
          out.delete('dir')
        }
        return out
      },
      { replace: true },
    )

  // The drawer applies its filters in one go; the URL holds them, so a link or a reload keeps them.
  const apply = (next: TenantFilter) => {
    toFirstPage()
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
  }
  const activeFilters = [q, status, plan].filter(Boolean).length + (!ownerlessOnly && ownerless ? 1 : 0)

  const plans = usePlans()
  const query = useTenants({ ...(q ? { q } : {}), ...(status ? { status } : {}), ...(plan ? { plan } : {}), ...(ownerless ? { ownerless: true } : {}) }, pageSize)
  const pages = query.data?.pages ?? []
  const rows = pages[index]?.items ?? []
  const hasNext = index + 1 < pages.length || query.hasNextPage
  const next = async () => {
    if (index + 1 >= pages.length && (await query.fetchNextPage()).isError) return // the error panel says so; stay put
    setPaging({ key, index: index + 1 })
  }
  const setPageSize = (size: number) => {
    toFirstPage()
    setParams(
      (p) => {
        const out = new URLSearchParams(p)
        if (size === DEFAULT_PAGE_SIZE) out.delete('limit')
        else out.set('limit', String(size))
        return out
      },
      { replace: true },
    )
  }

  const columns: Column<Tenant>[] = [
    {
      key: 'name',
      header: t('tenants.col.name'),
      sortValue: (r) => r.name,
      render: (r) => (
        <Link className="link" to={`/operator/tenants/${r.id}/flags?slug=${encodeURIComponent(r.slug)}`} state={{ tenant: r }}>
          {r.name}
        </Link>
      ),
    },
    { key: 'slug', header: t('tenants.col.slug'), sortValue: (r) => r.slug, render: (r) => <code>{r.slug}</code> },
    { key: 'plan', header: t('tenants.col.plan'), sortValue: (r) => codeLabel(t, 'plan', r.plan), render: (r) => codeLabel(t, 'plan', r.plan) },
    { key: 'status', header: t('tenants.col.status'), sortValue: (r) => codeLabel(t, 'status', r.status), render: (r) => codeLabel(t, 'status', r.status) },
    {
      key: 'ownerless',
      header: t('tenants.col.ownerless'),
      sortValue: (r) => (r.ownerlessSince ? Date.parse(r.ownerlessSince) : undefined),
      render: (r) => (r.ownerlessSince ? <LocalTime value={r.ownerlessSince} /> : t('tenants.hasOwner')),
    },
    { key: 'created', header: t('tenants.col.created'), sortValue: (r) => Date.parse(r.createdAt), render: (r) => <LocalTime value={r.createdAt} /> },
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
            <DataTable caption={t(ownerlessOnly ? 'page.ownerless.title' : 'page.tenants.title')} columns={columns} rows={rows} rowKey={(r) => r.id} empty={t('tenants.empty')} sort={sort} onSort={changeSort} />
            {sort && <p className="mt-2 text-sm">{t('tenants.sortNote')}</p>}
            <p className="mt-2 text-sm">{t(ownerlessOnly ? 'tenants.orderNote' : 'tenants.offboardedNote')}</p>
          </>
        )}
        {pages.length > 0 && (
          <Pagination
            from={rows.length === 0 ? 0 : index * pageSize + 1}
            to={index * pageSize + rows.length}
            pageSize={pageSize}
            onPageSize={setPageSize}
            hasPrevious={index > 0}
            hasNext={hasNext}
            busy={query.isFetchingNextPage}
            onPrevious={() => setPaging({ key, index: index - 1 })}
            onNext={() => void next()}
          />
        )}
      </div>
    </section>
  )
}
