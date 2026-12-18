// One tenant: its header (name and slug, so a change is never made on the wrong workspace) and a tab per task.
import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { ReactNode } from 'react'
import { NavLink, useLocation, useParams, useSearchParams } from 'react-router-dom'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import TenantHeader from '../components/TenantHeader'
import { useTenantIdentity } from '../features/useTenants'

export interface TenantContext {
  readonly tenantId: string
  readonly tenant: Tenant | undefined
}

export default function TenantPage({ children }: { children: (c: TenantContext) => ReactNode }) {
  const t = useT(APP_ID)
  const { tenantId = '' } = useParams()
  const [params] = useSearchParams()
  const slug = params.get('slug') ?? undefined
  const state = useLocation().state as { tenant?: Tenant } | null
  const { tenant, loading } = useTenantIdentity(tenantId, slug, state?.tenant)
  const suffix = slug ? `?slug=${encodeURIComponent(slug)}` : ''
  return (
    <section>
      {loading ? <p role="status">{t('common.loading')}</p> : <TenantHeader tenant={tenant} tenantId={tenantId} />}
      <nav aria-label={t('tenant.tabs')} className="tabs tabs-bordered mt-4">
        <NavLink className="tab" to={`/operator/tenants/${tenantId}/flags${suffix}`} state={state}>
          {t('tenant.tab.flags')}
        </NavLink>
        <NavLink className="tab" to={`/operator/tenants/${tenantId}/owner${suffix}`} state={state}>
          {t('tenant.tab.owner')}
        </NavLink>
        <NavLink className="tab" to={`/operator/tenants/${tenantId}/generation${suffix}`} state={state}>
          {t('tenant.tab.generation')}
        </NavLink>
      </nav>
      <div className="mt-4">{loading ? null : children({ tenantId, tenant })}</div>
    </section>
  )
}
