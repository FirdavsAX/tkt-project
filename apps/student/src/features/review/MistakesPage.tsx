import { LoadMore, QueryContent } from '@exam-prep/app-core'
import type { Mistake } from '@exam-prep/contracts/learning-progress'
import { EmptyState, List } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../app/icons'
import { BackLink } from '../catalog/BackLink'
import { useMistakes } from './api'

/** Questions are written in the language of the exam, not of the interface. */
const questionLang = 'en'

/** Questions the student last answered wrong. Each opens to the answers and the explanation. */
export function MistakesPage() {
  const { t } = useTranslation('review')
  const query = useMistakes()
  return (
    <div className="review">
      <div>
        <BackLink to="/practice/cards">{t('title')}</BackLink>
        <h1>{t('mistakes.title')}</h1>
      </div>
      <QueryContent query={query}>
        {(mistakes) =>
          mistakes.length === 0 ? (
            <EmptyState title={t('mistakes.empty')} description={t('mistakes.emptyHint')} />
          ) : (
            <>
              <p className="review-note">{t('mistakes.hint')}</p>
              <List label={t('mistakes.title')}>
                {mistakes.map((mistake) => (
                  <MistakeRow key={mistake.questionId} mistake={mistake} />
                ))}
              </List>
              <LoadMore query={query} />
            </>
          )
        }
      </QueryContent>
    </div>
  )
}

function MistakeRow({ mistake }: { mistake: Mistake }) {
  const { t } = useTranslation('review')
  const { t: tUi } = useTranslation('ui')
  const textOf = (optionKey: string) =>
    mistake.options.find(({ key }) => key === optionKey)?.text ?? optionKey
  return (
    <li className="review-mistake">
      <details>
        <summary>
          <span className="review-text" lang={questionLang}>
            {mistake.prompt}
          </span>
        </summary>
        <div className="review-mistake-body">
          {mistake.instruction && (
            <p className="review-text review-note" lang={questionLang}>
              {mistake.instruction}
            </p>
          )}
          <p className="review-result" data-result="wrong">
            <Icon name="close" />
            <span className="ui-visually-hidden">{tUi('yourAnswer')}: </span>
            <span className="review-text" lang={questionLang}>
              {textOf(mistake.selectedOptionKey)}
            </span>
          </p>
          <p className="review-result" data-result="correct">
            <Icon name="check" />
            <span className="ui-visually-hidden">{tUi('correctAnswer')}: </span>
            <span className="review-text" lang={questionLang}>
              {textOf(mistake.correctOptionKey)}
            </span>
          </p>
          <p className="review-text" lang={questionLang}>
            {mistake.explanation}
          </p>
          {mistake.wrongCount > 1 && (
            <p className="review-note">{t('mistakes.times', { count: mistake.wrongCount })}</p>
          )}
        </div>
      </details>
    </li>
  )
}
