import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import type { ReactNode } from 'react'
import { APP_ID } from '../../shared/constants/app'
import Modal from './Modal'
import { btnOutline, btnPrimary } from '../theme/styles'

interface Props {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel?: string
  confirmDisabled?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** A confirmation that names what it changes (the caller puts the tenant's name and slug in `children`). */
export default function ConfirmDialog({ open, title, children, confirmLabel, confirmDisabled, busy, onConfirm, onCancel }: Props) {
  const t = useT(APP_ID)
  return (
    <Modal
      open={open}
      title={title}
      onCancel={onCancel}
      actions={
        <>
          <button type="button" className={btnOutline} onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="button" className={btnPrimary} disabled={confirmDisabled || busy} onClick={onConfirm}>
            {confirmLabel ?? t('common.confirm')}
          </button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
