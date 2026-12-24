import { ApiError } from '@exam-prep/app-core'
import { buttonClass, EmptyState, ErrorState, LoadingState } from '@exam-prep/ui/components'
import { type ReactNode, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { useQuestion, useQuestionSet } from './api'
import { emptyForm, type QuestionType, questionToForm, setToForm } from './form'
import { QuestionEditor } from './QuestionEditor'
import { VersionHistory } from './VersionHistory'

function BackToList() {
  const { t } = useTranslation('questions')
  const { state } = useLocation()
  const list = typeof state?.list === 'string' ? state.list : ''
  return (
    <Link className="questions-back" to={`/questions${list}`}>
      {t('editor.back')}
    </Link>
  )
}

const Page = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="questions-stack">
    <BackToList />
    <h1>{title}</h1>
    {children}
  </div>
)

export function NewQuestionPage() {
  const [params] = useSearchParams()
  const type = params.get('type') === 'matching' ? 'matching' : 'multiple_choice'
  return <NewQuestion key={type} type={type} />
}

function NewQuestion({ type }: { type: QuestionType }) {
  const { t } = useTranslation('questions')
  const [form] = useState(() => emptyForm(type))
  return (
    <Page title={t(`editor.new.${type}`)}>
      <QuestionEditor saved={form} questions={[]} setId={null} />
    </Page>
  )
}

export function QuestionPage() {
  const { t } = useTranslation('questions')
  const { id = '' } = useParams()
  const question = useQuestion(id)
  const setId = question.data?.setId
  const set = useQuestionSet(setId)
  const form = useMemo(() => {
    if (set.data) return setToForm(set.data)
    return question.data && !question.data.setId ? questionToForm(question.data) : undefined
  }, [question.data, set.data])

  const title = t(`editor.edit.${question.data?.type ?? 'multiple_choice'}`)
  const error = question.error ?? set.error
  if (form && question.data) {
    const questions = set.data?.questions ?? [question.data]
    return (
      <Page title={title}>
        <QuestionEditor
          key={setId ?? id}
          saved={form}
          questions={questions}
          setId={setId ?? null}
        />
        <VersionHistory
          key={`history-${id}`}
          questions={questions.map((item) => ({ id: item.id, prompt: item.current.prompt }))}
        />
      </Page>
    )
  }
  if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
    return (
      <Page title={title}>
        <EmptyState
          title={t('editor.notFound')}
          action={
            <Link className={buttonClass()} to="/questions">
              {t('editor.back')}
            </Link>
          }
        />
      </Page>
    )
  }
  return (
    <Page title={title}>
      {error ? (
        <ErrorState
          onRetry={() => void (question.error ? question.refetch() : set.refetch())}
          retrying={question.isFetching || set.isFetching}
        />
      ) : (
        <LoadingState />
      )}
    </Page>
  )
}
