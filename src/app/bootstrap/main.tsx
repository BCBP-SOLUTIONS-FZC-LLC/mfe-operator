// The standalone page (served at /): no shell, no sign-in. Every SDK API answers with its anonymous
// defaults, so OperatorGate shows its notice and the page requests nothing (LLD §15.3).
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/inter'
import { MFEErrorBoundary } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import App from '../App'
import { APP_ID } from '../../shared/constants/app'

const root = document.getElementById('app')
if (!root) throw new Error('Root element #app not found')

createRoot(root).render(
  <StrictMode>
    <MFEErrorBoundary mfe={APP_ID}>
      <App />
    </MFEErrorBoundary>
  </StrictMode>,
)
