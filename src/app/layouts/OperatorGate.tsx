// Renders the routes only for a platform operator. Anyone else (a tenant session, the standalone page)
// gets a notice and no page is mounted, so nothing is requested (LLD §8.1). The check is a hint: the
// gateway authorises every request.
import { useHasPermission, useIsOperator, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { ReactNode } from 'react'
import { APP_ID } from '../../shared/constants/app'

export default function OperatorGate({ children }: { children: ReactNode }) {
  const t = useT(APP_ID)
  const isOperator = useIsOperator()
  const canRead = useHasPermission('read', 'platform')
  if (!isOperator || !canRead) {
    return (
      <main className="mx-auto max-w-xl p-8">
        <div role="alert">
          <h1 className="text-xl font-semibold">{t('gate.notOperator.title')}</h1>
          <p className="mt-2">{t('gate.notOperator.body')}</p>
        </div>
      </main>
    )
  }
  return <>{children}</>
}
