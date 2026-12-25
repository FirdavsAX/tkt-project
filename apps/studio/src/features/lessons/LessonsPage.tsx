import { useApi } from '@exam-prep/app-core'
import {
  createdSchema,
  createLessonSchema,
  type StudioLessonList,
} from '@exam-prep/contracts/catalog'
import { Button, CheckboxField, EmptyState, Table, TextField } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { inOrder, lessonsKey, swap, useChange, useLessons, useReorder } from './api'
import {
  FormDialog,
  Loaded,
  ModulePicker,
  MoveButtons,
  StatusBadge,
  useChosenModule,
} from './parts'

type Lesson = StudioLessonList['lessons'][number]

export function LessonsPage() {
  const { t } = useTranslation('lessons')
  const chosen = useChosenModule()
  return (
    <div className="builder-stack">
      <h1>{t('list.title')}</h1>
      <Loaded query={chosen.courses}>
        {() =>
          chosen.moduleId ? (
            <>
              <ModulePicker {...chosen} />
              <ModuleLessons key={chosen.moduleId} moduleId={chosen.moduleId} />
            </>
          ) : (
            <EmptyState title={t('noModules')} />
          )
        }
      </Loaded>
    </div>
  )
}

function ModuleLessons({ moduleId }: { moduleId: string }) {
  const { t } = useTranslation('lessons')
  const query = useLessons(moduleId)
  const [isCreating, setIsCreating] = useState(false)
  return (
    <>
      <div>
        <Button variant="primary" disabled={!query.data} onClick={() => setIsCreating(true)}>
          {t('list.create')}
        </Button>
      </div>
      <Loaded query={query}>
        {({ lessons }) => (
          <>
            {lessons.length === 0 ? (
              <EmptyState title={t('list.empty')} description={t('list.emptyHint')} />
            ) : (
              <LessonTable moduleId={moduleId} lessons={lessons} />
            )}
            {isCreating && (
              <CreateDialog
                moduleId={moduleId}
                // Lessons of a module usually share one threshold.
                masteryPercent={lessons.at(-1)?.masteryPercent}
                onClose={() => setIsCreating(false)}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  )
}

function LessonTable({ moduleId, lessons }: { moduleId: string; lessons: Lesson[] }) {
  const { t } = useTranslation('lessons')
  const [showsArchived, setShowsArchived] = useState(false)
  const reorder = useReorder<StudioLessonList>(
    lessonsKey(moduleId),
    `/v1/catalog/studio/modules/${moduleId}/lesson-order`,
    (data, ids) => ({ lessons: inOrder(data.lessons, ids) }),
  )
  const visible = lessons.filter(({ status }) => showsArchived || status !== 'archived')
  const hasArchived = lessons.some(({ status }) => status === 'archived')

  function move(from: number, to: number) {
    // Changes places with the neighbour on the screen. Hidden lessons keep theirs.
    const placeOf = (index: number) => lessons.findIndex(({ id }) => id === visible[index]?.id)
    reorder.mutate(
      swap(
        lessons.map(({ id }) => id),
        placeOf(from),
        placeOf(to),
      ),
    )
  }

  return (
    <>
      {hasArchived && (
        <CheckboxField
          label={t('list.showArchived')}
          checked={showsArchived}
          onChange={(event) => setShowsArchived(event.target.checked)}
        />
      )}
      {visible.length > 0 && (
        <Table
          caption={t('list.caption')}
          rows={visible.map((lesson, index) => ({ ...lesson, index }))}
          rowKey={({ id }) => id}
          columns={[
            {
              id: 'title',
              header: t('fields.title'),
              rowHeader: true,
              cell: ({ id, title, index }) => (
                <span className="builder-name">
                  <span aria-hidden="true">{index + 1}.</span>
                  <Link className="builder-link" to={`/lessons/${id}`}>
                    {title}
                  </Link>
                </span>
              ),
            },
            {
              id: 'mastery',
              header: t('fields.mastery'),
              align: 'end',
              cell: ({ masteryPercent }) => t('percent', { value: masteryPercent }),
            },
            {
              id: 'status',
              header: t('fields.status'),
              cell: ({ status, hasDraft }) => <StatusBadge status={status} hasDraft={hasDraft} />,
            },
            {
              id: 'order',
              header: t('fields.order'),
              cell: ({ title, index }) => (
                <MoveButtons
                  name={title}
                  index={index}
                  count={visible.length}
                  onMove={(to) => move(index, to)}
                />
              ),
            },
          ]}
        />
      )}
    </>
  )
}

function CreateDialog({
  moduleId,
  masteryPercent,
  onClose,
}: {
  moduleId: string
  masteryPercent: number | undefined
  onClose: () => void
}) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [mastery, setMastery] = useState(String(masteryPercent ?? ''))
  const [checked, setChecked] = useState(false)
  const create = useChange(
    (body: unknown) =>
      api(createdSchema, `/v1/catalog/studio/modules/${moduleId}/lessons`, {
        method: 'POST',
        body,
      }),
    { inDialog: true, onDone: ({ id }) => void navigate(`/lessons/${id}`) },
  )
  const parsed = createLessonSchema.safeParse({ title, masteryPercent: toNumber(mastery) })
  const wrong = (name: string) =>
    checked && parsed.error?.issues.some(({ path }) => path[0] === name)

  function submit() {
    setChecked(true)
    if (parsed.success) create.mutate(parsed.data)
  }

  return (
    <FormDialog
      title={t('list.create')}
      submit={t('create')}
      pending={create.isPending}
      error={create.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('fields.title')}
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={wrong('title') ? t('needed.title') : undefined}
      />
      <MasteryField
        value={mastery}
        onChange={setMastery}
        error={wrong('masteryPercent') ? t('needed.mastery') : undefined}
      />
    </FormDialog>
  )
}

export const toNumber = (text: string) => (text.trim() === '' ? null : Number(text))

export function MasteryField({
  value,
  onChange,
  error,
}: {
  value: string
  onChange: (value: string) => void
  error: string | undefined
}) {
  const { t } = useTranslation('lessons')
  return (
    <TextField
      type="number"
      inputMode="numeric"
      min={1}
      max={100}
      label={t('fields.masteryPercent')}
      hint={t('masteryHint')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={error}
    />
  )
}
