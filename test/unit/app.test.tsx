import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from '@rstest/core'
import App from '../../src/app/App'
import { startOperatorPlatform, startPlatform } from '../fixtures/platform'

function renderAt(path: string, Wrapper: React.ComponentType<{ children: React.ReactNode }>) {
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </Wrapper>,
  )
}

describe('console gate', () => {
  it('shows a notice and mounts no page for a tenant session', async () => {
    const { Wrapper } = startPlatform()
    renderAt('/tenants', Wrapper)
    expect(await screen.findByText('This console is available only in the operator deployment')).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('mounts the frame and the tenants page for an operator', async () => {
    const { Wrapper } = startOperatorPlatform()
    renderAt('/tenants', Wrapper)
    expect(await screen.findByRole('navigation', { name: 'Console sections' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tenants' })).toBeInTheDocument()
  })

  it('shows the not-found page for an unknown path', async () => {
    const { Wrapper } = startOperatorPlatform()
    renderAt('/nowhere', Wrapper)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('standalone router', () => {
  it('brings its own router outside the shell and redirects unknown paths', async () => {
    const { Wrapper } = startOperatorPlatform()
    window.history.pushState({}, '', '/elsewhere')
    render(
      <Wrapper>
        <App />
      </Wrapper>,
    )
    expect(await screen.findByRole('navigation', { name: 'Console sections' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/operator/tenants')
  })
})
