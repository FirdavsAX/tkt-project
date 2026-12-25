import type { Topic } from '@exam-prep/contracts/catalog'
import {
  type Column,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  Table,
} from '@exam-prep/ui/components'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useTopics } from './api'
import {
  cellOf,
  countAvailable,
  difficulties,
  type Form,
  plannedIn,
  readCell,
  totalPlanned,
} from './form'

type BlueprintTableProps = {
  moduleId: string
  form: Form
  onChange: (changes: Partial<Form>) => void
}

/** Counts what is on the screen, so a shortage shows while typing and before saving. */
export function BlueprintTable({ moduleId, form, onChange }: BlueprintTableProps) {
  const { t } = useTranslation('assessments')
  const headingId = useId()
  const topics = useTopics(moduleId)
  const available = countAvailable(form.questions)

  const columns: Column<Topic>[] = [
    { id: 'topic', header: t('topic'), rowHeader: true, cell: ({ title }) => title },
    ...difficulties.map((difficulty) => ({
      id: difficulty,
      header: t(`difficulties.${difficulty}`),
      cell: ({ id: topicId, title }: Topic) => {
        const cell = cellOf({ topicId, difficulty })
        return (
          <BlueprintCell
            label={`${title}, ${t(`difficulties.${difficulty}`)}`}
            value={form.blueprint[cell] ?? ''}
            available={available.get(cell) ?? 0}
            onChange={(value) => onChange({ blueprint: { ...form.blueprint, [cell]: value } })}
          />
        )
      },
    })),
    {
      id: 'total',
      header: t('total'),
      align: 'end',
      cell: ({ id: topicId }) =>
        difficulties.reduce(
          (total, difficulty) => total + plannedIn(form.blueprint[cellOf({ topicId, difficulty })]),
          0,
        ),
    },
  ]

  function table() {
    if (topics.isPending) return <LoadingState />
    if (topics.isError) {
      return <ErrorState onRetry={() => void topics.refetch()} retrying={topics.isFetching} />
    }
    if (topics.data.length === 0) {
      return <EmptyState title={t('noTopicsTitle')} description={t('noTopicsDescription')} />
    }
    return (
      <Table
        caption={t('blueprintCaption')}
        columns={columns}
        rows={topics.data}
        rowKey={({ id }) => id}
      />
    )
  }

  return (
    <section className="assessment-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('blueprint')}</h2>
      <p className="assessment-muted">{t('blueprintHint')}</p>
      <BlueprintSum form={form} />
      {table()}
    </section>
  )
}

function BlueprintSum({ form }: { form: Form }) {
  const { t } = useTranslation('assessments')
  const required = plannedIn(form.questionCount)
  const planned = totalPlanned(form.blueprint)
  // Without a blueprint every chosen question is asked.
  const actual = planned === 0 ? form.questions.length : planned
  return (
    <Notice tone={actual === required ? 'success' : 'warning'}>
      {t(planned === 0 ? 'blueprintEmpty' : 'blueprintSum', { actual, required })}
    </Notice>
  )
}

type BlueprintCellProps = {
  label: string
  value: string
  available: number
  onChange: (value: string) => void
}

function BlueprintCell({ label, value, available, onChange }: BlueprintCellProps) {
  const { t } = useTranslation('assessments')
  const noteId = useId()
  const invalid = readCell(value) === null
  const short = plannedIn(value) - available
  return (
    <div className="assessment-cell">
      <input
        className="ui-input"
        inputMode="numeric"
        autoComplete="off"
        aria-label={label}
        aria-describedby={noteId}
        aria-invalid={invalid || short > 0 || undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className={invalid || short > 0 ? 'ui-field-error' : 'assessment-muted'} id={noteId}>
        {(invalid || short > 0) && <Icon name="danger" />}
        {invalid && t('errors.blueprint')}
        {!invalid && (short > 0 ? t('short', { short, available }) : t('available', { available }))}
      </span>
    </div>
  )
}
