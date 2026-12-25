import { QueryContent, useUser } from '@exam-prep/app-core'
import type { NextStep } from '@exam-prep/contracts/learning-progress'
import { buttonClass, EmptyState, List, ListItem } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon, RowIcon } from '../../app/icons'
import { StreakLink } from '../achievements/StreakLink'
import { useCourses } from '../catalog/api'
import { type Module, ModuleList } from '../catalog/ModuleList'
import { useNextSteps, useProgress } from '../catalog/progress'
import { AttemptRow } from '../tests/AttemptRow'
import { useRecentAttempts } from '../tests/api'

export function HomePage() {
  const { t } = useTranslation('home')
  const { name } = useUser()
  const courses = useCourses()
  return (
    <div className="catalog home-page">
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
    <div className="home">
      <section className="home-next" aria-busy={steps.isPending || undefined}>
        <QueryContent query={steps}>
          {({ steps: [first] }) =>
            first ? <MainStep step={first} modules={modules} /> : <NothingLeft />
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
      <aside className="home-side">
        <StreakLink />
        <Practice steps={steps.data?.steps ?? []} />
        <RecentTests />
      </aside>
    </div>
  )
}

/** The other ways to go on, each one tap away. */
function Practice({ steps }: { steps: NextStep[] }) {
  const { t } = useTranslation('home')
  const due = steps.find((step) => step.type === 'review_cards')
  return (
    <section className="catalog-section">
      <h2>{t('practice')}</h2>
      <List>
        <ListItem
          start={<RowIcon name="practice" />}
          title={<Link to="/practice">{t('tests')}</Link>}
        />
        <ListItem
          start={<RowIcon name="cards" />}
          title={
            <Link to={due ? reviewPath : '/practice/cards'}>
              {due ? t('cardsDue', { value: due.dueCount }) : t('cards')}
            </Link>
          }
        />
        <ListItem
          start={<RowIcon name="mistakes" />}
          title={<Link to="/practice/mistakes">{t('mistakes.title', { ns: 'review' })}</Link>}
        />
      </List>
    </section>
  )
}

const recentCount = 3

/** An extra, so it stays away before the first test and when it did not load. */
function RecentTests() {
  const { t } = useTranslation('home')
  const { data } = useRecentAttempts()
  if (!data || data.length === 0) return null
  return (
    <section className="catalog-section">
      <h2>{t('recent')}</h2>
      <List>
        {data.slice(0, recentCount).map((attempt) => (
          <AttemptRow key={attempt.id} attempt={attempt} named />
        ))}
      </List>
      {data.length > recentCount && (
        <Link className={`${buttonClass('quiet')} home-all`} to="/practice/history">
          {t('allTests')}
        </Link>
      )}
    </section>
  )
}

const reviewPath = '/practice/review'

/** The server chose it. It is the one main action of the screen. */
function MainStep({ step, modules }: { step: NextStep; modules: Module[] }) {
  const { t } = useTranslation('home')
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
          <Icon name="forward" />
        </Link>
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
