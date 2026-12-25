import { useApi } from '@exam-prep/app-core'
import { studentAssessmentListSchema } from '@exam-prep/contracts/assessment-attempts'
import { List, ListItem } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RowIcon } from '../../app/icons'

/** An extra to the lesson, so it stays away when there is nothing or it did not load. */
export function LessonTests({ lessonId, moduleId }: { lessonId: string; moduleId: string }) {
  const { t } = useTranslation('lesson')
  const api = useApi()
  const { data } = useQuery({
    queryKey: ['catalog', 'lesson-tests', lessonId],
    queryFn: () =>
      api(
        studentAssessmentListSchema,
        `/v1/assessment/assessments?moduleId=${moduleId}&lessonId=${lessonId}`,
      ),
  })
  if (!data || data.assessments.length === 0) return null
  return (
    <section className="catalog-section">
      <h2>{t('tests')}</h2>
      <List>
        {data.assessments.map(({ id, title, questionCount }) => (
          <ListItem
            key={id}
            start={<RowIcon name="practice" />}
            title={<Link to={`/practice/tests/${id}`}>{title}</Link>}
            note={t('questions', { value: questionCount })}
          />
        ))}
      </List>
    </section>
  )
}
