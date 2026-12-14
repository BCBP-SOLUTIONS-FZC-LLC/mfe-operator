// The way out to a tenant's Commercial pages (spec §4.3, §5.10): shown only when the environment serves that remote.
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, rs } from '@rstest/core'
import { commercialPath } from '../../src/domain/rules/operator-rules'
import { renderConsole } from '../fixtures/render'
import { stubServices } from '../fixtures/services'

describe('commercialPath', () => {
  it('names the tenant, with the slug as a lookup hint', () => {
    expect(commercialPath('t-1', 'acme corp')).toBe('/operator/billing/tenants/t-1?slug=acme%20corp')
    expect(commercialPath('t-1')).toBe('/operator/billing/tenants/t-1')
  })
})

describe('Commercial link on a tenant page', () => {
  it('is absent while the environment does not serve the remote', async () => {
    await renderConsole('/tenants/t-1/flags')
    expect(screen.queryByRole('link', { name: 'Commercial' })).toBeNull()
  })

  it('moves through the shell, not this console’s router, on a plain click', async () => {
    const services = stubServices({ commercial: { available: () => true, open: rs.fn() } })
    await renderConsole('/tenants/t-1/flags?slug=acme', { services })
    const link = await screen.findByRole('link', { name: 'Commercial' })
    expect(link).toHaveAttribute('href', '/operator/billing/tenants/t-1?slug=acme')
    fireEvent.click(link, { ctrlKey: true })
    expect(services.commercial.open).not.toHaveBeenCalled()
    fireEvent.click(link)
    expect(services.commercial.open).toHaveBeenCalledWith('/operator/billing/tenants/t-1?slug=acme')
  })
})
