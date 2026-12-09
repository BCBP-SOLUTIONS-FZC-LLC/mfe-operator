import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, rs } from '@rstest/core'

import * as actual from '@bcbp-solutions-fzc-llc/frontend-sdk/react' with { rstest: 'importActual' }

rs.mock('@bcbp-solutions-fzc-llc/frontend-sdk/react', () => ({ ...actual, useCurrentUser: () => undefined }))

import OperatorLayout from '../../src/app/layouts/OperatorLayout'
import { startOperatorPlatform } from '../fixtures/platform'

describe('OperatorLayout without a current user', () => {
  it('shows no operator line', async () => {
    const { Wrapper } = startOperatorPlatform()
    render(
      <Wrapper>
        <MemoryRouter>
          <OperatorLayout />
        </MemoryRouter>
      </Wrapper>,
    )
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.queryByText(/Signed in as/)).toBeNull()
  })
})
