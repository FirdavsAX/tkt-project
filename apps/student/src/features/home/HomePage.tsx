import { QueryContent, useUser } from '@exam-prep/app-core'
import { buttonClass, EmptyState, Icon } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useCourses, useModule } from '../catalog/api'
import { type Module, ModuleList } from '../catalog/ModuleList'
import { readLastLesson } from '../lesson/progress'

export function HomePage() {
  const { t } = useTranslation('home')
  const { name } = useUser()
  const courses = useCourses()
  return (
    <div className="catalog">
      <h1>{t('hello', { name })}</h1>
      <QueryContent query={courses}>
        {(data) => <HomeContent modules={data.courses.flatMap(({ modules }) => modules)} />}
      </QueryContent>
    </div>
  )
}

function HomeContent({ modules }: { modules: Module[] }) {
  const { t } = useTranslation('home')
  const last = readLastLesson(useUser().id)
  const own = modules.filter(({ hasAccess }) => hasAccess)
  // Modules come in the recommended order, so a new student starts with the first one they own.
  const module = modules.find(({ id }) => id === last?.moduleId) ?? own[0] ?? modules[0]
  if (!module) return <EmptyState title={t('empty')} description={t('emptyHint')} />
  return (
    <>
      <NextStep module={module} lastLessonId={last?.lessonId} />
      <section className="catalog-section">
        <h2>{t(own.length > 0 ? 'ownModules' : 'modules')}</h2>
        <ModuleList modules={own.length > 0 ? own : modules} />
        {own.length > 0 && own.length < modules.length && (
          <Link className={`${buttonClass('quiet')} home-all`} to="/learn">
            {t('allModules')}
          </Link>
        )}
      </section>
    </>
  )
}

/** The one main action of the screen. */
function NextStep({ module, lastLessonId }: { module: Module; lastLessonId: string | undefined }) {
  const { t } = useTranslation('home')
  const query = useModule(module.id)
  return (
    <section className="home-next" aria-busy={query.isPending || undefined}>
      <QueryContent query={query}>
        {({ lessons }) => {
          const last = lessons.find(({ id }) => id === lastLessonId)
          const lesson = last ?? lessons[0]
          return (
            <>
              <p className="home-next-module">{module.title}</p>
              <h2>{lesson?.title ?? t('noLessons')}</h2>
              {lesson && (
                <Link className={buttonClass('primary')} to={`/learn/lessons/${lesson.id}`}>
                  {t(last ? 'continue' : 'start')}
                  <Icon name="arrow" />
                </Link>
              )}
            </>
          )
        }}
      </QueryContent>
    </section>
  )
}
