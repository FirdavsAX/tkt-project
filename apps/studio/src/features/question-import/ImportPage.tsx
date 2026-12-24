import { useApi } from '@exam-prep/app-core'
import { courseListSchema, topicListSchema } from '@exam-prep/contracts/catalog'
import {
  type ImportRow,
  type ImportRowResult,
  importBatchSchema,
  importCheckSchema,
  importSaveSchema,
} from '@exam-prep/contracts/question-import'
import {
  Button,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SelectField,
  SuccessState,
  TextField,
} from '@exam-prep/ui/components'
import { useMutation, useQuery } from '@tanstack/react-query'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { csvTemplate, headers, optionHeaders } from './columns'
import { Preview, ProblemList } from './Preview'
import { type PreviewRow, toPreview } from './preview'
import { FileProblem, readImportFile, toChunks } from './read-file'
import templateUrl from './template.xlsx?url'
import './question-import.css'

type Progress = { done: number; total: number }

type SaveJob = {
  /** Made once per confirmation, so sending the job again repeats nothing. */
  key: string
  moduleId: string
  fileName: string
  totalRows: number
  chunks: ImportRow[][]
}

export function ImportPage() {
  const { t } = useTranslation('question-import')
  // A new key clears the form and everything after it.
  const [round, setRound] = useState(0)
  return (
    <>
      <h1>{t('title')}</h1>
      <Import key={round} onRestart={() => setRound(round + 1)} />
    </>
  )
}

