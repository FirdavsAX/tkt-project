import type { Question } from '@exam-prep/contracts/question-bank'
import { useTranslation } from 'react-i18next'

export function QuestionStatus({ question }: { question: Question }) {
  const { t } = useTranslation('questions')
  const hasChanges = question.status === 'published' && question.current.publishedAt === null
  return (
    <span className="questions-status">
      <span className="questions-badge" data-status={question.status}>
        {t(`status.${question.status}`)}
      </span>
      {hasChanges && <span className="questions-note">{t('status.changed')}</span>}
    </span>
  )
}
