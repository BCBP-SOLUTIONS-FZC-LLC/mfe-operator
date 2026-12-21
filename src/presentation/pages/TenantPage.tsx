// One tenant: its header (name and slug, so a change is never made on the wrong workspace) and a tab per task.
import { getFlag, isRemoteKilled } from '@bcbp-solutions-fzc-llc/frontend-sdk/flags'
import { navigate } from '@bcbp-solutions-fzc-llc/frontend-sdk/nav'
import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { ReactNode } from 'react'
import { NavLink, useLocation, useParams, useSearchParams } from 'react-router-dom'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import TenantHeader from '../components/TenantHeader'
import { useTenantIdentity } from '../features/useTenants'

const COMMERCIAL_REMOTE = 'billing-operator'
/** The deployment's `flags.commercial_link` in runtime.json (web-shell's): off until `billing-operator` is in the operator manifest. */
const COMMERCIAL_FLAG = 'commercial_link'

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
  const commercial = getFlag(COMMERCIAL_FLAG, false) && !isRemoteKilled(COMMERCIAL_REMOTE)
  const commercialPath = `/operator/billing/tenants/${encodeURIComponent(tenantId)}${suffix}`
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
        {/* The one move out of this remote: Commercial's `billing-operator` is a different remote under the shell's router,
            so the SDK's navigate() is the way there (LLD §4.2 rule 3 and the commercial spec §4.3). */}
        {commercial && (
          <a className="tab" href={commercialPath} onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // open in a new tab or window as a plain link
            e.preventDefault()
            navigate(COMMERCIAL_REMOTE, commercialPath)
          }}>
            {t('tenant.tab.commercial')}
          </a>
        )}
      </nav>
      <div className="mt-4">{loading ? null : children({ tenantId, tenant })}</div>
    </section>
  )
}
