import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from '@rstest/core'
import OperatorLayout from '../../src/app/layouts/OperatorLayout'
import { startOperatorPlatform } from '../fixtures/platform'

function renderLayout(Wrapper: React.ComponentType<{ children: React.ReactNode }>) {
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={['/tenants']}>
        <Routes>
          <Route element={<OperatorLayout />}>
            <Route path="tenants" element={<p>page body</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Wrapper>,
  )
}

describe('OperatorLayout', () => {
  it('shows the section links, the page outlet and the operator name', async () => {
    const { Wrapper } = startOperatorPlatform({ user: { sub: 'abcdef1234567890', name: 'Ada Operator' } as never })
    renderLayout(Wrapper)
    expect(await screen.findByRole('navigation', { name: 'Console sections' })).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(5) // skip link + four sections
    expect(screen.getByText('page body')).toBeInTheDocument()
    expect(screen.getByText('Signed in as Ada Operator')).toBeInTheDocument()
  })

  it('falls back to a short subject when the user has no name or email', async () => {
    const { Wrapper } = startOperatorPlatform({ user: { sub: 'abcdef1234567890' } as never })
    renderLayout(Wrapper)
    expect(await screen.findByText(/abcdef12/)).toBeInTheDocument()
  })

  it('falls back to the email when the user has no name', async () => {
    const { Wrapper } = startOperatorPlatform({ user: { sub: 'abcdef1234567890', email: 'ada@example.com' } as never })
    renderLayout(Wrapper)
    expect(await screen.findByText('Signed in as ada@example.com')).toBeInTheDocument()
  })

  it('toggles the narrow-screen menu and closes it after a link is chosen', async () => {
    const { Wrapper } = startOperatorPlatform()
    renderLayout(Wrapper)
    const button = await screen.findByRole('button', { name: 'Menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('link', { name: 'Tenants' }))
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('signs out from the header button', async () => {
    const { Wrapper } = startOperatorPlatform()
    renderLayout(Wrapper)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  })
})
