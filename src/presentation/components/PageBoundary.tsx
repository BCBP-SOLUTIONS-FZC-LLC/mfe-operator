// One error boundary per page, reset on navigation, so the frame keeps working when a page throws.
import { MFEErrorBoundary } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { APP_ID } from '../../shared/constants/app'

export default function PageBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <MFEErrorBoundary mfe={APP_ID} resetKeys={[pathname]}>
      {children}
    </MFEErrorBoundary>
  )
}
