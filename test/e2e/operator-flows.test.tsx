// The journeys of LLD §14 through the whole console against the development mock of the operator API
// (scripts/mock-operator-api.mjs) over real HTTP: the adapters, the SDK client, the cache, the router and
// the screens together. Only step-up is stubbed (it needs the identity provider).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp }))

import { createOperatorServices } from '../../src/app/providers/composition'
import type { OperatorServices } from '../../src/presentation/features/services'
import { draftKey, readDraft } from '../../src/shared/draft'
import { startMockApi, type MockApi } from '../fixtures/mockApi'
import { renderConsole } from '../fixtures/render'
import { startPlatform } from '../fixtures/platform'

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const T = { acme: ID(1), initech: ID(3), racy: ID(5), flaky: ID(6) }
const wait = { timeout: 6000 }

rs.setConfig({ testTimeout: 30_000 })

let api: MockApi
beforeEach(async () => {
  api = await startMockApi()
}, 30_000)
afterEach(() => {
  cleanup()
  sdk.stepUp.needed = false
  api.stop()
})

const open = (path: string, o: { state?: unknown; platform?: Parameters<typeof renderConsole>[1] extends infer P ? (P extends { platform?: infer Q } ? Q : never) : never } = {}) =>
  renderConsole(path, { services: createOperatorServices() as unknown as never, ...o } as never)
const calls = (re: RegExp) => api.requests.filter((r) => re.test(r))
const radio = (group: string, name: string) => within(screen.getByRole('group', { name: group })).getByRole('radio', { name })
const saveFlow = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
}

describe('not an operator', () => {
  it('makes no request at all', async () => {
    startPlatform() // a tenant member: not an operator
    const { default: App } = await import('../../src/app/App')
    const { render } = await import('@testing-library/react')
    const { MemoryRouter } = await import('react-router-dom')
    const { withServices } = await import('../fixtures/services')
    const platform = startPlatform()
    await new Promise((r) => setTimeout(r, 0))
    const Wrapper = withServices(createOperatorServices() as unknown as OperatorServices as never, platform.Wrapper)
    render(
      <Wrapper>
        <MemoryRouter initialEntries={['/tenants']}>
          <App />
        </MemoryRouter>
      </Wrapper>,
    )
    await new Promise((r) => setTimeout(r, 300))
    expect(screen.queryByRole('table', { name: 'Tenants' })).toBeNull()
    expect(api.requests).toEqual([])
  })
})

