import { useApi, useFormatDate } from '@exam-prep/app-core'
import type { Assessment, AssessmentContent } from '@exam-prep/contracts/assessment-authoring'
import {
  Button,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useBlocker, useParams, useSearchParams } from 'react-router'
import {
  archiveAssessment,
  keys,
  publishAssessment,
  saveDraft,
  useAssessment,
  useFailureToast,
} from './api'
import { BlueprintTable } from './BlueprintTable'
import { CheckPanel } from './CheckPanel'
import { type Form, formOf, isChanged, newestVersion, readForm } from './form'
import { Preview } from './Preview'
import { QuestionList } from './QuestionList'
import { SettingsFields } from './SettingsFields'
import { ConfirmDialog, StatusBadge } from './shared'
import './assessments.css'

export function EditorPage() {
  const { t } = useTranslation('assessments')
  const { assessmentId = '' } = useParams()
  const assessment = useAssessment(assessmentId)

  if (assessment.data) return <Editor key={assessmentId} assessment={assessment.data} />
  if (assessment.isPending) {
    return (
      <>
        <h1>{t('title')}</h1>
        <LoadingState />
      </>
    )
  }
  const { error } = assessment
  const missing = 'status' in error && (error.status === 404 || error.status === 400)
  return (
    <>
      <h1>{t('title')}</h1>
      {missing ? (
        <EmptyState
          title={t('missingTitle')}
          action={
            <Link className={buttonClass()} to="/assessments">
              {t('backToList')}
            </Link>
          }
        />
      ) : (
        <ErrorState onRetry={() => void assessment.refetch()} retrying={assessment.isFetching} />
      )}
    </>
  )
}

