import { noContent, useApi } from '@exam-prep/app-core'
import { type StudioLesson, updateLessonSchema } from '@exam-prep/contracts/catalog'
import {
  Button,
  buttonClass,
  IconButton,
  LessonText,
  Notice,
  TextAreaField,
  TextField,
} from '@exam-prep/ui/components'
import { type FormEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useDateFormat } from '../questions/api'
import { TopicField } from '../questions/fields'
import { useChange, useErrorText, useLesson } from './api'
import {
  emptyEntry,
  type LessonForm,
  problemsOf,
  sameForm,
  tidy,
  toContent,
  toForm,
  youtubeKey,
} from './form'
import { LessonFiles } from './LessonFiles'
import { LessonDecks, LessonTests } from './LessonLinks'
import { MasteryField, toNumber } from './LessonsPage'
import { FormDialog, focusFirstError, LeaveGuard, Loaded, StatusBadge } from './parts'
import { VideoPlayer } from './VideoPlayer'

const maxEntries = 300

export function LessonPage() {
  const { t } = useTranslation('lessons')
  const { id = '' } = useParams()
  const query = useLesson(id)
  const moduleId = query.data?.moduleId
  return (
    <div className="builder-stack">
      <Link className="builder-back" to={`/lessons${moduleId ? `?module=${moduleId}` : ''}`}>
        {t('editor.back')}
      </Link>
      <h1>{t('editor.title')}</h1>
      <Loaded query={query}>{(lesson) => <LessonEditor key={lesson.id} lesson={lesson} />}</Loaded>
    </div>
  )
}

function LessonEditor({ lesson }: { lesson: StudioLesson }) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const errorText = useErrorText()
  const version = lesson.draft ?? lesson.published
  const saved = useMemo(() => (version ? toForm(version) : emptyForm), [version])
  const [base, setBase] = useState(saved)
  const [seen, setSeen] = useState(saved)
  const [form, setForm] = useState(saved)
  const [checked, setChecked] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const isDirty = !sameForm(form, base)

  const save = useChange(
    (next: LessonForm) =>
      api(noContent, `/v1/catalog/studio/lessons/${lesson.id}/draft`, {
        method: 'PUT',
        body: toContent(next),
      }),
    { done: t('editor.saved'), inDialog: true },
  )

  // The server's copy changed. It never replaces unsaved work.
  if (saved !== seen) {
    setSeen(saved)
    if (!isDirty && !sameForm(saved, base)) {
      setBase(saved)
      setForm(saved)
    }
  }
  const isOutdated = isDirty && !save.isPending && !sameForm(saved, base)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (save.isPending) return
    setChecked(true)
    if (problemsOf(form).size > 0) {
      focusFirstError(formRef.current)
      return
    }
    const next = tidy(form)
    save.mutate(next, {
      onSuccess: () => {
        setChecked(false)
        setBase(next)
        setForm(next)
      },
    })
  }

  return (
    <>
      <LessonToolbar lesson={lesson} disabled={isDirty || save.isPending} />
      {isDirty && <p className="builder-note">{t('editor.saveFirst')}</p>}
      {lesson.status === 'archived' && <Notice>{t('editor.archived')}</Notice>}
      {isOutdated && <Notice tone="warning">{t('editor.outdated')}</Notice>}
      <div className="builder-columns">
        <form className="builder-stack" ref={formRef} onSubmit={submit} noValidate>
          <fieldset className="builder-plain builder-stack" disabled={save.isPending}>
            <LessonFields
              moduleId={lesson.moduleId}
              form={form}
              onChange={setForm}
              problems={checked ? problemsOf(form) : noProblems}
            />
          </fieldset>
          {save.isError && (
            <Notice tone="danger" title={t('editor.failed')} announce>
              {errorText(save.error)}
            </Notice>
          )}
          <div className="builder-row">
            <Button variant="primary" type="submit" loading={save.isPending} disabled={!isDirty}>
              {t('editor.save')}
            </Button>
            <span className="builder-note">
              {t(isDirty ? 'editor.unsaved' : 'editor.draftNote')}
            </span>
          </div>
        </form>
        <aside className="builder-stack" aria-label={t('editor.aside')}>
          <Notice>{t('editor.atOnce')}</Notice>
          <Mastery lesson={lesson} />
          <LessonTests lesson={lesson} />
          <LessonDecks lesson={lesson} />
          <History lesson={lesson} />
        </aside>
      </div>
      <LeaveGuard isDirty={isDirty} />
    </>
  )
}

