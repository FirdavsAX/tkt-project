import { Button, EmptyState } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { swap } from '../lessons/api'
import { Loaded, MoveButtons } from '../lessons/parts'
import { type Course, useCourses, useModuleOrder } from './api'
import { DetailsDialog, type Target } from './DetailsDialog'

export function CoursesPage() {
  const { t } = useTranslation('courses')
  const query = useCourses()
  const [target, setTarget] = useState<Target | null>(null)
  return (
    <div className="builder-stack">
      <h1>{t('title')}</h1>
      <div>
        <Button
          variant="primary"
          disabled={!query.data}
          onClick={() => setTarget({ kind: 'course' })}
        >
          {t('create.course')}
        </Button>
      </div>
      <Loaded query={query}>
        {({ courses }) =>
          courses.length === 0 ? (
            <EmptyState title={t('empty')} description={t('emptyHint')} />
          ) : (
            courses.map((course) => (
              <CourseCard key={course.id} course={course} onOpen={setTarget} />
            ))
          )
        }
      </Loaded>
      {target && <DetailsDialog target={target} onClose={() => setTarget(null)} />}
    </div>
  )
}

function CourseCard({ course, onOpen }: { course: Course; onOpen: (target: Target) => void }) {
  const { t } = useTranslation('courses')
  const { id, title, description, modules } = course
  const reorder = useModuleOrder(id)
  const ids = modules.map((module) => module.id)
  return (
    <section className="builder-card" aria-label={title}>
      <div className="builder-row">
        <h2>{title}</h2>
        <span className="builder-tools">
          <Button
            variant="quiet"
            aria-label={t('editNamed', { name: title })}
            onClick={() => onOpen({ kind: 'course', item: course })}
          >
            {t('change')}
          </Button>
        </span>
      </div>
      {description && <p className="builder-text builder-reading">{description}</p>}
      {modules.length === 0 ? (
        <p className="builder-note">{t('noModules')}</p>
      ) : (
        <ol className="builder-list">
          {modules.map((module, index) => (
            <li key={module.id}>
              <span className="builder-tight">
                <Link className="builder-link" to={`/courses/modules/${module.id}`}>
                  {module.title}
                </Link>
                {module.description && <span className="builder-note">{module.description}</span>}
              </span>
              <span className="builder-tools">
                <MoveButtons
                  name={module.title}
                  index={index}
                  count={modules.length}
                  onMove={(to) => reorder.mutate(swap(ids, index, to))}
                />
              </span>
            </li>
          ))}
        </ol>
      )}
      <div>
        <Button
          aria-label={t('createModuleIn', { name: title })}
          onClick={() => onOpen({ kind: 'module', courseId: id })}
        >
          {t('create.module')}
        </Button>
      </div>
    </section>
  )
}
