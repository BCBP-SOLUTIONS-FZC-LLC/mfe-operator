// The console frame: header (name, environment badge, operator, sign out) and section navigation.
// The shell provides no frame in the operator deployment (LLD §4.1).
import { tryGetConfig } from '@bcbp-solutions-fzc-llc/frontend-sdk/config'
import { useCurrentUser, useSignOut, useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import EnvironmentBadge from '../../presentation/components/EnvironmentBadge'
import { APP_ID } from '../../shared/constants/app'

const SECTIONS = [
  { to: 'tenants', key: 'nav.tenants' },
  { to: 'ownerless', key: 'nav.ownerless' },
  { to: 'departments', key: 'nav.departments' },
  { to: 'plans', key: 'nav.plans' },
] as const

export default function OperatorLayout() {
  const t = useT(APP_ID)
  const user = useCurrentUser()
  const signOut = useSignOut()
  const [open, setOpen] = useState(false)
  const name = user?.name ?? user?.email ?? user?.sub.slice(0, 8) ?? ''
  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only">
        {t('frame.skip')}
      </a>
      <header className="flex items-center justify-between gap-4 border-b border-base-300 px-4 py-3">
        <div className="flex items-center gap-3">
          <button type="button" className="btn btn-ghost btn-sm lg:hidden" aria-expanded={open} aria-controls="console-nav" onClick={() => setOpen((v) => !v)}>
            {t('frame.menu')}
          </button>
          <span className="font-semibold">{t('frame.title')}</span>
          <EnvironmentBadge name={tryGetConfig()?.environment} />
        </div>
        <div className="flex items-center gap-3">
          {name && <span className="text-sm">{t('frame.operator', { name })}</span>}
          <button type="button" className="btn btn-sm" onClick={() => void signOut()}>
            {t('frame.signOut')}
          </button>
        </div>
      </header>
      <div className="lg:flex">
        <nav id="console-nav" aria-label={t('nav.label')} className={`${open ? 'block' : 'hidden'} border-b border-base-300 p-4 lg:block lg:w-56 lg:border-b-0 lg:border-e`}>
          <ul className="menu w-full">
            {SECTIONS.map((s) => (
              <li key={s.to}>
                <NavLink to={s.to} onClick={() => setOpen(false)}>
                  {t(s.key)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main id="main" className="flex-1 p-4">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