const noProblems: ReadonlySet<string> = new Set()
const emptyForm: LessonForm = {
  title: '',
  topicId: '',
  videoLink: '',
  explanation: '',
  glossary: [],
  resources: [],
}

function LessonToolbar({ lesson, disabled }: { lesson: StudioLesson; disabled: boolean }) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const [isArchiving, setIsArchiving] = useState(false)
  const isArchived = lesson.status === 'archived'
  const publish = useChange(
    () => api(noContent, `/v1/catalog/studio/lessons/${lesson.id}/publish`, { method: 'POST' }),
    { done: t('done.publish') },
  )
  const archive = useChange(
    () => api(noContent, `/v1/catalog/studio/lessons/${lesson.id}/archive`, { method: 'POST' }),
    { done: t('done.archive'), inDialog: true, onDone: () => setIsArchiving(false) },
  )
  const canPublish = lesson.draft !== null || isArchived

  return (
    <div className="builder-row">
      <StatusBadge status={lesson.status} hasDraft={lesson.draft !== null} />
      <Button
        disabled={disabled || !canPublish}
        loading={publish.isPending}
        onClick={() => publish.mutate()}
      >
        {t(isArchived ? 'actions.restore' : 'actions.publish')}
      </Button>
      {/* The preview comes from the server, so it shows only what is saved. */}
      {disabled ? (
        <Button disabled>{t('actions.preview')}</Button>
      ) : (
        <Link className={buttonClass()} to={`/lessons/${lesson.id}/preview`}>
          {t('actions.preview')}
        </Link>
      )}
      {!isArchived && (
        <Button disabled={disabled} onClick={() => setIsArchiving(true)}>
          {t('actions.archive')}
        </Button>
      )}
      {isArchiving && (
        <FormDialog
          title={t('archive.title')}
          submit={t('actions.archive')}
          danger
          pending={archive.isPending}
          error={archive.error}
          onSubmit={() => archive.mutate()}
          onClose={() => setIsArchiving(false)}
        >
          <p className="builder-note">{t('archive.note')}</p>
        </FormDialog>
      )}
    </div>
  )
}

type FieldsProps = {
  form: LessonForm
  onChange: (form: LessonForm) => void
  problems: ReadonlySet<string>
}

function LessonFields({ moduleId, form, onChange, problems }: FieldsProps & { moduleId: string }) {
  const { t } = useTranslation('lessons')
  const videoKey = youtubeKey(form.videoLink)
  return (
    <>
      <TextField
        label={t('fields.title')}
        maxLength={200}
        value={form.title}
        onChange={(event) => onChange({ ...form, title: event.target.value })}
        error={problems.has('title') ? t('needed.title') : undefined}
      />
      <TopicField
        moduleId={moduleId}
        value={form.topicId}
        onChange={(topicId) => onChange({ ...form, topicId })}
        emptyLabel={t('noTopic')}
      />
      <TextField
        type="url"
        label={t('fields.video')}
        hint={t('video.hint')}
        value={form.videoLink}
        onChange={(event) => onChange({ ...form, videoLink: event.target.value })}
        error={problems.has('video') ? t('needed.video') : undefined}
      />
      {videoKey && (
        <div className="builder-tight">
          <VideoPlayer videoKey={videoKey} title={form.title} />
          <p className="builder-note">{t('video.replace')}</p>
        </div>
      )}
      <TextAreaField
        label={t('fields.explanation')}
        hint={t('explanationHint')}
        rows={12}
        maxLength={100_000}
        value={form.explanation}
        onChange={(event) => onChange({ ...form, explanation: event.target.value })}
      />
      {form.explanation.trim() && (
        <details>
          <summary>{t('explanationPreview')}</summary>
          <LessonText markdown={form.explanation} contentLang="" />
        </details>
      )}
      <LessonFiles
        resources={form.resources}
        onChange={(resources) => onChange({ ...form, resources })}
      />
      <Glossary form={form} onChange={onChange} problems={problems} />
    </>
  )
}

