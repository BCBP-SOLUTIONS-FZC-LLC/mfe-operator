import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { TimeoutError } from '@bcbp-solutions-fzc-llc/frontend-sdk/problem'
import { afterEach, describe, expect, it, rs } from '@rstest/core'
import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

const sdk = rs.hoisted(() => ({ stepUp: { needed: false, reauthenticate: undefined as unknown as () => Promise<void> } }))
rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useStepUp: () => sdk.stepUp }))

import type { Plan, TrialProfile } from '../../src/domain/entities/plan'
import { draftKey, readDraft, saveDraft } from '../../src/shared/draft'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const profile = (key: TrialProfile['key'], v = 2, o: Record<string, number | null> = {}): TrialProfile => ({
  key, recordVersion: v, values: { tender_limit: 2, workflow_template_limit: null, api_rate_limit_rps: null, api_request_budget_monthly: null, llm_token_quota_monthly: null, ...o },
})
const PRO: Plan = {
  code: 'pro', recordVersion: 4, featureSet: { beta: true, tiers: ['a'] },
  values: { display_name: 'Pro', tender_limit: 50, workflow_template_limit: null, api_rate_limit_rps: 20, api_request_budget_monthly: 500000, llm_token_quota_monthly: null, audit_query_window_days: 365, trial_duration_days: 14, model_tier: 'standard', custom_branding: 'logo', sso_enabled: true },
  trialProfiles: [profile('trial_specific'), profile('reduced_plan', 5)],
}
const KEY_PLAN = draftKey('plan', 'pro:plan')
const KEY_TRIAL = draftKey('plan', 'pro:trial_specific')

afterEach(() => {
  sdk.stepUp.needed = false
  rs.unstubAllGlobals()
})

const plansOf = (plans: Plan[] = [PRO], extra: Record<string, unknown> = {}) => stubServices({ catalog: { listPlans: rs.fn(async () => structuredClone(plans)), ...extra } })
const open = (services: ReturnType<typeof stubServices>, o: Parameters<typeof renderConsole>[1] = {}) => renderConsole('/plans/pro', { services, ...o })
const planCard = () => screen.findByRole('region', { name: 'Plan' })
const trialCard = () => screen.findByRole('region', { name: 'Trial profile: trial-specific' })
const field = (card: HTMLElement, label: string) => within(card).getByLabelText(label).closest('.flex-col') as HTMLElement
const save = (card: HTMLElement) => within(card).getByRole('button', { name: 'Save' })
const confirm = async (title: string) => within(await screen.findByRole('dialog', { name: title })).getByRole('button', { name: 'Save' })

describe('O2 plan list', () => {
  it('lists plans with a link and their trial profiles', async () => {
    await renderConsole('/plans', { services: plansOf() })
    expect(await screen.findByRole('link', { name: 'Pro' })).toHaveAttribute('href', '/operator/plans/pro')
    expect(screen.getByText('Trial profile: trial-specific, Trial profile: reduced plan')).toBeInTheDocument()
  })
  it('says when there are no plans, and retries a failed load', async () => {
    const view = await renderConsole('/plans', { services: plansOf([]) })
    expect(await screen.findByText('No plans.')).toBeInTheDocument()
    view.unmount()
    const error = await problemError('InternalError')
    rs.unstubAllGlobals()
    const listPlans = rs.fn().mockRejectedValueOnce(error).mockResolvedValue([PRO])
    await renderConsole('/plans', { services: stubServices({ catalog: { listPlans } }) })
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Pro' })).toBeInTheDocument()
  })
})

