import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, rs } from '@rstest/core'
import { registerNavigator } from '@bcbp-solutions-fzc-llc/frontend-sdk/nav'
import type { Tenant } from '../../src/domain/entities/tenant'
import { problemError } from '../fixtures/problems'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

const tenant = (n: number, o: Partial<Tenant> = {}): Tenant => ({ id: `t${n}`, slug: `slug-${n}`, name: `Tenant ${n}`, plan: 'pro', status: 'active', createdAt: '2026-01-02T03:04:05Z', ...o })

describe('tenant directory', () => {
  it('lists tenants with a link that carries the slug and the row', async () => {
    const services = stubServices({ directory: { list: rs.fn(async () => ({ items: [tenant(1, { ownerlessSince: '2026-12-01T08:00:00Z' }), tenant(2, { status: 'frozen' })] })) } })
    await renderConsole('/tenants', { services })
    const link = await screen.findByRole('link', { name: 'Tenant 1' })
    expect(link).toHaveAttribute('href', '/operator/tenants/t1/flags?slug=slug-1')
    expect(screen.getByRole('table', { name: 'Tenants' })).toBeInTheDocument()
    expect(screen.getByText('frozen')).toBeInTheDocument() // an unknown status is shown as sent
    expect(screen.getByText('Has an owner')).toBeInTheDocument()
    expect(screen.getByText('Offboarded tenants are never listed.')).toBeInTheDocument()
    expect(services.directory.list).toHaveBeenCalledWith({ limit: 50 }, expect.anything())
  })

  it('searches on Apply and keeps the filters in the URL', async () => {
    const services = stubServices({ directory: { list: rs.fn(async () => ({ items: [tenant(1)] })) } })
    await renderConsole('/tenants?status=trial', { services })
    await screen.findByRole('link', { name: 'Tenant 1' })
    expect(services.directory.list).toHaveBeenCalledWith({ status: 'trial', limit: 50 }, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByLabelText('Status')).toHaveValue('trial')
    fireEvent.change(screen.getByLabelText('Search by name or slug'), { target: { value: 'acme' } })
    expect(services.directory.list).not.toHaveBeenCalledWith({ q: 'acme', status: 'trial', limit: 50 }, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(services.directory.list).toHaveBeenCalledWith({ q: 'acme', status: 'trial', limit: 50 }, expect.anything()))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent('2')
  })

  it('clears every filter from the drawer', async () => {
    const services = stubServices({ directory: { list: rs.fn(async () => ({ items: [tenant(1)] })) } })
    await renderConsole('/tenants?status=trial&q=acme', { services })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(services.directory.list).toHaveBeenLastCalledWith({ limit: 50 }, expect.anything()))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('filters by status, plan and ownerless', async () => {
    const services = stubServices({
      directory: { list: rs.fn(async () => ({ items: [tenant(1)] })) },
      catalog: { listPlans: rs.fn(async () => [{ code: 'pro', values: {}, featureSet: {}, trialProfiles: [], recordVersion: 1 }]) },
    })
    await renderConsole('/tenants', { services })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'past_due' } })
    fireEvent.change(await screen.findByLabelText('Plan'), { target: { value: 'pro' } })
    fireEvent.click(screen.getByLabelText('Ownerless only'))
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(services.directory.list).toHaveBeenCalledWith({ status: 'past_due', plan: 'pro', ownerless: true, limit: 50 }, expect.anything()))
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(services.directory.list).toHaveBeenCalledWith({ plan: 'pro', ownerless: true, limit: 50 }, expect.anything()))
  })

  it('falls back to a free-text plan filter when the plans cannot be loaded', async () => {
    const services = stubServices({ catalog: { listPlans: rs.fn(async () => Promise.reject(new Error('down'))) } })
    await renderConsole('/tenants', { services })
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    await waitFor(() => expect(screen.getByLabelText('Plan').tagName).toBe('INPUT'))
    fireEvent.change(screen.getByLabelText('Plan'), { target: { value: 'custom' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(services.directory.list).toHaveBeenCalledWith({ plan: 'custom', limit: 50 }, expect.anything()))
  })

  it('loads more with the cursor, 50 at a time', async () => {
    const list = rs.fn(async (q: { cursor?: string }) => (q.cursor ? { items: [tenant(2)] } : { items: [tenant(1)], nextCursor: 'c2' }))
    await renderConsole('/tenants', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(await screen.findByRole('link', { name: 'Tenant 2' })).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith({ cursor: 'c2', limit: 50 }, expect.anything())
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  })

  it('says when nothing matches', async () => {
    await renderConsole('/tenants')
    expect(await screen.findByText('No tenants match.')).toBeInTheDocument()
  })

  it('shows a problem with Retry, and keeps working after it', async () => {
    const error = await problemError('InternalError')
    rs.unstubAllGlobals()
    const list = rs.fn().mockRejectedValueOnce(error).mockResolvedValue({ items: [tenant(1)] })
    await renderConsole('/tenants', { services: stubServices({ directory: { list } }) })
    const alert = await screen.findByRole('alert')
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Tenant 1' })).toBeInTheDocument()
  })
})

describe('a search that is too long', () => {
  it('is a failed load, not a request (the URL can carry more than the input allows)', async () => {
    const services = stubServices()
    await renderConsole(`/tenants?q=${'x'.repeat(101)}`, { services })
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(services.directory.list).not.toHaveBeenCalled()
  })
})

describe('ownerless list', () => {
  it('asks only for ownerless tenants, has no checkbox, and says how it is ordered', async () => {
    const list = rs.fn(async () => ({ items: [tenant(3, { ownerlessSince: '2026-12-01T08:00:00Z' })] }))
    await renderConsole('/ownerless', { services: stubServices({ directory: { list } }) })
    expect(await screen.findByRole('heading', { name: 'Ownerless workspaces' })).toBeInTheDocument()
    await screen.findByRole('link', { name: 'Tenant 3' })
    expect(list).toHaveBeenCalledWith({ ownerless: true, limit: 50 }, expect.anything())
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.queryByLabelText('Ownerless only')).toBeNull()
    expect(screen.getByText(/Oldest first/)).toBeInTheDocument()
  })
})

