import { type Question, questionListQuerySchema } from '@exam-prep/contracts/question-bank'
import {
  Button,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  Table,
} from '@exam-prep/ui/components'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useCourses, useDateFormat, useQuestionList, useTopicTitles } from './api'
import { QuestionActions } from './QuestionActions'
import { filterNames, QuestionFilters } from './QuestionFilters'
import { QuestionStatus } from './QuestionStatus'

const pageSize = 50
const queryNames = [...filterNames, 'sort', 'order'] as const

/** The address holds the search, so it survives a reload and the way back from a question. */
function readQuery(params: URLSearchParams) {
  const shape = questionListQuerySchema.shape
  return Object.fromEntries(
    queryNames.flatMap((name) => {
      const value = params.get(name)
      // A broken address shows the whole list instead of an error.
      return value && shape[name].safeParse(value).success ? [[name, value]] : []
    }),
  ) as { [name in (typeof queryNames)[number]]?: string }
}

export function QuestionsPage() {
  const { t } = useTranslation('questions')
  const [params, setParams] = useSearchParams()
  const query = readQuery(params)
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const { sort = 'updatedAt', order = 'desc' } = query
  const { data, isError, isFetching, refetch } = useQuestionList({
    ...query,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  })
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(new Set())
  const items = data?.items ?? []
  // Only what is on the screen can be changed.
  const chosen = items.filter(({ id }) => chosenIds.has(id))
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))
  const isFiltered = filterNames.some((name) => query[name])

  const { data: courses = [] } = useCourses()
  const moduleTitles = new Map(
    courses.flatMap(({ modules }) => modules.map(({ id, title }) => [id, title])),
  )
  const topicTitles = useTopicTitles(items.map(({ moduleId }) => moduleId))
  const date = useDateFormat()

  function change(values: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        // A different list starts from its first page.
        for (const [name, value] of Object.entries({ page: '', ...values })) {
          if (value) next.set(name, value)
          else next.delete(name)
        }
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  }

  // Archiving can empty the last page.
  const lastPage = data && page > pages ? pages : null
  useEffect(() => {
    if (lastPage === null) return
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('page', String(lastPage))
        return next
      },
      { replace: true },
    )
  }, [lastPage, setParams])

  const choose = (questions: Question[], isChosen: boolean) => {
    const next = new Set(chosenIds)
    for (const { id } of questions) {
      if (isChosen) next.add(id)
      else next.delete(id)
    }
    setChosenIds(next)
  }

  const describe = ({ type, moduleId, current }: Question) =>
    [
      t(`type.${type}`),
      moduleTitles.get(moduleId),
      current.topicId && topicTitles.get(current.topicId),
    ]
      .filter(Boolean)
      .join(' · ')

  const create = (
    <div className="questions-actions">
      <Link className={buttonClass('primary')} to="/questions/new">
        {t('list.newQuestion')}
      </Link>
      <Link className={buttonClass()} to="/questions/new?type=matching">
        {t('list.newSet')}
      </Link>
      <Link className={buttonClass()} to="/questions/import">
        {t('list.import')}
      </Link>
    </div>
  )

  return (
    <div className="questions-stack">
      <div className="questions-header">
        <h1>{t('list.title')}</h1>
        {create}
      </div>
      <QuestionFilters query={query} onChange={change} />
      <section className="questions-bulk" aria-label={t('list.bulk')} hidden={chosen.length === 0}>
        <p role="status">{t('list.chosen', { count: chosen.length })}</p>
        <QuestionActions questions={chosen} />
        <Button variant="quiet" onClick={() => setChosenIds(new Set())}>
          {t('list.clearChoice')}
        </Button>
      </section>
      {!data && isError && <ErrorState onRetry={() => void refetch()} retrying={isFetching} />}
      {!data && !isError && <LoadingState />}
      {data?.total === 0 &&
        (isFiltered ? (
          <EmptyState
            title={t('list.nothingFound')}
            description={t('list.nothingFoundHint')}
            action={
              <Button
                onClick={() => change(Object.fromEntries(filterNames.map((name) => [name, ''])))}
              >
                {t('filters.clear')}
              </Button>
            }
          />
        ) : (
          <EmptyState title={t('list.empty')} description={t('list.emptyHint')} />
        ))}
      {items.length > 0 && (
        <div aria-busy={isFetching}>
          <Table
            caption={t('list.found', { count: data?.total ?? 0 })}
            rows={items}
            rowKey={({ id }) => id}
            sort={{ columnId: sort, direction: order === 'asc' ? 'ascending' : 'descending' }}
            onSortChange={({ columnId, direction }) =>
              change({ sort: columnId, order: direction === 'ascending' ? 'asc' : 'desc' })
            }
            columns={[
              {
                id: 'choice',
                header: (
                  <input
                    type="checkbox"
                    className="questions-check"
                    aria-label={t('list.chooseAll')}
                    checked={chosen.length === items.length}
                    onChange={(event) => choose(items, event.target.checked)}
                  />
                ),
                cell: (question) => (
                  <input
                    type="checkbox"
                    className="questions-check"
                    aria-label={t('list.choose', { prompt: question.current.prompt })}
                    checked={chosenIds.has(question.id)}
                    onChange={(event) => choose([question], event.target.checked)}
                  />
                ),
              },
              {
                id: 'prompt',
                header: t('fields.prompt'),
                sortable: true,
                rowHeader: true,
                cell: (question) => (
                  <div className="questions-cell">
                    <Link
                      className="questions-link"
                      to={`/questions/${question.id}`}
                      state={{ list: `?${params}` }}
                    >
                      {question.current.prompt}
                    </Link>
                    <span className="questions-note">{describe(question)}</span>
                    {question.tags.length > 0 && (
                      <ul className="questions-tags" aria-label={t('fields.tags')}>
                        {question.tags.map(({ id, name }) => (
                          <li key={id}>{name}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ),
              },
              {
                id: 'difficulty',
                header: t('fields.difficulty'),
                sortable: true,
                cell: ({ current }) =>
                  current.difficulty ? t(`difficulty.${current.difficulty}`) : '—',
              },
              {
                id: 'status',
                header: t('fields.status'),
                cell: (question) => <QuestionStatus question={question} />,
              },
              {
                id: 'updatedAt',
                header: t('fields.updatedAt'),
                sortable: true,
                cell: ({ updatedAt }) => (
                  <span className="questions-date">{date.format(new Date(updatedAt))}</span>
                ),
              },
            ]}
          />
        </div>
      )}
      {pages > 1 && (
        <nav className="questions-pages" aria-label={t('list.pages')}>
          <Button disabled={page <= 1} onClick={() => change({ page: String(page - 1) })}>
            {t('list.previous')}
          </Button>
          <span>{t('list.page', { page, pages })}</span>
          <Button disabled={page >= pages} onClick={() => change({ page: String(page + 1) })}>
            {t('list.next')}
          </Button>
        </nav>
      )}
    </div>
  )
}
