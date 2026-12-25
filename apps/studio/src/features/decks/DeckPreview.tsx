import type { StudioDeck } from '@exam-prep/contracts/learning-flashcards'
import { Button, Dialog, MultipleChoice } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loaded } from '../lessons/parts'
import { useQuestion } from '../questions/api'

/** Questions are written in the language of the exam, not of the interface. */
const questionLang = 'en'

/** Goes through the cards as a student does. Nothing is saved. */
export function DeckPreview({
  cards,
  onClose,
}: {
  cards: StudioDeck['cards']
  onClose: () => void
}) {
  const { t } = useTranslation('decks')
  const [index, setIndex] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const content = cards[index]?.content
  const go = (to: number) => {
    if (to < 0 || to >= cards.length) return
    setIndex(to)
    setIsOpen(false)
  }
  return (
    <Dialog
      open
      title={t('preview.title')}
      onClose={onClose}
      actions={
        <>
          <Button aria-disabled={index === 0} onClick={() => go(index - 1)}>
            {t('preview.previous')}
          </Button>
          <Button aria-disabled={index === cards.length - 1} onClick={() => go(index + 1)}>
            {t('preview.next')}
          </Button>
          <Button variant="primary" aria-pressed={isOpen} onClick={() => setIsOpen(!isOpen)}>
            {t('preview.answer')}
          </Button>
        </>
      }
    >
      <div className="builder-stack">
        <p className="builder-note" role="status">
          {t('preview.place', { place: index + 1, count: cards.length })}
        </p>
        <div className="builder-card">
          {content?.type === 'text' && (
            <>
              <p className="builder-text" lang="">
                <strong>{content.front}</strong>
              </p>
              {isOpen && (
                <p className="builder-text" lang="">
                  {content.back}
                </p>
              )}
            </>
          )}
          {content?.type === 'question' && (
            <QuestionCard key={content.questionId} id={content.questionId} isOpen={isOpen} />
          )}
        </div>
      </div>
    </Dialog>
  )
}

function QuestionCard({ id, isOpen }: { id: string; isOpen: boolean }) {
  const query = useQuestion(id)
  const [chosen, setChosen] = useState<string | null>(null)
  return (
    <Loaded query={query}>
      {(question) => {
        const version =
          question.versions.find((item) => item.id === question.publishedVersionId) ??
          question.current
        return (
          <>
            {version.instruction && (
              <p className="builder-text" lang={questionLang}>
                {version.instruction}
              </p>
            )}
            <MultipleChoice
              prompt={version.prompt}
              options={version.options.map(({ key, text }) => ({ id: key, text }))}
              value={chosen}
              onChange={setChosen}
              review={
                isOpen && version.correctOptionKey
                  ? {
                      correctOptionId: version.correctOptionKey,
                      explanation: version.explanation || undefined,
                    }
                  : undefined
              }
              contentLang={questionLang}
            />
          </>
        )
      }}
    </Loaded>
  )
}
