import { useFormatDate } from '@exam-prep/app-core'
import {
  type AssessmentList,
  assessmentKindSchema,
  assessmentStatusSchema,
} from '@exam-prep/contracts/assessment-authoring'
import {
  Button,
  type Column,
  EmptyState,
  ErrorState,
  LoadingState,
  SelectField,
  Table,
} from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { useAssessments, useModules } from './api'
import { CreateDialog } from './CreateDialog'
import { StatusBadge } from './shared'
import './assessments.css'

type Row = AssessmentList['assessments'][number]

export function ListPage() {
  const { t } = useTranslation('assessments')
  const modules = useModules()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)

  const asked = params.get('module')
  const moduleId = (modules.data?.find(({ id }) => id === asked) ?? modules.data?.[0])?.id ?? ''
  // An unknown value in the address means no filter. The server would refuse it.
  const kind = assessmentKindSchema.safeParse(params.get('kind')).data ?? ''
  const status = assessmentStatusSchema.safeParse(params.get('status')).data ?? ''

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        if (value) current.set(name, value)
        else current.delete(name)
        return current
      },
      { replace: true },
    )
  }

  function content() {
    if (modules.isPending) return <LoadingState />
    if (modules.isError) {
      return <ErrorState onRetry={() => void modules.refetch()} retrying={modules.isFetching} />
    }
    if (moduleId === '') {
      return <EmptyState title={t('noModulesTitle')} description={t('noModulesDescription')} />
    }
    return (
      <>
        <div className="assessment-filters">
          <SelectField
            label={t('module')}
            value={moduleId}
            onChange={(event) => setFilter('module', event.target.value)}
          >
            {modules.data.map((module) => (
              <option key={module.id} value={module.id}>
                {module.courseTitle}, {module.title}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('kind')}
            value={kind}
            onChange={(event) => setFilter('kind', event.target.value)}
          >
            <option value="">{t('all')}</option>
            {assessmentKindSchema.options.map((option) => (
              <option key={option} value={option}>
                {t(`kinds.${option}`)}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t('status')}
            value={status}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            <option value="">{t('all')}</option>
            {assessmentStatusSchema.options.map((option) => (
              <option key={option} value={option}>
                {t(`statuses.${option}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <Results filters={{ moduleId, kind, status }} />
      </>
    )
  }

  return (
    <div className="assessment-page">
      <div className="assessment-heading">
        <h1>{t('title')}</h1>
        {moduleId !== '' && (
          <Button variant="primary" onClick={() => setCreating(true)}>
            {t('create')}
          </Button>
        )}
      </div>
      {content()}
      {creating && (
        <CreateDialog
          moduleId={moduleId}
          initialKind={kind || 'practice'}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}

function Results({ filters }: { filters: { moduleId: string; kind: string; status: string } }) {
  const { t } = useTranslation('assessments')
  const formatDate = useFormatDate({ time: true })
  const list = useAssessments(filters)

  if (list.isPending) return <LoadingState />
  if (list.isError) {
    return <ErrorState onRetry={() => void list.refetch()} retrying={list.isFetching} />
  }
  if (list.data.length === 0) {
    const filtered = filters.kind !== '' || filters.status !== ''
    return (
      <EmptyState
        title={t(filtered ? 'noMatchesTitle' : 'emptyTitle')}
        description={t(filtered ? 'noMatchesDescription' : 'emptyDescription')}
      />
    )
  }

  const columns: Column<Row>[] = [
    {
      id: 'title',
      header: t('name'),
      rowHeader: true,
      cell: ({ id, title }) => (
        <Link className="assessment-link" to={`/assessments/${id}`}>
          {title}
        </Link>
      ),
    },
    { id: 'kind', header: t('kind'), cell: ({ kind }) => t(`kinds.${kind}`) },
    {
      id: 'questionCount',
      header: t('questionCount'),
      align: 'end',
      cell: ({ questionCount }) => questionCount,
    },
    { id: 'status', header: t('status'), cell: (row) => <StatusBadge {...row} /> },
    { id: 'updatedAt', header: t('updatedAt'), cell: ({ updatedAt }) => formatDate(updatedAt) },
  ]
  return (
    <Table
      captionHidden
      caption={t('listCaption')}
      columns={columns}
      rows={list.data}
      rowKey={({ id }) => id}
    />
  )
}
