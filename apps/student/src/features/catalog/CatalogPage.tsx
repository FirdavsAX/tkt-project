import { QueryContent } from '@exam-prep/app-core'
import { EmptyState } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { useCourses } from './api'
import { ModuleList } from './ModuleList'

export function CatalogPage() {
  const { t } = useTranslation('catalog')
  const courses = useCourses()
  return (
    <div className="catalog">
      <h1>{t('title')}</h1>
      <QueryContent query={courses}>
        {(data) => {
          const filled = data.courses.filter(({ modules }) => modules.length > 0)
          if (filled.length === 0) {
            return <EmptyState title={t('empty')} description={t('emptyHint')} />
          }
          return filled.map(({ id, title, description, modules }) => (
            <section className="catalog-section" key={id}>
              <h2>{title}</h2>
              {description && <p className="catalog-lead">{description}</p>}
              <ModuleList modules={modules} />
            </section>
          ))
        }}
      </QueryContent>
    </div>
  )
}
