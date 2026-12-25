import { noContent, useApi } from '@exam-prep/app-core'
import type { StudioLesson } from '@exam-prep/contracts/catalog'
import { studioDeckSchema } from '@exam-prep/contracts/learning-flashcards'
import { Button, IconButton, SelectField } from '@exam-prep/ui/components'
import { type ReactNode, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useChange, useDecks, useTests } from './api'
import { Loaded, type Status, StatusBadge } from './parts'

type Item = { id: string; title: string; status: Status; hasDraft?: boolean }

export function LessonTests({ lesson }: { lesson: StudioLesson }) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const query = useTests(lesson.moduleId)
  const attach = useChange(
    ({ id, isAttached }: { id: string; isAttached: boolean }) =>
      api(noContent, `/v1/assessment/studio/assessments/${id}`, {
        method: 'PATCH',
        body: { lessonId: isAttached ? lesson.id : null },
      }),
    { done: t('done.links') },
  )
  return (
    <Links
      kind="tests"
      path="/assessments"
      pending={attach.isPending}
      onChange={(id, isAttached) => attach.mutate({ id, isAttached })}
    >
      {(list) => (
        <Loaded query={query}>
          {({ assessments }) =>
            list(
              assessments.filter(({ lessonId }) => lessonId === lesson.id),
              // A test belongs to one lesson, and a mock covers the whole module.
              assessments.filter(
                ({ lessonId, kind, status }) =>
                  lessonId === null && kind === 'practice' && status !== 'archived',
              ),
            )
          }
        </Loaded>
      )}
    </Links>
  )
}

export function LessonDecks({ lesson }: { lesson: StudioLesson }) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const query = useDecks(lesson.moduleId)
  const attach = useChange(
    async ({ id, isAttached }: { id: string; isAttached: boolean }) => {
      const path = `/v1/learning/studio/decks/${id}` as const
      // The whole deck is replaced, so it is read again to keep what others changed.
      const { title, description, topicId, lessonIds } = await api(studioDeckSchema, path)
      const others = lessonIds.filter((lessonId) => lessonId !== lesson.id)
      return api(noContent, path, {
        method: 'PUT',
        body: {
          title,
          description,
          topicId,
          lessonIds: isAttached ? [...others, lesson.id] : others,
        },
      })
    },
    { done: t('done.links') },
  )
  return (
    <Links
      kind="decks"
      path="/decks"
      itemPath={(id) => `/decks/${id}`}
      pending={attach.isPending}
      onChange={(id, isAttached) => attach.mutate({ id, isAttached })}
    >
      {(list) => (
        <Loaded query={query}>
          {({ decks }) =>
            list(
              decks.filter(({ lessonIds }) => lessonIds.includes(lesson.id)),
              decks.filter(
                ({ lessonIds, status }) => !lessonIds.includes(lesson.id) && status !== 'archived',
              ),
            )
          }
        </Loaded>
      )}
    </Links>
  )
}

function Links({
  kind,
  path,
  itemPath,
  pending,
  onChange,
  children,
}: {
  kind: 'tests' | 'decks'
  path: string
  itemPath?: (id: string) => string
  pending: boolean
  onChange: (id: string, isAttached: boolean) => void
  children: (list: (attached: Item[], free: Item[]) => ReactNode) => ReactNode
}) {
  const { t } = useTranslation('lessons')
  const [choice, setChoice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  const list = (attached: Item[], free: Item[]) => {
    // The chosen item can be attached or archived meanwhile.
    const chosen = free.some(({ id }) => id === choice) ? choice : ''
    return (
      <>
        {attached.length === 0 ? (
          <p className="builder-note">{t(`${kind}.empty`)}</p>
        ) : (
          <ul className="builder-list">
            {attached.map(({ id, title, status, hasDraft = false }) => (
              <li key={id}>
                <span className="builder-tight">
                  {itemPath ? (
                    <Link className="builder-link" to={itemPath(id)}>
                      {title}
                    </Link>
                  ) : (
                    <span>{title}</span>
                  )}
                  <StatusBadge status={status} hasDraft={hasDraft} />
                </span>
                <IconButton
                  icon="close"
                  label={t('detach', { name: title })}
                  aria-disabled={pending}
                  onClick={() => {
                    if (pending) return
                    onChange(id, false)
                    heading.current?.focus()
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {free.length === 0 ? (
          <p className="builder-note">
            {t(`${kind}.noneFree`)} <Link to={path}>{t(`${kind}.open`)}</Link>
          </p>
        ) : (
          <div className="builder-attach">
            <SelectField
              label={t(`${kind}.choose`)}
              value={chosen}
              onChange={(event) => setChoice(event.target.value)}
            >
              <option value="">{t('choose')}</option>
              {free.map(({ id, title, status }) => (
                <option key={id} value={id}>
                  {title} ({t(`status.${status}`)})
                </option>
              ))}
            </SelectField>
            <Button disabled={!chosen} loading={pending} onClick={() => onChange(chosen, true)}>
              {t('attach')}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <section className="builder-card">
      <h2 ref={heading} tabIndex={-1}>
        {t(`${kind}.title`)}
      </h2>
      {children(list)}
    </section>
  )
}
