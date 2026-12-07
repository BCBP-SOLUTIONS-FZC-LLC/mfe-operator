// O2, the list: each plan and its editable trial profiles (LLD §8.6).
import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { Link } from 'react-router-dom'
import type { Plan } from '../../domain/entities/plan'
import { APP_ID } from '../../shared/constants/app'
import DataTable, { type Column } from '../components/DataTable'
import ProblemPanel from '../components/ProblemPanel'
import { codeLabel } from '../components/codeLabel'
import { usePlans } from '../features/usePlans'

export default function PlansPage() {
  const t = useT(APP_ID)
  useRouteTemplate('/operator/plans')
  const plans = usePlans()
  const columns: Column<Plan>[] = [
    {
      key: 'code',
      header: t('plans.col.plan'),
      render: (p) => (
        <Link className="link" to={`/operator/plans/${encodeURIComponent(p.code)}`}>
          {codeLabel(t, 'plan', p.code)}
        </Link>
      ),
    },
    { key: 'name', header: t('plans.col.name'), render: (p) => String(p.values['display_name'] ?? '') },
    { key: 'profiles', header: t('plans.col.profiles'), render: (p) => p.trialProfiles.map((x) => codeLabel(t, 'plans.profile', x.key)).join(', ') },
  ]
  return (
    <section>
      <h1 className="text-xl font-semibold">{t('page.plans.title')}</h1>
      <div className="mt-4" aria-busy={plans.isPending}>
        {plans.isPending && <p role="status">{t('common.loading')}</p>}
        {plans.isError && <ProblemPanel error={plans.error} onRetry={() => void plans.refetch()} />}
        {plans.data && <DataTable caption={t('page.plans.title')} columns={columns} rows={plans.data} rowKey={(p) => p.code} empty={t('plans.empty')} />}
      </div>
    </section>
  )
}
