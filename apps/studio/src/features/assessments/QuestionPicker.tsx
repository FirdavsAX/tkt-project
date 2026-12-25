import { useApi } from '@exam-prep/app-core'
import { type Question, questionTypeSchema } from '@exam-prep/contracts/question-bank'
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SelectField,
  TextField,
} from '@exam-prep/ui/components'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type QuestionFilters,
  questionsPerPage,
  resolvePicked,
  useCollections,
  useFailureText,
  useQuestions,
  useTags,
  useTopics,
} from './api'
import { blockKey, type ChosenQuestion, difficulties } from './form'

const searchDelayMs = 300

type QuestionPickerProps = {
  moduleId: string
  /** Block keys that the test already has. */
  chosen: ReadonlySet<string>
  onAdd: (questions: ChosenQuestion[]) => void
  onClose: () => void
}

export function QuestionPicker({ moduleId, chosen, onAdd, onClose }: QuestionPickerProps) {
  const { t } = useTranslation('assessments')
  const api = useApi()
  const failureText = useFailureText()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<QuestionFilters>({
    moduleId,
    search: '',
    topicId: '',
    difficulty: '',
    type: '',
    collectionId: '',
    tagId: '',
    status: 'published',
  })
  const [page, setPage] = useState(0)
  // By block key, so a matching set is picked once and whole. Survives a change of filters.
  const [picked, setPicked] = useState<ReadonlyMap<string, Question>>(new Map())

  const topics = useTopics(moduleId)
  const collections = useCollections()
  const tags = useTags()
  const list = useQuestions(filters, page)

  function filter(changes: Partial<QuestionFilters>) {
    setFilters((current) => ({ ...current, ...changes }))
    setPage(0)
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => ({ ...current, search: search.trim() }))
      setPage(0)
    }, searchDelayMs)
    return () => clearTimeout(timer)
  }, [search])

  const add = useMutation({
    mutationFn: () => resolvePicked(api, [...picked.values()]),
    onSuccess: onAdd,
  })

  function toggle(questions: Question[], on: boolean) {
    const next = new Map(picked)
    for (const question of questions) {
      const key = blockKey(question)
      if (!on) next.delete(key)
      else if (!chosen.has(key) && !next.has(key)) next.set(key, question)
    }
    setPicked(next)
  }

  const select = (
    name: keyof QuestionFilters,
    label: string,
    options: { value: string; label: string }[],
  ) => (
    <SelectField
      label={label}
      value={filters[name]}
      onChange={(event) => filter({ [name]: event.target.value })}
    >
      {name !== 'status' && <option value="">{t('all')}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </SelectField>
  )

  function results() {
    if (list.isPending) return <LoadingState />
    if (list.isError) {
      return <ErrorState onRetry={() => void list.refetch()} retrying={list.isFetching} />
    }
    const { items, total } = list.data
    if (items.length === 0) {
      return <EmptyState title={t('noMatchesTitle')} description={t('noBankMatches')} />
    }
    const free = items.filter((question) => !chosen.has(blockKey(question)))
    const allPicked = free.length > 0 && free.every((question) => picked.has(blockKey(question)))
    const pages = Math.ceil(total / questionsPerPage)
    return (
      <>
        <div className="assessment-heading">
          <span className="assessment-muted">{t('found', { total })}</span>
          <Button
            variant="quiet"
            disabled={free.length === 0}
            onClick={() => toggle(free, !allPicked)}
          >
            {t(allPicked ? 'clearPage' : 'pickPage')}
          </Button>
        </div>
        <ul className="assessment-picker-list" aria-busy={list.isPlaceholderData}>
          {items.map((question) => {
            const key = blockKey(question)
            const present = chosen.has(key)
            return (
              <li key={question.id}>
                <label className="ui-checkbox">
                  <input
                    type="checkbox"
                    checked={present || picked.has(key)}
                    disabled={present}
                    onChange={(event) => toggle([question], event.target.checked)}
                  />
                  <span>
                    {question.current.prompt}{' '}
                    <span className="assessment-muted">
                      {[
                        topics.data?.find(({ id }) => id === question.current.topicId)?.title,
                        question.current.difficulty &&
                          t(`difficulties.${question.current.difficulty}`),
                        question.setId && t('matchingSet'),
                        present && t('alreadyChosen'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {pages > 1 && (
          <div className="assessment-pages">
            <Button disabled={page === 0} onClick={() => setPage(page - 1)}>
              {t('previousPage')}
            </Button>
            <span role="status">{t('pageOf', { page: page + 1, pages })}</span>
            <Button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
              {t('nextPage')}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <Dialog
      open
      title={t('addQuestions')}
      onClose={onClose}
      actions={
        <>
          <span className="assessment-muted" role="status">
            {t('pickedCount', { total: picked.size })}
          </span>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant="primary"
            disabled={picked.size === 0}
            loading={add.isPending}
            onClick={() => add.mutate()}
          >
            {t('addPicked')}
          </Button>
        </>
      }
    >
      <div className="assessment-picker">
        <p className="assessment-muted">{t('pickerHint')}</p>
        <TextField
          label={t('search')}
          type="search"
          maxLength={200}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="assessment-filters">
          {select(
            'topicId',
            t('topic'),
            (topics.data ?? []).map(({ id, title }) => ({ value: id, label: title })),
          )}
          {select(
            'difficulty',
            t('difficulty'),
            difficulties.map((value) => ({ value, label: t(`difficulties.${value}`) })),
          )}
          {select(
            'type',
            t('questionType'),
            questionTypeSchema.options.map((value) => ({
              value,
              label: t(`questionTypes.${value}`),
            })),
          )}
          {select(
            'collectionId',
            t('collection'),
            (collections.data ?? [])
              .filter((collection) => [null, moduleId].includes(collection.moduleId))
              .map(({ id, name }) => ({ value: id, label: name })),
          )}
          {select(
            'tagId',
            t('tag'),
            (tags.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
          )}
          {select(
            'status',
            t('status'),
            (['published', 'draft'] as const).map((value) => ({
              value,
              label: t(`questionStatuses.${value}`),
            })),
          )}
        </div>
        {add.isError && (
          <Notice tone="danger" announce>
            {failureText(add.error)}
          </Notice>
        )}
        {results()}
      </div>
    </Dialog>
  )
}
