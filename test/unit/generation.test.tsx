import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { createApiClient } from '@bcbp-solutions-fzc-llc/frontend-sdk/http'
import { createTestPlatform } from '@bcbp-solutions-fzc-llc/frontend-sdk/testing'
import axe from 'axe-core'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ online: true, beforeRedirect: undefined as (() => void) | undefined, stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp, useOnlineStatus: () => sdk.online, useBeforeAuthRedirect: (cb: () => void) => void (sdk.beforeRedirect = cb) }))

import type { Tenant } from '../../src/domain/entities/tenant'
import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { planRematerialise } from '../../src/domain/rules/operator-rules'
import { createGenerationsAdapter } from '../../src/infrastructure/api/generations.http'
import { rematerialiseFailures } from '../../src/domain/rules/operator-rules'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const GEN = '0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b'
const ACME: Tenant = { id: 't1', slug: 'acme', name: 'Acme Ltd', plan: 'pro', status: 'active', createdAt: '2026-01-01T00:00:00Z' }
const PATH = '/tenants/t1/generation?slug=acme'
const DONE = { generationId: GEN, artefactId: 'a1', workflowId: 'wf-1', rematerialisedAt: '2026-12-18T08:00:00Z' }

afterEach(() => {
  sdk.stepUp.needed = false
  sdk.online = true
  sdk.beforeRedirect = undefined
  rs.unstubAllGlobals()
})

const open = (rematerialise = rs.fn(async () => DONE), o: Parameters<typeof renderConsole>[1] = {}) => {
  const services = stubServices({ generations: { rematerialise } })
  return renderConsole(PATH, { state: { tenant: ACME }, services, ...o }).then((view) => ({ services, rematerialise, view }))
}
const fill = async (id: string, ticket: string, reason = '') => {
  fireEvent.change(await screen.findByLabelText('Generation id'), { target: { value: id } })
  fireEvent.change(screen.getByLabelText('Ticket reference'), { target: { value: ticket } })
  if (reason) fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: reason } })
}
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Restart generation' }))
const dialog = () => screen.findByRole('dialog', { name: 'Restart generation' })

describe('W-8 adapter', () => {
  it('sends tenant_id in the body and no identity header', async () => {
    createTestPlatform()
    const seen: { url: string; body: unknown; headers: Headers }[] = []
    rs.stubGlobal('fetch', async (input: Request | string, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init)
      seen.push({ url: new URL(req.url).pathname, body: JSON.parse(await req.clone().text()), headers: req.headers })
      return new Response(JSON.stringify({ generation_id: GEN, artefact_id: 'a1', workflow_id: 'wf-1', rematerialised_at: 'now' }), { status: 202, headers: { 'content-type': 'application/json' } })
    })
    const result = await createGenerationsAdapter({ client: createApiClient({ mfe: 'operator' }) }).rematerialise('t1', GEN, '  OPS-1 ', 'lost')
    expect(seen[0]!.url).toBe(`/api/v1/operator/generations/${GEN}/rematerialise`)
    expect(seen[0]!.body).toEqual({ tenant_id: 't1', ticket_ref: 'OPS-1', reason: 'lost' })
    for (const h of ['x-tenant-id', 'x-user-id', 'x-tenant-slug']) expect(seen[0]!.headers.has(h)).toBe(false)
    expect(result).toEqual({ generationId: GEN, artefactId: 'a1', workflowId: 'wf-1', rematerialisedAt: 'now' })
  })
})

