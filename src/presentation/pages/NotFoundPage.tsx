import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { APP_ID } from '../../shared/constants/app'
import { pageSubtitle, pageTitle } from '../theme/styles'

export default function NotFoundPage() {
  const t = useT(APP_ID)
  useRouteTemplate('/operator/*')
  return (
    <section>
      <h1 className={pageTitle}>{t('notFound.title')}</h1>
      <p className={pageSubtitle}>{t('notFound.body')}</p>
    </section>
  )
}
