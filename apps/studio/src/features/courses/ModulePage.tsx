import { ApiError, noContent, useApi } from '@exam-prep/app-core'
import { createdSchema, type Topic } from '@exam-prep/contracts/catalog'
import { Button, buttonClass, EmptyState, TextField } from '@exam-prep/ui/components'
import { type FormEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { swap, useChange, useErrorText } from '../lessons/api'
import { FormDialog, Loaded, MoveButtons } from '../lessons/parts'
import { type Module, useCourses, useTopicOrder, useTopics } from './api'
import { DetailsDialog } from './DetailsDialog'

export function ModulePage() {
  const { t } = useTranslation('courses')
  const { id = '' } = useParams()
  const query = useCourses()
  return (
    <div className="builder-stack builder-reading">
      <Link className="builder-back" to="/courses">
        {t('back')}
      </Link>
      <Loaded query={query}>
        {({ courses }) => {
          const course = courses.find(({ modules }) => modules.some((module) => module.id === id))
          const module = course?.modules.find((item) => item.id === id)
          return course && module ? (
            <ModuleView key={id} module={module} courseTitle={course.title} />
          ) : (
            <EmptyState title={t('lessons:notFound')} />
          )
        }}
      </Loaded>
    </div>
  )
}

function ModuleView({ module, courseTitle }: { module: Module; courseTitle: string }) {
  const { t } = useTranslation('courses')
  const topics = useTopics(module.id)
  const [isEditing, setIsEditing] = useState(false)
  return (
    <>
      <div className="builder-tight">
        <h1>{module.title}</h1>
        <p className="builder-note">{courseTitle}</p>
        {module.description && <p className="builder-text">{module.description}</p>}
      </div>
      <div className="builder-row">
        <Button onClick={() => setIsEditing(true)}>{t('edit.module')}</Button>
        <Link className={buttonClass('quiet')} to={`/lessons?module=${module.id}`}>
          {t('openLessons')}
        </Link>
      </div>
      <h2>{t('topics.title')}</h2>
      <p className="builder-note">{t('topics.note')}</p>
      <Loaded query={topics}>
        {(data) => (
          <>
            {data.topics.length === 0 ? (
              <EmptyState title={t('topics.empty')} description={t('topics.emptyHint')} />
            ) : (
              <TopicList moduleId={module.id} topics={data.topics} />
            )}
            <AddTopic moduleId={module.id} />
          </>
        )}
      </Loaded>
      {isEditing && (
        <DetailsDialog
          target={{ kind: 'module', item: module }}
          onClose={() => setIsEditing(false)}
        />
      )}
    </>
  )
}

function TopicList({ moduleId, topics }: { moduleId: string; topics: Topic[] }) {
  const { t } = useTranslation('courses')
  const reorder = useTopicOrder(moduleId)
  const [renaming, setRenaming] = useState<Topic | null>(null)
  const ids = topics.map(({ id }) => id)
  return (
    <>
      <ol className="builder-list">
        {topics.map((topic, index) => (
          <li key={topic.id}>
            <span className="builder-tight">{topic.title}</span>
            <span className="builder-tools">
              <Button
                variant="quiet"
                aria-label={t('editNamed', { name: topic.title })}
                onClick={() => setRenaming(topic)}
              >
                {t('change')}
              </Button>
              <MoveButtons
                name={topic.title}
                index={index}
                count={topics.length}
                onMove={(to) => reorder.mutate(swap(ids, index, to))}
              />
            </span>
          </li>
        ))}
      </ol>
      {renaming && <RenameDialog topic={renaming} onClose={() => setRenaming(null)} />}
    </>
  )
}

const isTaken = (error: Error | null) =>
  error instanceof ApiError && error.code === 'topic_title_taken'

/** Stays open with the focus in the field, because a module gets many topics in a row. */
function AddTopic({ moduleId }: { moduleId: string }) {
  const { t } = useTranslation('courses')
  const api = useApi()
  const errorText = useErrorText()
  const field = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [checked, setChecked] = useState(false)
  const add = useChange(
    (body: { title: string }) =>
      api(createdSchema, `/v1/catalog/studio/modules/${moduleId}/topics`, { method: 'POST', body }),
    {
      inDialog: true,
      done: t('done.topic'),
      onDone: () => {
        setTitle('')
        setChecked(false)
        field.current?.focus()
      },
    },
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    if (add.isPending) return
    setChecked(true)
    if (title.trim()) add.mutate({ title: title.trim() })
    else field.current?.focus()
  }

  function error() {
    if (checked && !title.trim()) return t('lessons:needed.title')
    if (add.error) return isTaken(add.error) ? t('needed.freeTopic') : errorText(add.error)
  }

  return (
    <form className="builder-attach" onSubmit={submit} noValidate>
      <TextField
        ref={field}
        label={t('topics.new')}
        maxLength={200}
        // The field is emptied after the answer, so typing must wait for it.
        readOnly={add.isPending}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value)
          if (add.error) add.reset()
        }}
        error={error()}
      />
      <Button type="submit" loading={add.isPending}>
        {t('topics.add')}
      </Button>
    </form>
  )
}

function RenameDialog({ topic, onClose }: { topic: Topic; onClose: () => void }) {
  const { t } = useTranslation('courses')
  const api = useApi()
  const [title, setTitle] = useState(topic.title)
  const rename = useChange(
    (body: { title: string }) =>
      api(noContent, `/v1/catalog/studio/topics/${topic.id}`, { method: 'PATCH', body }),
    { inDialog: true, done: t('done.saved'), onDone: onClose },
  )
  const taken = isTaken(rename.error)

  function error() {
    if (!title.trim()) return t('lessons:needed.title')
    if (taken && rename.variables?.title === title.trim()) return t('needed.freeTopic')
  }

  return (
    <FormDialog
      title={t('edit.topic')}
      submit={t('lessons:save')}
      pending={rename.isPending}
      error={taken ? null : rename.error}
      onSubmit={() => title.trim() && rename.mutate({ title: title.trim() })}
      onClose={onClose}
    >
      <TextField
        label={t('fields.title')}
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={error()}
      />
    </FormDialog>
  )
}
