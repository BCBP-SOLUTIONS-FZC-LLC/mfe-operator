// The pager under a cursor-paged table: the range on screen, a rows-per-page choice, Previous and Next. The API
// has no total and no page numbers, so Next is on only while a next cursor exists (LLD §6, O-8).
import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useId } from 'react'
import { APP_ID } from '../../shared/constants/app'
import { btnOutline, input } from '../theme/styles'

export const PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 50

interface Props {
  /** 1-based position of the first and last row on screen; 0 and 0 when the page is empty. */
  from: number
  to: number
  pageSize: number
  onPageSize: (size: number) => void
  hasPrevious: boolean
  hasNext: boolean
  /** A page is being fetched: both buttons wait. */
  busy: boolean
  onPrevious: () => void
  onNext: () => void
}

export default function Pagination({ from, to, pageSize, onPageSize, hasPrevious, hasNext, busy, onPrevious, onNext }: Props) {
  const t = useT(APP_ID)
  const id = useId()
  return (
    <nav aria-label={t('pagination.label')} className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-aura-muted">
      <p role="status" aria-live="polite">
        {to === 0 ? t('pagination.none') : t('pagination.range', { from, to })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 whitespace-nowrap" htmlFor={id}>
          {t('pagination.rows')}
          <select id={id} className={`${input} w-auto!`} value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnOutline} disabled={!hasPrevious || busy} onClick={onPrevious}>
          {t('pagination.previous')}
        </button>
        <button type="button" className={btnOutline} disabled={!hasNext || busy} onClick={onNext}>
          {t('pagination.next')}
        </button>
      </div>
    </nav>
  )
}
