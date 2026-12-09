import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp }))

import type { Member, Tenant } from '../../src/domain/entities/tenant'
import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const ID1 = '0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b'
const ID2 = '7777aaaa-5a3f-4d2c-9e8b-7a6f5e4d3c2b'
const ORPHAN: Tenant = { id: 't1', slug: 'initech', name: 'Initech', plan: 'pro', status: 'active', ownerlessSince: '2026-12-01T08:00:00Z', createdAt: '2026-01-01T00:00:00Z' }
const PATH = '/tenants/t1/owner?slug=initech'
const members: Member[] = [{ userId: ID1, roles: ['tenant_admin'] }, { userId: ID2, roles: ['tender_admin', 'custom_role'] }]

afterEach(() => {
  sdk.stepUp.needed = false
  rs.unstubAllGlobals()
})

const open = (services: ReturnType<typeof stubServices>, o: Parameters<typeof renderConsole>[1] = {}) => renderConsole(PATH, { state: { tenant: ORPHAN }, services, ...o })
const withMembers = (list: Member[] = members, extra: Record<string, unknown> = {}) => stubServices({ admin: { listMembers: rs.fn(async () => ({ items: list })), ...extra } })
const chooseButton = (id: string) => screen.findByRole('button', { name: `Make ${id.slice(0, 8)} the owner` })
const confirmDialog = () => screen.findByRole('dialog', { name: 'Make this member the owner' })

