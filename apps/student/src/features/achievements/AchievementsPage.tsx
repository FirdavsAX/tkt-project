import { QueryContent, useFormatDate } from '@exam-prep/app-core'
import type { Achievements } from '@exam-prep/contracts/learning-achievements'
import { List, ListItem } from '@exam-prep/ui/components'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../app/icons'
import { BackLink } from '../catalog/BackLink'
import { useAchievements } from './api'
import { Week } from './Week'
import '../catalog/catalog.css'
import './achievements.css'

export function AchievementsPage() {
  const { t } = useTranslation('achievements')
  const { t: tShell } = useTranslation('shell')
  return (
    <div className="achievements">
      <BackLink to="/profile">{tShell('sections.profile')}</BackLink>
      <h1>{t('title')}</h1>
      <QueryContent query={useAchievements()}>
        {({ streak, badges }) => (
          <>
            <Streak streak={streak} />
            <Badges badges={badges} />
          </>
        )}
      </QueryContent>
    </div>
  )
}

function Streak({ streak }: { streak: Achievements['streak'] }) {
  const { t } = useTranslation('achievements')
  const { current, best, week, cardsToday, cardGoal } = streak
  const isTodayCounted = week.at(-1)?.isCounted
  return (
    <section className="achievements-streak">
      <h2>{current > 0 ? t('days', { count: current }) : t('start')}</h2>
      {best > current && <p>{t('best', { count: best })}</p>}
      <Week days={week} named />
      <p>{isTodayCounted ? t('todayDone') : t('todayOpen', { count: cardGoal })}</p>
      {!isTodayCounted && cardsToday > 0 && (
        <p>{t('cardsToday', { value: cardsToday, goal: cardGoal })}</p>
      )}
    </section>
  )
}

function Badges({ badges }: { badges: Achievements['badges'] }) {
  const { t } = useTranslation('achievements')
  const date = useFormatDate()
  const id = useId()
  return (
    <section className="achievements-badges" aria-labelledby={id}>
      <h2 id={id}>{t('badges')}</h2>
      <List>
        {badges.map(({ code, value, goal, earnedAt }) => (
          <ListItem
            key={code}
            start={
              <span className="achievements-mark" data-earned={earnedAt !== null || undefined}>
                {earnedAt && <Icon name="check" />}
              </span>
            }
            title={t(`badge.${code}`, { count: goal })}
            end={
              <span className="achievements-state">
                {earnedAt ? (
                  <>
                    <span className="ui-visually-hidden">{t('earned')} </span>
                    {date(earnedAt)}
                  </>
                ) : (
                  goal > 1 && `${value} / ${goal}`
                )}
              </span>
            }
          />
        ))}
      </List>
    </section>
  )
}
