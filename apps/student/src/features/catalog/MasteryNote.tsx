import type { Mastery } from '@exam-prep/contracts/learning-progress'
import { Badge } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'

/** Mastery is separate from completion. Nothing is shown before the first test. */
export function MasteryNote({
  mastery: { isMastered, bestPercent, masteryPercent },
}: {
  mastery: Mastery
}) {
  const { t } = useTranslation('catalog')
  if (isMastered) return <Badge tone="success">{t('mastered')}</Badge>
  if (bestPercent === null) return null
  return t('bestResult', { best: bestPercent, needed: masteryPercent })
}
