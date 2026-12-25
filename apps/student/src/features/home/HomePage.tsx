import { QueryContent, useUser } from '@exam-prep/app-core'
import type { NextStep } from '@exam-prep/contracts/learning-progress'
import { buttonClass, EmptyState, Icon } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { StreakLink } from '../achievements/StreakLink'
import { useCourses } from '../catalog/api'
import { type Module, ModuleList } from '../catalog/ModuleList'
import { useNextSteps, useProgress } from '../catalog/progress'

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
  const steps = useNextSteps()
  const own = modules.filter(({ hasAccess }) => hasAccess)
  if (modules.length === 0) return <EmptyState title={t('empty')} description={t('emptyHint')} />
  return (
    <>
      <StreakLink />
      <section className="home-next" aria-busy={steps.isPending || undefined}>
        <QueryContent query={steps}>
          {({ steps: [first, ...others] }) =>
            first ? <MainStep step={first} others={others} modules={modules} /> : <NothingLeft />
          }
        </QueryContent>
      </section>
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

const reviewPath = '/practice/review'

/** The server chose it. It is the one main action of the screen. */
function MainStep({
  step,
  others,
  modules,
}: {
  step: NextStep
  others: NextStep[]
  modules: Module[]
}) {
  const { t } = useTranslation('home')
  const cards = others.find((other) => other.type === 'review_cards')
  const view = describe(step)

  function describe(step: NextStep) {
    if (step.type === 'review_cards') {
      const note = t('cardsDue', { value: step.dueCount })
      return { note, title: t('cards'), to: reviewPath, action: t('review') }
    }
    const note = modules.find(({ id }) => id === step.moduleId)?.title
    if (step.type === 'retake_test') {
      const to = `/practice/tests/${step.assessmentId}`
      return { note, title: step.title, to, action: t('retake') }
    }
    const actions = { continue_lesson: 'continue', start_lesson: 'start' }
    const to = `/learn/lessons/${step.lessonId}`
    return { note, title: step.title, to, action: t(actions[step.type]) }
  }

  return (
    <>
      {view.note && <p className="home-next-note">{view.note}</p>}
      <h2>{view.title}</h2>
      {step.type === 'retake_test' && (
        <p className="home-next-note">
          {t('bestResult', { ns: 'catalog', best: step.bestPercent, needed: step.masteryPercent })}
        </p>
      )}
      <div className="home-next-actions">
        <Link className={buttonClass('primary')} to={view.to}>
          {view.action}
          <Icon name="arrow" />
        </Link>
        {cards && (
          <Link className={buttonClass('quiet')} to={reviewPath}>
            {t('cardsDue', { value: cards.dueCount })}
          </Link>
        )}
      </div>
    </>
  )
}

function NothingLeft() {
  const { t } = useTranslation('home')
  const { data, isPending } = useProgress()
  if (isPending) return null
  // Without lessons there is nothing to be proud of yet.
  if (data?.modules.every(({ lessonCount }) => lessonCount === 0)) {
    return <h2>{t('noLessons')}</h2>
  }
  return (
    <>
      <h2>{t('allDone')}</h2>
      <p className="home-next-note">{t('allDoneHint')}</p>
    </>
  )
}
