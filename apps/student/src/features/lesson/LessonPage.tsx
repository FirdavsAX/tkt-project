import { QueryContent, useApi, useUser } from '@exam-prep/app-core'
import { type LessonView, lessonViewSchema } from '@exam-prep/contracts/catalog'
import { EmptyState, LessonText } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { isMissing, useModule } from '../catalog/api'
import { BackLink } from '../catalog/BackLink'
import { ClosedPart } from '../catalog/ClosedPart'
import { Missing } from '../catalog/Missing'
import { ListRow, Rows } from '../catalog/Rows'
import { ReportIssue } from '../report-issue/ReportIssue'
import { LessonFiles } from './LessonFiles'
import { LessonVideo } from './LessonVideo'
import { saveLastLesson } from './progress'

export function LessonPage() {
  const { t } = useTranslation('lesson')
  const { lessonId } = useParams()
  const api = useApi()
  const query = useQuery({
    queryKey: ['catalog', 'lesson', lessonId],
    queryFn: () => api(lessonViewSchema, `/v1/catalog/lessons/${lessonId}`),
    // The server counts every request as an opened lesson. A closed one is asked for sooner, because
    // an admin may have opened the module meanwhile.
    staleTime: ({ state }) => (state.data?.paidContent ? 5 * 60_000 : 30_000),
  })
  if (isMissing(query.error)) return <Missing title={t('missing')} />
  return (
    <article className="catalog lesson">
      <QueryContent query={query}>
        {(lesson) => <LessonContent key={lesson.id} lesson={lesson} />}
      </QueryContent>
    </article>
  )
}

function LessonContent({ lesson }: { lesson: LessonView }) {
  const { t } = useTranslation('lesson')
  const userId = useUser().id
  const { id: lessonId, moduleId, video, paidContent } = lesson
  const { data: module } = useModule(moduleId)
  const place = module?.lessons.findIndex(({ id }) => id === lessonId) ?? -1
  const next = place < 0 ? undefined : module?.lessons[place + 1]

  useEffect(() => saveLastLesson(userId, { lessonId, moduleId }), [userId, lessonId, moduleId])

  return (
    <>
      <BackLink to={`/learn/modules/${moduleId}`}>{module?.title ?? t('module')}</BackLink>
      <h1>{lesson.title}</h1>
      {video && <LessonVideo key={video.key} videoKey={video.key} title={lesson.title} />}
      {paidContent ? (
        <PaidContent lessonId={lessonId} content={paidContent} hasVideo={video !== null} />
      ) : (
        <ClosedPart moduleId={moduleId}>{t('closed')}</ClosedPart>
      )}
      <footer className="catalog-section">
        {next && (
          <>
            <h2>{t('next')}</h2>
            <Rows>
              <ListRow index={0} to={`/learn/lessons/${next.id}`}>
                <span className="catalog-row-title">{next.title}</span>
              </ListRow>
            </Rows>
          </>
        )}
        <div className="lesson-report">
          <ReportIssue target={{ type: 'lesson', versionId: lesson.versionId }} />
        </div>
      </footer>
    </>
  )
}

function PaidContent({
  lessonId,
  content: { explanation, glossary, resources },
  hasVideo,
}: {
  lessonId: string
  content: NonNullable<LessonView['paidContent']>
  hasVideo: boolean
}) {
  const { t } = useTranslation('lesson')
  if (!hasVideo && !explanation && glossary.length === 0 && resources.length === 0) {
    return <EmptyState title={t('empty')} description={t('emptyHint')} />
  }
  return (
    <>
      {/* The methodist writes in any language, so none is claimed. */}
      {explanation && <LessonText markdown={explanation} contentLang="" />}
      {glossary.length > 0 && (
        <section className="catalog-section">
          <h2>{t('glossary')}</h2>
          <dl className="lesson-glossary">
            {glossary.map(({ term, definition }) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {resources.length > 0 && (
        <section className="catalog-section">
          <h2>{t('files.title')}</h2>
          <LessonFiles lessonId={lessonId} resources={resources} />
        </section>
      )}
    </>
  )
}
