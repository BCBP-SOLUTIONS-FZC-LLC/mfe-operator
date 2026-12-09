// A native <dialog> opened modally: the browser traps focus inside it and makes the page behind inert.
// Focus returns to the control that opened it (LLD §12). Escape cancels.
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { sectionTitle } from '../theme/styles'

interface Props {
  open: boolean
  title: string
  children: ReactNode
  actions: ReactNode
  onCancel: () => void
}

export default function Modal({ open, title, children, actions, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return undefined
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      opener?.focus()
    }
  }, [open])
  return (
    <dialog ref={ref} className="modal" aria-labelledby={titleId} onCancel={(e) => (e.preventDefault(), onCancel())}>
      {open && (
        <div className="modal-box">
          <h2 id={titleId} className={sectionTitle}>
            {title}
          </h2>
          <div className="mt-3">{children}</div>
          <div className="modal-action">{actions}</div>
        </div>
      )}
    </dialog>
  )
}
