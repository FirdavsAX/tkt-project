import type { QuestionVersion } from '@exam-prep/contracts/question-bank'
import {
  Button,
  Dialog,
  ErrorState,
  LoadingState,
  SelectField,
  Table,
} from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDateFormat, useQuestion, useTopicTitles } from './api'
import { versionToForm } from './form'
import { QuestionPreview } from './QuestionPreview'

/** Each question of a set has its own versions, so a set first asks which question to show. */
export function VersionHistory({ questions }: { questions: { id: string; prompt: string }[] }) {
  const { t } = useTranslation('questions')
  const [chosenId, setChosenId] = useState('')
  const shown = questions.find(({ id }) => id === chosenId) ?? questions[0]
  if (!shown) return null
  return (
    <section className="questions-stack">
      <h2>{t('history.title')}</h2>
      {questions.length > 1 && (
        <SelectField
          label={t('history.question')}
          value={shown.id}
          onChange={(event) => setChosenId(event.target.value)}
        >
          {questions.map(({ id, prompt }, index) => (
            <option key={id} value={id}>
              {index + 1}. {prompt}
            </option>
          ))}
        </SelectField>
      )}
      <Versions key={shown.id} questionId={shown.id} />
    </section>
  )
}

function Versions({ questionId }: { questionId: string }) {
  const { t } = useTranslation('questions')
  const { data: question, isError, isFetching, refetch } = useQuestion(questionId)
  const topicTitles = useTopicTitles(question ? [question.moduleId] : [])
  const date = useDateFormat({ hour: '2-digit', minute: '2-digit' })
  const [openId, setOpenId] = useState<string | null>(null)

  if (!question) {
    if (isError) return <ErrorState onRetry={() => void refetch()} retrying={isFetching} />
    return <LoadingState />
  }

  const nameOf = ({ versionNumber }: QuestionVersion) =>
    t('history.version', { number: versionNumber })
  const stateOf = (version: QuestionVersion) => {
    if (!version.publishedAt) return t('history.draft')
    if (version.id === question.publishedVersionId) return t('history.latest')
    return t('history.old')
  }
  const open = question.versions.find(({ id }) => id === openId)
  const facts = open && [
    [t('fields.topic'), open.topicId && topicTitles.get(open.topicId)],
    [t('fields.difficulty'), open.difficulty && t(`difficulty.${open.difficulty}`)],
    [t('fields.source'), open.source && (open.source.title ?? open.source.author)],
  ]

  return (
    <>
      <Table
        caption={t('history.caption')}
        rows={question.versions}
        rowKey={({ id }) => id}
        columns={[
          { id: 'version', header: t('history.number'), cell: nameOf, rowHeader: true },
          { id: 'state', header: t('fields.status'), cell: stateOf },
          {
            id: 'published',
            header: t('history.publishedAt'),
            cell: ({ publishedAt }) => (publishedAt ? date.format(new Date(publishedAt)) : '—'),
          },
          {
            id: 'open',
            header: (
              <span className="questions-hidden">
                <span className="ui-visually-hidden">{t('history.view')}</span>
              </span>
            ),
            align: 'end',
            cell: (version) => (
              <Button
                variant="quiet"
                aria-label={`${t('history.view')}: ${nameOf(version)}`}
                onClick={() => setOpenId(version.id)}
              >
                {t('history.view')}
              </Button>
            ),
          },
        ]}
      />
      <Dialog open={!!open} title={open ? nameOf(open) : ''} onClose={() => setOpenId(null)}>
        {open && (
          <div className="questions-stack">
            <dl className="questions-facts">
              {facts?.map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <QuestionPreview form={versionToForm(question, open)} answersShown />
          </div>
        )}
      </Dialog>
    </>
  )
}
