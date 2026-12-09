// O2, one plan: a card for the plan and one for each editable trial profile. `full_plan` and `custom` are not
// edited here. The plan's `feature_set` is an open object with no documented editor, so it is read-only.
import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { Link, useParams } from 'react-router-dom'
import { PLAN_FIELDS, TRIAL_PROFILE_FIELDS, type Plan, type TrialProfileKey } from '../../domain/entities/plan'
import { planPlanPatch, planTrialProfilePatch } from '../../domain/rules/operator-rules'
import { APP_ID } from '../../shared/constants/app'
import EditorCard from '../components/EditorCard'
import ProblemPanel from '../components/ProblemPanel'
import { codeLabel } from '../components/codeLabel'
import { useServices } from '../features/services'
import { usePlanCache, usePlans } from '../features/usePlans'
import { pageSubtitle, pageTitle, sectionTitle } from '../theme/styles'

const PROFILES: readonly TrialProfileKey[] = ['trial_specific', 'reduced_plan']

export default function PlanPage() {
  const t = useT(APP_ID)
  useRouteTemplate('/operator/plans/:code')
  const { code = '' } = useParams()
  const plans = usePlans()
  if (plans.isPending) return <p role="status">{t('common.loading')}</p>
  if (plans.isError) return <ProblemPanel error={plans.error} onRetry={() => void plans.refetch()} />
  const plan = plans.data.find((p) => p.code === code)
  if (!plan) {
    return (
      <section>
        <p role="alert">{t('plans.notFound')}</p>
        <Link className="link" to="/operator/plans">
          {t('plans.backToList')}
        </Link>
      </section>
    )
  }
  return <PlanCards plan={plan} />
}

function PlanCards({ plan }: { plan: Plan }) {
  const t = useT(APP_ID)
  const { catalog } = useServices()
  const cache = usePlanCache()
  const code = plan.code
  const planDoc = { values: plan.values, recordVersion: plan.recordVersion }
  const featureSet = Object.entries(plan.featureSet)
  return (
    <section>
      <div className="mb-6">
        <h1 className={pageTitle}>{t('plans.title', { name: codeLabel(t, 'plan', code) })}</h1>
        <p className={pageSubtitle}>{t('plans.subtitle')}</p>
        <p className="mt-2 text-sm">
          <Link className="link" to="/operator/plans">
            {t('plans.backToList')}
          </Link>
        </p>
      </div>
      <div className="flex flex-col gap-6">
        <EditorCard
          cardKey="plan"
          planCode={code}
          title={t('plans.card.plan')}
          fields={PLAN_FIELDS}
          live={planDoc}
          action="update_plan"
          plan={(base, draft) => planPlanPatch({ ...plan, values: base.values, recordVersion: base.recordVersion }, draft)}
          save={async (patch, version) => {
            const updated = await catalog.updatePlan(code, patch, version)
            cache.applyPlan(updated)
            return { values: updated.values, recordVersion: updated.recordVersion }
          }}
          reread={async () => {
            const current = (await cache.reread()).find((p) => p.code === code)
            return current && { values: current.values, recordVersion: current.recordVersion }
          }}
        />
        {PROFILES.map((key) => {
          const profile = plan.trialProfiles.find((p) => p.key === key)
          if (!profile) return null
          return (
            <EditorCard
              key={key}
              cardKey={key}
              planCode={code}
              title={codeLabel(t, 'plans.profile', key)}
              fields={TRIAL_PROFILE_FIELDS}
              live={{ values: profile.values, recordVersion: profile.recordVersion }}
              inherited={plan.values}
              action="update_trial_profile"
              plan={(base, draft) => planTrialProfilePatch({ key, values: base.values, recordVersion: base.recordVersion }, draft)}
              save={async (patch, version) => {
                const updated = await catalog.updateTrialProfile(code, key, patch, version)
                cache.applyProfile(code, updated)
                return { values: updated.values, recordVersion: updated.recordVersion }
              }}
              reread={async () => {
                const current = (await cache.reread()).find((p) => p.code === code)?.trialProfiles.find((p) => p.key === key)
                return current && { values: current.values, recordVersion: current.recordVersion }
              }}
            />
          )
        })}
      </div>
      <p className="mt-4 text-sm">{t('plans.otherProfiles')}</p>
      <section className="mt-6">
        <h2 className={sectionTitle}>{t('plans.featureSet')}</h2>
        <p className="text-sm">{t('plans.featureSetNote')}</p>
        {featureSet.length === 0 ? (
          <p>{t('plans.featureSetEmpty')}</p>
        ) : (
          <dl>
            {featureSet.map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt>
                  <code>{k}</code>
                </dt>
                <dd>{typeof v === 'string' ? v : JSON.stringify(v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </section>
  )
}
