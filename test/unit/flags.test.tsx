import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp }))

import type { FlagOverrides, Tenant } from '../../src/domain/entities/tenant'
import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const ACME: Tenant = { id: 't1', slug: 'acme', name: 'Acme Ltd', plan: 'pro', status: 'active', createdAt: '2026-01-01T00:00:00Z' }
const doc = (flags: FlagOverrides['flags'] = { sso_enabled: true }, recordVersion = 7): FlagOverrides => ({ tenantId: 't1', flags, recordVersion, updatedAt: '2026-12-02T00:00:00Z' })
const PATH = '/tenants/t1/flags?slug=acme'

afterEach(() => {
  sdk.stepUp.needed = false
  rs.unstubAllGlobals()
})

const radio = (group: string, name: string) => within(screen.getByRole('group', { name: group })).getByRole('radio', { name })
const open = (o: Parameters<typeof renderConsole>[1] = {}) => renderConsole(PATH, { state: { tenant: ACME }, ...o })

describe('O3 feature flags', () => {
  it('names the tenant, shows each flag from its stored value and when it was updated', async () => {
    const getFlags = rs.fn(async () => doc({ sso_enabled: true, custom_branding: false, beta: 'x' }))
    await open({ services: stubServices({ admin: { getFlags } }) })
    expect(await screen.findByRole('heading', { name: 'Acme Ltd' })).toBeInTheDocument()
    await screen.findByRole('group', { name: 'Single sign-on' })
    expect(radio('Single sign-on', 'On')).toBeChecked()
    expect(radio('Custom branding', 'Off')).toBeChecked()
    expect(radio('Require MFA for all users', 'Plan default')).toBeChecked()
    expect(screen.getByText(/Last updated/)).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument() // not allow-listed: read-only, never sent
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('confirms with before and after, then sends the whole allow-listed set with the version', async () => {
    const saveFlags = rs.fn(async () => doc({ sso_enabled: false, custom_branding: true }, 8))
    const services = stubServices({ admin: { getFlags: rs.fn(async () => doc()), saveFlags } })
    await open({ services })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(radio('Custom branding', 'On'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const dialog = await screen.findByRole('dialog', { name: 'Save feature-flag overrides' })
    expect(within(dialog).getByText('This changes Acme Ltd (acme).')).toBeInTheDocument()
    expect(within(dialog).getByRole('row', { name: 'Single sign-on On Off' })).toBeInTheDocument()
    expect(within(dialog).getByRole('row', { name: 'Custom branding Plan default On' })).toBeInTheDocument()
    expect(within(dialog).getByText(/tenant Owner can see it in their audit log/)).toBeInTheDocument()
    expect(saveFlags).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/Saved\./)).toBeInTheDocument()
    expect(saveFlags).toHaveBeenCalledWith('t1', { sso_enabled: false, custom_branding: true }, 7)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'save_flags', outcome: 'success' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled() // the response is the new baseline
  })

  it('cancelling the confirmation sends nothing', async () => {
    const saveFlags = rs.fn()
    await open({ services: stubServices({ admin: { getFlags: rs.fn(async () => doc()), saveFlags } }) })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(saveFlags).not.toHaveBeenCalled()
  })

  it('is read-only without manage:platform', async () => {
    await open({ platform: { permissions: ['read:platform'] }, services: stubServices({ admin: { getFlags: rs.fn(async () => doc()) } }) })
    expect(await screen.findByText(/view this workspace's flags but not change them/)).toBeInTheDocument()
    expect(radio('Single sign-on', 'Off')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('stays readable but disabled when the tenant cannot be identified', async () => {
    await renderConsole('/tenants/t1/flags', { services: stubServices({ admin: { getFlags: rs.fn(async () => doc()) } }) })
    expect(await screen.findByRole('heading', { name: 'Workspace t1' })).toBeInTheDocument()
    expect(await screen.findByRole('group', { name: 'Single sign-on' })).toBeInTheDocument()
    expect(radio('Single sign-on', 'Off')).toBeDisabled()
  })

  it('identifies the tenant from the directory on a cold deep link, matching on id, not slug', async () => {
    const list = rs.fn(async () => ({ items: [{ ...ACME, id: 'other', name: 'Impostor' }, ACME] }))
    await renderConsole(PATH, { services: stubServices({ directory: { list }, admin: { getFlags: rs.fn(async () => doc()) } }) })
    expect(await screen.findByRole('heading', { name: 'Acme Ltd' })).toBeInTheDocument()
    expect(list).toHaveBeenCalledWith({ q: 'acme', limit: 50 }, expect.anything())
    await screen.findByRole('group', { name: 'Single sign-on' })
    expect(radio('Single sign-on', 'Off')).toBeEnabled()
  })

  it('ignores router state that is for another tenant', async () => {
    const list = rs.fn(async () => ({ items: [ACME] }))
    await renderConsole(PATH, { state: { tenant: { ...ACME, id: 'zzz', name: 'Wrong' } }, services: stubServices({ directory: { list }, admin: { getFlags: rs.fn(async () => doc()) } }) })
    expect(await screen.findByRole('heading', { name: 'Acme Ltd' })).toBeInTheDocument()
    expect(screen.queryByText('Wrong')).toBeNull()
  })

  it('says so, with a way back, when the workspace does not exist', async () => {
    const error = await problemError('NotFound', { errorCode: 'tenant_not_found' })
    rs.unstubAllGlobals()
    await open({ services: stubServices({ admin: { getFlags: rs.fn(async () => Promise.reject(error)) } }) })
    expect(await screen.findByText("This workspace doesn't exist or has been offboarded.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the tenant directory' })).toHaveAttribute('href', '/operator/tenants')
  })

  it('shows another load failure with Retry and no link', async () => {
    const error = await problemError('InternalError')
    rs.unstubAllGlobals()
    const getFlags = rs.fn().mockRejectedValueOnce(error).mockResolvedValue(doc())
    await open({ services: stubServices({ admin: { getFlags } }) })
    const alert = await screen.findByRole('alert')
    expect(screen.queryByRole('link', { name: 'Back to the tenant directory' })).toBeNull()
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('group', { name: 'Single sign-on' })).toBeInTheDocument()
  })

  it('on a lost race re-reads without request sharing, shows both sides and never resends', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    rs.unstubAllGlobals()
    const getFlags = rs.fn().mockResolvedValueOnce(doc()).mockResolvedValue(doc({ sso_enabled: false, require_mfa_all_users: true }, 9))
    const saveFlags = rs.fn(async () => Promise.reject(lost))
    const services = stubServices({ admin: { getFlags, saveFlags } })
    await open({ services })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Plan default'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' })
    expect(getFlags).toHaveBeenLastCalledWith('t1', expect.anything(), true)
    expect(within(conflict).getByRole('row', { name: 'Single sign-on Plan default Off' })).toBeInTheDocument()
    expect(within(conflict).getByRole('row', { name: 'Require MFA for all users Plan default On' })).toBeInTheDocument()
    expect(saveFlags).toHaveBeenCalledTimes(1)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'save_flags', outcome: 'failure' })

    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload and keep my choices' }))
    expect(radio('Single sign-on', 'Plan default')).toBeChecked() // my change kept, on the new version
    expect(radio('Require MFA for all users', 'On')).toBeChecked() // their change not undone
    expect(saveFlags).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveFlags).toHaveBeenLastCalledWith('t1', { require_mfa_all_users: true }, 9))
  })

  it('discarding after a lost race takes the current values', async () => {
    const lost = await problemError('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT' })
    rs.unstubAllGlobals()
    const getFlags = rs.fn().mockResolvedValueOnce(doc()).mockResolvedValue(doc({ custom_branding: true }, 9))
    await open({ services: stubServices({ admin: { getFlags, saveFlags: rs.fn(async () => Promise.reject(lost)) } }) })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Changed since you opened it' })).getByRole('button', { name: 'Discard mine' }))
    expect(radio('Custom branding', 'On')).toBeChecked()
    expect(radio('Single sign-on', 'Plan default')).toBeChecked()
  })

  it('shows a problem when the re-read after a lost race fails, and retries it', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    const down = await problemError('InternalError')
    rs.unstubAllGlobals()
    const getFlags = rs.fn().mockResolvedValueOnce(doc()).mockRejectedValueOnce(down).mockResolvedValue(doc({}, 9))
    await open({ services: stubServices({ admin: { getFlags, saveFlags: rs.fn(async () => Promise.reject(lost)) } }) })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(getFlags).toHaveBeenCalledTimes(3))
  })

  it('after a timeout says it could not confirm, re-reads, and shows the state it found', async () => {
    const getFlags = rs.fn().mockResolvedValueOnce(doc()).mockResolvedValue(doc({ sso_enabled: false }, 8))
    const saveFlags = rs.fn(async () => Promise.reject(new TimeoutError('t' as never)))
    const services = stubServices({ admin: { getFlags, saveFlags } })
    await open({ services })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText("We couldn't confirm the change.")).toBeInTheDocument()
    expect(await screen.findByText(/current values are shown below/)).toBeInTheDocument()
    expect(getFlags).toHaveBeenLastCalledWith('t1', expect.anything(), true)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'save_flags', outcome: 'error' })
    // the change had been applied: the page now agrees, so there is nothing left to save
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(saveFlags).toHaveBeenCalledTimes(1)
  })

  it('shows a rejected save as a problem, never the server text', async () => {
    const error = await problemError('BusinessRuleViolation', { errorCode: 'invalid_feature_value', detail: 'SECRET' })
    rs.unstubAllGlobals()
    await open({ services: stubServices({ admin: { getFlags: rs.fn(async () => doc()), saveFlags: rs.fn(async () => Promise.reject(error)) } }) })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText("That flag value isn't valid.")).toBeInTheDocument()
    expect(screen.queryByText(/SECRET/)).toBeNull()
  })

  it('goes to step-up before the confirmation, keeps the draft, and sends nothing', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    const saveFlags = rs.fn()
    await open({ services: stubServices({ admin: { getFlags: rs.fn(async () => doc()), saveFlags } }) })
    await screen.findByRole('group', { name: 'Single sign-on' })
    fireEvent.click(radio('Single sign-on', 'Off'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/press Save again when you return/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Save feature-flag overrides' })).toBeNull()
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(saveFlags).not.toHaveBeenCalled()
    expect(readDraft(draftKey('flags', 't1'))).toEqual({ values: { sso_enabled: 'off', custom_branding: 'inherit', require_mfa_all_users: 'inherit' }, baseVersion: 7 })
  })

  it('restores a draft after the redirect, warns that the flags changed meanwhile, and does not submit', async () => {
    const saveFlags = rs.fn()
    await open({
      services: stubServices({ admin: { getFlags: rs.fn(async () => doc({ sso_enabled: true }, 9)), saveFlags } }),
      before: () => saveDraft(draftKey('flags', 't1'), { values: { sso_enabled: 'off', custom_branding: 'on', require_mfa_all_users: 'inherit' }, baseVersion: 7 }),
    })
    expect(await screen.findByText('Changed since you opened it.')).toBeInTheDocument()
    expect(radio('Single sign-on', 'Off')).toBeChecked()
    expect(radio('Custom branding', 'On')).toBeChecked()
    expect(saveFlags).not.toHaveBeenCalled()
    await waitFor(() => expect(readDraft(draftKey('flags', 't1'))).toBeUndefined())
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(radio('Single sign-on', 'On')).toBeChecked() // back to what is saved
    expect(screen.queryByText('Changed since you opened it.')).toBeNull()
  })

  it('restores a draft saved without a base version', async () => {
    await open({
      services: stubServices({ admin: { getFlags: rs.fn(async () => doc()) } }),
      before: () => saveDraft(draftKey('flags', 't1'), { values: { sso_enabled: 'off', custom_branding: 'inherit', require_mfa_all_users: 'inherit' } }),
    })
    await screen.findByRole('group', { name: 'Single sign-on' })
    expect(radio('Single sign-on', 'Off')).toBeChecked()
    expect(screen.queryByText('Changed since you opened it.')).toBeNull()
  })
})
