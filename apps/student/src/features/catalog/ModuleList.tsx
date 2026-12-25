import type { CourseList } from '@exam-prep/contracts/catalog'
import { Icon, List, ListItem, ProgressRing } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useProgress } from './progress'

export type Module = CourseList['courses'][number]['modules'][number]

export function ModuleList({ modules }: { modules: Module[] }) {
  const { t } = useTranslation('catalog')
  const { data: progress } = useProgress()
  return (
    <List>
      {modules.map(({ id, title, description, hasAccess }) => {
        const own = progress?.modules.find(({ moduleId }) => moduleId === id)
        return (
          <ListItem
            key={id}
            start={
              <span className="catalog-ring">
                {own && (
                  <ProgressRing
                    label={t('completedLessons')}
                    value={own.completedCount}
                    max={own.lessonCount}
                    size="3rem"
                  />
                )}
              </span>
            }
            title={<Link to={`/learn/modules/${id}`}>{title}</Link>}
            note={
              (description || !hasAccess) && (
                <>
                  {description}
                  {!hasAccess && (
                    <span className="catalog-row-closed">
                      <Icon name="lock" />
                      {t('closed')}
                    </span>
                  )}
                </>
              )
            }
          />
        )
      })}
    </List>
  )
}