function Import({ onRestart }: { onRestart: () => void }) {
  const { t } = useTranslation('question-import')
  const api = useApi()
  const [moduleId, setModuleId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<Progress>({ done: 0, total: 0 })

  const courses = useQuery({
    queryKey: ['catalog', 'courses'],
    queryFn: ({ signal }) => api(courseListSchema, '/v1/catalog/courses', { signal }),
  })

  const check = useMutation({
    mutationFn: async (input: { file: File; moduleId: string }) => {
      const { rows, ignoredHeaders } = await readImportFile(input.file)
      const chunks = toChunks(rows)
      const results: ImportRowResult[] = []
      for (const [done, chunk] of chunks.entries()) {
        setProgress({ done, total: chunks.length })
        const body = { moduleId: input.moduleId, rows: chunk }
        const answer = await api(importCheckSchema, '/v1/question-bank/imports/check', {
          method: 'POST',
          body,
        })
        results.push(...answer.rows)
      }
      return { rows: toPreview(rows, results), ignoredHeaders }
    },
  })

  const save = useMutation({
    mutationFn: async (job: SaveJob) => {
      const { id } = await api(importBatchSchema, '/v1/question-bank/imports', {
        method: 'POST',
        body: { fileName: job.fileName, totalRows: job.totalRows },
        headers: { 'idempotency-key': job.key },
      })
      let savedRows = 0
      const refused: ImportRowResult[] = []
      for (const [done, rows] of job.chunks.entries()) {
        setProgress({ done, total: job.chunks.length })
        const answer = await api(importSaveSchema, `/v1/question-bank/imports/${id}/rows`, {
          method: 'POST',
          body: { moduleId: job.moduleId, rows },
          headers: { 'idempotency-key': `${job.key}:${done}` },
        })
        savedRows += answer.savedRows
        refused.push(...answer.refused)
      }
      return { savedRows, refused }
    },
  })

  if (courses.isPending) return <LoadingState />
  if (courses.isError) {
    return <ErrorState onRetry={() => void courses.refetch()} retrying={courses.isFetching} />
  }
  const withModules = courses.data.courses.filter((course) => course.modules.length > 0)
  if (withModules.length === 0) {
    return <EmptyState title={t('noModules')} description={t('noModulesHint')} />
  }

  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)
  if (save.isPending) return <LoadingState title={t('saving', { percent })} />
  if (save.isError) {
    // Another choice of rows now could repeat the ones that are already saved.
    return (
      <div className="question-import">
        <ErrorState
          title={t('saveFailed')}
          description={t('saveFailedHint')}
          onRetry={() => save.mutate(save.variables)}
        />
        <div>
          <Button onClick={onRestart}>{t('another')}</Button>
        </div>
      </div>
    )
  }
  if (save.isSuccess) {
    const { savedRows, refused } = save.data
    return (
      <Focused>
        <SuccessState
          title={t('saved', { count: savedRows })}
          description={t('savedHint')}
          action={<Button onClick={onRestart}>{t('another')}</Button>}
        />
        {refused.length > 0 && (
          <Notice tone="warning" title={t('refused', { count: refused.length })}>
            <ul className="question-import-list">
              {refused.map((row) => (
                <li key={row.row}>
                  {t('row', { row: row.row })}
                  <ProblemList {...row} sameAsRow={null} />
                </li>
              ))}
            </ul>
          </Notice>
        )}
      </Focused>
    )
  }

  const confirm = (rows: PreviewRow[], selection: ReadonlySet<number>) => {
    if (!file) return
    save.mutate({
      key: crypto.randomUUID(),
      moduleId,
      fileName: file.name.slice(0, 255),
      totalRows: rows.length,
      chunks: toChunks(rows.filter(({ row }) => selection.has(row)).map(toImportRow)),
    })
  }

  return (
    <div className="question-import">
      <Instructions />
      <form
        className="question-import-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (file) check.mutate({ file, moduleId })
        }}
      >
        <SelectField
          label={t('module')}
          required
          value={moduleId}
          disabled={check.isPending}
          onChange={(event) => {
            setModuleId(event.target.value)
            check.reset()
          }}
        >
          <option value="">{t('chooseModule')}</option>
          {withModules.map((course) => (
            <optgroup key={course.id} label={course.title}>
              {course.modules.map((module) => (
                <option key={module.id} value={module.id}>
                  {module.title}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
        {moduleId && <Topics moduleId={moduleId} />}
        <TextField
          label={t('file')}
          hint={t('fileHint')}
          type="file"
          accept=".xlsx,.csv"
          required
          disabled={check.isPending}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            check.reset()
          }}
        />
        <div>
          <Button type="submit" variant="primary" loading={check.isPending}>
            {t('check')}
          </Button>
        </div>
      </form>

      {check.isPending && <LoadingState title={t('checking', { percent })} />}
      {check.error instanceof FileProblem && (
        <Notice tone="danger" title={t('fileProblem')} announce>
          {t(`fileProblems.${check.error.code}`, check.error.details)}
        </Notice>
      )}
      {check.isError && !(check.error instanceof FileProblem) && (
        <ErrorState onRetry={() => check.mutate(check.variables)} />
      )}
      {check.isSuccess && (
        <Preview
          rows={check.data.rows}
          ignoredHeaders={check.data.ignoredHeaders}
          onConfirm={(selection) => confirm(check.data.rows, selection)}
        />
      )}
    </div>
  )
}

const toImportRow = ({ problems, warnings, sameAsRow, ...row }: PreviewRow): ImportRow => row

function Instructions() {
  const { t } = useTranslation('question-import')
  const described = headers.filter((header) => !optionHeaders.includes(header))
  return (
    <section className="question-import-intro">
      <p>{t('intro')}</p>
      <div className="question-import-actions">
        <a className={buttonClass()} href={templateUrl} download="questions.xlsx">
          {t('templateXlsx')}
        </a>
        <a
          className={buttonClass()}
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate)}`}
          download="questions.csv"
        >
          {t('templateCsv')}
        </a>
      </div>
      <details>
        <summary>{t('columnsTitle')}</summary>
        <dl className="question-import-columns">
          {described.map((header) => (
            <div key={header}>
              <dt>
                <code>{header}</code>
              </dt>
              <dd>{t(`columns.${header}`)}</dd>
            </div>
          ))}
          <div>
            <dt>
              <code>
                {optionHeaders[0]} … {optionHeaders.at(-1)}
              </code>
            </dt>
            <dd>{t('columns.options')}</dd>
          </div>
        </dl>
      </details>
    </section>
  )
}

/** A row must name one of them exactly, so the methodist sees them here. */
function Topics({ moduleId }: { moduleId: string }) {
  const { t } = useTranslation('question-import')
  const api = useApi()
  const { data } = useQuery({
    queryKey: ['catalog', 'topics', moduleId],
    queryFn: ({ signal }) =>
      api(topicListSchema, `/v1/catalog/studio/modules/${moduleId}/topics`, { signal }),
  })
  // The import works without this help, so a failure here is not shown.
  if (!data) return null
  if (data.topics.length === 0) return <Notice>{t('noTopics')}</Notice>
  return (
    <details>
      <summary>{t('topics', { count: data.topics.length })}</summary>
      <ul className="question-import-list">
        {data.topics.map((topic) => (
          <li key={topic.id}>{topic.title}</li>
        ))}
      </ul>
    </details>
  )
}

/** The button that led here is gone, so the keyboard continues from the result. */
function Focused({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div className="question-import" ref={ref} tabIndex={-1}>
      {children}
    </div>
  )
}
