// A side drawer, as mfe-admin's: a modal dialog that slides in from the end edge over a blurred scrim, labelled,
// closed by Escape, a click on the scrim or its form, with focus kept inside it and returned to what opened it.
import { useEffect, useId, useRef, type ReactNode } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Drawer({ title, onClose, children, filters, closeLabel }: { title: string; onClose: () => void; children: ReactNode; filters?: boolean; closeLabel?: string }) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusables = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    focusables()[0]?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const list = focusables()
      const first = list[0]
      const last = list[list.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [onClose])

  // The filters' drawer: no padding of its own, a header with a rule and a close button, the form below it (as the dashboard's).
  const FILTER_PANEL = 'flex h-full w-full max-w-xs flex-col border-s border-aura-border bg-aura-surface text-aura-text shadow-2xl'
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={filters ? FILTER_PANEL : 'flex h-full w-full max-w-md flex-col overflow-y-auto border-s border-aura-border bg-aura-surface p-6 text-aura-text shadow-2xl'}
      >
        {filters ? (
          <div className="flex shrink-0 items-center justify-between border-b border-aura-border px-5 py-4">
            <h2 id={titleId} className="m-0 text-lg font-bold tracking-tight">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label={closeLabel ?? 'Close'} className="-me-1 cursor-pointer rounded-md p-1.5 text-aura-muted hover:bg-aura-hover">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        ) : (
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>
        )}
        <div className={filters ? 'flex min-h-0 flex-1 flex-col' : 'mt-4 flex flex-1 flex-col'}>{children}</div>
      </div>
    </div>
  )
}
