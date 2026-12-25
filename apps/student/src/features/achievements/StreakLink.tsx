import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useAchievements } from './api'
import { Week } from './Week'
import './achievements.css'

/** An extra on the home screen, so it stays away until there is something to show. */
export function StreakLink() {
  const { t } = useTranslation('achievements')
  const { data } = useAchievements()
  if (!data?.streak.week.some(({ isCounted }) => isCounted)) return null
  const { current, week } = data.streak
  return (
    <Link className="streak-link" to="/profile/achievements">
      <span>{current > 0 ? t('days', { count: current }) : t('start')}</span>
      <Week days={week} />
    </Link>
  )
}
