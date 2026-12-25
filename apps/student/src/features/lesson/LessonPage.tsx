import { QueryContent, useApi } from '@exam-prep/app-core'
import { type LessonView, lessonViewSchema } from '@exam-prep/contracts/catalog'
import { EmptyState, LessonText, List, ListItem } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { RowIcon } from '../../app/icons'
import { isMissing, useModule } from '../catalog/api'
import { BackLink } from '../catalog/BackLink'
import { ClosedPart } from '../catalog/ClosedPart'
import { Missing } from '../catalog/Missing'
import { ReportIssue } from '../report-issue/ReportIssue'
import { FinishLesson } from './FinishLesson'
import { LessonDecks } from './LessonDecks'
import { LessonFiles } from './LessonFiles'
import { LessonTests } from './LessonTests'
import { LessonVideo } from './LessonVideo'
import { useOpenLesson, useSavePosition } from './progress'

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
  const { id: lessonId, moduleId, video, paidContent } = lesson
  const { data: module } = useModule(moduleId)
  const place = module?.lessons.findIndex(({ id }) => id === lessonId) ?? -1
  const next = place < 0 ? undefined : module?.lessons[place + 1]

  const opened = useOpenLesson(lessonId)
  // The saved place belongs to the video of this visit, not to one that replaces it meanwhile.
  const [firstVideoKey] = useState(video?.key)
  const savePosition = useSavePosition(lessonId, video?.key)

  return (
    <>
      <BackLink to={`/learn/modules/${moduleId}`}>{module?.title ?? t('module')}</BackLink>
      <h1>{lesson.title}</h1>
      {video &&
        // The player takes its starting place only once, so it waits for the answer.
        (opened.isPending ? (
          <div className="lesson-video-loading" />
        ) : (
          <LessonVideo
            key={video.key}
            videoKey={video.key}
            title={lesson.title}
            startSeconds={(video.key === firstVideoKey && opened.data?.videoSeconds) || 0}
            onPosition={savePosition}
          />
        ))}
      {paidContent ? (
        <>
          <PaidContent lessonId={lessonId} content={paidContent} hasVideo={video !== null} />
          <LessonDecks lessonId={lessonId} moduleId={moduleId} />
          <LessonTests lessonId={lessonId} moduleId={moduleId} />
        </>
      ) : (
        <ClosedPart moduleId={moduleId}>{t('closed')}</ClosedPart>
      )}
      {!opened.isPending && <FinishLesson lessonId={lessonId} progress={opened.data} />}
      <footer className="catalog-section">
        {next && (
          <>
            <h2>{t('next')}</h2>
            <List>
              <ListItem
                start={<RowIcon name="learn" />}
                title={<Link to={`/learn/lessons/${next.id}`}>{next.title}</Link>}
              />
            </List>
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
