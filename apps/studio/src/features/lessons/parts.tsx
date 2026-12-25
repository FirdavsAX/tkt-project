import { ApiError } from '@exam-prep/app-core'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Notice,
  SelectField,
} from '@exam-prep/ui/components'
import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useBlocker, useSearchParams } from 'react-router'
import { useCourses } from '../questions/api'
import { useErrorText } from './api'

/** The address holds the module. Without one, the first module opens. */
export function useChosenModule() {
  const [params, setParams] = useSearchParams()
  const courses = useCourses()
  const modules = courses.data?.flatMap((course) => course.modules) ?? []
  const wanted = params.get('module')
  const module = modules.find(({ id }) => id === wanted) ?? modules[0]
  return {
    courses,
    moduleId: module?.id ?? '',
    choose: (id: string) => setParams({ module: id }, { replace: true }),
  }
}

export function ModulePicker({ moduleId, courses, choose }: ReturnType<typeof useChosenModule>) {
  const { t } = useTranslation('lessons')
  return (
    <div className="builder-picker">
      <SelectField
        label={t('module')}
        value={moduleId}
        onChange={(event) => choose(event.target.value)}
      >
        {courses.data?.map((course) => (
          <optgroup key={course.id} label={course.title}>
            {course.modules.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </optgroup>
        ))}
      </SelectField>
    </div>
  )
}

type Query<Data> = {
  data: Data | undefined
  error: Error | null
  isFetching: boolean
  refetch: () => unknown
}

/** Loaded data stays on the screen when a later refresh fails. */
export function Loaded<Data>({
  query,
  children,
}: {
  query: Query<Data>
  children: (data: Data) => ReactNode
}) {
  const { t } = useTranslation('lessons')
  if (query.data !== undefined) return children(query.data)
  if (query.error instanceof ApiError && [400, 404].includes(query.error.status ?? 0)) {
    return <EmptyState title={t('notFound')} />
  }
  if (query.error) {
    return <ErrorState onRetry={() => void query.refetch()} retrying={query.isFetching} />
  }
  return <LoadingState />
}

export type Status = 'draft' | 'published' | 'archived'

const statusTone = { draft: 'neutral', published: 'success', archived: 'muted' } as const

export function StatusBadge({ status, hasDraft = false }: { status: Status; hasDraft?: boolean }) {
  const { t } = useTranslation('lessons')
  return (
    <span className="builder-status">
      <Badge tone={statusTone[status]}>{t(`status.${status}`)}</Badge>
      {status === 'published' && hasDraft && (
        <span className="builder-note">{t('status.changed')}</span>
      )}
    </span>
  )
}

/** At the ends the buttons stay focusable, so focus is not lost when an item arrives there. */
export function MoveButtons({
  name,
  index,
  count,
  onMove,
}: {
  name: string
  index: number
  count: number
  onMove: (to: number) => void
}) {
  const { t } = useTranslation('lessons')
  const [moved, setMoved] = useState(false)
  const move = (to: number) => {
    if (to < 0 || to >= count) return
    setMoved(true)
    onMove(to)
  }
  return (
    <span className="builder-move">
      <span className="builder-up">
        <IconButton
          icon="arrow"
          label={t('move.up', { name })}
          aria-disabled={index === 0}
          onClick={() => move(index - 1)}
        />
      </span>
      <IconButton
        icon="arrow"
        label={t('move.down', { name })}
        aria-disabled={index === count - 1}
        onClick={() => move(index + 1)}
      />
      <span className="ui-visually-hidden" role="status">
        {moved && t('move.place', { name, place: index + 1, count })}
      </span>
    </span>
  )
}

/** A dialog with one form. It is outside the page's own form, because forms cannot be nested. */
export function FormDialog({
  title,
  submit,
  close,
  danger = false,
  pending,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  submit: string
  close?: string
  danger?: boolean
  pending: boolean
  error: Error | null
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation('lessons')
  const errorText = useErrorText()
  const formId = useId()

  function send(event: FormEvent) {
    event.preventDefault()
    // React also sends the event to the form of the page.
    event.stopPropagation()
    if (!pending) onSubmit()
  }

  return createPortal(
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{close ?? t('cancel')}</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            type="submit"
            form={formId}
            loading={pending}
          >
            {submit}
          </Button>
        </>
      }
    >
      <form className="builder-stack" id={formId} onSubmit={send} noValidate>
        {children}
        {error && (
          <Notice tone="danger" announce>
            {errorText(error)}
          </Notice>
        )}
      </form>
    </Dialog>,
    document.body,
  )
}

/** Moves focus to the first field with an error, once the errors are on the page. */
export const focusFirstError = (form: HTMLElement | null) =>
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())

/** Warns before unsaved work is lost, both inside the app and when the tab closes. */
export function LeaveGuard({ isDirty }: { isDirty: boolean }) {
  const { t } = useTranslation('lessons')
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!isDirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty])

  const stay = () => blocker.reset?.()
  return (
    <Dialog
      open={blocker.state === 'blocked'}
      title={t('leave.title')}
      onClose={stay}
      actions={
        <>
          <Button variant="danger" onClick={() => blocker.proceed?.()}>
            {t('leave.leave')}
          </Button>
          <Button variant="primary" onClick={stay}>
            {t('leave.stay')}
          </Button>
        </>
      }
    >
      <p className="builder-note">{t('leave.note')}</p>
    </Dialog>
  )
}
