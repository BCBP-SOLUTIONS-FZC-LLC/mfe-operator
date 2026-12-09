import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { APP_ID } from '../../shared/constants/app'
import { useServices } from '../features/services'
import { btnOutline } from '../theme/styles'

interface Props {
  error: unknown
  onRetry?: () => void
}

/** A failed load or write: a message chosen by error code (never the server's `detail`), Retry, and Copy details. */
export default function ProblemPanel({ error, onRetry }: Props) {
  const t = useT(APP_ID)
  const { problems } = useServices()
  const key = problems.messageKey(error)
  const trace = problems.traceId(error)
  const wait = problems.retryAfterSeconds(error)
  return (
    <div role="alert" className="alert alert-error flex-col items-start gap-2">
      <p className="font-semibold">{t('problem.title')}</p>
      <p>{t(key ?? 'errors.generic')}</p>
      {wait !== undefined && <p className="text-sm">{t('errors.retryAfter', { seconds: wait })}</p>}
      {trace && <p className="text-sm">{t('problem.trace', { trace })}</p>}
      <div className="flex gap-2">
        {onRetry && (
          <button type="button" className={btnOutline} onClick={onRetry}>
            {t('common.retry')}
          </button>
        )}
        {trace && (
          <button type="button" className={btnOutline} onClick={() => void navigator.clipboard?.writeText(trace)}>
            {t('problem.copyDetails')}
          </button>
        )}
      </div>
    </div>
  )
}
