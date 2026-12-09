import { formatDate } from '@bcbp-solutions-fzc-llc/frontend-sdk/i18n'

/** A UTC instant in the browser's time zone, with the UTC value in the tooltip (LLD §12). */
export default function LocalTime({ value }: { value: string }) {
  return (
    <time dateTime={value} title={value}>
      {formatDate(value, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>
  )
}
