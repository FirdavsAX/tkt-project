import type { AssessmentKind } from '@exam-prep/contracts/assessment-authoring'
import { Badge, Button, EmptyState, IconButton } from '@exam-prep/ui/components'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useTopics } from './api'
import { type Block, blockKey, blocksOf, type ChosenQuestion, moveBlock } from './form'
import { QuestionPicker } from './QuestionPicker'
import { statusTone } from './shared'

type QuestionListProps = {
  kind: AssessmentKind
  moduleId: string
  questions: readonly ChosenQuestion[]
  onChange: (questions: readonly ChosenQuestion[]) => void
}

export function QuestionList({ kind, moduleId, questions, onChange }: QuestionListProps) {
  const { t } = useTranslation('assessments')
  const headingId = useId()
  const [picking, setPicking] = useState(false)
  const [dragged, setDragged] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const topics = useTopics(moduleId)
  const blocks = blocksOf(questions)

  function move(from: number, to: number) {
    if (to < 0 || to >= blocks.length || from === to) return
    onChange(moveBlock(questions, from, to))
    setAnnouncement(t('moved', { position: to + 1, total: blocks.length }))
  }

  const detailsOf = ({ topicId, difficulty }: ChosenQuestion) =>
    [
      topics.data?.find((topic) => topic.id === topicId)?.title,
      difficulty && t(`difficulties.${difficulty}`),
    ]
      .filter(Boolean)
      .join(', ')

  return (
    <section className="assessment-section" aria-labelledby={headingId}>
      <div className="assessment-heading">
        <h2 id={headingId}>{t('questions')}</h2>
        <span className="assessment-muted">{t('chosenCount', { total: questions.length })}</span>
        <Button onClick={() => setPicking(true)}>{t('addQuestions')}</Button>
      </div>
      <p className="assessment-muted">{t(`questionsHints.${kind}`)}</p>
      <p className="ui-visually-hidden" role="status">
        {announcement}
      </p>
      {blocks.length === 0 ? (
        <EmptyState title={t('noQuestionsTitle')} description={t('noQuestionsDescription')} />
      ) : (
        <ol className="assessment-questions">
          {blocks.map((block, index) => (
            <li
              key={block.key}
              draggable
              data-dragged={dragged === index || undefined}
              onDragStart={() => setDragged(index)}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (dragged !== null) event.preventDefault()
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (dragged !== null) move(dragged, index)
                setDragged(null)
              }}
            >
              <BlockText block={block} detailsOf={detailsOf} />
              <div className="assessment-question-actions">
                <span className="assessment-up">
                  <IconButton
                    icon="arrow"
                    label={t('moveUp', { number: block.start })}
                    aria-disabled={index === 0 || undefined}
                    onClick={() => move(index, index - 1)}
                  />
                </span>
                <IconButton
                  icon="arrow"
                  label={t('moveDown', { number: block.start })}
                  aria-disabled={index === blocks.length - 1 || undefined}
                  onClick={() => move(index, index + 1)}
                />
                <IconButton
                  icon="close"
                  label={t('remove', { number: block.start })}
                  onClick={() => {
                    onChange(questions.filter((question) => blockKey(question) !== block.key))
                    setAnnouncement(t('removed', { number: block.start }))
                  }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
      {picking && (
        <QuestionPicker
          moduleId={moduleId}
          chosen={new Set(blocks.map(({ key }) => key))}
          onAdd={(added) => {
            const present = new Set(questions.map(({ id }) => id))
            onChange([...questions, ...added.filter(({ id }) => !present.has(id))])
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </section>
  )
}

function BlockText({
  block: { setId, start, questions },
  detailsOf,
}: {
  block: Block<ChosenQuestion>
  detailsOf: (question: ChosenQuestion) => string
}) {
  const { t } = useTranslation('assessments')
  return (
    <div className="assessment-question-text">
      {setId && <span className="assessment-muted">{t('matchingSet')}</span>}
      {questions.map((question, index) => (
        <div key={question.id}>
          <p>
            <span className="assessment-muted">{start + index}.</span> {question.prompt}
          </p>
          <p className="assessment-muted">
            {detailsOf(question)}{' '}
            {question.status !== 'published' && (
              <Badge tone={statusTone[question.status]}>
                {t(`questionStatuses.${question.status}`)}
              </Badge>
            )}
          </p>
        </div>
      ))}
    </div>
  )
}
