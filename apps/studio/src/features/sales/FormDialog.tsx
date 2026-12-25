import { Button, Dialog, Notice } from '@exam-prep/ui/components'
import { type FormEvent, type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useErrorText } from './api'

/** A dialog with one form. Its error shows inside, because the dialog covers toasts. */
export function FormDialog({
  title,
  submitLabel,
  danger = false,
  pending,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  submitLabel: string
  danger?: boolean
  pending: boolean
  error: Error | null
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('sales')
  const errorText = useErrorText()
  const formId = useId()

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!pending) onSubmit()
  }

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            type="submit"
            form={formId}
            loading={pending}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form className="sales-stack" id={formId} onSubmit={submit} noValidate>
        {children}
        {error && (
          <Notice tone="danger" announce>
            {errorText(error)}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
