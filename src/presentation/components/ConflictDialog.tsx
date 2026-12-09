import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { APP_ID } from '../../shared/constants/app'
import Modal from './Modal'
import { btnOutline, btnPrimary } from '../theme/styles'

export interface ConflictRow {
  readonly key: string
  readonly label: string
  readonly yours: string
  readonly current: string
}

interface Props {
  open: boolean
  rows: readonly ConflictRow[]
  onKeep: () => void
  onDiscard: () => void
}

/** Shown after a lost race: your values beside the current ones. Nothing is resent by itself (LLD §8.3). */
export default function ConflictDialog({ open, rows, onKeep, onDiscard }: Props) {
  const t = useT(APP_ID)
  return (
    <Modal
      open={open}
      title={t('conflict.title')}
      onCancel={onDiscard}
      actions={
        <>
          <button type="button" className={btnOutline} onClick={onDiscard}>
            {t('conflict.discard')}
          </button>
          <button type="button" className={btnPrimary} onClick={onKeep}>
            {t('conflict.keep')}
          </button>
        </>
      }
    >
      <p>{t('conflict.body')}</p>
      <table className="table table-sm mt-3">
        <caption className="sr-only">{t('conflict.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('conflict.field')}</th>
            <th scope="col">{t('conflict.yours')}</th>
            <th scope="col">{t('conflict.current')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td>{r.yours}</td>
              <td>{r.current}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  )
}