function Glossary({ form, onChange, problems }: FieldsProps) {
  const { t } = useTranslation('lessons')
  const add = useRef<HTMLDivElement>(null)
  const setGlossary = (glossary: LessonForm['glossary']) => onChange({ ...form, glossary })
  return (
    <fieldset className="builder-group">
      <legend>{t('fields.glossary')}</legend>
      {form.glossary.map((entry, index) => {
        const field = (name: 'term' | 'definition', maxLength: number) => ({
          label: t(`glossary.${name}`),
          maxLength,
          value: entry[name],
          onChange: (event: { target: { value: string } }) =>
            setGlossary(form.glossary.with(index, { ...entry, [name]: event.target.value })),
          error: problems.has(`glossary.${index}.${name}`) ? t(`needed.${name}`) : undefined,
        })
        return (
          <div key={entry.localId} className="builder-entry">
            <TextField {...field('term', 200)} />
            <TextField {...field('definition', 2000)} />
            <IconButton
              icon="close"
              label={t('glossary.remove', { name: entry.term || index + 1 })}
              onClick={() => {
                setGlossary(form.glossary.filter((_, other) => other !== index))
                // The pressed button is gone, so focus moves to one that stays.
                add.current?.querySelector('button')?.focus()
              }}
            />
          </div>
        )
      })}
      <div ref={add}>
        <Button
          disabled={form.glossary.length >= maxEntries}
          onClick={() => setGlossary([...form.glossary, emptyEntry()])}
        >
          {t('glossary.add')}
        </Button>
      </div>
    </fieldset>
  )
}

function Mastery({ lesson }: { lesson: StudioLesson }) {
  const { t } = useTranslation('lessons')
  const [isOpen, setIsOpen] = useState(false)
  return (
    <section className="builder-card">
      <h2>{t('fields.masteryPercent')}</h2>
      <div className="builder-row">
        <strong>{t('percent', { value: lesson.masteryPercent })}</strong>
        <Button onClick={() => setIsOpen(true)}>{t('actions.change')}</Button>
      </div>
      {isOpen && <MasteryDialog lesson={lesson} onClose={() => setIsOpen(false)} />}
    </section>
  )
}

function MasteryDialog({ lesson, onClose }: { lesson: StudioLesson; onClose: () => void }) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const [value, setValue] = useState(String(lesson.masteryPercent))
  const [checked, setChecked] = useState(false)
  const parsed = updateLessonSchema.safeParse({ masteryPercent: toNumber(value) })
  const change = useChange(
    (body: unknown) =>
      api(noContent, `/v1/catalog/studio/lessons/${lesson.id}`, { method: 'PATCH', body }),
    { done: t('done.mastery'), inDialog: true, onDone: onClose },
  )
  return (
    <FormDialog
      title={t('fields.masteryPercent')}
      submit={t('save')}
      pending={change.isPending}
      error={change.error}
      onSubmit={() => {
        setChecked(true)
        if (parsed.success) change.mutate(parsed.data)
      }}
      onClose={onClose}
    >
      <MasteryField
        value={value}
        onChange={setValue}
        error={checked && !parsed.success ? t('needed.mastery') : undefined}
      />
    </FormDialog>
  )
}

function History({ lesson }: { lesson: StudioLesson }) {
  const { t } = useTranslation('lessons')
  const date = useDateFormat({ hour: '2-digit', minute: '2-digit' })
  return (
    <section className="builder-card">
      <h2>{t('history.title')}</h2>
      {lesson.history.length === 0 ? (
        <p className="builder-note">{t('history.empty')}</p>
      ) : (
        <ul className="builder-list">
          {lesson.history.map((version) => (
            <li key={version.id}>
              <span className="builder-tight">
                <Link
                  className="builder-link"
                  to={`/lessons/${lesson.id}/preview?version=${version.id}`}
                >
                  {t('history.version', { number: version.versionNumber })}: {version.title}
                </Link>
                <span className="builder-note">{date.format(new Date(version.publishedAt))}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
