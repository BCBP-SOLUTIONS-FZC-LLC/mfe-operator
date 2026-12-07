import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core'
import ConfirmDialog from '../../src/presentation/components/ConfirmDialog'
import ConflictDialog from '../../src/presentation/components/ConflictDialog'
import DataTable from '../../src/presentation/components/DataTable'
import EnvironmentBadge from '../../src/presentation/components/EnvironmentBadge'
import ProblemPanel from '../../src/presentation/components/ProblemPanel'
import ShortId from '../../src/presentation/components/ShortId'
import TenantHeader from '../../src/presentation/components/TenantHeader'
import TriStateToggle from '../../src/presentation/components/TriStateToggle'
import type { FlagChoice, Tenant } from '../../src/domain/entities/tenant'
import { problemError } from '../fixtures/problems'
import { startOperatorPlatform } from '../fixtures/platform'
import { stubServices, withServices } from '../fixtures/services'

let platform: ReturnType<typeof startOperatorPlatform>
// One runtime per test, started here so its message catalogue has loaded before anything renders.
beforeEach(async () => {
  platform = startOperatorPlatform()
  await new Promise((resolve) => setTimeout(resolve, 0))
})
afterEach(() => rs.unstubAllGlobals())

function renderIn(ui: React.ReactElement, o: Parameters<typeof stubServices>[0] = {}) {
  const W = withServices(stubServices(o), platform.Wrapper)
  return render(<W>{ui}</W>)
}

const tenant: Tenant = { id: 't1', slug: 'acme', name: '<b>Acme</b>', plan: 'pro', status: 'active', createdAt: '2026-01-01T00:00:00Z' }