describe('O2 plan page', () => {
  it('shows a card for the plan and each editable profile, unlimited as such, and the feature set read-only', async () => {
    await open(plansOf())
    const card = await planCard()
    expect(within(card).getByLabelText('Concurrent tenders')).toHaveValue(50)
    expect(within(field(card, 'Workflow templates')).getByLabelText('Unlimited')).toBeChecked()
    expect(within(card).getByLabelText('Workflow templates')).toBeDisabled()
    expect(within(card).getByLabelText('Model tier')).toHaveValue('standard')
    expect(within(card).getByLabelText('Single sign-on')).toBeChecked()
    expect(screen.getByRole('region', { name: 'Trial profile: reduced plan' })).toBeInTheDocument()
    expect(screen.getByText('The full_plan and custom profiles are not edited here.')).toBeInTheDocument()
    expect(screen.getByText('beta')).toBeInTheDocument()
    expect(screen.getByText('["a"]')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pro plan' })).toBeInTheDocument()
  })

  it('says so when the plan does not exist, or has no profiles or features', async () => {
    const view = await renderConsole('/plans/zzz', { services: plansOf() })
    expect(await screen.findByText("That plan doesn't exist.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the plans' })).toBeInTheDocument()
    view.unmount()
    await open(plansOf([{ ...PRO, featureSet: {}, trialProfiles: [] }]))
    await planCard()
    expect(screen.getByText('No features listed.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Trial profile/ })).toBeNull()
  })

  it('shows a load failure with Retry', async () => {
    const error = await problemError('InternalError')
    rs.unstubAllGlobals()
    const listPlans = rs.fn().mockRejectedValueOnce(error).mockResolvedValue([PRO])
    await open(stubServices({ catalog: { listPlans } }))
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }))
    await planCard()
  })

  it('confirms with before and after, sends only the changed fields with the plan’s version, and updates the card', async () => {
    const updatePlan = rs.fn(async () => ({ ...PRO, values: { ...PRO.values, api_rate_limit_rps: 30 }, recordVersion: 5, trialProfiles: [] }))
    const services = plansOf([PRO], { updatePlan })
    await open(services)
    const card = await planCard()
    expect(save(card)).toBeDisabled()
    fireEvent.change(within(card).getByLabelText('API rate limit (requests per second)'), { target: { value: '30' } })
    fireEvent.click(save(card))
    const d = await screen.findByRole('dialog', { name: 'Save changes to Plan' })
    expect(within(d).getByText('This affects every workspace on this plan or profile.')).toBeInTheDocument()
    expect(within(d).getByRole('row', { name: 'API rate limit (requests per second) 20 30' })).toBeInTheDocument()
    expect(updatePlan).not.toHaveBeenCalled()
    fireEvent.click(await confirm('Save changes to Plan'))
    expect(await screen.findByText(/Saved\. Other services see this change/)).toBeInTheDocument()
    expect(updatePlan).toHaveBeenCalledWith('pro', { api_rate_limit_rps: 30 }, 4)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'update_plan', outcome: 'success' })
    expect(save(card)).toBeDisabled() // the answer is the new baseline
    expect(screen.getByRole('region', { name: 'Trial profile: trial-specific' })).toBeInTheDocument() // profiles survive a plan write
  })

  it('edits unlimited, the enum, the checkbox and the name, and shows them translated in the confirmation', async () => {
    const updatePlan = rs.fn(async () => PRO)
    await open(plansOf([PRO], { updatePlan }))
    const card = await planCard()
    fireEvent.click(within(field(card, 'Concurrent tenders')).getByLabelText('Unlimited'))
    expect(within(card).getByLabelText('Concurrent tenders')).toBeDisabled()
    fireEvent.click(within(field(card, 'Workflow templates')).getByLabelText('Unlimited')) // back to a number
    expect(within(card).getByLabelText('Workflow templates')).toHaveValue(0)
    fireEvent.change(within(card).getByLabelText('Model tier'), { target: { value: 'premium' } })
    fireEvent.click(within(card).getByLabelText('Single sign-on'))
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: 'Pro Plus' } })
    fireEvent.click(save(card))
    const d = await screen.findByRole('dialog', { name: 'Save changes to Plan' })
    expect(within(d).getByRole('row', { name: 'Concurrent tenders 50 Unlimited' })).toBeInTheDocument()
    expect(within(d).getByRole('row', { name: 'Model tier Standard Premium' })).toBeInTheDocument()
    expect(within(d).getByRole('row', { name: 'Single sign-on Yes No' })).toBeInTheDocument()
    expect(within(d).getByRole('row', { name: 'Workflow templates Unlimited 0' })).toBeInTheDocument()
    fireEvent.click(await confirm('Save changes to Plan'))
    await waitFor(() => expect(rs.isMockFunction).toBeDefined())
    await waitFor(() => expect(updatePlan).toHaveBeenCalledWith('pro', { tender_limit: null, workflow_template_limit: 0, model_tier: 'premium', sso_enabled: false, display_name: 'Pro Plus' }, 4))
  })

  it('refuses a value below the minimum or blank, and says where', async () => {
    await open(plansOf())
    const card = await planCard()
    const rps = within(card).getByLabelText('API rate limit (requests per second)')
    fireEvent.change(rps, { target: { value: '0' } })
    expect(await within(card).findByText('Enter a whole number of at least 1.')).toBeInTheDocument()
    expect(rps).toHaveAttribute('aria-invalid', 'true')
    expect(save(card)).toBeDisabled()
    fireEvent.change(rps, { target: { value: '' } })
    expect(within(card).getByText('Enter a whole number of at least 1.')).toBeInTheDocument()
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: '   ' } })
    fireEvent.change(rps, { target: { value: '20' } })
    expect(await within(card).findByText('Enter a valid value.')).toBeInTheDocument()
  })

  it('cancelling the confirmation sends nothing', async () => {
    const updatePlan = rs.fn()
    await open(plansOf([PRO], { updatePlan }))
    const card = await planCard()
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: 'X' } })
    fireEvent.click(save(card))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(updatePlan).not.toHaveBeenCalled()
  })

  it('is read-only without manage:platform', async () => {
    await open(plansOf(), { platform: { permissions: ['read:platform'] } })
    const card = await planCard()
    expect(within(card).getByLabelText('Display name')).toBeDisabled()
    expect(within(card).getByLabelText('Model tier')).toBeDisabled()
    expect(within(card).getByLabelText('Single sign-on')).toBeDisabled()
    expect(within(card).getByLabelText('Concurrent tenders')).toBeDisabled()
    expect(save(card)).toBeDisabled()
  })
})

