import { ApiError } from '@exam-prep/app-core'
import { Button, Dialog, Notice, TextAreaField, useToast } from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { adminKey } from './shared'

/** The contract's limit for every reason. */
const reasonMaxLength = 1000

type ReasonActionProps = {
  /** The button that opens the dialog, and the dialog's confirming button. */
  label: string
  title: string
  description: string
  /** The toast after success. */
  done: string
  /** Marks an action that takes something away. */
  danger?: boolean
  /** More fields above the reason. */
  fields?: ReactNode
  /** Checks `fields` and shows their errors. */
  validate?: () => boolean
  /** Runs after the person confirms and gives a reason, which goes to the audit log. */
  onConfirm: (reason: string) => Promise<unknown>
}

/** A button for an action that needs confirmation and a reason. */
export function ReasonAction(props: ReasonActionProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>{props.label}</Button>
      {open && <ReasonDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function ReasonDialog({
  label,
  title,
  description,
  done,
  danger = false,
  fields,
  validate = () => true,
  onConfirm,
  onClose,
}: ReasonActionProps & { onClose: () => void }) {
  const { t } = useTranslation('admin')
  const queryClient = useQueryClient()
  const showToast = useToast()
  const formId = useId()
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState(false)
  const visible = useRef(true)
  useEffect(() => {
    visible.current = true
    return () => {
      visible.current = false
    }
  }, [])

  const errorText = (error: unknown) =>
    t([`errors.${error instanceof ApiError ? error.code : 'unknown'}`, 'errors.unknown'])

  const action = useMutation({
    mutationFn: onConfirm,
    onSuccess: () => {
      showToast(done)
      onClose()
    },
    // The dialog may have been closed while the server was working.
    onError: (error) => {
      if (!visible.current) showToast(errorText(error), 'danger')
    },
    // Also after a failure, because the usual cause is a change by another admin.
    onSettled: () => queryClient.invalidateQueries({ queryKey: [adminKey] }),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (action.isPending) return
    const text = reason.trim()
    setMissing(text === '')
    if (validate() && text !== '') action.mutate(text)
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
            loading={action.isPending}
          >
            {label}
          </Button>
        </>
      }
    >
      <form className="admin-form" id={formId} onSubmit={submit} noValidate>
        <p>{description}</p>
        {fields}
        <TextAreaField
          label={t('reason.label')}
          hint={t('reason.hint')}
          error={missing ? t('reason.missing') : undefined}
          required
          rows={3}
          maxLength={reasonMaxLength}
          value={reason}
          readOnly={action.isPending}
          onChange={(event) => {
            setReason(event.target.value)
            setMissing(false)
          }}
        />
        {action.isError && (
          <Notice tone="danger" announce>
            {errorText(action.error)}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
