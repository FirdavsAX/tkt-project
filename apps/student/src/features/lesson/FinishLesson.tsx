import type { LessonProgress } from '@exam-prep/contracts/learning-progress'
import { Button, useToast } from '@exam-prep/ui/components'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../app/icons'
import { MasteryNote } from '../catalog/MasteryNote'
import { useCompleteLesson } from './progress'

export function FinishLesson({
  lessonId,
  progress,
}: {
  lessonId: string
  /** Missing when it could not be loaded. The lesson can be finished anyway. */
  progress: LessonProgress | undefined
}) {
  const { t } = useTranslation('lesson')
  const toast = useToast()
  const complete = useCompleteLesson(lessonId)
  const place = useRef<HTMLDivElement>(null)

  return (
    <div className="lesson-finish" ref={place} role="status" tabIndex={-1}>
      {progress?.completedAt ? (
        <p className="lesson-finished">
          <Icon name="success" />
          {t('finished')}
        </p>
      ) : (
        <Button
          variant="primary"
          loading={complete.isPending}
          onClick={() =>
            complete.mutate(undefined, {
              // The button goes away, and the keyboard must not lose its place.
              onSuccess: () => place.current?.focus({ preventScroll: true }),
              onError: () => toast(t('finishFailed'), 'danger'),
            })
          }
        >
          {t('finish')}
        </Button>
      )}
      {progress?.mastery && <MasteryNote mastery={progress.mastery} />}
    </div>
  )
}
