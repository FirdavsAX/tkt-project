import { useApi } from '@exam-prep/app-core'
import {
  type Question,
  type QuestionDetail,
  type QuestionSet,
  questionDetailSchema,
  questionSetSchema,
} from '@exam-prep/contracts/question-bank'
import {
  Button,
  CheckboxField,
  Dialog,
  IconButton,
  Notice,
  SelectField,
  TextAreaField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { bankKey, questionKey, setKey, useCourses, useErrorText, useIdempotencyKey } from './api'
import { DifficultyField, ModuleField, SourceField, TopicField } from './fields'
import {
  emptyItem,
  emptyOption,
  type ItemForm,
  letterAt,
  maxItems,
  maxOptions,
  type QuestionForm,
  questionToForm,
  sameForm,
  setToForm,
  toNewQuestionBody,
  toNewSetBody,
  toQuestionBody,
  toSetBody,
} from './form'
import { QuestionActions } from './QuestionActions'
import { QuestionPreview } from './QuestionPreview'
import { QuestionStatus } from './QuestionStatus'

type Saved = { form: QuestionForm; ids: string[] }

function useSave(setId: string | null, isNew: boolean) {
  const api = useApi()
  const queryClient = useQueryClient()
  const idempotency = useIdempotencyKey()

  function send(form: QuestionForm): Promise<QuestionDetail | QuestionSet> {
    if (form.type === 'matching') {
      if (!isNew) {
        const path = `/v1/question-bank/sets/${setId}` as const
        return api(questionSetSchema, path, { method: 'PUT', body: toSetBody(form) })
      }
      const body = toNewSetBody(form)
      const headers = idempotency.headersFor(body)
      return api(questionSetSchema, '/v1/question-bank/sets', { method: 'POST', body, headers })
    }
    if (!isNew) {
      const path = `/v1/question-bank/questions/${form.items[0]?.id}` as const
      return api(questionDetailSchema, path, { method: 'PUT', body: toQuestionBody(form) })
    }
    const body = toNewQuestionBody(form)
    const headers = idempotency.headersFor(body)
    return api(questionDetailSchema, '/v1/question-bank/questions', {
      method: 'POST',
      body,
      headers,
    })
  }

  return async (form: QuestionForm): Promise<Saved> => {
    const answer = await send(form)
    const isSet = 'questions' in answer
    queryClient.setQueryData(isSet ? setKey(answer.id) : questionKey(answer.id), answer)
    void queryClient.invalidateQueries({ queryKey: bankKey })
    return isSet
      ? { form: setToForm(answer), ids: answer.questions.map(({ id }) => id) }
      : { form: questionToForm(answer), ids: [answer.id] }
  }
}

/** `saved` is what the server holds. `questions` is empty until the first save. */
export function QuestionEditor({
  saved,
  questions,
  setId,
}: {
  saved: QuestionForm
  questions: Question[]
  setId: string | null
}) {
  const { t } = useTranslation('questions')
  const { id: openId } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const toast = useToast()
  const errorText = useErrorText()
  const isNew = questions.length === 0
  const save = useMutation({ mutationFn: useSave(setId, isNew) })
  const [base, setBase] = useState(saved)
  const [seen, setSeen] = useState(saved)
  const [form, setForm] = useState(saved)
  const [checked, setChecked] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const isLeaving = useRef(false)
  const isDirty = !sameForm(form, base)
  const [first] = questions
  const unpublished = questions.find(({ current }) => current.publishedAt === null)
  const isArchived = questions.some(({ status }) => status === 'archived')

  // The server's copy changed, for example after a bulk action. It never replaces unsaved work.
  if (saved !== seen) {
    setSeen(saved)
    if (!isDirty) {
      setBase(saved)
      setForm(saved)
    }
  }
  const isOutdated = isDirty && !sameForm(saved, base)

  function open(id: string) {
    isLeaving.current = true
    void navigate(`/questions/${id}`, { replace: true, state })
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (save.isPending) return
    setChecked(true)
    const isValid = form.moduleId !== '' && form.items.every((item) => item.prompt.trim() !== '')
    if (!isValid) {
      // Waits until the errors are on the page.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      )
      return
    }
    save.mutate(form, {
      onSuccess: ({ form: next, ids }) => {
        setChecked(false)
        setBase(next)
        // New questions of a set now have IDs. Without them the next save would add them again.
        setForm(next)
        toast(t('editor.saved'))
        const [firstId] = ids
        if (firstId && !(openId && ids.includes(openId))) open(firstId)
      },
    })
  }

  return (
    <>
      {first && (
        <div className="questions-toolbar">
          {/* One question with changes means that the whole set has some to publish. */}
          <QuestionStatus question={{ ...first, current: (unpublished ?? first).current }} />
          <QuestionActions
            questions={questions}
            disabled={isDirty || save.isPending}
            onCopied={([id]) => id && navigate(`/questions/${id}`, { state })}
          />
          {isDirty && <p className="questions-note">{t('editor.saveFirst')}</p>}
        </div>
      )}
      {isArchived && <Notice>{t('editor.archived')}</Notice>}
      {isOutdated && <Notice tone="warning">{t('editor.outdated')}</Notice>}
      <div className="questions-editor">
        <form className="questions-stack" ref={formRef} onSubmit={submit} noValidate>
          <fieldset className="questions-plain" disabled={isArchived || save.isPending}>
            <FormFields form={form} onChange={setForm} isNew={isNew} checked={checked} />
          </fieldset>
          {save.isError && (
            <Notice tone="danger" title={t('editor.failed')} announce>
              {errorText(save.error)}
            </Notice>
          )}
          {!isArchived && (
            <div className="questions-save">
              <Button
                variant="primary"
                type="submit"
                loading={save.isPending}
                disabled={!isDirty && !isNew}
              >
                {t('editor.save')}
              </Button>
              <span className="questions-note">
                {t(isDirty ? 'editor.unsaved' : 'editor.draftNote')}
              </span>
            </div>
          )}
        </form>
        <section className="questions-preview">
          <h2>{t('preview.title')}</h2>
          <QuestionPreview form={form} />
        </section>
      </div>
      <LeaveGuard isDirty={isDirty} isLeaving={isLeaving} />
    </>
  )
}

/** Warns before unsaved work is lost, both inside the app and when the tab closes. */
function LeaveGuard({ isDirty, isLeaving }: { isDirty: boolean; isLeaving: { current: boolean } }) {
  const { t } = useTranslation('questions')
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const isAllowed = isLeaving.current
    isLeaving.current = false
    const isSamePage =
      currentLocation.pathname === nextLocation.pathname &&
      currentLocation.search === nextLocation.search
    return isDirty && !isAllowed && !isSamePage
  })

  useEffect(() => {
    if (!isDirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty])

  const stay = () => blocker.reset?.()
  return (
    <Dialog
      open={blocker.state === 'blocked'}
      title={t('leave.title')}
      onClose={stay}
      actions={
        <>
          <Button variant="danger" onClick={() => blocker.proceed?.()}>
            {t('leave.leave')}
          </Button>
          <Button variant="primary" onClick={stay}>
            {t('leave.stay')}
          </Button>
        </>
      }
    >
      <p className="questions-note">{t('leave.note')}</p>
    </Dialog>
  )
}

