import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'

export type QuestionOption = { id: string; text: string }

/** Pass it only when the server has released the answers. During a mock exam it has not. */
export type AnswerReview = { correctOptionId: string; explanation?: string | undefined }

type Result = 'correct' | 'wrong' | undefined

const letterOf = (index: number) => String.fromCharCode(65 + index)

function resultOf(optionId: string, value: string | null, review?: AnswerReview): Result {
  if (!review) return undefined
  if (optionId === review.correctOptionId) return 'correct'
  return optionId === value ? 'wrong' : undefined
}

function Prompt({
  number,
  text,
  lang,
}: {
  number: number | undefined
  text: string
  lang: string
}) {
  return (
    <legend className="ui-question-prompt">
      {number !== undefined && <span className="ui-question-number">{number}.</span>}
      <span lang={lang}>{text}</span>
    </legend>
  )
}

function ResultLabel({ result, text }: { result: Result; text: string }) {
  return (
    <span className="ui-result" data-result={result}>
      {result && <Icon name={result === 'correct' ? 'check' : 'close'} />}
      {text}
    </span>
  )
}

function Explanation({ text, lang }: { text: string | undefined; lang: string }) {
  const { t } = useTranslation('ui')
  if (!text) return null
  return (
    <div className="ui-explanation">
      <p className="ui-explanation-title">{t('explanation')}</p>
      <p lang={lang}>{text}</p>
    </div>
  )
}

type MultipleChoiceProps = {
  prompt: string
  options: QuestionOption[]
  /** Chosen option id. */
  value: string | null
  /** Without it, or with `review`, the answer is locked. */
  onChange?: ((optionId: string) => void) | undefined
  number?: number
  review?: AnswerReview | undefined
  /** Language the methodist wrote in. It can differ from the interface language. */
  contentLang: string
}

/** Used by the student app and by the Studio preview, so both show the same question. */
export function MultipleChoice({
  prompt,
  options,
  value,
  onChange,
  number,
  review,
  contentLang,
}: MultipleChoiceProps) {
  const { t } = useTranslation('ui')
  const name = useId()
  const locked = !onChange || review !== undefined
  return (
    <fieldset className="ui-question">
      <Prompt number={number} text={prompt} lang={contentLang} />
      <div className="ui-choices">
        {options.map((option, index) => {
          const chosen = option.id === value
          const result = resultOf(option.id, value, review)
          return (
            <label key={option.id} className="ui-choice" data-result={result}>
              <input
                type="radio"
                name={name}
                checked={chosen}
                disabled={locked}
                onChange={() => onChange?.(option.id)}
              />
              {/* The spaces keep the parts apart in the name a screen reader says. */}
              <span className="ui-lozenge">{letterOf(index)}</span>{' '}
              <span className="ui-choice-text" lang={contentLang}>
                {option.text}
              </span>{' '}
              {result === 'correct' && (
                <ResultLabel
                  result="correct"
                  text={chosen ? t('yourAnswerCorrect') : t('correctAnswer')}
                />
              )}
              {result === 'wrong' && <ResultLabel result="wrong" text={t('yourAnswer')} />}
            </label>
          )
        })}
      </div>
      {review && value === null && <ResultLabel result={undefined} text={t('notAnswered')} />}
      <Explanation text={review?.explanation} lang={contentLang} />
    </fieldset>
  )
}

type MatchingProps = {
  instructions: string
  /** Shared by every question of the set. One option may answer several questions. */
  options: QuestionOption[]
  questions: { id: string; prompt: string; review?: AnswerReview | undefined }[]
  /** Chosen option id by question id. */
  value: Readonly<Record<string, string | undefined>>
  onChange?: ((questionId: string, optionId: string) => void) | undefined
  /** Number of the first question. A set takes as many numbers as it has questions. */
  startNumber?: number
  contentLang: string
}

/** Used by the student app and by the Studio preview, so both show the same set. */
export function Matching({
  instructions,
  options,
  questions,
  value,
  onChange,
  startNumber = 1,
  contentLang,
}: MatchingProps) {
  const { t } = useTranslation('ui')
  const id = useId()
  return (
    <section className="ui-matching" aria-labelledby={`${id}-instructions`}>
      <p className="ui-matching-instructions" id={`${id}-instructions`} lang={contentLang}>
        {instructions}
      </p>
      <div className="ui-matching-layout">
        <ul className="ui-matching-options" aria-label={t('options')}>
          {options.map((option, index) => (
            <li key={option.id}>
              <span className="ui-matching-letter">{letterOf(index)}</span>
              <span className="ui-choice-text" lang={contentLang}>
                {option.text}
              </span>
            </li>
          ))}
        </ul>
        <div className="ui-matching-questions">
          {questions.map((question, index) => (
            <MatchingQuestion
              key={question.id}
              name={`${id}-${question.id}`}
              number={startNumber + index}
              prompt={question.prompt}
              options={options}
              value={value[question.id] ?? null}
              onChange={onChange && ((optionId) => onChange(question.id, optionId))}
              review={question.review}
              contentLang={contentLang}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function MatchingQuestion({
  name,
  number,
  prompt,
  options,
  value,
  onChange,
  review,
  contentLang,
}: MultipleChoiceProps & { name: string }) {
  const { t } = useTranslation('ui')
  const locked = !onChange || review !== undefined
  const describe = (optionId: string) => {
    const index = options.findIndex((option) => option.id === optionId)
    const option = options[index]
    return option ? `${letterOf(index)}. ${option.text}` : ''
  }
  return (
    <fieldset className="ui-question">
      <Prompt number={number} text={prompt} lang={contentLang} />
      <div className="ui-letters">
        {options.map((option, index) => (
          <label
            key={option.id}
            className="ui-letter"
            data-result={resultOf(option.id, value, review)}
          >
            <input
              type="radio"
              name={name}
              lang={contentLang}
              aria-label={describe(option.id)}
              checked={option.id === value}
              disabled={locked}
              onChange={() => onChange?.(option.id)}
            />
            <span className="ui-lozenge">{letterOf(index)}</span>
          </label>
        ))}
      </div>
      {/* Repeats the chosen text, because on a phone the option list may be off screen. */}
      <div className="ui-matching-answer">
        {!review && value !== null && <span lang={contentLang}>{describe(value)}</span>}
        {review && value === null && <ResultLabel result={undefined} text={t('notAnswered')} />}
        {review && value !== null && value !== review.correctOptionId && (
          <ResultLabel result="wrong" text={`${t('yourAnswer')}: ${describe(value)}`} />
        )}
        {review && (
          <ResultLabel
            result="correct"
            text={`${t(value === review.correctOptionId ? 'yourAnswerCorrect' : 'correctAnswer')}: ${describe(review.correctOptionId)}`}
          />
        )}
      </div>
      <Explanation text={review?.explanation} lang={contentLang} />
    </fieldset>
  )
}
