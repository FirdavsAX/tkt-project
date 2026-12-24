import { CheckboxField, Matching, MultipleChoice } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ItemForm, QuestionForm } from './form'

/** Questions are written in the language of the exam, not of the interface. */
const contentLang = 'en'

/** The question as a student sees it. The answers given here are not saved. */
export function QuestionPreview({
  form,
  answersShown = false,
}: {
  form: QuestionForm
  answersShown?: boolean
}) {
  const { t } = useTranslation('questions')
  const [showAnswers, setShowAnswers] = useState(answersShown)
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const options = form.options.map(({ localId, text }) => ({ id: localId, text }))
  const choose = (itemId: string, optionId: string) => setChosen({ ...chosen, [itemId]: optionId })
  const reviewOf = (item: ItemForm) =>
    showAnswers && options.some(({ id }) => id === item.correctOption)
      ? { correctOptionId: item.correctOption ?? '', explanation: item.explanation || undefined }
      : undefined

  return (
    <div className="questions-stack">
      {form.type === 'matching' ? (
        <Matching
          instructions={form.instruction}
          options={options}
          questions={form.items.map((item) => ({
            id: item.localId,
            prompt: item.prompt,
            review: reviewOf(item),
          }))}
          value={chosen}
          onChange={choose}
          contentLang={contentLang}
        />
      ) : (
        form.items.map((item) => (
          <div key={item.localId}>
            {form.instruction.trim() && (
              <p className="questions-instruction" lang={contentLang}>
                {form.instruction}
              </p>
            )}
            <MultipleChoice
              prompt={item.prompt}
              options={options}
              value={chosen[item.localId] ?? null}
              onChange={(optionId) => choose(item.localId, optionId)}
              review={reviewOf(item)}
              contentLang={contentLang}
            />
          </div>
        ))
      )}
      <CheckboxField
        label={t('preview.showAnswers')}
        checked={showAnswers}
        onChange={(event) => setShowAnswers(event.target.checked)}
      />
    </div>
  )
}
