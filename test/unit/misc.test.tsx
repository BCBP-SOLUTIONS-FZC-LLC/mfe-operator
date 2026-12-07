import { render, renderHook } from '@testing-library/react'
import { describe, expect, it } from '@rstest/core'
import Modal from '../../src/presentation/components/Modal'
import { useServices } from '../../src/presentation/features/services'
import { toDepartments, toFlags, toMemberPage } from '../../src/infrastructure/api/mappers'

describe('useServices', () => {
  it('fails loudly without a provider', () => {
    expect(() => renderHook(() => useServices())).toThrow('OperatorServicesProvider is missing')
  })
})

describe('Modal without native dialog methods', () => {
  it('opens and closes through the open attribute, and returns focus', () => {
    const proto = HTMLDialogElement.prototype as unknown as { showModal?: unknown; close?: unknown }
    const { showModal, close } = proto
    proto.showModal = undefined
    proto.close = undefined
    try {
      const button = document.createElement('button')
      document.body.append(button)
      button.focus()
      const view = render(<Modal open title="T" actions={null} onCancel={() => undefined}>body</Modal>)
      expect(view.container.querySelector('dialog')).toHaveAttribute('open')
      view.rerender(<Modal open={false} title="T" actions={null} onCancel={() => undefined}>body</Modal>)
      expect(view.container.querySelector('dialog')).not.toHaveAttribute('open')
      expect(document.activeElement).toBe(button)
      button.remove()
    } finally {
      proto.showModal = showModal
      proto.close = close
    }
  })
})

describe('mappers: optional parts', () => {
  it('reads a flag document without an update time', () => {
    expect(toFlags({ tenant_id: 't', feature_flags: {}, record_version: 1 })).toEqual({ tenantId: 't', flags: {}, recordVersion: 1 })
  })
  it('reads a member page with no cursor, and an empty department list', () => {
    expect(toMemberPage({ items: [] })).toEqual({ items: [] })
    expect(toDepartments({ items: [] })).toEqual([])
  })
})
