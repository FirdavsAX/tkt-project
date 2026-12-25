import { LoadMore, QueryContent, useUser } from '@exam-prep/app-core'
import { type QuestionResult, questionResultsQuerySchema } from '@exam-prep/contracts/analytics'
import { type Column, EmptyState, SelectField, Table } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useDays, useModules, useQuestionResults } from './api'

const { sort: sortSchema, direction: directionSchema } = questionResultsQuerySchema.shape

export function QuestionResultsPage() {
  const { t } = useTranslation('analytics')
  const { roles } = useUser()
  const [params, setParams] = useSearchParams()
  const days = useDays()
  const moduleId = params.get('moduleId') ?? ''
  const sort = sortSchema.catch('correct').parse(params.get('sort') ?? undefined)
  const direction = directionSchema.catch('asc').parse(params.get('direction') ?? undefined)
  const modules = useModules()
  const results = useQuestionResults({ days, moduleId, sort, direction })

  const change = (values: Record<string, string>) =>
    setParams((next) => {
      for (const [name, value] of Object.entries(values)) {
        if (value) next.set(name, value)
        else next.delete(name)
      }
      return next
    })

  const columns: Column<QuestionResult>[] = [
    {
      id: 'question',
      header: t('questions.question'),
      rowHeader: true,
      cell: ({ questionId, prompt }) => (
        <span className="analytics-prompt">
          {/* Only a methodist may open the question bank. */}
          {roles.includes('methodist') ? (
            <Link to={`/questions/${questionId}`}>{prompt}</Link>
          ) : (
            prompt
          )}
        </span>
      ),
    },
    ...(moduleId
      ? []
      : [
          {
            id: 'module',
            header: t('modules.module'),
            cell: ({ moduleTitle }: QuestionResult) => moduleTitle,
          },
        ]),
    {
      id: 'correct',
      header: t('questions.correct'),
      align: 'end',
      sortable: true,
      cell: ({ correctPercent }) => `${correctPercent}%`,
    },
    {
      id: 'skipped',
      header: t('questions.skipped'),
      align: 'end',
      sortable: true,
      cell: ({ skippedPercent }) => `${skippedPercent}%`,
    },
    {
      id: 'asked',
      header: t('questions.asked'),
      align: 'end',
      sortable: true,
      cell: ({ asked }) => asked,
    },
  ]

  return (
    <>
      <p className="analytics-note">{t('questions.definition')}</p>
      <div className="analytics-filter">
        <SelectField
          label={t('modules.module')}
          value={moduleId}
          error={modules.isError ? t('questions.modulesFailed') : undefined}
          onChange={({ target }) => change({ moduleId: target.value })}
        >
          <option value="">{t('questions.allModules')}</option>
          {modules.data?.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </SelectField>
      </div>
      <QueryContent query={results}>
        {({ pages }) => {
          const rows = pages.flatMap((page) => page.questions)
          if (rows.length === 0) {
            return (
              <EmptyState title={t('questions.empty')} description={t('questions.emptyHint')} />
            )
          }
          return (
            <div className="analytics" aria-busy={results.isPlaceholderData}>
              <Table
                caption={t('pages.questions')}
                captionHidden
                columns={columns}
                rows={rows}
                rowKey={({ questionId }) => questionId}
                sort={{
                  columnId: sort,
                  direction: direction === 'asc' ? 'ascending' : 'descending',
                }}
                onSortChange={(next) =>
                  change({
                    sort: next.columnId,
                    direction: next.direction === 'ascending' ? 'asc' : 'desc',
                  })
                }
              />
              <LoadMore query={results} />
            </div>
          )
        }}
      </QueryContent>
    </>
  )
}
