import { useApi } from '@exam-prep/app-core'
import {
  type AssessmentKind,
  assessmentKindSchema,
} from '@exam-prep/contracts/assessment-authoring'
import { Button, Dialog, Notice, SelectField, TextField } from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { createAssessment, keys, useFailureText } from './api'

type CreateDialogProps = { moduleId: string; initialKind: AssessmentKind; onClose: () => void }

/** Asks only for what cannot change later and a name. The rest starts from the saved defaults. */
export function CreateDialog({ moduleId, initialKind, onClose }: CreateDialogProps) {
  const { t } = useTranslation('assessments')
  const api = useApi()
  const failureText = useFailureText()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const formId = useId()
  const [kind, setKind] = useState(initialKind)
  const [title, setTitle] = useState('')
  const [missing, setMissing] = useState(false)
  // A retry of the same test keeps its key, so it cannot create a second one.
  const attempt = useRef({ input: '', key: '' })

  const create = useMutation({
    mutationFn: (input: { moduleId: string; kind: AssessmentKind; title: string }) => {
      const text = JSON.stringify(input)
      if (attempt.current.input !== text) {
        attempt.current = { input: text, key: crypto.randomUUID() }
      }
      return createAssessment(api, input, attempt.current.key)
    },
    onSuccess: ({ id }) => {
      void queryClient.invalidateQueries({ queryKey: keys.lists })
      void navigate(`/assessments/${id}`)
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (create.isPending) return
    const name = title.trim()
    setMissing(name === '')
    if (name !== '') create.mutate({ moduleId, kind, title: name })
  }

  return (
    <Dialog
      open
      title={t('create')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" type="submit" form={formId} loading={create.isPending}>
            {t('createConfirm')}
          </Button>
        </>
      }
    >
      <form className="assessment-stack" id={formId} onSubmit={submit} noValidate>
        <SelectField
          label={t('kind')}
          hint={t(`kindHints.${kind}`)}
          value={kind}
          onChange={(event) => setKind(assessmentKindSchema.parse(event.target.value))}
        >
          {assessmentKindSchema.options.map((option) => (
            <option key={option} value={option}>
              {t(`kinds.${option}`)}
            </option>
          ))}
        </SelectField>
        <TextField
          label={t('name')}
          error={missing ? t('errors.title') : undefined}
          required
          maxLength={200}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            setMissing(false)
          }}
        />
        {create.isError && (
          <Notice tone="danger" announce>
            {failureText(create.error)}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
