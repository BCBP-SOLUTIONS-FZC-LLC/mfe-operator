import type { ReactNode } from 'react'
import { rs } from '@rstest/core'
import { OperatorServicesProvider, type OperatorServices } from '../../src/presentation/features/services'
import { problemReader } from '../../src/infrastructure/api/problem'

/** Services whose ports are spies that answer nothing; override the ones a test uses. */
export function stubServices(o: Partial<{ [K in keyof OperatorServices]: Partial<OperatorServices[K]> }> = {}): OperatorServices & { finished: { kind: string; name: string; outcome: string }[] } {
  const finished: { kind: string; name: string; outcome: string }[] = []
  return {
    directory: { list: rs.fn(async () => ({ items: [] })), ...o.directory },
    admin: {
      getFlags: rs.fn(), saveFlags: rs.fn(), listMembers: rs.fn(async () => ({ items: [] })), reassignOwner: rs.fn(), ...o.admin,
    },
    catalog: {
      listDepartments: rs.fn(async () => []), createDepartment: rs.fn(), updateDepartment: rs.fn(), listPlans: rs.fn(async () => []), updatePlan: rs.fn(), updateTrialProfile: rs.fn(), ...o.catalog,
    },
    commercial: { available: rs.fn(() => false), open: rs.fn(), ...o.commercial },
    telemetry: {
      loadStarted: (name) => ({ finish: (outcome) => void finished.push({ kind: 'load', name, outcome }) }),
      actionStarted: (name) => ({ finish: (outcome) => void finished.push({ kind: 'action', name, outcome }) }),
      ...o.telemetry,
    },
    problems: { ...problemReader, ...o.problems },
    finished,
  } as OperatorServices & { finished: { kind: string; name: string; outcome: string }[] }
}

export function withServices(services: OperatorServices, Outer: React.ComponentType<{ children: ReactNode }>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Outer>
        <OperatorServicesProvider value={services}>{children}</OperatorServicesProvider>
      </Outer>
    )
  }
}
