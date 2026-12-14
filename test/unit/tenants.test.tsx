import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, rs } from '@rstest/core'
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

  it('pages with the cursor, 50 at a time, and goes back without asking again', async () => {
    const list = rs.fn(async (q: { cursor?: string }) => (q.cursor ? { items: [tenant(2)] } : { items: [tenant(1)], nextCursor: 'c2' }))
    await renderConsole('/tenants', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    expect(screen.getByText('Showing 1–1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('link', { name: 'Tenant 2' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Tenant 1' })).toBeNull()
    expect(screen.getByText('Showing 51–51')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith({ cursor: 'c2', limit: 50 }, expect.anything())
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled() // no next cursor: the last page
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(await screen.findByRole('link', { name: 'Tenant 1' })).toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(2) // the first page was kept, not fetched again
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('link', { name: 'Tenant 2' })).toBeInTheDocument()
    expect(list).toHaveBeenCalledTimes(2) // nor the second
  })

  it('asks for the chosen page size, keeps it in the URL, and starts again from the first page', async () => {
    const list = rs.fn(async (q: { cursor?: string }) => (q.cursor ? { items: [tenant(2)] } : { items: [tenant(1)], nextCursor: 'c2' }))
    await renderConsole('/tenants', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByRole('link', { name: 'Tenant 2' })
    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '25' } })
    expect(await screen.findByRole('link', { name: 'Tenant 1' })).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith({ limit: 25 }, expect.anything())
    expect(screen.getByText('Showing 1–1')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '50' } })
    await waitFor(() => expect(screen.getByLabelText('Rows per page')).toHaveValue('50'))
    expect(await screen.findByRole('link', { name: 'Tenant 1' })).toBeInTheDocument() // 50 is cached from before
  })

  it('reads the page size from the URL, and ignores one that is not on offer', async () => {
    const list = rs.fn(async () => ({ items: [tenant(1)] }))
    await renderConsole('/tenants?limit=100', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    expect(list).toHaveBeenCalledWith({ limit: 100 }, expect.anything())
    expect(screen.getByLabelText('Rows per page')).toHaveValue('100')
  })

  it('falls back to 50 a page for a page size it does not offer', async () => {
    const list = rs.fn(async () => ({ items: [tenant(1)] }))
    await renderConsole('/tenants?limit=7', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    expect(list).toHaveBeenCalledWith({ limit: 50 }, expect.anything())
  })

  it('stays on the page when the next one cannot be loaded', async () => {
    const list = rs.fn(async (q: { cursor?: string }) => {
      if (q.cursor) throw new Error('down')
      return { items: [tenant(1)], nextCursor: 'c2' }
    })
    await renderConsole('/tenants', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByRole('alert')
    expect(screen.getByRole('link', { name: 'Tenant 1' })).toBeInTheDocument()
    expect(screen.getByText('Showing 1–1')).toBeInTheDocument()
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

describe('sorting the tenants on the page', () => {
  const rows = [
    tenant(10, { name: 'Tenant 10', slug: 'b', plan: 'pro', status: 'trial', createdAt: '2026-03-01T00:00:00Z', ownerlessSince: '2026-12-02T00:00:00Z' }),
    tenant(2, { name: 'tenant 2', slug: 'c', plan: 'starter', status: 'active', createdAt: '2026-01-01T00:00:00Z' }),
    tenant(1, { name: 'Tenant 1', slug: 'a', plan: 'enterprise', status: 'active', createdAt: '2026-02-01T00:00:00Z', ownerlessSince: '2026-12-01T00:00:00Z' }),
  ]
  const render = (url = '/tenants') => renderConsole(url, { services: stubServices({ directory: { list: rs.fn(async () => ({ items: rows })) } }) })
  const names = () => within(screen.getByRole('table')).getAllByRole('link').map((a) => a.textContent)
  const header = (name: string) => screen.getByRole('columnheader', { name: new RegExp(`^${name}`) })

  it('sorts by a header: ascending, then descending, then the order the API gave', async () => {
    await render()
    await screen.findByRole('link', { name: 'Tenant 10' })
    expect(names()).toEqual(['Tenant 10', 'tenant 2', 'Tenant 1'])
    expect(header('Name')).toHaveAttribute('aria-sort', 'none')
    expect(screen.queryByText(/Sorted within this page only/)).toBeNull()

    fireEvent.click(within(header('Name')).getByRole('button'))
    expect(names()).toEqual(['Tenant 1', 'tenant 2', 'Tenant 10']) // digits in order: 1, 2, 10
    expect(header('Name')).toHaveAttribute('aria-sort', 'ascending')
    expect(screen.getByText(/Sorted within this page only/)).toBeInTheDocument()

    fireEvent.click(within(header('Name')).getByRole('button'))
    expect(names()).toEqual(['Tenant 10', 'tenant 2', 'Tenant 1'])
    expect(header('Name')).toHaveAttribute('aria-sort', 'descending')

    fireEvent.click(within(header('Name')).getByRole('button'))
    expect(names()).toEqual(['Tenant 10', 'tenant 2', 'Tenant 1']) // back to the API's order
    expect(header('Name')).toHaveAttribute('aria-sort', 'none')
    expect(screen.queryByText(/Sorted within this page only/)).toBeNull()
  })

  it('sorts dates by time, text by what is shown, and puts a tenant with an owner last', async () => {
    await render()
    await screen.findByRole('link', { name: 'Tenant 10' })
    fireEvent.click(within(header('Created')).getByRole('button'))
    expect(names()).toEqual(['tenant 2', 'Tenant 1', 'Tenant 10'])
    fireEvent.click(within(header('Plan')).getByRole('button'))
    expect(names()).toEqual(['Tenant 1', 'Tenant 10', 'tenant 2']) // Enterprise, Pro, Starter
    expect(header('Created')).toHaveAttribute('aria-sort', 'none') // one sort at a time
    fireEvent.click(within(header('Ownerless since')).getByRole('button'))
    expect(names()).toEqual(['Tenant 1', 'Tenant 10', 'tenant 2'])
    fireEvent.click(within(header('Ownerless since')).getByRole('button'))
    expect(names()).toEqual(['Tenant 10', 'Tenant 1', 'tenant 2']) // descending, the one with an owner still last
    fireEvent.click(within(header('Slug')).getByRole('button'))
    expect(names()).toEqual(['Tenant 1', 'Tenant 10', 'tenant 2'])
    fireEvent.click(within(header('Status')).getByRole('button'))
    expect(within(screen.getByRole('table')).getAllByRole('row')[1]).toHaveTextContent('Active')
  })

  it('reads the sort from the URL, and ignores one it does not offer', async () => {
    await render('/tenants?sort=slug&dir=desc')
    await screen.findByRole('link', { name: 'Tenant 10' })
    expect(names()).toEqual(['tenant 2', 'Tenant 10', 'Tenant 1'])
    expect(header('Slug')).toHaveAttribute('aria-sort', 'descending')
  })

  it('shows the order the API gave when the sort in the URL is not a column', async () => {
    await render('/tenants?sort=bogus')
    await screen.findByRole('link', { name: 'Tenant 10' })
    expect(names()).toEqual(['Tenant 10', 'tenant 2', 'Tenant 1'])
  })

  it('keeps the sort when it moves to another page, and leaves paging alone', async () => {
    const list = rs.fn(async (q: { cursor?: string }) => (q.cursor ? { items: [tenant(8), tenant(7)] } : { items: [tenant(1)], nextCursor: 'c2' }))
    await renderConsole('/tenants?sort=name', { services: stubServices({ directory: { list } }) })
    await screen.findByRole('link', { name: 'Tenant 1' })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByRole('link', { name: 'Tenant 7' })
    expect(names()).toEqual(['Tenant 7', 'Tenant 8'])
    expect(list).toHaveBeenCalledTimes(2) // a sort asks the API for nothing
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
