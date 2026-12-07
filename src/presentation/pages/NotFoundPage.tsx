import { useRouteTemplate, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { APP_ID } from '../../shared/constants/app'

export default function NotFoundPage() {
  const t = useT(APP_ID)
  useRouteTemplate('/operator/*')
  return (
    <section>
      <h1 className="text-xl font-semibold">{t('notFound.title')}</h1>
      <p className="mt-2">{t('notFound.body')}</p>
    </section>
  )
}
