// The side drawer behind the Filters button: a labelled modal dialog that Escape and the scrim close, keeps
// Tab inside it, and gives focus back to what opened it. FilterDrawer adds the button and the active count.
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, rs } from '@rstest/core'
import Drawer from '../../src/presentation/components/Drawer'
import FilterDrawer from '../../src/presentation/components/FilterDrawer'

function Host({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button">opener</button>
      {open && (
        <Drawer
          title="Filters"
          onClose={() => {
            onClose?.()
            setOpen(false)
          }}
        >
          <input aria-label="first" />
          <button type="button">last</button>
        </Drawer>
      )}
    </>
  )
}

describe('Drawer', () => {
  it('is a labelled modal dialog with focus on its first control', () => {
    render(<Host />)
    const dialog = screen.getByRole('dialog', { name: 'Filters' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByLabelText('first')).toHaveFocus()
  })

  it('closes on Escape and gives focus back to what opened it', async () => {
    const onClose = rs.fn()
    const user = userEvent.setup()
    render(
      <>
        <Opener onClose={onClose} />
      </>,
    )
    await user.click(screen.getByRole('button', { name: 'open' }))
    expect(screen.getByLabelText('first')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'open' })).toHaveFocus()
  })

  it('closes on a press on the scrim, not on a press inside the panel', () => {
    const onClose = rs.fn()
    render(<Host onClose={onClose} />)
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps Tab and Shift+Tab inside the panel', async () => {
    const user = userEvent.setup()
    render(<Host />)
    expect(screen.getByLabelText('first')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'last' })).toHaveFocus()
    await user.tab()
    expect(screen.getByLabelText('first')).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'last' })).toHaveFocus()
  })

  it('ignores other keys', async () => {
    const onClose = rs.fn()
    const user = userEvent.setup()
    render(<Host onClose={onClose} />)
    await user.keyboard('a')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not trap anything when it holds no control', () => {
    render(
      <Drawer title="Empty" onClose={() => undefined}>
        <p>nothing to focus</p>
      </Drawer>,
    )
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(screen.getByRole('dialog', { name: 'Empty' })).toBeInTheDocument()
  })
})

function Opener({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <Drawer
          title="Filters"
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        >
          <input aria-label="first" />
        </Drawer>
      )}
    </>
  )
}

describe('FilterDrawer', () => {
  it('opens from its button, shows how many filters are on, and closes from the form', async () => {
    const user = userEvent.setup()
    render(
      <FilterDrawer label="Filters" active={2}>
        {(close) => (
          <button type="button" onClick={close}>
            apply
          </button>
        )}
      </FilterDrawer>,
    )
    const button = screen.getByRole('button', { name: /^Filters/ })
    expect(button).toHaveTextContent('2')
    await user.click(button)
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'apply' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows no count when no filter is on', () => {
    render(
      <FilterDrawer label="Filters" active={0}>
        {() => null}
      </FilterDrawer>,
    )
    expect(screen.getByRole('button', { name: 'Filters' })).not.toHaveTextContent(/\d/)
  })
})