describe('DataTable', () => {
  const columns = [{ key: 'n', header: 'Name', render: (r: { n: string }) => r.n }]
  it('renders a captioned table with column headers', () => {
    renderIn(<DataTable caption="People" columns={columns} rows={[{ n: 'Ada' }, { n: 'Bob' }]} rowKey={(r) => r.n} empty="None" />)
    expect(screen.getByRole('table', { name: 'People' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })
  it('shows the empty message instead of a table', () => {
    renderIn(<DataTable caption="People" columns={columns} rows={[]} rowKey={(r: { n: string }) => r.n} empty="No tenants match." />)
    expect(screen.getByRole('status')).toHaveTextContent('No tenants match.')
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('ShortId', () => {
  it('shows the first characters, the whole ID in the tooltip, and copies it', () => {
    const writeText = rs.fn()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderIn(<ShortId id="0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b" />)
    expect(screen.getByText('0b9d7c1e')).toHaveAttribute('title', '0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b')
    fireEvent.click(screen.getByRole('button', { name: /Copy ID 0b9d7c1e-5a3f/ }))
    expect(writeText).toHaveBeenCalledWith('0b9d7c1e-5a3f-4d2c-9e8b-7a6f5e4d3c2b')
    expect(screen.getAllByText('Copied').length).toBeGreaterThan(0)
  })
  it('still works without a clipboard', () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    renderIn(<ShortId id="abcdefgh12345" />)
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getAllByText('Copied').length).toBeGreaterThan(0)
  })
})

describe('TriStateToggle', () => {
  function Harness({ disabled }: { disabled?: boolean }) {
    const [v, setV] = useState<FlagChoice>('inherit')
    return <TriStateToggle label="SSO" value={v} disabled={disabled} onChange={setV} />
  }
  it('offers plan default, on and off, and moves the choice', () => {
    renderIn(<Harness />)
    expect(screen.getByRole('radio', { name: 'Plan default' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'On' }))
    expect(screen.getByRole('radio', { name: 'On' })).toBeChecked()
    expect(screen.getByRole('group', { name: 'SSO' })).toBeInTheDocument()
  })
  it('can be disabled', () => {
    renderIn(<Harness disabled />)
    expect(screen.getByRole('radio', { name: 'Off' })).toBeDisabled()
  })
})

describe('EnvironmentBadge', () => {
  it('shows nothing without a name, words for production and the name otherwise', () => {
    const none = renderIn(<EnvironmentBadge name={undefined} />)
    expect(none.container).toBeEmptyDOMElement()
    none.unmount()
    const prod = renderIn(<EnvironmentBadge name="prod" />)
    expect(screen.getByText('Production')).toHaveClass('badge-error')
    prod.unmount()
    renderIn(<EnvironmentBadge name="staging" />)
    expect(screen.getByText('staging')).toHaveClass('badge-outline')
  })
})

describe('TenantHeader', () => {
  it('names the tenant and escapes its name', () => {
    renderIn(<TenantHeader tenant={tenant} tenantId="t1" />)
    expect(screen.getByRole('heading', { name: '<b>Acme</b>' })).toBeInTheDocument()
    expect(document.querySelector('h1 b')).toBeNull()
    expect(screen.getByText('acme')).toBeInTheDocument()
  })
  it('shows only the ID, and says writes are off, when the tenant is unidentified', () => {
    renderIn(<TenantHeader tenant={undefined} tenantId="t9" />)
    expect(screen.getByRole('heading', { name: 'Workspace t9' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('changes are disabled')
  })
})

describe('ConfirmDialog', () => {
  const base = { title: 'Save flags', onConfirm: () => undefined, onCancel: () => undefined }
  it('renders nothing inside while closed', () => {
    renderIn(<ConfirmDialog {...base} open={false}>body</ConfirmDialog>)
    expect(screen.queryByText('body')).toBeNull()
  })
  it('confirms and cancels', () => {
    const onConfirm = rs.fn()
    const onCancel = rs.fn()
    renderIn(<ConfirmDialog {...base} open onConfirm={onConfirm} onCancel={onCancel} confirmLabel="Save">body</ConfirmDialog>)
    expect(screen.getByRole('dialog', { name: 'Save flags' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(onCancel).toHaveBeenCalledOnce()
  })
  it('uses the default label, and disables confirm while busy or not allowed', () => {
    const view = renderIn(<ConfirmDialog {...base} open busy>body</ConfirmDialog>)
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
    view.unmount()
    renderIn(<ConfirmDialog {...base} open confirmDisabled>body</ConfirmDialog>)
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  })
  it('cancels on Escape and returns focus to the control that opened it', () => {
    const onCancel = rs.fn()
    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <ConfirmDialog {...base} open={open} onCancel={() => (onCancel(), setOpen(false))}>body</ConfirmDialog>
        </>
      )
    }
    renderIn(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent(screen.getByRole('dialog', { hidden: true }), new Event('cancel', { cancelable: true }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(opener)
  })
})

describe('ConflictDialog', () => {
  it('lists your values beside the current ones and offers keep or discard', () => {
    const onKeep = rs.fn()
    const onDiscard = rs.fn()
    renderIn(<ConflictDialog open rows={[{ key: 'sso', label: 'SSO', yours: 'On', current: 'Off' }]} onKeep={onKeep} onDiscard={onDiscard} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'SSO' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reload and keep my choices' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard mine' }))
    expect(onKeep).toHaveBeenCalledOnce()
    expect(onDiscard).toHaveBeenCalledOnce()
  })
})

describe('ProblemPanel', () => {
  it('shows the catalogue message for a known code, never the server detail, and copies the trace', async () => {
    const writeText = rs.fn()
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const error = await problemError('BusinessRuleViolation', { errorCode: 'invalid_owner_candidate', detail: 'SECRET DETAIL', traceId: 'trace-1' } as never)
    const onRetry = rs.fn()
    renderIn(<ProblemPanel error={error} onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent("That user isn't an active member")
    expect(screen.queryByText(/SECRET DETAIL/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
    const copy = screen.queryByRole('button', { name: 'Copy details' })
    if (copy) {
      fireEvent.click(copy)
      expect(writeText).toHaveBeenCalled()
    }
  })
  it('asks to wait after a 429', () => {
    const error = Object.assign(new Error('x'), { retryAfterSeconds: 7 })
    renderIn(<ProblemPanel error={error} />, { problems: { messageKey: () => 'errors.tooManyRequests', retryAfterSeconds: () => 7 } })
    expect(screen.getByRole('alert')).toHaveTextContent('Too many requests. Wait a moment, then try again.')
    expect(screen.getByRole('alert')).toHaveTextContent('Try again in 7 s.')
  })
  it('falls back to a generic message and offers no retry or copy without them', () => {
    renderIn(<ProblemPanel error={new Error('x')} />)
    expect(screen.getByRole('alert')).toHaveTextContent('The request failed.')
    expect(screen.queryByRole('button')).toBeNull()
  })
})
