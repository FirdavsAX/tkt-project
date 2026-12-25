import type { Question } from '@exam-prep/contracts/question-bank'
import { Badge } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'

const statusTone = { draft: 'neutral', published: 'success', archived: 'muted' } as const

export function QuestionStatus({ question }: { question: Question }) {
  const { t } = useTranslation('questions')
  const hasChanges = question.status === 'published' && question.current.publishedAt === null
  return (
    <span className="questions-status">
      <Badge tone={statusTone[question.status]}>{t(`status.${question.status}`)}</Badge>
      {hasChanges && <span className="questions-note">{t('status.changed')}</span>}
    </span>
  )
}