describe('planRematerialise', () => {
  const ok = { tenantId: 't1', generationId: ` ${GEN} `, ticketRef: ' T-1 ', reason: '' }
  it('trims and omits an empty reason', () => expect(planRematerialise(ok)).toEqual({ ok: true, request: { tenantId: 't1', generationId: GEN, ticketRef: 'T-1' } }))
  it('refuses a bad id, a blank or long ticket, a long reason and no tenant', () => {
    expect(planRematerialise({ ...ok, generationId: 'nope' })).toMatchObject({ failure: 'bad-id' })
    expect(planRematerialise({ ...ok, ticketRef: '   ' })).toMatchObject({ failure: 'bad-ticket' })
    expect(planRematerialise({ ...ok, ticketRef: 'x'.repeat(129) })).toMatchObject({ failure: 'bad-ticket' })
    expect(planRematerialise({ ...ok, ticketRef: 'x'.repeat(128) }).ok).toBe(true)
    expect(planRematerialise({ ...ok, reason: 'x'.repeat(512) }).ok).toBe(true)
    expect(planRematerialise({ ...ok, reason: 'x'.repeat(513) })).toMatchObject({ failure: 'bad-reason' })
    expect(planRematerialise({ ...ok, ticketRef: '' })).toMatchObject({ failure: 'bad-ticket' })
    expect(planRematerialise({ ...ok, tenantId: undefined })).toMatchObject({ failure: 'no-tenant' })
  })
})

describe('W-8 adapter, more', () => {
  const stub = (status: number, body: unknown) => {
    createTestPlatform()
    const bodies: unknown[] = []
    rs.stubGlobal('fetch', async (input: Request | string, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init)
      bodies.push(JSON.parse(await req.clone().text()))
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } })
    })
    return bodies
  }
  const adapter = () => createGenerationsAdapter({ client: createApiClient({ mfe: 'operator' }) })

  it('omits an empty reason', async () => {
    const bodies = stub(202, { generation_id: GEN, artefact_id: 'a', workflow_id: 'w', rematerialised_at: 'now' })
    await adapter().rematerialise('t1', GEN, 'OPS-1')
    await adapter().rematerialise('t1', GEN, 'OPS-1', '')
    expect(bodies).toEqual([{ tenant_id: 't1', ticket_ref: 'OPS-1' }, { tenant_id: 't1', ticket_ref: 'OPS-1' }])
  })

  it('refuses an answer that is not the agreed shape rather than half-reading it', async () => {
    stub(202, { generation_id: GEN })
    await expect(adapter().rematerialise('t1', GEN, 'OPS-1')).rejects.toMatchObject({ name: 'MappingError' })
  })

  it('reports every failing field at once', () => {
    expect(rematerialiseFailures({ tenantId: undefined, generationId: 'x', ticketRef: '', reason: 'r'.repeat(600) })).toEqual(['no-tenant', 'bad-id', 'bad-ticket', 'bad-reason'])
    expect(rematerialiseFailures({ tenantId: 't1', generationId: GEN.toUpperCase(), ticketRef: 'a', reason: '' })).toEqual([])
  })
})

