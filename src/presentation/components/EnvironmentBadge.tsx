import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { APP_ID } from '../../shared/constants/app'

/** The environment name (from runtime config, read by the layout). Production looks different, and says so in words. */
export default function EnvironmentBadge({ name }: { name: string | undefined }) {
  const t = useT(APP_ID)
  if (!name) return null
  const production = name === 'prod'
  return <span className={`badge ${production ? 'badge-error' : 'badge-outline'}`}>{production ? t('frame.environment.production') : t('frame.environment.other', { name })}</span>
}
