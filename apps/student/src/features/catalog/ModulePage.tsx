import { QueryContent } from '@exam-prep/app-core'
import type { ModuleDetail } from '@exam-prep/contracts/catalog'
import { EmptyState, List, ListItem } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Icon } from '../../app/icons'
import { isMissing, useModule } from './api'
import { BackLink } from './BackLink'
import { ClosedPart } from './ClosedPart'
import { MasteryNote } from './MasteryNote'
import { Missing } from './Missing'
import { ModuleTitle } from './ModuleTitle'
import { ProgressBar } from './ProgressBar'
import { useProgress } from './progress'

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
  const { data } = useProgress()
  const progress = data?.modules.find(({ moduleId }) => moduleId === module.id)
  return (
    <>
      <h1>
        <ModuleTitle title={module.title} />
      </h1>
      {module.description && <p className="catalog-lead">{module.description}</p>}
      {progress && progress.lessonCount > 0 && (
        <div className="catalog-progress">
          <p className="catalog-lead catalog-counts">
            <span>
              {t('completedCount', { value: progress.completedCount, all: progress.lessonCount })}
            </span>
            {progress.testedCount > 0 && (
              <span>
                {t('masteredCount', { value: progress.masteredCount, all: progress.testedCount })}
              </span>
            )}
          </p>
          <ProgressBar
            label={t('completedLessons')}
            value={progress.completedCount}
            max={progress.lessonCount}
          />
        </div>
      )}
      {!module.hasAccess && <ClosedPart moduleId={module.id}>{t('moduleClosed')}</ClosedPart>}
      {module.lessons.length === 0 && (
        <EmptyState title={t('noLessons')} description={t('noLessonsHint')} />
      )}
      {groupByTopic(module).map(({ topic, lessons }) => (
        <section className="catalog-section" key={lessons[0]?.lesson.id}>
          {topic && <h2>{topic}</h2>}
          <List>
            {lessons.map(({ lesson, index }) => {
              const own = progress?.lessons.find(({ lessonId }) => lessonId === lesson.id)
              return (
                <ListItem
                  key={lesson.id}
                  start={
                    <span className="catalog-number" data-completed={!!own?.completedAt}>
                      {own?.completedAt ? (
                        <>
                          <Icon name="check" />
                          <span className="ui-visually-hidden">{t('completed')}</span>
                        </>
                      ) : (
                        <span aria-hidden="true">{index + 1}</span>
                      )}
                    </span>
                  }
                  title={<Link to={`/learn/lessons/${lesson.id}`}>{lesson.title}</Link>}
                  note={own?.mastery && <MasteryNote mastery={own.mastery} />}
                />
              )
            })}
          </List>
        </section>
      ))}
    </>
  )
}
