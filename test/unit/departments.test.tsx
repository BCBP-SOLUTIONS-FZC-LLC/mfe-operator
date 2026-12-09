import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp }))

import type { Department } from '../../src/domain/entities/department'
import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const dept = (id: string, o: Partial<Department> = {}): Department => ({ id, code: id.toUpperCase(), name: `Dept ${id}`, isSystem: false, isActive: true, recordVersion: 3, ...o })
const LEGAL = dept('legal', { name: 'Legal' })
const FINANCE = dept('finance', { name: 'Finance', isSystem: true })
const OLD = dept('old', { name: 'Old Ops', isActive: false })
const KEY = draftKey('departments', 'edit')

afterEach(() => {
  sdk.stepUp.needed = false
  rs.unstubAllGlobals()
})

/** A catalogue that remembers: list answers from `rows`, and each write is a spy the test shapes. */
function catalog(rows: Department[], o: Record<string, unknown> = {}) {
  return stubServices({
    catalog: { listDepartments: rs.fn(async (activeOnly: boolean) => (activeOnly ? rows.filter((d) => d.isActive) : [...rows])), ...o },
  })
}
const open = (services: ReturnType<typeof stubServices>, o: Parameters<typeof renderConsole>[1] = {}) => renderConsole('/departments', { services, ...o })
const ready = () => screen.findByRole('table', { name: 'Departments' })
const dialog = () => screen.findByRole('dialog')

