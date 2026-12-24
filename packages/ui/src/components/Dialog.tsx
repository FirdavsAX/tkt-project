import { type ReactNode, useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from './Button'

type DialogProps = {
  open: boolean
  title: string
  children: ReactNode
  /** Buttons, with the main action last. */
  actions?: ReactNode
  /** Called for Escape and the close button. The caller then sets `open` to false. */
  onClose: () => void
}

/** Modal. The browser keeps focus inside and returns it afterwards. */
export function Dialog({ open, title, children, actions, onClose }: DialogProps) {
  const { t } = useTranslation('ui')
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!open || !dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A file field inside the dialog also sends `cancel`.
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        onClose()
      }}
      onClose={(event) => {
        // The browser can close it without `cancel`, for example on a second Escape.
        // The event comes late, so skip it when the dialog is already open again.
        if (event.target !== event.currentTarget || event.currentTarget.open) return
        if (open) onClose()
      }}
    >
      {open && (
        <>
          <div className="ui-dialog-header">
            <h2 className="ui-dialog-title" id={titleId}>
              {title}
            </h2>
            <IconButton icon="close" label={t('close')} onClick={onClose} />
          </div>
          <div className="ui-dialog-body">{children}</div>
          {actions && <div className="ui-dialog-actions">{actions}</div>}
        </>
      )}
    </dialog>
  )
}