describe('O4 reassign owner', () => {
  it('lists active members by user ID with translated roles, and unknown roles as sent', async () => {
    await open(withMembers())
    await chooseButton(ID1)
    expect(screen.getByRole('table', { name: 'Active members' })).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.getByText('Tender admin, custom_role')).toBeInTheDocument()
    expect(screen.getByText('Searches the members loaded so far only.')).toBeInTheDocument()
  })

  it('finds a pasted user ID among the loaded members', async () => {
    await open(withMembers())
    await chooseButton(ID1)
    fireEvent.change(screen.getByLabelText('Find a member by user ID'), { target: { value: ID2.toUpperCase() } })
    expect(screen.queryByRole('button', { name: `Make ${ID1.slice(0, 8)} the owner` })).toBeNull()
    expect(screen.getByRole('button', { name: `Make ${ID2.slice(0, 8)} the owner` })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Find a member by user ID'), { target: { value: 'zzz' } })
    expect(screen.getByText('No loaded member matches.')).toBeInTheDocument()
  })

  it('says "No active members" only when there is no cursor left', async () => {
    await open(withMembers([]))
    expect(await screen.findByText('No active members.')).toBeInTheDocument()
  })

  it('follows empty pages that still carry a cursor before showing members', async () => {
    const listMembers = rs.fn().mockResolvedValueOnce({ items: [], nextCursor: 'a' }).mockResolvedValueOnce({ items: [], nextCursor: 'b' }).mockResolvedValue({ items: members })
    await open(stubServices({ admin: { listMembers } }))
    await chooseButton(ID1)
    expect(listMembers).toHaveBeenCalledTimes(3)
  })

  it('after 20 empty pages offers Load more and does not claim there are no members', async () => {
    const listMembers = rs.fn(async (_t: string, cursor?: string) => (cursor === 'last' ? { items: members } : { items: [], nextCursor: cursor === undefined ? 'n1' : 'n2' }))
    const services = stubServices({ admin: { listMembers: rs.fn(async (t: string, cursor?: string) => ((await listMembers(t, cursor)) as never)) } })
    // every call answers an empty page with a cursor until the cursor is 'last'
    ;(services.admin.listMembers as ReturnType<typeof rs.fn>).mockImplementation(async (_t: string, cursor?: string) => (cursor === 'last' ? { items: members } : { items: [], nextCursor: cursor === 'x19' ? 'last' : `x${Number(cursor?.slice(1) ?? -1) + 1}` }))
    await open(services)
    const more = await screen.findByRole('button', { name: 'Load more' })
    expect(screen.queryByText('No active members.')).toBeNull()
    expect(screen.getByText(/No active members in the pages loaded so far/)).toBeInTheDocument()
    expect(services.admin.listMembers).toHaveBeenCalledTimes(20)
    fireEvent.click(more)
    await chooseButton(ID1)
  })

  it('does not offer the action for a workspace that already has an owner', async () => {
    await open(withMembers(), { state: { tenant: { ...ORPHAN, ownerlessSince: undefined } } })
    expect(await screen.findByText(/already has an owner/)).toBeInTheDocument()
    expect(await chooseButton(ID1)).toBeDisabled()
  })

  it('is read-only without manage:platform', async () => {
    await open(withMembers(), { platform: { permissions: ['read:platform'] } })
    expect(await screen.findByText(/view this workspace's members but not change them/)).toBeInTheDocument()
    expect(await chooseButton(ID1)).toBeDisabled()
  })

  it('disables the action when the tenant cannot be identified', async () => {
    await renderConsole('/tenants/t1/owner', { services: withMembers() })
    expect(await chooseButton(ID1)).toBeDisabled()
  })

  it('needs the slug typed, shows the full user ID, then sends O-7 and refreshes the lists', async () => {
    const reassignOwner = rs.fn(async () => undefined)
    const services = withMembers(members, { reassignOwner })
    await open(services)
    fireEvent.click(await chooseButton(ID1))
    const d = await confirmDialog()
    expect(within(d).getByText(ID1)).toBeInTheDocument() // the full ID
    expect(within(d).getByText('This gives ownership of Initech (initech) to the member below.')).toBeInTheDocument()
    expect(within(d).getByText(/tenant Owner can see it in their audit log/)).toBeInTheDocument()
    const confirm = within(d).getByRole('button', { name: 'Make owner' })
    expect(confirm).toBeDisabled()
    fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'INITECH' } })
    expect(confirm).toBeDisabled() // exact match
    fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)
    expect(await screen.findByText(/The owner change was sent/)).toBeInTheDocument()
    expect(reassignOwner).toHaveBeenCalledWith('t1', ID1)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'reassign_owner', outcome: 'success' })
    await waitFor(() => expect(services.admin.listMembers).toHaveBeenCalledTimes(2)) // members re-read
  })

  it('cancelling sends nothing and clears what was typed', async () => {
    const reassignOwner = rs.fn()
    await open(withMembers(members, { reassignOwner }))
    fireEvent.click(await chooseButton(ID1))
    fireEvent.change(within(await confirmDialog()).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    fireEvent.click(within(await confirmDialog()).getByRole('button', { name: 'Cancel' }))
    expect(reassignOwner).not.toHaveBeenCalled()
    fireEvent.click(await chooseButton(ID1))
    expect(within(await confirmDialog()).getByLabelText('Type initech to confirm')).toHaveValue('')
  })

  it('explains a user who is not an active member, and an offboarded workspace', async () => {
    const notMember = await problemError('BusinessRuleViolation', { errorCode: 'invalid_owner_candidate', detail: 'SECRET' })
    const offboarded = await problemError('Conflict', { errorCode: 'tenant_offboarded' })
    rs.unstubAllGlobals()
    const reassignOwner = rs.fn().mockRejectedValueOnce(notMember).mockRejectedValueOnce(offboarded)
    await open(withMembers(members, { reassignOwner }))
    for (const text of ["That user isn't an active member of this workspace.", 'This workspace has been offboarded.']) {
      fireEvent.click(await chooseButton(ID1))
      const d = await confirmDialog()
      fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
      fireEvent.click(within(d).getByRole('button', { name: 'Make owner' }))
      expect(await within(d).findByText(text)).toBeInTheDocument()
      expect(screen.queryByText(/SECRET/)).toBeNull()
      fireEvent.click(within(d).getByRole('button', { name: 'Cancel' }))
    }
  })

  it('after a timeout says it could not confirm and lets the operator safely try again', async () => {
    const reassignOwner = rs.fn().mockRejectedValueOnce(new TimeoutError('t' as never)).mockResolvedValue(undefined)
    const services = withMembers(members, { reassignOwner })
    await open(services)
    fireEvent.click(await chooseButton(ID1))
    const d = await confirmDialog()
    fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Make owner' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("We couldn't confirm the change.")
    expect(alert).toHaveTextContent('can safely be repeated')
    expect(services.finished).toContainEqual({ kind: 'action', name: 'reassign_owner', outcome: 'error' })
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    const again = await confirmDialog()
    fireEvent.change(within(again).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    fireEvent.click(within(again).getByRole('button', { name: 'Make owner' }))
    expect(await screen.findByText(/The owner change was sent/)).toBeInTheDocument()
    expect(reassignOwner).toHaveBeenCalledTimes(2)
  })

  it('refuses a member who is already an owner', async () => {
    await open(withMembers([{ userId: ID1, roles: ['tenant_owner'] }]))
    fireEvent.click(await chooseButton(ID1))
    const d = await confirmDialog()
    fireEvent.change(within(d).getByLabelText('Type initech to confirm'), { target: { value: 'initech' } })
    expect(within(d).getByRole('alert')).toHaveTextContent('already an owner')
    expect(within(d).getByRole('button', { name: 'Make owner' })).toBeDisabled()
  })

  it('goes to step-up before the confirmation, keeps the choice, and brings the dialog back', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    const reassignOwner = rs.fn()
    const view = await open(withMembers(members, { reassignOwner }))
    fireEvent.click(await chooseButton(ID1))
    expect(await screen.findByText(/press Save again when you return/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Make this member the owner' })).toBeNull()
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(readDraft(draftKey('owner', 't1'))).toEqual({ values: { userId: ID1 } })
    view.unmount()

    sdk.stepUp.needed = false
    await open(withMembers(members, { reassignOwner }), { before: () => saveDraft(draftKey('owner', 't1'), { values: { userId: ID1 } }) })
    const d = await confirmDialog()
    expect(within(d).getByText(ID1)).toBeInTheDocument()
    expect(within(d).getByLabelText('Type initech to confirm')).toHaveValue('') // the slug is typed again
    expect(reassignOwner).not.toHaveBeenCalled()
    await waitFor(() => expect(readDraft(draftKey('owner', 't1'))).toBeUndefined())
  })

  it('says so, with a way back, when the workspace does not exist, and retries other failures', async () => {
    const gone = await problemError('NotFound', { errorCode: 'tenant_not_found' })
    const down = await problemError('InternalError')
    rs.unstubAllGlobals()
    const view = await open(stubServices({ admin: { listMembers: rs.fn(async () => Promise.reject(gone)) } }))
    expect(await screen.findByText("This workspace doesn't exist or has been offboarded.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the tenant directory' })).toBeInTheDocument()
    view.unmount()
    const listMembers = rs.fn().mockRejectedValueOnce(down).mockResolvedValue({ items: members })
    await open(stubServices({ admin: { listMembers } }))
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }))
    await chooseButton(ID1)
    expect(screen.queryByRole('link', { name: 'Back to the tenant directory' })).toBeNull()
  })
})
