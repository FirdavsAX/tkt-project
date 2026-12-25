import type { LessonView } from '@exam-prep/contracts/catalog'
import { LessonText, Notice } from '@exam-prep/ui/components'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { useDecks, useLessonPreview, useTests } from './api'
import { FileLink } from './LessonFiles'
import { Loaded } from './parts'
import { VideoPlayer } from './VideoPlayer'

/** The saved lesson as a student with access sees it. */
export function LessonPreviewPage() {
  const { t } = useTranslation('lessons')
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const versionId = params.get('version')
  const query = useLessonPreview(id, versionId)
  return (
    <div className="builder-stack builder-reading">
      <Link className="builder-back" to={`/lessons/${id}`}>
        {t('preview.back')}
      </Link>
      <h1>{query.data?.title ?? t('actions.preview')}</h1>
      <Notice>{t(versionId ? 'preview.oldNote' : 'preview.note')}</Notice>
      <Loaded query={query}>{(lesson) => <Preview lesson={lesson} />}</Loaded>
    </div>
  )
}

function Preview({ lesson }: { lesson: LessonView }) {
  const { t } = useTranslation('lessons')
  const content = lesson.paidContent
  return (
    <>
      {lesson.video ? (
        <VideoPlayer videoKey={lesson.video.key} title={lesson.title} />
      ) : (
        <p className="builder-note">{t('preview.noVideo')}</p>
      )}
      {content?.explanation && <LessonText markdown={content.explanation} contentLang="" />}
      {content && content.glossary.length > 0 && (
        <Part title={t('fields.glossary')}>
          <dl className="builder-glossary">
            {content.glossary.map(({ term, definition }, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes here, and a term can repeat
              <div key={index}>
                <dt>{term}</dt>
                <dd>{definition}</dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
      {content && content.resources.length > 0 && (
        <Part title={t('fields.files')}>
          <ul className="builder-list">
            {content.resources.map((resource) => (
              <li key={resource.id}>
                <FileLink resource={resource} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      <PublishedLinks lesson={lesson} />
    </>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="builder-stack">
    <h2>{title}</h2>
    {children}
  </section>
)

/** Students see only published tests and decks. */
function PublishedLinks({ lesson }: { lesson: LessonView }) {
  const { t } = useTranslation('lessons')
  const tests = useTests(lesson.moduleId)
  const decks = useDecks(lesson.moduleId)
  const titles = (items: { id: string; title: string; status: string }[]) => {
    const visible = items.filter(({ status }) => status === 'published')
    if (visible.length === 0) return <p className="builder-note">{t('preview.nothing')}</p>
    return (
      <ul className="builder-list">
        {visible.map(({ id, title }) => (
          <li key={id}>{title}</li>
        ))}
      </ul>
    )
  }
  return (
    <>
      <Part title={t('tests.title')}>
        <Loaded query={tests}>
          {({ assessments }) =>
            titles(assessments.filter(({ lessonId }) => lessonId === lesson.id))
          }
        </Loaded>
      </Part>
      <Part title={t('decks.title')}>
        <Loaded query={decks}>
          {(data) => titles(data.decks.filter(({ lessonIds }) => lessonIds.includes(lesson.id)))}
        </Loaded>
      </Part>
    </>
  )
}
