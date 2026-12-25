import { QueryContent, useUser } from '@exam-prep/app-core'
import type { ModuleDetail } from '@exam-prep/contracts/catalog'
import { EmptyState } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { readLastLesson } from '../lesson/progress'
import { isMissing, useModule } from './api'
import { BackLink } from './BackLink'
import { ClosedPart } from './ClosedPart'
import { Missing } from './Missing'
import { ListRow, Rows } from './Rows'

export function ModulePage() {
  const { t } = useTranslation('catalog')
  const { moduleId } = useParams()
  const query = useModule(moduleId)
  if (isMissing(query.error)) return <Missing title={t('moduleMissing')} />
  return (
    <div className="catalog">
      <BackLink to="/learn">{t('allModules')}</BackLink>
      <QueryContent query={query}>{(module) => <ModuleContent module={module} />}</QueryContent>
    </div>
  )
}

type Lesson = ModuleDetail['lessons'][number]

/** Neighbours with the same topic share one heading, and the methodist's order stays as it is. */
function groupByTopic({ lessons, topics }: ModuleDetail) {
  const groups: { topic: string | undefined; lessons: { lesson: Lesson; index: number }[] }[] = []
  lessons.forEach((lesson, index) => {
    const topic = topics.find(({ id }) => id === lesson.topicId)?.title
    const last = groups.at(-1)
    if (last && last.topic === topic) last.lessons.push({ lesson, index })
    else groups.push({ topic, lessons: [{ lesson, index }] })
  })
  return groups
}

function ModuleContent({ module }: { module: ModuleDetail }) {
  const { t } = useTranslation('catalog')
  const last = readLastLesson(useUser().id)
  return (
    <>
      <h1>{module.title}</h1>
      {module.description && <p className="catalog-lead">{module.description}</p>}
      {!module.hasAccess && <ClosedPart moduleId={module.id}>{t('moduleClosed')}</ClosedPart>}
      {module.lessons.length === 0 && (
        <EmptyState title={t('noLessons')} description={t('noLessonsHint')} />
      )}
      {groupByTopic(module).map(({ topic, lessons }) => (
        <section className="catalog-section" key={lessons[0]?.lesson.id}>
          {topic && <h2>{topic}</h2>}
          <Rows>
            {lessons.map(({ lesson, index }) => {
              const current = lesson.id === last?.lessonId
              return (
                <ListRow
                  key={lesson.id}
                  index={index}
                  to={`/learn/lessons/${lesson.id}`}
                  current={current}
                  leading={
                    <span className="catalog-number" aria-hidden="true">
                      {index + 1}
                    </span>
                  }
                >
                  <span className="catalog-row-title">{lesson.title}</span>
                  {current && <span className="ui-visually-hidden">, {t('current')}</span>}
                </ListRow>
              )
            })}
          </Rows>
        </section>
      ))}
    </>
  )
}
