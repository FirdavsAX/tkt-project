import type { CourseList } from '@exam-prep/contracts/catalog'
import { Icon } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { ListRow, Rows } from './Rows'

export type Module = CourseList['courses'][number]['modules'][number]

export function ModuleList({ modules }: { modules: Module[] }) {
  const { t } = useTranslation('catalog')
  return (
    <Rows>
      {modules.map(({ id, title, description, hasAccess }, index) => (
        <ListRow key={id} index={index} to={`/learn/modules/${id}`}>
          <span className="catalog-row-title">{title}</span>
          {description && <span className="catalog-row-text">{description}</span>}
          {!hasAccess && (
            <span className="catalog-row-closed">
              <Icon name="lock" />
              {t('closed')}
            </span>
          )}
        </ListRow>
      ))}
    </Rows>
  )
}
