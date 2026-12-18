// The console's routes (LLD §4.3), under the shell's `/operator/*`. The remote runs its own router: the
// shell's does not see moves inside it.
import { Navigate, Route, Routes } from 'react-router-dom'
import NotFoundPage from '../../presentation/pages/NotFoundPage'
import DepartmentsPage from '../../presentation/pages/DepartmentsPage'
import FlagsTab from '../../presentation/pages/FlagsTab'
import GenerationTab from '../../presentation/pages/GenerationTab'
import OwnerTab from '../../presentation/pages/OwnerTab'
import PlanPage from '../../presentation/pages/PlanPage'
import PlansPage from '../../presentation/pages/PlansPage'
import TenantPage from '../../presentation/pages/TenantPage'
import TenantsPage from '../../presentation/pages/TenantsPage'
import PageBoundary from '../../presentation/components/PageBoundary'
import OperatorLayout from '../layouts/OperatorLayout'
import type { ReactNode } from 'react'

const page = (node: ReactNode) => <PageBoundary>{node}</PageBoundary>

export function OperatorRoutes() {
  return (
    <Routes>
      <Route element={<OperatorLayout />}>
        <Route index element={<Navigate to="tenants" replace />} />
        <Route path="tenants" element={page(<TenantsPage />)} />
        <Route path="tenants/:tenantId" element={<Navigate to="flags" replace />} />
        <Route path="tenants/:tenantId/flags" element={page(<TenantPage>{(c) => <FlagsTab {...c} />}</TenantPage>)} />
        <Route path="tenants/:tenantId/owner" element={page(<TenantPage>{(c) => <OwnerTab {...c} />}</TenantPage>)} />
        <Route path="tenants/:tenantId/generation" element={page(<TenantPage>{(c) => <GenerationTab {...c} />}</TenantPage>)} />
        <Route path="ownerless" element={page(<TenantsPage ownerlessOnly />)} />
        <Route path="departments" element={page(<DepartmentsPage />)} />
        <Route path="plans" element={page(<PlansPage />)} />
        <Route path="plans/:code" element={page(<PlanPage />)} />
        <Route path="*" element={page(<NotFoundPage />)} />
      </Route>
    </Routes>
  )
}
