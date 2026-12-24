import {
  Button,
  CheckboxField,
  type Column,
  EmptyState,
  Notice,
  SelectField,
  Table,
} from '@exam-prep/ui/components'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { initialSelection, isDuplicate, type PreviewRow, toggle } from './preview'

const filters = {
  all: () => true,
  problems: (row: PreviewRow) => row.problems.length > 0,
  duplicates: (row: PreviewRow) => row.problems.length === 0 && isDuplicate(row),
  valid: (row: PreviewRow) => row.problems.length === 0,
}

type Filter = keyof typeof filters
const filterNames = Object.keys(filters) as Filter[]

type PreviewProps = {
  rows: PreviewRow[]
  ignoredHeaders: string[]
  onConfirm: (selection: ReadonlySet<number>) => void
}

export function Preview({ rows, ignoredHeaders, onConfirm }: PreviewProps) {
  const { t } = useTranslation('question-import')
  const [filter, setFilter] = useState<Filter>('all')
  const [selection, setSelection] = useState(() => initialSelection(rows))
  const counts = useMemo(
    () =>
      Object.fromEntries(
        filterNames.map((name) => [name, rows.filter(filters[name]).length]),
      ) as Record<Filter, number>,
    [rows],
  )
  const shown = rows.filter(filters[filter])

  const columns: Column<PreviewRow>[] = [
    {
      id: 'row',
      header: t('rowHeader'),
      rowHeader: true,
      cell: ({ row, problems }) =>
        problems.length > 0 ? (
          t('row', { row })
        ) : (
          <CheckboxField
            label={t('row', { row })}
            checked={selection.has(row)}
            onChange={() => setSelection(toggle(rows, selection, row))}
          />
        ),
    },
    {
      id: 'question',
      header: t('question'),
      cell: ({ prompt, set, correct }) => (
        <>
          <p className="question-import-prompt">{prompt}</p>
          <p className="question-import-note">
            {[correct && t('answer', { correct }), set && t('set', { set })]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      ),
    },
    { id: 'result', header: t('result'), cell: (row) => <ProblemList {...row} /> },
  ]

  return (
    <section className="question-import-preview" aria-label={t('preview')}>
      <Notice tone={counts.problems > 0 ? 'warning' : 'success'} title={t('preview')} announce>
        {t('summary', counts)}
      </Notice>
      {ignoredHeaders.length > 0 && (
        <Notice tone="warning">{t('ignored', { columns: ignoredHeaders.join(', ') })}</Notice>
      )}
      {counts.duplicates > 0 && <Notice>{t('duplicatesHint')}</Notice>}
      <SelectField
        label={t('show')}
        value={filter}
        onChange={(event) => setFilter(event.target.value as Filter)}
      >
        {filterNames.map((name) => (
          <option key={name} value={name}>
            {t(`filters.${name}`, { count: counts[name] })}
          </option>
        ))}
      </SelectField>
      {shown.length > 0 ? (
        <Table
          caption={t('rows')}
          columns={columns}
          rows={shown}
          rowKey={({ row }) => String(row)}
        />
      ) : (
        <EmptyState title={t('nothingShown')} />
      )}
      <div>
        <Button
          variant="primary"
          disabled={selection.size === 0}
          onClick={() => onConfirm(selection)}
        >
          {t('save', { count: selection.size })}
        </Button>
      </div>
    </section>
  )
}

export function ProblemList({
  problems,
  warnings,
  sameAsRow,
}: Pick<PreviewRow, 'problems' | 'warnings' | 'sameAsRow'>) {
  const { t } = useTranslation('question-import')
  if (problems.length > 0) {
    return (
      <ul className="question-import-list question-import-problems">
        {problems.map((problem) => (
          <li key={problem}>{t(`problems.${problem}`)}</li>
        ))}
      </ul>
    )
  }
  if (warnings.length === 0 && sameAsRow === null) return t('ready')
  return (
    <ul className="question-import-list">
      {sameAsRow !== null && <li>{t('sameAsRow', { row: sameAsRow })}</li>}
      {warnings.map((warning) => (
        <li key={warning}>{t(`warnings.${warning}`)}</li>
      ))}
    </ul>
  )
}
