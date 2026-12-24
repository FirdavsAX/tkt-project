import { useApi } from '@exam-prep/app-core'
import {
  affectedQuestionsSchema,
  collectionSchema,
  type PublishResult,
  publishResultSchema,
  type Question,
  tagQuestionsSchema,
} from '@exam-prep/contracts/question-bank'
import {
  Button,
  CheckboxField,
  Dialog,
  Notice,
  SelectField,
  TextField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { bankKey, useCollections, useErrorText, useIdempotencyKey } from './api'
import { DifficultyField, ModuleField, SourceField, TopicField } from './fields'

type ActionName = 'edit' | 'move' | 'group' | 'tag' | 'archive' | 'restore' | 'copy'
type DialogName = 'edit' | 'move' | 'group' | 'tag' | 'archive'

function useAction(name: ActionName, questions: Question[], onDone?: (ids: string[]) => void) {
  const { t } = useTranslation('questions')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const idempotency = useIdempotencyKey()
  return useMutation({
    mutationFn: (input: object = {}) => {
      const body = { ...input, questionIds: questions.map(({ id }) => id) }
      return api(affectedQuestionsSchema, `/v1/question-bank/questions/${name}`, {
        method: 'POST',
        body,
        ...(name === 'copy' && { headers: idempotency.headersFor(body) }),
      })
    },
    onSuccess: async ({ questionIds }) => {
      idempotency.finish()
      toast(t(`done.${name}`, { count: questionIds.length }))
      onDone?.(questionIds)
      await queryClient.invalidateQueries({ queryKey: bankKey })
    },
  })
}

type Refusal = { publishedCount: number; refused: (PublishResult['refused'][number] & Named)[] }
type Named = { prompt: string | undefined }

/** What can be done with the chosen questions. The server treats a matching set as one. */
export function QuestionActions({
  questions,
  disabled = false,
  onCopied,
}: {
  questions: Question[]
  disabled?: boolean
  onCopied?: (ids: string[]) => void
}) {
  const { t } = useTranslation('questions')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const showError = { onError: (error: Error) => toast(errorText(error), 'danger') }
  const copy = useAction('copy', questions, onCopied)
  const restore = useAction('restore', questions)
  const publish = useMutation({
    mutationFn: () =>
      api(publishResultSchema, '/v1/question-bank/questions/publish', {
        method: 'POST',
        body: { questionIds: questions.map(({ id }) => id) },
      }),
    onSuccess: async ({ publishedIds, refused }) => {
      if (refused.length === 0) toast(t('done.publish', { count: publishedIds.length }))
      else {
        const prompts = new Map(questions.map(({ id, current }) => [id, current.prompt]))
        setRefusal({
          publishedCount: publishedIds.length,
          refused: refused.map((item) => ({ ...item, prompt: prompts.get(item.questionId) })),
        })
      }
      await queryClient.invalidateQueries({ queryKey: bankKey })
    },
    ...showError,
  })

  const archived = questions.some(({ status }) => status === 'archived')
  const active = questions.some(({ status }) => status !== 'archived')
  const close = () => setDialog(null)
  const opener = (name: DialogName) => (
    <Button disabled={disabled} onClick={() => setDialog(name)}>
      {t(`actions.${name}`)}
    </Button>
  )

  return (
    <>
      {questions.length > 0 && (
        <div className="questions-actions">
          {active && (
            <>
              <Button
                disabled={disabled}
                loading={publish.isPending}
                onClick={() => publish.mutate()}
              >
                {t('actions.publish')}
              </Button>
              {opener('edit')}
              {opener('tag')}
              {opener('move')}
              {opener('group')}
            </>
          )}
          <Button
            disabled={disabled}
            loading={copy.isPending}
            onClick={() => copy.mutate({}, showError)}
          >
            {t('actions.copy')}
          </Button>
          {active && opener('archive')}
          {archived && (
            <Button
              disabled={disabled}
              loading={restore.isPending}
              onClick={() => restore.mutate({}, showError)}
            >
              {t('actions.restore')}
            </Button>
          )}
        </div>
      )}
      {dialog === 'edit' && <EditDialog questions={questions} onClose={close} />}
      {dialog === 'tag' && <TagDialog questions={questions} onClose={close} />}
      {dialog === 'move' && <MoveDialog questions={questions} onClose={close} />}
      {dialog === 'group' && <GroupDialog questions={questions} onClose={close} />}
      {dialog === 'archive' && <ArchiveDialog questions={questions} onClose={close} />}
      {refusal && <RefusalDialog refusal={refusal} onClose={() => setRefusal(null)} />}
    </>
  )
}

type DialogProps = { questions: Question[]; onClose: () => void }

/** A dialog with one form. `onSubmit` runs only when the form is ready and nothing is being sent. */
function ActionDialog({
  name,
  questions,
  onClose,
  onSubmit,
  pending,
  error,
  children,
}: DialogProps & {
  name: DialogName
  onSubmit: () => void
  pending: boolean
  error: Error | null
  children?: ReactNode
}) {
  const { t } = useTranslation('questions')
  const errorText = useErrorText()
  const formId = useId()
  const hasSet = questions.some(({ setId }) => setId !== null)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!pending) onSubmit()
  }

  return (
    <Dialog
      open
      title={t(`${name}.title`, { count: questions.length })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button
            variant={name === 'archive' ? 'danger' : 'primary'}
            type="submit"
            form={formId}
            loading={pending}
          >
            {t(`${name}.submit`)}
          </Button>
        </>
      }
    >
      <form className="questions-stack" id={formId} onSubmit={submit} noValidate>
        <p className="questions-note">{t(`${name}.note`)}</p>
        {hasSet && <p className="questions-note">{t('wholeSets')}</p>}
        {children}
        {error && (
          <Notice tone="danger" announce>
            {errorText(error)}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}

/** The module of every question, or an empty text when they differ. */
function sharedModule(questions: Question[]) {
  const ids = new Set(questions.map(({ moduleId }) => moduleId))
  const [id = ''] = ids
  return ids.size === 1 ? id : ''
}

/** Stands for "remove the value", because an empty choice means "leave as it is". */
const none = 'none'

function EditDialog({ questions, onClose }: DialogProps) {
  const { t } = useTranslation('questions')
  const action = useAction('edit', questions, onClose)
  const [form, setForm] = useState({ topicId: '', difficulty: '', origin: '', sourceId: '' })
  const [checked, setChecked] = useState(false)
  const moduleId = sharedModule(questions)
  const set = (name: keyof typeof form) => (value: string) => setForm({ ...form, [name]: value })
  const isEmpty = Object.values(form).every((value) => value === '')
  const keep = t('edit.keep')

  function submit() {
    setChecked(true)
    if (isEmpty) return
    action.mutate({
      changes: {
        ...(form.topicId && { topicId: form.topicId }),
        ...(form.difficulty && { difficulty: form.difficulty }),
        ...(form.origin && { isOriginal: form.origin === 'original' }),
        ...(form.sourceId && { sourceId: form.sourceId === none ? null : form.sourceId }),
      },
    })
  }

  return (
    <ActionDialog
      name="edit"
      questions={questions}
      onClose={onClose}
      onSubmit={submit}
      pending={action.isPending}
      error={action.error}
    >
      <TopicField
        moduleId={moduleId}
        value={form.topicId}
        onChange={set('topicId')}
        emptyLabel={keep}
        hint={moduleId ? undefined : t('edit.manyModules')}
      />
      <DifficultyField value={form.difficulty} onChange={set('difficulty')} emptyLabel={keep} />
      <SelectField
        label={t('fields.origin')}
        value={form.origin}
        onChange={(event) => set('origin')(event.target.value)}
      >
        <option value="">{keep}</option>
        <option value="original">{t('origin.original')}</option>
        <option value="borrowed">{t('origin.borrowed')}</option>
      </SelectField>
      <SourceField value={form.sourceId} onChange={set('sourceId')} emptyLabel={keep} canCreate>
        <option value={none}>{t('fields.noSource')}</option>
      </SourceField>
      {checked && isEmpty && (
        <Notice tone="danger" announce>
          {t('edit.empty')}
        </Notice>
      )}
    </ActionDialog>
  )
}

function TagDialog({ questions, onClose }: DialogProps) {
  const { t } = useTranslation('questions')
  const action = useAction('tag', questions, onClose)
  const [names, setNames] = useState('')
  const [removed, setRemoved] = useState<string[]>([])
  const [checked, setChecked] = useState(false)
  const present = new Map(questions.flatMap(({ tags }) => tags.map(({ id, name }) => [id, name])))
  const add = [
    ...new Set(
      names
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ]
  const isEmpty = add.length + removed.length === 0
  const shape = tagQuestionsSchema.shape
  const tooMany = !shape.add.safeParse(add).success || !shape.remove.safeParse(removed).success

  function submit() {
    setChecked(true)
    if (!isEmpty && !tooMany) action.mutate({ add, remove: removed })
  }

  return (
    <ActionDialog
      name="tag"
      questions={questions}
      onClose={onClose}
      onSubmit={submit}
      pending={action.isPending}
      error={action.error}
    >
      <TextField
        label={t('tag.add')}
        hint={t('tag.addHint')}
        value={names}
        onChange={(event) => setNames(event.target.value)}
        error={
          checked && (isEmpty || tooMany) ? t(isEmpty ? 'tag.empty' : 'tag.tooMany') : undefined
        }
      />
      {present.size > 0 && (
        <fieldset className="questions-group">
          <legend>{t('tag.remove')}</legend>
          {[...present].map(([id, name]) => (
            <CheckboxField
              key={id}
              label={name}
              checked={removed.includes(id)}
              onChange={(event) =>
                setRemoved(
                  event.target.checked ? [...removed, id] : removed.filter((other) => other !== id),
                )
              }
            />
          ))}
        </fieldset>
      )}
    </ActionDialog>
  )
}

function MoveDialog({ questions, onClose }: DialogProps) {
  const { t } = useTranslation('questions')
  const action = useAction('move', questions, onClose)
  const [target, setTarget] = useState({ moduleId: '', topicId: '' })
  const [checked, setChecked] = useState(false)
  const needed = (value: string) => (checked && !value ? t('move.needed') : undefined)

  function submit() {
    setChecked(true)
    if (target.moduleId && target.topicId) action.mutate(target)
  }

  return (
    <ActionDialog
      name="move"
      questions={questions}
      onClose={onClose}
      onSubmit={submit}
      pending={action.isPending}
      error={action.error}
    >
      <ModuleField
        value={target.moduleId}
        onChange={(moduleId) => setTarget({ moduleId, topicId: '' })}
        emptyLabel={t('fields.choose')}
        error={needed(target.moduleId)}
      />
      <TopicField
        moduleId={target.moduleId}
        value={target.topicId}
        onChange={(topicId) => setTarget({ ...target, topicId })}
        emptyLabel={t('fields.choose')}
        error={needed(target.topicId)}
      />
    </ActionDialog>
  )
}

const newCollection = 'new'

function GroupDialog({ questions, onClose }: DialogProps) {
  const { t } = useTranslation('questions')
  const api = useApi()
  const queryClient = useQueryClient()
  const action = useAction('group', questions, onClose)
  const { data: collections, isError } = useCollections()
  const [choice, setChoice] = useState('')
  const [name, setName] = useState('')
  const [checked, setChecked] = useState(false)
  const moduleId = sharedModule(questions)
  const create = useMutation({
    mutationFn: () =>
      api(collectionSchema, '/v1/question-bank/collections', {
        method: 'POST',
        body: { name, moduleId: moduleId || null },
      }),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: [...bankKey, 'collections'] })
      // From here a retry only groups, so it cannot create the collection again.
      setChoice(id)
      action.mutate({ collectionId: id })
    },
  })

  function submit() {
    setChecked(true)
    if (create.isPending || !choice) return
    if (choice !== newCollection) action.mutate({ collectionId: choice === none ? null : choice })
    else if (name.trim()) create.mutate()
  }

  return (
    <ActionDialog
      name="group"
      questions={questions}
      onClose={onClose}
      onSubmit={submit}
      pending={create.isPending || action.isPending}
      error={create.error ?? action.error}
    >
      <SelectField
        label={t('fields.collection')}
        value={choice}
        disabled={!collections}
        onChange={(event) => setChoice(event.target.value)}
        error={isError ? t('errors.choices') : checked && !choice ? t('group.needed') : undefined}
      >
        <option value="">{t('fields.choose')}</option>
        <option value={none}>{t('group.none')}</option>
        <option value={newCollection}>{t('group.new')}</option>
        {collections
          ?.filter((item) => item.moduleId === null || item.moduleId === moduleId)
          .map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
      </SelectField>
      {choice === newCollection && (
        <TextField
          label={t('group.name')}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          error={checked && !name.trim() ? t('group.nameNeeded') : undefined}
        />
      )}
    </ActionDialog>
  )
}

function ArchiveDialog({ questions, onClose }: DialogProps) {
  const action = useAction('archive', questions, onClose)
  return (
    <ActionDialog
      name="archive"
      questions={questions}
      onClose={onClose}
      onSubmit={() => action.mutate({})}
      pending={action.isPending}
      error={action.error}
    />
  )
}

function RefusalDialog({ refusal, onClose }: { refusal: Refusal; onClose: () => void }) {
  const { t } = useTranslation('questions')
  return (
    <Dialog
      open
      title={t('refusal.title')}
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t('refusal.close')}
        </Button>
      }
    >
      <div className="questions-stack">
        <p className="questions-note">
          {t('refusal.published', { count: refusal.publishedCount })} {t('refusal.note')}
        </p>
        <ul className="questions-refusals">
          {refusal.refused.map(({ questionId, prompt, problems }) => (
            <li key={questionId}>
              <Link to={`/questions/${questionId}`} onClick={onClose}>
                {prompt ?? t('refusal.other')}
              </Link>
              <ul>
                {problems.map((problem) => (
                  <li key={problem}>{t(`problems.${problem}`)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
