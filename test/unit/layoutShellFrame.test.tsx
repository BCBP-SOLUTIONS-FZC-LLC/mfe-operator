import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from '@rstest/core'
import OperatorLayout from '../../src/app/layouts/OperatorLayout'
import { startOperatorPlatform } from '../fixtures/platform'

afterEach(() => {
  delete document.documentElement.dataset['shellFrame']
})

const show = async () => {
  const { Wrapper } = startOperatorPlatform()
  await new Promise((r) => setTimeout(r, 0)) // the message catalogue loads asynchronously
  return render(
    <Wrapper>
      <MemoryRouter>
        <OperatorLayout />
      </MemoryRouter>
    </Wrapper>,
  )
}

describe('OperatorLayout and the shell frame', () => {
  it('draws its own header and navigation when the shell draws none', async () => {
    await show()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Console sections' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('draws only the page when the shell announces its frame (no second header, menu or Sign out)', async () => {
    document.documentElement.dataset['shellFrame'] = 'operator'
    await show()
    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument()
  })

  it('ignores a frame value it does not know', async () => {
    document.documentElement.dataset['shellFrame'] = 'tenant'
    await show()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })
})