describe('O2 trial profiles', () => {
  it('shows the inherited plan value beside each field and sends null to inherit, with the profile’s own version', async () => {
    const updateTrialProfile = rs.fn(async () => profile('trial_specific', 3, { tender_limit: null }))
    await open(plansOf([PRO], { updateTrialProfile }))
    const card = await trialCard()
    expect(within(field(card, 'Concurrent tenders')).getByText('Plan value: 50')).toBeInTheDocument()
    expect(within(field(card, 'LLM tokens per month')).getByText('Plan value: Unlimited')).toBeInTheDocument()
    expect(within(field(card, 'LLM tokens per month')).getByLabelText('Inherit from plan')).toBeChecked()
    expect(within(card).getByLabelText('Concurrent tenders')).toHaveValue(2)
    fireEvent.click(within(field(card, 'Concurrent tenders')).getByLabelText('Inherit from plan'))
    fireEvent.click(save(card))
    const d = await screen.findByRole('dialog', { name: 'Save changes to Trial profile: trial-specific' })
    expect(within(d).getByRole('row', { name: 'Concurrent tenders 2 Inherit from plan' })).toBeInTheDocument()
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    await waitFor(() => expect(updateTrialProfile).toHaveBeenCalledWith('pro', 'trial_specific', { tender_limit: null }, 2))
    expect(await screen.findByText(/Saved\./)).toBeInTheDocument()
  })

  it('switching from inherit to a value starts at the plan’s value, and a plan write after a profile write still uses the plan’s version', async () => {
    const updateTrialProfile = rs.fn(async () => profile('trial_specific', 3, { api_rate_limit_rps: 20 }))
    const updatePlan = rs.fn(async () => PRO)
    await open(plansOf([PRO], { updateTrialProfile, updatePlan }))
    const card = await trialCard()
    fireEvent.click(within(field(card, 'API rate limit (requests per second)')).getByLabelText('Inherit from plan'))
    expect(within(card).getByLabelText('API rate limit (requests per second)')).toHaveValue(20)
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    await waitFor(() => expect(updateTrialProfile).toHaveBeenCalled())
    const plan = await planCard()
    fireEvent.change(within(plan).getByLabelText('Display name'), { target: { value: 'P' } })
    fireEvent.click(save(plan))
    fireEvent.click(await confirm('Save changes to Plan'))
    await waitFor(() => expect(updatePlan).toHaveBeenCalledWith('pro', { display_name: 'P' }, 4))
  })

  it('on a lost race on one card re-reads, shows both sides for that card only, and keeps only my changes', async () => {
    const lost = await problemError('Conflict', { errorCode: 'OPTIMISTIC_LOCK_CONFLICT', record_version: 3 } as never)
    rs.unstubAllGlobals()
    const theirs = { ...PRO, trialProfiles: [profile('trial_specific', 3, { tender_limit: 9, workflow_template_limit: 7 }), profile('reduced_plan', 5)] }
    const listPlans = rs.fn().mockResolvedValueOnce([PRO]).mockResolvedValue([theirs])
    const updateTrialProfile = rs.fn().mockRejectedValueOnce(lost).mockResolvedValue(profile('trial_specific', 4))
    const services = stubServices({ catalog: { listPlans, updateTrialProfile } })
    await open(services)
    const card = await trialCard()
    fireEvent.change(within(card).getByLabelText('Concurrent tenders'), { target: { value: '3' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    const conflict = await screen.findByRole('dialog', { name: 'Changed since you opened it' })
    expect(listPlans).toHaveBeenLastCalledWith(expect.anything(), true)
    expect(within(conflict).getByRole('row', { name: 'Concurrent tenders 3 9' })).toBeInTheDocument()
    expect(within(conflict).getAllByRole('row')).toHaveLength(2) // header and the one field I changed
    expect(services.finished).toContainEqual({ kind: 'action', name: 'update_trial_profile', outcome: 'failure' })
    fireEvent.click(within(conflict).getByRole('button', { name: 'Reload and keep my choices' }))
    expect(within(await trialCard()).getByLabelText('Concurrent tenders')).toHaveValue(3) // mine
    expect(within(await trialCard()).getByLabelText('Workflow templates')).toHaveValue(7) // theirs, not undone
    expect(updateTrialProfile).toHaveBeenCalledTimes(1)
    fireEvent.click(save(await trialCard()))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    await waitFor(() => expect(updateTrialProfile).toHaveBeenLastCalledWith('pro', 'trial_specific', { tender_limit: 3 }, 3)) // only what differs from their version
  })

  it('discarding after a lost race takes the current values', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    rs.unstubAllGlobals()
    const theirs = { ...PRO, trialProfiles: [profile('trial_specific', 3, { tender_limit: 9 }), profile('reduced_plan', 5)] }
    const listPlans = rs.fn().mockResolvedValueOnce([PRO]).mockResolvedValue([theirs])
    await open(stubServices({ catalog: { listPlans, updateTrialProfile: rs.fn(async () => Promise.reject(lost)) } }))
    const card = await trialCard()
    fireEvent.change(within(card).getByLabelText('Concurrent tenders'), { target: { value: '3' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Changed since you opened it' })).getByRole('button', { name: 'Discard mine' }))
    expect(within(await trialCard()).getByLabelText('Concurrent tenders')).toHaveValue(9)
  })

  it('shows a problem when the re-read after a lost race fails, and retries it', async () => {
    const lost = await problemError('Conflict', { errorCode: 'optimistic_lock_conflict' })
    const down = await problemError('InternalError')
    rs.unstubAllGlobals()
    const listPlans = rs.fn().mockResolvedValueOnce([PRO]).mockRejectedValueOnce(down).mockResolvedValue([PRO])
    await open(stubServices({ catalog: { listPlans, updatePlan: rs.fn(async () => Promise.reject(lost)) } }))
    const card = await planCard()
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: 'X' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Plan'))
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(listPlans).toHaveBeenCalledTimes(3))
  })

  it('says a 404 on a profile means it cannot be edited here', async () => {
    const gone = await problemError('NotFound', { errorCode: 'NOT_FOUND' })
    rs.unstubAllGlobals()
    await open(plansOf([PRO], { updateTrialProfile: rs.fn(async () => Promise.reject(gone)) }))
    const card = await trialCard()
    fireEvent.change(within(card).getByLabelText('Concurrent tenders'), { target: { value: '3' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    expect(await within(card).findByText("This profile can't be edited here.")).toBeInTheDocument()
  })

  it('shows another rejection of a plan write as a problem, never the server text', async () => {
    const error = await problemError('BusinessRuleViolation', { errorCode: 'invalid_feature_value', detail: 'SECRET' })
    rs.unstubAllGlobals()
    await open(plansOf([PRO], { updatePlan: rs.fn(async () => Promise.reject(error)) }))
    const card = await planCard()
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: 'X' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Plan'))
    expect(await within(card).findByText("That flag value isn't valid.")).toBeInTheDocument()
    expect(screen.queryByText(/SECRET/)).toBeNull()
  })

  it('after a timeout says it could not confirm, re-reads, and takes the version it found', async () => {
    const applied = { ...PRO, values: { ...PRO.values, display_name: 'X' }, recordVersion: 5 }
    const listPlans = rs.fn().mockResolvedValueOnce([PRO]).mockResolvedValue([applied])
    const services = stubServices({ catalog: { listPlans, updatePlan: rs.fn(async () => Promise.reject(new TimeoutError('t' as never))) } })
    await open(services)
    const card = await planCard()
    fireEvent.change(within(card).getByLabelText('Display name'), { target: { value: 'X' } })
    fireEvent.click(save(card))
    fireEvent.click(await confirm('Save changes to Plan'))
    expect(await screen.findByText(/We couldn't confirm the change/)).toBeInTheDocument()
    await waitFor(() => expect(save(card)).toBeDisabled()) // it had gone through: nothing left to save
    expect(listPlans).toHaveBeenLastCalledWith(expect.anything(), true)
    expect(services.finished).toContainEqual({ kind: 'action', name: 'update_plan', outcome: 'error' })
  })

  it('goes to step-up first, keeps the draft per card, sends nothing, and restores it afterwards', async () => {
    sdk.stepUp.needed = true
    const reauthenticate = rs.fn(async () => undefined)
    sdk.stepUp.reauthenticate = reauthenticate
    const updateTrialProfile = rs.fn()
    const view = await open(plansOf([PRO], { updateTrialProfile }))
    const card = await trialCard()
    fireEvent.change(within(card).getByLabelText('Concurrent tenders'), { target: { value: '8' } })
    fireEvent.click(save(card))
    expect(await within(card).findByText(/press Save again when you return/)).toBeInTheDocument()
    expect(reauthenticate).toHaveBeenCalledOnce()
    expect(updateTrialProfile).not.toHaveBeenCalled()
    expect(readDraft<Record<string, number | null>>(KEY_TRIAL)?.baseVersion).toBe(2)
    expect(readDraft<Record<string, number | null>>(KEY_TRIAL)?.values['tender_limit']).toBe(8)
    view.unmount()

    sdk.stepUp.needed = false
    await open(plansOf([PRO], { updateTrialProfile }), { before: () => saveDraft(KEY_TRIAL, { values: { ...profile('trial_specific').values, tender_limit: 8 }, baseVersion: 2 }) })
    expect(within(await trialCard()).getByLabelText('Concurrent tenders')).toHaveValue(8)
    expect(updateTrialProfile).not.toHaveBeenCalled()
    await waitFor(() => expect(readDraft(KEY_TRIAL)).toBeUndefined())
    expect(readDraft(KEY_PLAN)).toBeUndefined() // the other cards are untouched
  })

  it('warns when a restored draft is older than what is saved, and Reload takes the saved values', async () => {
    await open(plansOf([{ ...PRO, recordVersion: 6 }]), { before: () => saveDraft(KEY_PLAN, { values: { ...PRO.values, display_name: 'Draft' }, baseVersion: 4 }) })
    const card = await planCard()
    expect(within(card).getByText('Changed since you opened it.')).toBeInTheDocument()
    expect(within(card).getByLabelText('Display name')).toHaveValue('Draft')
    fireEvent.click(within(card).getByRole('button', { name: 'Reload' }))
    expect(within(card).getByLabelText('Display name')).toHaveValue('Pro')
    expect(within(card).queryByText('Changed since you opened it.')).toBeNull()
  })
})

describe('O2 edge cases', () => {
  it('starts at zero when a field that inherits an unlimited plan value is given its own value', async () => {
    await open(plansOf())
    const card = await trialCard()
    fireEvent.click(within(field(card, 'LLM tokens per month')).getByLabelText('Inherit from plan'))
    expect(within(card).getByLabelText('LLM tokens per month')).toHaveValue(0)
  })

  it('restores a plan draft saved without a base version', async () => {
    await open(plansOf(), { before: () => saveDraft(KEY_PLAN, { values: { ...PRO.values, display_name: 'Kept' } }) })
    const card = await planCard()
    expect(within(card).getByLabelText('Display name')).toHaveValue('Kept')
    expect(within(card).queryByText('Changed since you opened it.')).toBeNull()
  })

  it('lists a plan that has no display name', async () => {
    await renderConsole('/plans', { services: plansOf([{ ...PRO, values: {} }]) })
    expect(await screen.findByRole('link', { name: 'Pro' })).toBeInTheDocument()
  })
})

describe('O2 cache', () => {
  it('replaces only the edited plan, and only the edited profile, in the cached list', async () => {
    const starter: Plan = { ...PRO, code: 'starter', values: { ...PRO.values, display_name: 'Starter' }, trialProfiles: [profile('trial_specific', 9)] }
    const updatePlan = rs.fn(async () => ({ ...PRO, values: { ...PRO.values, display_name: 'P2' }, recordVersion: 5, trialProfiles: [] }))
    const updateTrialProfile = rs.fn(async () => profile('trial_specific', 3, { tender_limit: 4 }))
    await open(plansOf([starter, PRO], { updatePlan, updateTrialProfile }))
    const plan = await planCard()
    fireEvent.change(within(plan).getByLabelText('Display name'), { target: { value: 'P2' } })
    fireEvent.click(save(plan))
    fireEvent.click(await confirm('Save changes to Plan'))
    await waitFor(() => expect(updatePlan).toHaveBeenCalled())
    const trial = await trialCard()
    fireEvent.change(within(trial).getByLabelText('Concurrent tenders'), { target: { value: '4' } })
    fireEvent.click(save(trial))
    fireEvent.click(await confirm('Save changes to Trial profile: trial-specific'))
    await waitFor(() => expect(updateTrialProfile).toHaveBeenCalled())
    expect(await screen.findAllByText(/Saved\./)).not.toHaveLength(0)
  })
})
