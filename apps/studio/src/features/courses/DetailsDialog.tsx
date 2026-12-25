import { ApiError, noContent, useApi } from '@exam-prep/app-core'
import { createCourseSchema, createdSchema, updateCourseSchema } from '@exam-prep/contracts/catalog'
import { TextAreaField, TextField } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useChange } from '../lessons/api'
import { FormDialog } from '../lessons/parts'
import { isSlug, toSlug } from './slug'

/** What the dialog creates or edits. Courses and modules have the same fields. */
export type Target =
  | { kind: 'course' }
  | { kind: 'module'; courseId: string }
  | { kind: 'course' | 'module'; item: { id: string; title: string; description: string | null } }

function pathOf(target: Target): `/v1/${string}` {
  if ('item' in target) return `/v1/catalog/studio/${target.kind}s/${target.item.id}`
  if (target.kind === 'module') return `/v1/catalog/studio/courses/${target.courseId}/modules`
  return '/v1/catalog/studio/courses'
}

export function DetailsDialog({ target, onClose }: { target: Target; onClose: () => void }) {
  const { t } = useTranslation('courses')
  const api = useApi()
  const item = 'item' in target ? target.item : null
  const [title, setTitle] = useState(item?.title ?? '')
  const [ownSlug, setOwnSlug] = useState<string | null>(null)
  const [description, setDescription] = useState(item?.description ?? '')
  const [checked, setChecked] = useState(false)
  const slug = ownSlug ?? toSlug(title)

  const save = useChange(
    async (body: { title?: string | undefined; slug?: string }) => {
      const path = pathOf(target)
      if (item) await api(noContent, path, { method: 'PATCH', body })
      else await api(createdSchema, path, { method: 'POST', body })
    },
    {
      inDialog: true,
      done: t(item ? 'done.saved' : `done.${target.kind}`),
      onDone: onClose,
    },
  )
  const slugTaken = save.error instanceof ApiError && save.error.code === 'slug_taken'

  function submit() {
    setChecked(true)
    const values = { title, description: description.trim() || null }
    const parsed = item
      ? updateCourseSchema.safeParse(values)
      : createCourseSchema.safeParse({ ...values, slug })
    if (parsed.success) save.mutate(parsed.data)
  }

  function slugError() {
    if (checked && !isSlug(slug)) return t('needed.slug')
    if (slugTaken && save.variables?.slug === slug) return t('needed.freeSlug')
  }

  return (
    <FormDialog
      title={t(`${item ? 'edit' : 'create'}.${target.kind}`)}
      submit={t(item ? 'lessons:save' : 'lessons:create')}
      pending={save.isPending}
      error={slugTaken ? null : save.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('fields.title')}
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={checked && !title.trim() ? t('lessons:needed.title') : undefined}
      />
      {!item && (
        <TextField
          label={t('fields.slug')}
          hint={t('slugHint')}
          maxLength={60}
          autoCapitalize="none"
          spellCheck={false}
          value={slug}
          onChange={(event) => setOwnSlug(event.target.value)}
          error={slugError()}
        />
      )}
      <TextAreaField
        label={t('fields.description')}
        maxLength={2000}
        rows={4}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      {!item && <p className="builder-note">{t('createNote')}</p>}
    </FormDialog>
  )
}
