import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { Tenant } from '../../domain/entities/tenant'
import { APP_ID } from '../../shared/constants/app'
import { pageSubtitle, pageTitle } from '../theme/styles'

interface Props {
  /** The tenant, when identified (router state, else the directory); undefined shows only the ID. */
  tenant: Tenant | undefined
  tenantId: string
}

/** Names the workspace being changed, escaped by React. An unidentified one stays readable but writes are off (LLD §8.2). */
export default function TenantHeader({ tenant, tenantId }: Props) {
  const t = useT(APP_ID)
  if (!tenant) {
    return (
      <header>
        <h1 className={pageTitle}>{t('tenantHeader.unidentified', { id: tenantId })}</h1>
        <p role="status" className={pageSubtitle}>{t('tenantHeader.unidentifiedNote')}</p>
      </header>
    )
  }
  return (
    <header>
      <h1 className={pageTitle}>{tenant.name}</h1>
      <p className={pageSubtitle}>
        <code>{tenant.slug}</code> · {t('tenantHeader.plan')}: {tenant.plan} · {t('tenantHeader.status')}: {tenant.status}
      </p>
    </header>
  )
}