describe('O16 AI generation tab', () => {
  it('is a tab on the tenant page and names the tenant', async () => {
    await open()
    expect(await screen.findByRole('link', { name: 'AI generation' })).toBeInTheDocument()
    expect(await screen.findByText('Acme Ltd', { selector: 'strong' })).toBeInTheDocument()
  })

  it('refuses a blank ticket and a malformed id without opening the dialog', async () => {
    const { rematerialise } = await open()
    await fill('not-a-uuid', '   ')
    press()
    expect(await screen.findByText('Enter the generation id as a UUID.')).toBeInTheDocument()
    expect(screen.getByText('Enter a ticket reference of 1 to 128 characters.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(rematerialise).not.toHaveBeenCalled()
  })

  it('confirms naming the tenant and ticket, then shows the result', async () => {
    const { rematerialise, services } = await open()
    await fill(GEN, ' OPS-7 ', 'run lost')
    press()
    const d = await dialog()
    expect(within(d).getByText(`Restart generation ${GEN} for Acme Ltd? This is recorded as cross-tenant access with ticket OPS-7.`)).toBeInTheDocument()
    fireEvent.click(within(d).getByRole('button', { name: 'Restart' }))
    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent(/Restarted at .* \(workflow wf-1\)/)
    expect(within(status).getByText((_, el) => el?.tagName === 'TIME' && el.getAttribute('datetime') === '2026-12-18T08:00:00Z')).toBeInTheDocument()
    // the form is cleared, so a second press cannot resend the same request
    expect(screen.getByLabelText('Generation id')).toHaveValue('')
    expect(screen.getByLabelText('Ticket reference')).toHaveValue('')
    expect(rematerialise).toHaveBeenCalledWith('t1', GEN, 'OPS-7', 'run lost')
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(services.finished).toContainEqual({ kind: 'action', name: 'rematerialise_generation', outcome: 'success' })
  })

  it.each([
    ['Forbidden', 'OPERATOR_REQUIRED', 'Operator access required'],
    ['NotFound', 'ARTEFACT_NOT_FOUND', 'No generation with that id in this tenant'],
    ['Conflict', 'WORKFLOW_STATE_CONFLICT', "This run can't be restarted: it isn't suspended, awaiting outline approval or generating, or its workflow is still running"],
    ['ServiceUnavailable', 'WORKFLOW_ENGINE_UNAVAILABLE', 'The generation engine is unreachable — try again'],
  ] as const)('maps %s %s to its text', async (type, errorCode, text) => {
    const error = await problemError(type, { errorCode, detail: 'SECRET' })
    rs.unstubAllGlobals()
    const { services } = await open(rs.fn(async () => Promise.reject(error)) as never)
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByText(/SECRET/)).toBeNull()
    await waitFor(() => expect(services.finished.some((f) => f.name === 'rematerialise_generation' && f.outcome !== 'success')).toBe(true))
  })

  it('lists the rejected fields of a 400', async () => {
    const error = await problemError('BadRequest', { errorCode: 'VALIDATION_FAILED', validationErrors: [{ field: 'ticket_ref', message: 'x' }] })
    rs.unstubAllGlobals()
    await open(rs.fn(async () => Promise.reject(error)) as never)
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('Some values aren\'t valid.')).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('listitem')).toHaveTextContent('Ticket reference')
  })

  it('cancelling the dialog sends nothing and keeps the form', async () => {
    const { rematerialise } = await open()
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(rematerialise).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Ticket reference')).toHaveValue('OPS-7')
  })

  it('is read-only without manage:platform', async () => {
    await open(undefined, { platform: { permissions: ['read:platform'] } })
    expect(await screen.findByText("You can view this page but not restart a generation.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart generation' })).toBeDisabled()
  })

  it('cannot be submitted offline', async () => {
    sdk.online = false
    await open()
    expect(await screen.findByText(/offline/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart generation' })).toBeDisabled()
  })

  it('goes to step-up on confirm, keeps the request, and brings the filled form and dialog back without sending', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    const rematerialise = rs.fn(async () => DONE)
    const { view } = await open(rematerialise)
    await fill(GEN, 'OPS-7', 'lost')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    await waitFor(() => expect(reauthenticate).toHaveBeenCalledOnce())
    expect(readDraft(draftKey('generation', 't1'))).toEqual({ values: { tenantId: 't1', generationId: GEN, ticketRef: 'OPS-7', reason: 'lost' } })
    view.unmount()

    sdk.stepUp.needed = false
    await open(rematerialise, { before: () => saveDraft(draftKey('generation', 't1'), { values: { tenantId: 't1', generationId: GEN, ticketRef: 'OPS-7', reason: 'lost' } }) })
    expect(await dialog()).toBeInTheDocument()
    expect(screen.getByLabelText('Generation id')).toHaveValue(GEN)
    expect(screen.getByLabelText('Ticket reference')).toHaveValue('OPS-7')
    expect(screen.getByLabelText('Reason (optional)')).toHaveValue('lost')
    expect(rematerialise).not.toHaveBeenCalled()
    await waitFor(() => expect(readDraft(draftKey('generation', 't1'))).toBeUndefined())
  })

  it('links each field error to its input', async () => {
    await open()
    await fill('bad', '')
    press()
    const msg = await screen.findByText('Enter the generation id as a UUID.')
    expect(screen.getByLabelText('Generation id')).toHaveAttribute('aria-describedby', msg.id)
  })

  it('copies the workflow id', async () => {
    const writeText = rs.fn(async () => undefined)
    rs.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await open()
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('wf-1')
  })

  it('names unknown rejected fields as sent and known ones by label', async () => {
    const error = await problemError('BadRequest', { errorCode: 'VALIDATION_FAILED', validationErrors: [{ field: 'tenant_id', message: 'x' }, { field: 'extra', message: 'y' }] })
    rs.unstubAllGlobals()
    await open(rs.fn(async () => Promise.reject(error)) as never)
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    const items = await within(screen.getByRole('dialog')).findAllByRole('listitem')
    expect(items.map((i) => i.textContent)).toEqual(['Workspace', 'extra'])
  })

  it('keeps a valid request for a session-refresh redirect, and nothing when the form is invalid', async () => {
    await open()
    await fill(GEN, 'OPS-7')
    sdk.beforeRedirect!()
    expect(readDraft(draftKey('generation', 't1'))).toEqual({ values: { tenantId: 't1', generationId: GEN, ticketRef: 'OPS-7' } })
    await fill('bad', 'OPS-7')
    sdk.beforeRedirect!()
    expect(readDraft(draftKey('generation', 't1'))?.values).toMatchObject({ generationId: GEN }) // unchanged: the invalid form saved nothing new
  })

  it('shows the tenant id and cannot be used while the workspace is unknown', async () => {
    await renderConsole('/tenants/t9/generation', { services: stubServices() })
    expect(await screen.findByText('t9', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart generation' })).toBeDisabled()
  })

  it('has no WCAG 2.1 A/AA violations (form, errors and dialog)', async () => {
    await open()
    await fill('bad', '')
    press()
    await screen.findByText('Enter the generation id as a UUID.')
    const run = () => axe.run(document.body, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, rules: { 'color-contrast': { enabled: false } } })
    expect((await run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    await fill(GEN, 'OPS-7')
    press()
    await dialog()
    expect((await run()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  it('after a failure the dialog stays open and the same request can be repeated', async () => {
    const error = await problemError('ServiceUnavailable', { errorCode: 'WORKFLOW_ENGINE_UNAVAILABLE' })
    rs.unstubAllGlobals()
    const rematerialise = rs.fn().mockRejectedValueOnce(error).mockResolvedValue(DONE)
    await open(rematerialise as never)
    await fill(GEN, 'OPS-7')
    press()
    const d = await dialog()
    fireEvent.click(within(d).getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('The generation engine is unreachable — try again')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restart' }))
    expect(await screen.findByRole('status')).toHaveTextContent('(workflow wf-1)')
    expect(rematerialise).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('The generation engine is unreachable — try again')).toBeNull()
  })

  it('a timeout shows a generic message, never a raw error', async () => {
    const rematerialise = rs.fn(async () => Promise.reject(new TimeoutError()))
    await open(rematerialise as never)
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('The request failed.')).toBeInTheDocument()
  })

  it('a double click on Restart sends one request', async () => {
    let release!: (v: typeof DONE) => void
    const rematerialise = rs.fn(() => new Promise<typeof DONE>((r) => (release = r)))
    await open(rematerialise as never)
    await fill(GEN, 'OPS-7')
    press()
    const confirm = within(await dialog()).getByRole('button', { name: 'Restart' })
    fireEvent.click(confirm)
    await waitFor(() => expect(confirm).toBeDisabled())
    fireEvent.click(confirm)
    release(DONE)
    await screen.findByRole('status')
    expect(rematerialise).toHaveBeenCalledTimes(1)
  })

  it('a stale MFA (403 DENY_MFA_STALE) goes to step-up with the request kept', async () => {
    const error = await problemError('Forbidden', { errorCode: 'DENY_MFA_STALE' })
    rs.unstubAllGlobals()
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    await open(rs.fn(async () => Promise.reject(error)) as never)
    await fill(GEN, 'OPS-7')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    await waitFor(() => expect(reauthenticate).toHaveBeenCalledOnce())
    expect(readDraft(draftKey('generation', 't1'))?.values).toMatchObject({ generationId: GEN, ticketRef: 'OPS-7' })
  })

  it('trims the id and ticket before sending', async () => {
    const { rematerialise } = await open()
    await fill(`  ${GEN.toUpperCase()}  `, '  OPS-7  ')
    press()
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restart' }))
    await screen.findByRole('status')
    expect(rematerialise).toHaveBeenCalledWith('t1', GEN.toUpperCase(), 'OPS-7', undefined)
  })
})
