// The module the shell mounts (./App). No props: the operator, permissions, sign-out and step-up come
// from the platform SDK (LLD §4). The remote runs its own router with basename `/operator`.
import { BrowserRouter, Navigate, Route, Routes, useInRouterContext } from 'react-router-dom'
import OperatorGate from './layouts/OperatorGate'
import OperatorProviders from './providers/OperatorProviders'
import { OperatorRoutes } from './routes'
import '../infrastructure/configuration/messages'
import './styles/index.css'

export default function App() {
  return (
    <OperatorProviders>
      <OperatorGate>
        <AppRoutes />
      </OperatorGate>
    </OperatorProviders>
  )
}

function AppRoutes() {
  // Inside the shell the router already exists (its `/operator/*` route); standalone brings its own.
  if (useInRouterContext()) return <OperatorRoutes />
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/operator/*" element={<OperatorRoutes />} />
        <Route path="*" element={<Navigate to="/operator/tenants" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