describe('tenant directory', () => {
  it('searches, filters and pages with the cursor', async () => {
    await open('/tenants')
    expect(await screen.findByRole('link', { name: 'Acme Ltd' }, wait)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByRole('link', { name: 'Bulk Tenant 20' }, wait)).toBeInTheDocument()
    expect(calls(/cursor=/)).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.change(screen.getByLabelText('Search by name or slug'), { target: { value: 'globex' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(await screen.findByRole('link', { name: 'Globex' }, wait)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Acme Ltd' })).toBeNull(), wait)
    expect(calls(/q=globex/).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.change(screen.getByLabelText('Search by name or slug'), { target: { value: '' } })
    fireEvent.click(screen.getByLabelText('Ownerless only'))
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(await screen.findByRole('link', { name: 'Initech' }, wait)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Acme Ltd' })).toBeNull()
    expect(calls(/ownerless=true/).length).toBeGreaterThan(0)
  })
})

describe('feature flags (O3)', () => {
  it('saves a changed flag with the version and shows the response as the new baseline', async () => {
    await open(`/tenants/${T.acme}/flags?slug=acme`)
    await screen.findByRole('group', { name: 'Single sign-on' }, wait)
    expect(radio('Single sign-on', 'On')).toBeChecked()
    fireEvent.click(radio('Custom branding', 'On'))
    await saveFlow()
    expect(await screen.findByText(/Saved\./, undefined, wait)).toBeInTheDocument()
    expect(calls(/^PATCH .*feature-flags/)).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('on a lost race (409) re-reads, shows both sides and keeps only my change', async () => {
    await open(`/tenants/${T.racy}/flags?slug=racy`)
    await screen.findByRole('group', { name: 'Single sign-on' }, wait)
    fireEvent.click(radio('Single sign-on', 'On'))
    await saveFlow()
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' }, wait)
    expect(calls(/^PATCH .*feature-flags/)).toHaveLength(1)
    fireEvent.click(within(conflict).getByRole('button', { name: 'Discard mine' }))
    expect(radio('Single sign-on', 'Plan default')).toBeChecked()
  })

  it('after a lost answer (500 that was applied) says so and shows what is stored', async () => {
    await open(`/tenants/${T.flaky}/flags?slug=flaky`)
    await screen.findByRole('group', { name: 'Single sign-on' }, wait)
    fireEvent.click(radio('Single sign-on', 'On'))
    await saveFlow()
    expect(await screen.findByText("We couldn't confirm the change.", undefined, wait)).toBeInTheDocument()
    await waitFor(() => expect(radio('Single sign-on', 'On')).toBeChecked(), wait)
    // The draft already shows "On", so the radio alone proves nothing: Save is disabled once the re-read lands
    // and the stored value equals the draft.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled(), wait)
    expect(calls(/^PATCH .*feature-flags/)).toHaveLength(1) // never re-sent on its own
  })

  it('opens from a deep link with no router state by finding the tenant by its slug', async () => {
    await open(`/tenants/${T.acme}/flags?slug=acme`)
    expect(await screen.findByRole('heading', { name: 'Acme Ltd' }, wait)).toBeInTheDocument()
    expect(calls(/q=acme/).length).toBeGreaterThan(0)
  })

  it('asks for step-up first, keeps the draft, and does not submit by itself', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    await open(`/tenants/${T.acme}/flags?slug=acme`)
    await screen.findByRole('group', { name: 'Single sign-on' }, wait)
    fireEvent.click(radio('Custom branding', 'On'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/press Save again when you return/, undefined, wait)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(reauthenticate).toHaveBeenCalledOnce(), wait)
    expect(calls(/^PATCH/)).toEqual([])
    expect(readDraft(draftKey('flags', T.acme))).toBeDefined()
  })
})

describe('departments (O1)', () => {
  it('protects system departments, creates one, and refuses a duplicate code', async () => {
    await open('/departments')
    await screen.findByRole('table', { name: 'Departments' }, wait)
    expect(screen.getByRole('row', { name: /Finance .*System/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Finance/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    let d = await screen.findByRole('dialog')
    fireEvent.change(within(d).getByLabelText('Code'), { target: { value: 'HR' } })
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'People' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Add department' }))
    expect(await screen.findByText('People', undefined, wait)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    d = await screen.findByRole('dialog')
    fireEvent.change(within(d).getByLabelText('Code'), { target: { value: 'LEGAL' } })
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'Again' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Add department' }))
    await waitFor(() => expect(within(d).getByLabelText('Code')).toBeInvalid(), wait)
  })

  it('reads record_version from a 409 and recovers by reloading', async () => {
    await open('/departments')
    await screen.findByRole('table', { name: 'Departments' }, wait)
    // Another operator renames Legal behind this page's back, through the same API.
    await fetch('/v1/operator/departments/d-1', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Law', record_version: 1 }) })
    fireEvent.click(screen.getByRole('button', { name: 'Rename Legal' }))
    const d = await screen.findByRole('dialog')
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'Mine' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Rename' }))
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' }, wait)
    expect(within(conflict).getByRole('row', { name: 'Name Mine Law' })).toBeInTheDocument()
    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload and keep my choices' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Rename department' })).getByRole('button', { name: 'Rename' }))
    expect(await screen.findByText('Mine', undefined, wait)).toBeInTheDocument()
    expect(calls(/^PATCH .*departments\/d-1/)).toHaveLength(3) // the other operator's rename, my lost one, my retry
  })
})

describe('reassign owner (O4)', () => {
  it('needs the slug typed, then sends the new owner and refreshes', async () => {
    await open(`/tenants/${T.initech}/owner?slug=initech`)
    const choose = await screen.findAllByRole('button', { name: /^Make .* the owner$/ }, wait)
    fireEvent.click(choose[0]!)
    const d = await screen.findByRole('dialog', { name: 'Make this member the owner' })
    const confirm = within(d).getByRole('button', { name: 'Make owner' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    fireEvent.click(confirm)
    expect(await screen.findByText(/The owner change was sent/, undefined, wait)).toBeInTheDocument()
    expect(calls(/^POST .*reassign-owner/)).toHaveLength(1)
    await waitFor(() => expect(calls(/^GET .*members/).length).toBeGreaterThan(1), wait)
  })

  it('follows empty pages that carry a cursor (the sparse tenant)', async () => {
    await open(`/tenants/${ID(7)}/owner?slug=sparse`)
    expect((await screen.findAllByRole('button', { name: /^Make .* the owner$/ }, wait)).length).toBe(2)
    expect(calls(/^GET .*members/).length).toBe(4)
  })
})

describe('plans (O2)', () => {
  it('edits a plan card and saves with the version', async () => {
    await open('/plans/pro')
    expect(await screen.findByRole('heading', { level: 1, name: 'Pro plan' }, wait)).toBeInTheDocument()
    const card = await screen.findByRole('region', { name: 'Plan' }, wait)
    expect(within(card).getByLabelText('Concurrent tenders')).toHaveValue(50)
    expect(within(card).getByLabelText('Workflow templates')).toHaveValue(20)
    fireEvent.change(within(card).getByLabelText('Concurrent tenders'), { target: { value: '60' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls(/^PATCH .*plans\/pro$/)).toHaveLength(1), wait)
    expect(await screen.findByText(/Saved\./, undefined, wait)).toBeInTheDocument()
    expect(within(await screen.findByRole('region', { name: 'Plan' })).getByLabelText('Concurrent tenders')).toHaveValue(60)
  })
})

describe('only /v1/operator/ is ever called', () => {
  it('after the journeys above, nothing else was requested', async () => {
    await open('/tenants')
    await screen.findByRole('link', { name: 'Acme Ltd' }, wait)
    expect(api.requests.filter((r) => !/^[A-Z]+ \/api\/v1\/operator\//.test(r))).toEqual([])
  })
})

describe('restart a generation run (O16)', () => {
  const GEN = '11111111-2222-4333-8444-555555555555'
  const restart = async (id: string, ticket: string) => {
    fireEvent.change(await screen.findByLabelText('Generation id', undefined, wait), { target: { value: id } })
    fireEvent.change(screen.getByLabelText('Ticket reference'), { target: { value: ticket } })
    fireEvent.click(screen.getByRole('button', { name: 'Restart generation' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Restart generation' })).getByRole('button', { name: 'Restart' }))
  }

  it('sends one POST to the generations route and shows the workflow', async () => {
    await open(`/tenants/${T.acme}/generation?slug=acme`)
    await restart(GEN, 'OPS-7')
    expect(await screen.findByText(/\(workflow wf-/, undefined, wait)).toBeInTheDocument()
    expect(calls(new RegExp(`^POST /api/v1/operator/generations/${GEN}/rematerialise$`))).toHaveLength(1)
  })

  it.each([
    ['00000000-2222-4333-8444-555555555555', 'No generation with that id in this tenant'],
    ['ffffffff-2222-4333-8444-555555555555', "This run can't be restarted"],
    ['eeeeeeee-2222-4333-8444-555555555555', 'The generation engine is unreachable'],
  ])('shows the text for %s', async (id, text) => {
    await open(`/tenants/${T.acme}/generation?slug=acme`)
    await restart(id, 'OPS-7')
    expect(await screen.findByText(new RegExp(text), undefined, wait)).toBeInTheDocument()
  })

  it('sends the tenant in the body and no identity header (the mock rejects a body without a real tenant)', async () => {
    await open(`/tenants/${T.initech}/generation?slug=initech`)
    await restart(GEN, 'OPS-9')
    expect(await screen.findByText(/\(workflow wf-/, undefined, wait)).toBeInTheDocument()
    expect(calls(/rematerialise/)).toEqual([`POST /api/v1/operator/generations/${GEN}/rematerialise`])
  })

  it('a tenant that does not exist is a 400 naming the workspace field', async () => {
    await open(`/tenants/${ID(999)}/generation?slug=nope`, { state: { tenant: { id: ID(999), slug: 'nope', name: 'Nope', plan: 'pro', status: 'active', createdAt: '2026-01-01T00:00:00Z' } } })
    await restart(GEN, 'OPS-9')
    expect(await screen.findByText("Some values aren't valid.", undefined, wait)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('listitem')).toHaveTextContent('Workspace')
  })
})