describe('Commercial link', () => {
  const open = (platform?: Parameters<typeof renderConsole>[1] extends infer O ? (O extends { platform?: infer P } ? P : never) : never, moves: [string, string][] = []) =>
    renderConsole('/tenants/t1/owner?slug=acme', { state: { tenant: tenant(1, { slug: 'acme' }) }, ...(platform ? { platform } : {}), before: () => registerNavigator((appId, path) => void moves.push([appId, path])) })

  it('is hidden until the deployment turns it on (billing-operator may not be in the manifest yet)', async () => {
    await open()
    await screen.findByRole('link', { name: 'AI generation' })
    expect(screen.queryByRole('link', { name: 'Commercial' })).toBeNull()
  })

  it('hands the tenant to the billing-operator remote through the shell, carrying the slug', async () => {
    const moves: [string, string][] = []
    await open({ config: { auth: { operatorRealm: 'bcbp-platform' }, flags: { commercial_link: true } } as never }, moves)
    const link = await screen.findByRole('link', { name: 'Commercial' })
    expect(link).toHaveAttribute('href', '/operator/billing/tenants/t1?slug=acme')
    fireEvent.click(link)
    expect(moves).toEqual([['billing-operator', '/operator/billing/tenants/t1?slug=acme']])
    fireEvent.click(link, { ctrlKey: true }) // a modified click is the browser's: no shell navigation
    expect(moves).toHaveLength(1)
  })

  it('stays hidden when the remote is on the kill switch', async () => {
    await open({ config: { auth: { operatorRealm: 'bcbp-platform' }, flags: { commercial_link: true }, remotes: { killSwitch: ['billing-operator'] } } as never })
    await screen.findByRole('link', { name: 'AI generation' })
    expect(screen.queryByRole('link', { name: 'Commercial' })).toBeNull()
  })
})