function Editor({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation('assessments')
  const { id, kind, moduleId, status, draft, history } = assessment
  const api = useApi()
  const toast = useToast()
  const showFailure = useFailureToast()
  const queryClient = useQueryClient()
  const formatDate = useFormatDate({ time: true })
  const [params, setParams] = useSearchParams()
  const [asking, setAsking] = useState<'publish' | 'archive' | null>(null)
  const [refusals, setRefusals] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  const checks = useRef<HTMLElement>(null)

  const saved = newestVersion(assessment)
  const [form, setForm] = useState(() => formOf(saved))
  const change = (changes: Partial<Form>) => setForm((current) => ({ ...current, ...changes }))
  const { content, errors } = readForm(form, kind)
  const changed = isChanged(form, saved, kind)

  // The field with the first mistake takes focus after every refused save.
  useEffect(() => {
    if (refusals > 0) page.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [refusals])

  const save = useMutation({
    mutationFn: async ({ content }: { form: Form; content: AssessmentContent }) => {
      const result = await saveDraft(api, id, content)
      const { length } = newestVersion(result).questions
      if (kind !== 'practice' || length === 0 || length === content.questionCount) return result
      // A matching set grew in the question bank, and a practice test asks every question.
      return saveDraft(api, id, { ...content, questionCount: length })
    },
    onSuccess: (result, sent) => {
      queryClient.setQueryData(keys.one(id), result)
      // The server may add the rest of a set. Changes made while it was saving stay.
      const { questions } = newestVersion(result)
      setForm((current) =>
        current.questions === sent.form.questions ? { ...current, questions } : current,
      )
      void queryClient.invalidateQueries({ queryKey: keys.check(id) })
      void queryClient.invalidateQueries({ queryKey: keys.lists })
    },
    onError: showFailure,
  })

  /** Answers whether the server now has what is on the screen. */
  async function saveForm() {
    if (save.isPending) return false
    if (!content) {
      setRefusals((count) => count + 1)
      return false
    }
    return save.mutateAsync({ form, content }).then(
      () => true,
      () => false,
    )
  }

  const saveIfChanged = async () => !changed || (await saveForm())

  const publish = useMutation({
    mutationFn: () => publishAssessment(api, id),
    onSuccess: ({ published, ...check }) => {
      queryClient.setQueryData(keys.check(id), check)
      if (published) {
        toast(t('publishedToast'))
        void queryClient.invalidateQueries({ queryKey: keys.one(id) })
        void queryClient.invalidateQueries({ queryKey: keys.lists })
      } else {
        toast(t('notPublished'), 'danger')
        checks.current?.focus()
      }
    },
    onError: showFailure,
    onSettled: () => setAsking(null),
  })

  const archive = useMutation({
    mutationFn: () => archiveAssessment(api, id),
    onSuccess: () => {
      toast(t('archivedToast'))
      void queryClient.invalidateQueries({ queryKey: keys.one(id) })
      void queryClient.invalidateQueries({ queryKey: keys.lists })
    },
    onError: showFailure,
    onSettled: () => setAsking(null),
  })

  useEffect(() => {
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])
  // The preview is the same page with another query, and it keeps the form.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      changed && currentLocation.pathname !== nextLocation.pathname,
  )

  if (params.has('preview')) {
    return <Preview assessmentId={id} onClose={() => setParams({}, { replace: true })} />
  }

  const canPublish = changed || draft !== null || status === 'archived'
  const shownErrors = refusals > 0 ? errors : new Set<never>()
  return (
    <div className="assessment-page" ref={page}>
      <Link className="assessment-link" to={`/assessments?module=${moduleId}`}>
        {t('backToList')}
      </Link>
      <div className="assessment-bar">
        <div className="assessment-bar-title">
          <h1>{saved.title}</h1>
          <div className="assessment-badges">
            <span className="assessment-muted">{t(`kinds.${kind}`)}</span>
            <StatusBadge status={status} hasDraft={draft !== null} />
            <span className="assessment-muted" role="status">
              {changed ? t('unsaved') : ''}
            </span>
          </div>
        </div>
        <div className="assessment-actions">
          <Button
            loading={save.isPending}
            onClick={async () => {
              if (!changed) toast(t('nothingToSave'), 'info')
              else if (await saveForm()) toast(t('savedToast'))
            }}
          >
            {t('save')}
          </Button>
          <Button
            onClick={async () => {
              if (await saveIfChanged()) setParams({ preview: '1' })
            }}
          >
            {t('preview')}
          </Button>
          {status !== 'archived' && (
            <Button variant="quiet" onClick={() => setAsking('archive')}>
              {t('archive')}
            </Button>
          )}
          {canPublish && (
            <Button
              variant="primary"
              onClick={() => {
                if (content) setAsking('publish')
                else setRefusals((count) => count + 1)
              }}
            >
              {t(status === 'archived' ? 'republish' : 'publish')}
            </Button>
          )}
        </div>
      </div>

      <CheckPanel
        ref={checks}
        assessmentId={id}
        moduleId={moduleId}
        questions={saved.questions}
        changed={changed}
        saving={save.isPending}
        onSave={() => void saveForm()}
      />
      <SettingsFields assessment={assessment} form={form} errors={shownErrors} onChange={change} />
      {errors.has('questionIds') && (
        <Notice tone="danger" announce>
          {t('errors.questionIds')}
        </Notice>
      )}
      {kind === 'practice' && errors.has('questionCount') && (
        <Notice tone="danger" announce>
          {t('errors.practiceQuestions')}
        </Notice>
      )}
      <QuestionList
        kind={kind}
        moduleId={moduleId}
        questions={form.questions}
        onChange={(questions) => change({ questions })}
      />
      {kind === 'mock' && <BlueprintTable moduleId={moduleId} form={form} onChange={change} />}

      {history.length > 0 && (
        <details className="assessment-section">
          <summary>{t('history')}</summary>
          <ul className="assessment-history">
            {history.map((version) => (
              <li key={version.id}>
                {t('historyEntry', {
                  number: version.versionNumber,
                  title: version.title,
                  date: formatDate(version.publishedAt),
                })}
              </li>
            ))}
          </ul>
        </details>
      )}

      {asking === 'publish' && (
        <ConfirmDialog
          title={t('publishTitle')}
          confirm={t('publish')}
          loading={save.isPending || publish.isPending}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            if (await saveIfChanged()) publish.mutate()
            else setAsking(null)
          }}
        >
          <p>{t('publishDescription')}</p>
        </ConfirmDialog>
      )}
      {asking === 'archive' && (
        <ConfirmDialog
          title={t('archiveTitle')}
          confirm={t('archive')}
          danger
          loading={archive.isPending}
          onClose={() => setAsking(null)}
          onConfirm={() => archive.mutate()}
        >
          <p>{t('archiveDescription')}</p>
        </ConfirmDialog>
      )}
      {blocker.state === 'blocked' && (
        <ConfirmDialog
          title={t('leaveTitle')}
          confirm={t('leave')}
          danger
          onClose={() => blocker.reset()}
          onConfirm={() => blocker.proceed()}
        >
          <p>{t('leaveDescription')}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
