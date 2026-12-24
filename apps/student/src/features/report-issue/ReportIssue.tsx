import { useApi } from '@exam-prep/app-core'
import {
  createdIssueSchema,
  type IssueTarget,
  issueMessageMaxLength,
} from '@exam-prep/contracts/issues'
import { Button, Dialog, Notice, SuccessState, TextAreaField } from '@exam-prep/ui/components'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './report-issue.css'

/** A button for every lesson and question. `target` is the version on the screen. */
export function ReportIssue({ target }: { target: IssueTarget }) {
  const { t } = useTranslation('report-issue')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        {t('open')}
      </Button>
      {open && <ReportDialog target={target} onClose={() => setOpen(false)} />}
    </>
  )
}

function ReportDialog({ target, onClose }: { target: IssueTarget; onClose: () => void }) {
  const { t } = useTranslation('report-issue')
  const api = useApi()
  const formId = useId()
  const [message, setMessage] = useState('')
  const [missing, setMissing] = useState(false)
  // A retry of the same text keeps its key, so it cannot create a second report.
  const attempt = useRef({ message: '', key: '' })

  const report = useMutation({
    mutationFn: (text: string) => {
      if (attempt.current.message !== text) {
        attempt.current = { message: text, key: crypto.randomUUID() }
      }
      return api(createdIssueSchema, '/v1/operations/issues', {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.current.key },
        body: { target, message: text },
      })
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (report.isPending) return
    const text = message.trim()
    setMissing(text === '')
    if (text !== '') report.mutate(text)
  }

  if (report.isSuccess) {
    return (
      <Dialog
        open
        title={t('title')}
        onClose={onClose}
        actions={<Button onClick={onClose}>{t('done')}</Button>}
      >
        <SuccessState title={t('sentTitle')} description={t('sentDescription')} />
      </Dialog>
    )
  }

  return (
    <Dialog
      open
      title={t('title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" type="submit" form={formId} loading={report.isPending}>
            {t('send')}
          </Button>
        </>
      }
    >
      <form className="report-issue-form" id={formId} onSubmit={submit} noValidate>
        <TextAreaField
          label={t('message')}
          hint={t('hint')}
          error={missing ? t('messageMissing') : undefined}
          required
          rows={5}
          maxLength={issueMessageMaxLength}
          value={message}
          readOnly={report.isPending}
          onChange={(event) => {
            setMessage(event.target.value)
            setMissing(false)
          }}
        />
        {report.isError && (
          <Notice tone="danger" title={t('failedTitle')} announce>
            {t('failedDescription')}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