function FormFields({
  form,
  onChange,
  isNew,
  checked,
}: {
  form: QuestionForm
  onChange: (form: QuestionForm) => void
  isNew: boolean
  checked: boolean
}) {
  const { t } = useTranslation('questions')
  const { data: courses = [] } = useCourses()
  const addItem = useRef<HTMLDivElement>(null)
  const isSet = form.type === 'matching'
  const module = courses.flatMap(({ modules }) => modules).find(({ id }) => id === form.moduleId)

  const changeItem = (item: ItemForm) =>
    onChange({
      ...form,
      items: form.items.map((other) => (other.localId === item.localId ? item : other)),
    })

  return (
    <div className="questions-stack">
      {isNew ? (
        <ModuleField
          value={form.moduleId}
          onChange={(moduleId) =>
            onChange({
              ...form,
              moduleId,
              items: form.items.map((item) => ({ ...item, topicId: null })),
            })
          }
          emptyLabel={t('fields.choose')}
          error={checked && !form.moduleId ? t('editor.moduleNeeded') : undefined}
        />
      ) : (
        module && (
          <p className="questions-note">
            {t('fields.module')}: {module.title}
          </p>
        )
      )}
      <TextAreaField
        label={t(isSet ? 'fields.setInstruction' : 'fields.instruction')}
        rows={2}
        maxLength={5000}
        value={form.instruction}
        onChange={(event) => onChange({ ...form, instruction: event.target.value })}
      />
      {isSet && <OptionFields form={form} onChange={onChange} />}
      {form.items.map((item, index) =>
        isSet ? (
          <fieldset key={item.localId} className="questions-item">
            <legend>{t('editor.item', { number: index + 1 })}</legend>
            <ItemFields form={form} item={item} onChange={changeItem} checked={checked} />
            {item.isPublished ? (
              <p className="questions-note">{t('editor.cannotRemove')}</p>
            ) : (
              form.items.length > 1 && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    onChange({
                      ...form,
                      items: form.items.filter(({ localId }) => localId !== item.localId),
                    })
                    // The pressed button is gone, so focus moves to the nearest one that stays.
                    addItem.current?.querySelector('button')?.focus()
                  }}
                >
                  {t('editor.removeItem', { number: index + 1 })}
                </Button>
              )
            )}
          </fieldset>
        ) : (
          <ItemFields
            key={item.localId}
            form={form}
            item={item}
            onChange={changeItem}
            checked={checked}
          >
            <OptionFields form={form} onChange={onChange} />
          </ItemFields>
        ),
      )}
      {isSet && (
        <div ref={addItem}>
          <Button
            disabled={form.items.length >= maxItems}
            onClick={() => onChange({ ...form, items: [...form.items, emptyItem()] })}
          >
            {t('editor.addItem')}
          </Button>
        </div>
      )}
    </div>
  )
}

