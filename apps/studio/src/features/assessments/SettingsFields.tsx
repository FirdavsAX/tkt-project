import { useApi } from '@exam-prep/app-core'
import type { Assessment } from '@exam-prep/contracts/assessment-authoring'
import { SelectField, TextAreaField, TextField, useToast } from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { keys, moveToLesson, useFailureToast, useLessons } from './api'
import { type Form, type FormField, type Target, targets } from './form'

type SettingsFieldsProps = {
  assessment: Assessment
  form: Form
  errors: ReadonlySet<FormField>
  onChange: (changes: Partial<Form>) => void
}

type TextName =
  'questionCount' | 'timeLimitMinutes' | 'targetValue' | 'attemptLimit' | 'attemptWindowHours'

export function SettingsFields({ assessment, form, errors, onChange }: SettingsFieldsProps) {
  const { t } = useTranslation('assessments')
  const headingId = useId()
  const isMock = assessment.kind === 'mock'
  const errorOf = (name: FormField) => (errors.has(name) ? t(`errors.${name}`) : undefined)

  const number = (name: TextName, label: string, hint?: string) => (
    <TextField
      label={label}
      hint={hint}
      error={errorOf(name)}
      inputMode="numeric"
      autoComplete="off"
      value={form[name]}
      onChange={(event) => onChange({ [name]: event.target.value })}
    />
  )

  return (
    <section className="assessment-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('settings')}</h2>
      <TextField
        label={t('name')}
        error={errorOf('title')}
        required
        maxLength={200}
        value={form.title}
        onChange={(event) => onChange({ title: event.target.value })}
      />
      <TextAreaField
        label={t('description')}
        hint={t('descriptionHint')}
        error={errorOf('description')}
        rows={3}
        maxLength={5000}
        value={form.description}
        onChange={(event) => onChange({ description: event.target.value })}
      />
      <div className="assessment-fields">
        {isMock && number('questionCount', t('questionCount'), t('questionCountHint'))}
        {number(
          'timeLimitMinutes',
          t('timeLimit'),
          t(isMock ? 'timeLimitMockHint' : 'timeLimitHint'),
        )}
        <SelectField
          label={t('target')}
          hint={t('targetHint')}
          value={form.target}
          onChange={(event) => onChange({ target: event.target.value as Target })}
        >
          {targets.map((target) => (
            <option key={target} value={target}>
              {t(`targets.${target}`)}
            </option>
          ))}
        </SelectField>
        {form.target !== 'none' && number('targetValue', t(`targetValues.${form.target}`))}
        {number('attemptLimit', t('attemptLimit'), t('attemptLimitHint'))}
        {number('attemptWindowHours', t('attemptWindow'), t('attemptWindowHint'))}
        <LessonField assessment={assessment} />
      </div>
    </section>
  )
}

/** Not a part of the version: the server applies it at once, also for a published test. */
function LessonField({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation('assessments')
  const { id, moduleId, lessonId } = assessment
  const api = useApi()
  const toast = useToast()
  const showFailure = useFailureToast()
  const queryClient = useQueryClient()
  const lessons = useLessons(moduleId)
  const move = useMutation({
    mutationFn: (chosen: string | null) => moveToLesson(api, id, chosen),
    onSuccess: (_, chosen) => {
      queryClient.setQueryData<Assessment>(
        keys.one(id),
        (current) => current && { ...current, lessonId: chosen },
      )
      toast(t('lessonSaved'))
    },
    onError: showFailure,
  })

  return (
    <SelectField
      label={t('lesson')}
      hint={t('lessonHint')}
      error={lessons.isError ? t('lessonsFailed') : undefined}
      disabled={!lessons.data || move.isPending}
      value={(move.isPending ? move.variables : lessonId) ?? ''}
      onChange={(event) => move.mutate(event.target.value || null)}
    >
      <option value="">{t('noLesson')}</option>
      {lessons.data
        ?.filter((lesson) => lesson.status !== 'archived' || lesson.id === lessonId)
        .map((lesson) => (
          <option key={lesson.id} value={lesson.id}>
            {lesson.title}
          </option>
        ))}
    </SelectField>
  )
}
