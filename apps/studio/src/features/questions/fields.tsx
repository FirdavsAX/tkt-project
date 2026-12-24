import { useApi } from '@exam-prep/app-core'
import { createSourceSchema, sourceSchema } from '@exam-prep/contracts/question-bank'
import { Button, Dialog, Notice, SelectField, TextField } from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, type ReactNode, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { bankKey, useCourses, useErrorText, useSources, useTopics } from './api'
import type { Difficulty } from './form'

export const difficulties: readonly Difficulty[] = ['easy', 'medium', 'hard']

type FieldProps = {
  value: string
  onChange: (value: string) => void
  /** Text of the choice with an empty value. */
  emptyLabel: string
  error?: string | undefined
  hint?: string | undefined
}

export function ModuleField({ onChange, emptyLabel, ...props }: FieldProps) {
  const { t } = useTranslation('questions')
  const { data: courses = [], isError } = useCourses()
  return (
    <SelectField
      {...props}
      label={t('fields.module')}
      error={isError ? t('errors.choices') : props.error}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{emptyLabel}</option>
      {courses.map((course) => (
        <optgroup key={course.id} label={course.title}>
          {course.modules.map((module) => (
            <option key={module.id} value={module.id}>
              {module.title}
            </option>
          ))}
        </optgroup>
      ))}
    </SelectField>
  )
}

/** Without a module there is nothing to choose from, so the field waits for one. */
export function TopicField({
  moduleId,
  onChange,
  emptyLabel,
  children,
  ...props
}: FieldProps & { moduleId: string; children?: ReactNode }) {
  const { t } = useTranslation('questions')
  const { data: topics, isError } = useTopics(moduleId)
  return (
    <SelectField
      {...props}
      label={t('fields.topic')}
      error={isError ? t('errors.choices') : props.error}
      disabled={!topics}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{emptyLabel}</option>
      {children}
      {topics?.map((topic) => (
        <option key={topic.id} value={topic.id}>
          {topic.title}
        </option>
      ))}
    </SelectField>
  )
}

export function DifficultyField({ onChange, emptyLabel, ...props }: FieldProps) {
  const { t } = useTranslation('questions')
  return (
    <SelectField
      {...props}
      label={t('fields.difficulty')}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{emptyLabel}</option>
      {difficulties.map((difficulty) => (
        <option key={difficulty} value={difficulty}>
          {t(`difficulty.${difficulty}`)}
        </option>
      ))}
    </SelectField>
  )
}

const sourceName = (source: { title: string | null; author: string | null }) =>
  [source.author, source.title].filter(Boolean).join(', ')

export function SourceField({
  onChange,
  emptyLabel,
  children,
  canCreate = false,
  ...props
}: FieldProps & { canCreate?: boolean; children?: ReactNode }) {
  const { t } = useTranslation('questions')
  const { data: sources, isError } = useSources()
  const [creating, setCreating] = useState(false)
  return (
    <div className="questions-source">
      <SelectField
        {...props}
        label={t('fields.source')}
        error={isError ? t('errors.choices') : props.error}
        disabled={!sources}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{emptyLabel}</option>
        {children}
        {sources?.map((source) => (
          <option key={source.id} value={source.id}>
            {sourceName(source)}
          </option>
        ))}
      </SelectField>
      {canCreate && (
        <Button variant="quiet" onClick={() => setCreating(true)}>
          {t('source.add')}
        </Button>
      )}
      {creating &&
        // Outside the editor's form, because forms cannot be nested.
        createPortal(
          <SourceDialog
            onClose={() => setCreating(false)}
            onCreated={(id) => {
              onChange(id)
              setCreating(false)
            }}
          />,
          document.body,
        )}
    </div>
  )
}

function SourceDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const { t } = useTranslation('questions')
  const api = useApi()
  const queryClient = useQueryClient()
  const errorText = useErrorText()
  const formId = useId()
  const [form, setForm] = useState({ title: '', author: '', url: '' })
  const [checked, setChecked] = useState(false)
  const create = useMutation({
    mutationFn: (body: unknown) =>
      api(sourceSchema, '/v1/question-bank/sources', { method: 'POST', body }),
    onSuccess: async (source) => {
      await queryClient.invalidateQueries({ queryKey: [...bankKey, 'sources'] })
      onCreated(source.id)
    },
  })
  const parsed = createSourceSchema.safeParse({
    title: form.title.trim() || null,
    author: form.author.trim() || null,
    url: form.url.trim() || null,
  })
  const badUrl = parsed.error?.issues.some(({ path }) => path[0] === 'url')
  const nameless = !form.title.trim() && !form.author.trim()

  function submit(event: FormEvent) {
    event.preventDefault()
    // React also sends the event to the editor's form around this dialog.
    event.stopPropagation()
    setChecked(true)
    if (parsed.success && !create.isPending) create.mutate(parsed.data)
  }

  const field = (name: keyof typeof form) => ({
    label: t(`source.${name}`),
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
  })

  return (
    <Dialog
      open
      title={t('source.add')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button variant="primary" type="submit" form={formId} loading={create.isPending}>
            {t('source.save')}
          </Button>
        </>
      }
    >
      <form className="questions-stack" id={formId} onSubmit={submit} noValidate>
        <TextField
          {...field('title')}
          maxLength={500}
          error={checked && nameless ? t('source.nameless') : undefined}
        />
        <TextField {...field('author')} maxLength={500} />
        <TextField
          {...field('url')}
          type="url"
          maxLength={2000}
          error={checked && badUrl ? t('source.badUrl') : undefined}
        />
        {create.isError && (
          <Notice tone="danger" announce>
            {errorText(create.error)}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
