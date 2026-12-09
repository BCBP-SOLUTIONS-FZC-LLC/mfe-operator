import { useT } from '@bcbp-solutions-fzc-llc/frontend-sdk/react'
import { useState } from 'react'
import { APP_ID } from '../../shared/constants/app'

/** An ID in short form with the whole value in the tooltip and a copy button. There are no names to show (LLD §8.4). */
export default function ShortId({ id }: { id: string }) {
  const t = useT(APP_ID)
  const [copied, setCopied] = useState(false)
  return (
    <span className="inline-flex items-center gap-2">
      <code title={id}>{id.slice(0, 8)}</code>
      <button
        type="button"
        className="btn btn-ghost btn-xs"
        aria-label={t('id.copy', { id })}
        onClick={() => {
          void navigator.clipboard?.writeText(id)
          setCopied(true)
        }}
      >
        {copied ? t('common.copied') : t('common.copy')}
      </button>
      <span role="status" className="sr-only">
        {copied ? t('common.copied') : ''}
      </span>
    </span>
  )
}