function OptionFields({
  form,
  onChange,
}: {
  form: QuestionForm
  onChange: (form: QuestionForm) => void
}) {
  const { t } = useTranslation('questions')
  const id = useId()
  const add = useRef<HTMLDivElement>(null)
  const { options } = form
  const setOptions = (next: QuestionForm['options']) => onChange({ ...form, options: next })

  return (
    <fieldset className="questions-group">
      <legend>{t('fields.options')}</legend>
      {options.map((option, index) => {
        const letter = letterAt(index)
        return (
          <div key={option.localId} className="questions-option">
            <span aria-hidden="true">{letter}</span>
            <input
              className="ui-input"
              id={`${id}-${option.localId}`}
              aria-label={t('editor.option', { letter })}
              maxLength={1000}
              value={option.text}
              onChange={(event) =>
                setOptions(
                  options.map((other) =>
                    other.localId === option.localId
                      ? { ...other, text: event.target.value }
                      : other,
                  ),
                )
              }
            />
            <IconButton
              icon="close"
              label={t('editor.removeOption', { letter })}
              disabled={options.length <= 2}
              onClick={() => {
                onChange({
                  ...form,
                  options: options.filter(({ localId }) => localId !== option.localId),
                  items: form.items.map((item) =>
                    item.correctOption === option.localId ? { ...item, correctOption: null } : item,
                  ),
                })
                add.current?.querySelector('button')?.focus()
              }}
            />
          </div>
        )
      })}
      <div ref={add}>
        <Button
          variant="quiet"
          disabled={options.length >= maxOptions}
          onClick={() => setOptions([...options, emptyOption()])}
        >
          {t('editor.addOption')}
        </Button>
      </div>
    </fieldset>
  )
}

function ItemFields({
  form,
  item,
  onChange,
  checked,
  children,
}: {
  form: QuestionForm
  item: ItemForm
  onChange: (item: ItemForm) => void
  checked: boolean
  children?: React.ReactNode
}) {
  const { t } = useTranslation('questions')
  const change = (values: Partial<ItemForm>) => onChange({ ...item, ...values })
  return (
    <div className="questions-stack">
      <TextAreaField
        label={t('fields.prompt')}
        required
        rows={3}
        maxLength={5000}
        value={item.prompt}
        onChange={(event) => change({ prompt: event.target.value })}
        error={checked && !item.prompt.trim() ? t('editor.promptNeeded') : undefined}
      />
      {children}
      <SelectField
        label={t('fields.correctOption')}
        value={item.correctOption ?? ''}
        onChange={(event) => change({ correctOption: event.target.value || null })}
      >
        <option value="">{t('fields.choose')}</option>
        {form.options.map(({ localId, text }, index) => (
          <option key={localId} value={localId}>
            {letterAt(index)}. {text}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        label={t('fields.explanation')}
        rows={3}
        maxLength={5000}
        value={item.explanation}
        onChange={(event) => change({ explanation: event.target.value })}
      />
      <div className="questions-pair">
        <TopicField
          moduleId={form.moduleId}
          value={item.topicId ?? ''}
          onChange={(topicId) => change({ topicId: topicId || null })}
          emptyLabel={t('fields.choose')}
        />
        <DifficultyField
          value={item.difficulty ?? ''}
          onChange={(value) => change({ difficulty: (value || null) as ItemForm['difficulty'] })}
          emptyLabel={t('fields.choose')}
        />
      </div>
      <CheckboxField
        label={t('fields.isOriginal')}
        checked={item.isOriginal}
        onChange={(event) => change({ isOriginal: event.target.checked })}
      />
      <SourceField
        value={item.sourceId ?? ''}
        onChange={(sourceId) => change({ sourceId: sourceId || null })}
        emptyLabel={t('fields.noSource')}
        hint={item.isOriginal ? undefined : t('fields.sourceNeeded')}
        canCreate
      />
    </div>
  )
}
