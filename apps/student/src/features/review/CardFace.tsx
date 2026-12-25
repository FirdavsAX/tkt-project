import type { StudentCard } from '@exam-prep/contracts/learning-flashcards'
import { MultipleChoice } from '@exam-prep/ui/components'

/** Questions are written in the language of the exam, not of the interface. */
const questionLang = 'en'

/** A word or a term is set large. A longer text would not fit that way. */
const largeTextLength = 90

export function CardFace({
  card: { content },
  isOpen,
  chosen,
  onChoose,
}: {
  card: StudentCard
  isOpen: boolean
  /** The option picked on a question card. It helps to recall and is not saved. */
  chosen: string | null
  onChoose?: (optionKey: string) => void
}) {
  if (content.type === 'question') {
    return (
      <div className="review-question">
        {content.instruction && (
          <p className="review-text" lang={questionLang}>
            {content.instruction}
          </p>
        )}
        <MultipleChoice
          prompt={content.prompt}
          options={content.options.map(({ key, text }) => ({ id: key, text }))}
          value={chosen}
          onChange={onChoose}
          review={
            isOpen
              ? {
                  correctOptionId: content.correctOptionKey,
                  explanation: content.explanation || undefined,
                }
              : undefined
          }
          contentLang={questionLang}
        />
      </div>
    )
  }
  return (
    <div className="review-sides">
      <p
        className="review-text review-front"
        data-large={content.front.length <= largeTextLength || undefined}
        lang=""
      >
        {content.front}
      </p>
      {isOpen && (
        <div className="review-answer">
          <p className="review-text" lang="">
            {content.back}
          </p>
        </div>
      )}
    </div>
  )
}