describe('O1 departments', () => {
  it('lists the catalogue with retired included, and protects system departments', async () => {
    const services = catalog([LEGAL, FINANCE, OLD])
    await open(services)
    await ready()
    expect(screen.getAllByRole('row')).toHaveLength(4)
    expect(screen.getByRole('row', { name: /Finance .*System/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Finance/ })).toBeNull() // no rename, no retire
    expect(screen.getByRole('button', { name: 'Rename Legal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retire Legal' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore Old Ops' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull() // there is no delete control
    expect(services.catalog.listDepartments).toHaveBeenCalledWith(false, expect.anything())
  })

  it('shows active departments only on request', async () => {
    const services = catalog([LEGAL, OLD])
    await open(services)
    await ready()
    fireEvent.click(screen.getByLabelText('Active only'))
    await waitFor(() => expect(screen.queryByText('Old Ops')).toBeNull())
    expect(services.catalog.listDepartments).toHaveBeenCalledWith(true, expect.anything())
  })

  it('is read-only without manage:platform', async () => {
    await open(catalog([LEGAL, OLD]), { platform: { permissions: ['read:platform'] } })
    await ready()
    expect(screen.getByText(/view the catalogue but not change it/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Rename|Retire|Restore|Add department/ })).toBeNull()
  })

  it('says when the catalogue is empty and shows a load failure with Retry', async () => {
    const view = await open(catalog([]))
    expect(await screen.findByText('No departments.')).toBeInTheDocument()
    view.unmount()
    const error = await problemError('InternalError')
    rs.unstubAllGlobals()
    const listDepartments = rs.fn().mockRejectedValueOnce(error).mockResolvedValue([LEGAL])
    await open(stubServices({ catalog: { listDepartments } }))
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Legal')).toBeInTheDocument()
  })

  it('creates a department with code and name only, adds the row, and says other services lag', async () => {
    const created = dept('hr', { name: 'People', code: 'HR', recordVersion: 1 })
    const createDepartment = rs.fn(async () => created)
    const services = catalog([LEGAL], { createDepartment })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    const d = await dialog()
    expect(within(d).getByRole('button', { name: 'Add department' })).toBeDisabled()
    fireEvent.change(within(d).getByLabelText('Code'), { target: { value: ' HR ' } })
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: ' People ' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Add department' }))
    expect(await screen.findByText('People')).toBeInTheDocument()
    expect(createDepartment).toHaveBeenCalledWith({ code: 'HR', name: 'People' })
    expect(screen.getByText('Saved. Other services see this change within 10 minutes.')).toBeInTheDocument()
    expect(services.finished).toContainEqual({ kind: 'action', name: 'create_department', outcome: 'success' })
  })

  it('shows a duplicate code on the code field', async () => {
    const error = await problemError('Conflict', { errorCode: 'duplicate_code', detail: 'SECRET' })
    rs.unstubAllGlobals()
    await open(catalog([LEGAL], { createDepartment: rs.fn(async () => Promise.reject(error)) }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    const d = await dialog()
    fireEvent.change(within(d).getByLabelText('Code'), { target: { value: 'LEGAL' } })
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'Again' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Add department' }))
    expect(await within(d).findByText('A department with this code already exists.')).toBeInTheDocument()
    expect(within(d).getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText(/SECRET/)).toBeNull()
  })

  it('shows any other creation failure as a problem in the dialog', async () => {
    const error = await problemError('BusinessRuleViolation', { errorCode: 'validation_error' })
    rs.unstubAllGlobals()
    await open(catalog([LEGAL], { createDepartment: rs.fn(async () => Promise.reject(error)) }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    const d = await dialog()
    fireEvent.change(within(d).getByLabelText('Code'), { target: { value: 'X' } })
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'Y' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Add department' }))
    expect(await within(d).findByText("Some values aren't valid.")).toBeInTheDocument()
  })

  it('cancelling a dialog sends nothing', async () => {
    const createDepartment = rs.fn()
    await open(catalog([LEGAL], { createDepartment }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Cancel' }))
    expect(createDepartment).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('renames with the row’s version, only when the name changed', async () => {
    const updateDepartment = rs.fn(async () => ({ ...LEGAL, name: 'Law', recordVersion: 4 }))
    await open(catalog([LEGAL], { updateDepartment }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Rename Legal' }))
    const d = await dialog()
    const confirm = within(d).getByRole('button', { name: 'Rename' })
    expect(within(d).getByLabelText('Name')).toHaveValue('Legal')
    expect(confirm).toBeDisabled() // unchanged
    fireEvent.change(within(d).getByLabelText('Name'), { target: { value: ' Law ' } })
    fireEvent.click(confirm)
    expect(await screen.findByText('Law')).toBeInTheDocument()
    expect(updateDepartment).toHaveBeenCalledWith('legal', { name: 'Law' }, 3)
  })

  it('retires after explaining what it blocks, and restores', async () => {
    const updateDepartment = rs.fn().mockResolvedValueOnce({ ...LEGAL, isActive: false, recordVersion: 4 }).mockResolvedValueOnce({ ...LEGAL, isActive: true, recordVersion: 5 })
    const services = catalog([LEGAL], { updateDepartment })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Retire Legal' }))
    const d = await dialog()
    expect(within(d).getByText(/New activations and mappings will be blocked.*keep it/)).toBeInTheDocument()
    fireEvent.click(within(d).getByRole('button', { name: 'Retire' }))
    expect(await screen.findByRole('button', { name: 'Restore Legal' })).toBeInTheDocument()
    expect(updateDepartment).toHaveBeenLastCalledWith('legal', { isActive: false }, 3)
    fireEvent.click(screen.getByRole('button', { name: 'Restore Legal' }))
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Restore' }))
    expect(await screen.findByRole('button', { name: 'Retire Legal' })).toBeInTheDocument()
    expect(updateDepartment).toHaveBeenLastCalledWith('legal', { isActive: true }, 4)
    expect(services.finished.filter((f) => f.kind === 'action').map((f) => f.name)).toEqual(['retire_department', 'restore_department'])
  })

  it('on a lost race re-reads, shows both sides, and keeps the open dialog on the new version', async () => {
    const lost = await problemError('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT', record_version: 5 } as never)
    rs.unstubAllGlobals()
    const rows = [LEGAL]
    const updateDepartment = rs.fn().mockRejectedValueOnce(lost).mockResolvedValue({ ...LEGAL, name: 'Mine', recordVersion: 6 })
    const services = catalog(rows, { updateDepartment })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Rename Legal' }))
    fireEvent.change(within(await dialog()).getByLabelText('Name'), { target: { value: 'Mine' } })
    rows[0] = { ...LEGAL, name: 'Theirs', recordVersion: 5 } // someone else renamed it
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Rename' }))
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' })
    expect(within(conflict).getByRole('row', { name: 'Name Mine Theirs' })).toBeInTheDocument()
    expect(services.catalog.listDepartments).toHaveBeenLastCalledWith(false, expect.anything(), true)
    expect(updateDepartment).toHaveBeenCalledTimes(1)
    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload and keep my choices' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Rename department' })).getByRole('button', { name: 'Rename' }))
    await waitFor(() => expect(updateDepartment).toHaveBeenLastCalledWith('legal', { name: 'Mine' }, 5))
  })

  it('discarding after a lost race closes everything and shows the current row', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    rs.unstubAllGlobals()
    const rows = [LEGAL]
    await open(catalog(rows, { updateDepartment: rs.fn(async () => Promise.reject(lost)) }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Retire Legal' }))
    rows[0] = { ...LEGAL, isActive: false, recordVersion: 4 }
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Retire' }))
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' })
    expect(within(conflict).getByRole('row', { name: 'State Retired Retired' })).toBeInTheDocument()
    fireEvent.click(within(conflict).getByRole('button', { name: 'Discard mine' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByRole('button', { name: 'Restore Legal' })).toBeInTheDocument()
  })

  it('shows a problem, with Retry, when the re-read after a lost race fails', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    const down = await problemError('InternalError')
    rs.unstubAllGlobals()
    const listDepartments = rs.fn().mockResolvedValueOnce([LEGAL]).mockRejectedValueOnce(down).mockResolvedValue([LEGAL])
    await open(stubServices({ catalog: { listDepartments, updateDepartment: rs.fn(async () => Promise.reject(lost)) } }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Retire Legal' }))
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Retire' }))
    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(listDepartments).toHaveBeenCalledTimes(3))
  })

  it('explains a refused change to a system department and reloads the row', async () => {
    const error = await problemError('BusinessRuleViolation', { errorCode: 'SYSTEM_NAME_IMMUTABLE' })
    rs.unstubAllGlobals()
    const services = catalog([LEGAL], { updateDepartment: rs.fn(async () => Promise.reject(error)) })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Rename Legal' }))
    fireEvent.change(within(await dialog()).getByLabelText('Name'), { target: { value: 'Law' } })
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Rename' }))
    expect(await screen.findByText("A system department can't be renamed.")).toBeInTheDocument()
    await waitFor(() => expect(services.catalog.listDepartments).toHaveBeenLastCalledWith(false, expect.anything(), true))
  })

  it('does not reload for an ordinary rejection', async () => {
    const error = await problemError('BusinessRuleViolation', { errorCode: 'something_else' })
    rs.unstubAllGlobals()
    const services = catalog([LEGAL], { updateDepartment: rs.fn(async () => Promise.reject(error)) })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Retire Legal' }))
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Retire' }))
    expect(await screen.findByText('The request failed.')).toBeInTheDocument()
    expect(services.catalog.listDepartments).toHaveBeenCalledTimes(1)
  })

  it('after a timeout says it could not confirm, closes the dialog and re-reads', async () => {
    const rows = [LEGAL]
    const services = catalog(rows, { updateDepartment: rs.fn(async () => Promise.reject(new TimeoutError('t' as never))) })
    await open(services)
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Retire Legal' }))
    rows[0] = { ...LEGAL, isActive: false, recordVersion: 4 } // it had gone through
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Retire' }))
    expect(await screen.findByText(/We couldn't confirm the change/)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Restore Legal' })).toBeInTheDocument()
    expect(services.catalog.listDepartments).toHaveBeenLastCalledWith(false, expect.anything(), true)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'retire_department', outcome: 'error' })
  })

  it('goes to step-up first, keeps the command, sends nothing, and brings the dialog back afterwards', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    const updateDepartment = rs.fn()
    const view = await open(catalog([LEGAL], { updateDepartment }))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Rename Legal' }))
    fireEvent.change(within(await dialog()).getByLabelText('Name'), { target: { value: 'Law' } })
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Rename' }))
    expect(await screen.findByText(/press Save again when you return/)).toBeInTheDocument()
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(updateDepartment).not.toHaveBeenCalled()
    expect(readDraft(KEY)).toEqual({ values: { kind: 'rename', id: 'legal', name: 'Law' }, baseVersion: 3 })
    view.unmount()

    sdk.stepUp.needed = false
    await open(catalog([LEGAL], { updateDepartment }), { before: () => saveDraft(KEY, { values: { kind: 'rename', id: 'legal', name: 'Law' }, baseVersion: 3 }) })
    const d = await dialog()
    expect(within(d).getByLabelText('Name')).toHaveValue('Law')
    expect(updateDepartment).not.toHaveBeenCalled() // the operator presses the button again
    await waitFor(() => expect(readDraft(KEY)).toBeUndefined())
  })

  it('keeps a typed department code and name across step-up', async () => {
    sdk.stepUp.needed = true
    sdk.stepUp.reauthenticate = rs.fn(async () => undefined)
    await open(catalog([LEGAL]))
    await ready()
    fireEvent.click(screen.getByRole('button', { name: 'Add department' }))
    fireEvent.change(within(await dialog()).getByLabelText('Code'), { target: { value: 'HR' } })
    fireEvent.change(within(await dialog()).getByLabelText('Name'), { target: { value: 'People' } })
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Add department' }))
    await screen.findByText(/press Save again when you return/)
    expect(readDraft(KEY)).toEqual({ values: { kind: 'create', code: 'HR', name: 'People' } })
  })
})
