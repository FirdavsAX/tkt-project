import { ApiError } from '@exam-prep/app-core'
import type { AssessmentPreview } from '@exam-prep/contracts/assessment-authoring'
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Matching,
  MultipleChoice,
} from '@exam-prep/ui/components'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePreview } from './api'
import { blocksOf } from './form'

/** Questions are written in English whatever the interface language is (decision 08). */
const contentLang = 'en'

const toOptions = (options: { key: string; text: string }[]) =>
  options.map(({ key, text }) => ({ id: key, text }))

/** One possible attempt, drawn by the server. Answers stay here and are never sent. */
export function Preview({ assessmentId, onClose }: { assessmentId: string; onClose: () => void }) {
  const { t } = useTranslation('assessments')
  const preview = usePreview(assessmentId)
  const heading = useRef<HTMLHeadingElement>(null)
  // The button that opened the preview is gone, so the heading takes focus.
  useEffect(() => heading.current?.focus(), [])

  function content() {
    if (preview.isPending) return <LoadingState />
    if (preview.isError) {
      const { error } = preview
      if (error instanceof ApiError && error.code === 'questions_unavailable') {
        return (
          <EmptyState
            title={t('previewUnavailableTitle')}
            description={t('previewUnavailableDescription')}
          />
        )
      }
      return <ErrorState onRetry={() => void preview.refetch()} retrying={preview.isFetching} />
    }
    // A new draw starts with no answers.
    return <PreviewContent key={preview.dataUpdatedAt} preview={preview.data} />
  }

  return (
    <div className="assessment-page">
      <div className="assessment-bar">
        <h1 ref={heading} tabIndex={-1}>
          {preview.data ? t('previewOf', { title: preview.data.title }) : t('preview')}
        </h1>
        <div className="assessment-actions">
          {preview.data && (
            <Button loading={preview.isFetching} onClick={() => void preview.refetch()}>
              {t('drawAgain')}
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            {t('closePreview')}
          </Button>
        </div>
      </div>
      {content()}
    </div>
  )
}

function PreviewContent({ preview }: { preview: AssessmentPreview }) {
  const { t } = useTranslation('assessments')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const answer = (questionId: string, key: string) =>
    setAnswers((current) => ({ ...current, [questionId]: key }))

  const { questionCount, timeLimitMinutes, passScore, passPercent } = preview
  const { attemptLimit, attemptWindowHours } = preview
  const facts = [
    t('facts.questions', { total: preview.questions.length }),
    timeLimitMinutes === null
      ? t('facts.noTimeLimit')
      : t('facts.timeLimit', { minutes: timeLimitMinutes }),
    passScore !== null && t('facts.points', { points: passScore, total: questionCount }),
    passPercent !== null && t('facts.percent', { percent: passPercent }),
    attemptLimit === null
      ? t('facts.noAttemptLimit')
      : t('facts.attempts', { attempts: attemptLimit, hours: attemptWindowHours }),
  ].filter((fact) => fact !== false)
  const blocks = blocksOf(
    preview.questions.map((question) => ({ ...question, id: question.questionId })),
  )

  return (
    <>
      <p className="assessment-muted">{t('previewHint')}</p>
      {preview.description && <p className="assessment-description">{preview.description}</p>}
      <ul className="assessment-facts">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <div className="assessment-preview">
        {blocks.map(({ key, start, questions }) => {
          const [first] = questions
          if (!first) return null
          return first.type === 'matching' ? (
            <Matching
              key={key}
              instructions={first.instruction ?? ''}
              options={toOptions(first.options)}
              questions={questions}
              value={answers}
              onChange={answer}
              startNumber={start}
              contentLang={contentLang}
            />
          ) : (
            <div key={key}>
              {first.instruction && <p lang={contentLang}>{first.instruction}</p>}
              <MultipleChoice
                prompt={first.prompt}
                options={toOptions(first.options)}
                value={answers[first.id] ?? null}
                onChange={(option) => answer(first.id, option)}
                number={start}
                contentLang={contentLang}
              />
            </div>
          )
        })}
      </div>
    </>
  )
}
