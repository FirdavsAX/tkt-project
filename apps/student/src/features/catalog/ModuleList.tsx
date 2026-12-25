import type { CourseList } from '@exam-prep/contracts/catalog'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../../app/icons'
import { ModuleTitle } from './ModuleTitle'
import { ProgressBar } from './ProgressBar'
import { useProgress } from './progress'

export type Module = CourseList['courses'][number]['modules'][number]

export function ModuleList({ modules }: { modules: Module[] }) {
  const { t } = useTranslation('catalog')
  const { data: progress } = useProgress()
  return (
    <ul className="module-cards">
      {modules.map(({ id, title, description, hasAccess }) => {
        const own = progress?.modules.find(({ moduleId }) => moduleId === id)
        return (
          <li key={id} className="module-card">
            <Link to={`/learn/modules/${id}`}>
              <ModuleTitle title={title} />
            </Link>
            {description && <p className="module-note">{description}</p>}
            <div className="module-state">
              {!hasAccess && (
                <span className="module-closed">
                  <Icon name="lock" />
                  {t('closed')}
                </span>
              )}
              {own && own.lessonCount > 0 && (
                <>
                  <span className="module-note">
                    {t('completedCount', { value: own.completedCount, all: own.lessonCount })}
                  </span>
                  <ProgressBar
                    label={t('completedLessons')}
                    value={own.completedCount}
                    max={own.lessonCount}
                  />
                </>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
