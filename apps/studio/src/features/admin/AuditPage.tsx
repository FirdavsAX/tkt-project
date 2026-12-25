import { LoadMore, QueryContent, useApi, useFormatDate } from '@exam-prep/app-core'
import { type AuditEntry, auditLogSchema } from '@exam-prep/contracts/audit-log'
import { type Column, EmptyState, SelectField, Table } from '@exam-prep/ui/components'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { AdminTabs, adminKey, toQuery } from './shared'

/** Offered in the filter. Others join it when they appear in the list. */
const knownActions = [
  'access.granted',
  'access.revoked',
  'role.granted',
  'role.revoked',
  'device_limit.reset',
  'account.deleted',
  'session.token_reused',
  'product.created',
  'product.updated',
  'price.changed',
  'sales_settings.updated',
  'promo_code.created',
  'promo_code.updated',
  'purchase_request.confirmed',
  'purchase_request.rejected',
  'lesson.published',
  'lesson.archived',
  'question.published',
  'question.archived',
  'question.restored',
  'question.moved',
  'deck.published',
  'deck.archived',
  'assessment.published',
  'assessment.archived',
]

/** The account an entry is about, when it is about one. */
function subjectOf({ entityType, entityId, details }: AuditEntry) {
  if (entityType === 'user') return entityId
  return typeof details.userId === 'string' ? details.userId : null
}

export function AuditPage() {
  const { t, i18n } = useTranslation('admin')
  const api = useApi()
  const formatDate = useFormatDate({ time: true })
  const [params, setParams] = useSearchParams()
  const action = params.get('action') ?? ''
  const scope = {
    actorId: params.get('actorId') ?? '',
    entityType: params.get('entityType') ?? '',
    entityId: params.get('entityId') ?? '',
  }
  const isScoped = Object.values(scope).some(Boolean)

  const log = useInfiniteQuery({
    queryKey: [adminKey, 'audit', action, scope],
    queryFn: ({ pageParam, signal }) =>
      api(
        auditLogSchema,
        `/v1/operations/audit-log?${toQuery({ ...scope, action, cursor: pageParam })}`,
        { signal },
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })

  const items = log.data?.pages.flatMap((page) => page.items) ?? []
  const actions = [
    ...new Set([...knownActions, ...items.map((item) => item.action), ...(action ? [action] : [])]),
  ]
  // A new kind of entry shows its code until it gets a name here.
  const nameOf = (group: 'actions' | 'entities', code: string) => {
    const key = `audit.${group}.${code.replace('.', '_')}`
    return i18n.exists(key, { ns: 'admin' }) ? t(key) : code
  }

  const columns: Column<AuditEntry>[] = [
    { id: 'time', header: t('audit.time'), cell: ({ createdAt }) => formatDate(createdAt) },
    {
      id: 'actor',
      header: t('audit.actor'),
      cell: ({ actor }) => {
        if (!actor) return t('audit.system')
        if (actor.name === null) return t('audit.deletedActor')
        return <Link to={`/admin/users/${actor.id}`}>{actor.name || t('noName')}</Link>
      },
    },
    {
      id: 'action',
      header: t('audit.action'),
      rowHeader: true,
      cell: (entry) => nameOf('actions', entry.action),
    },
    {
      id: 'object',
      header: t('audit.object'),
      cell: (entry) => {
        const subject = subjectOf(entry)
        return subject ? (
          <Link to={`/admin/users/${subject}`}>{t('audit.openUser')}</Link>
        ) : (
          nameOf('entities', entry.entityType)
        )
      },
    },
    { id: 'reason', header: t('audit.reason'), cell: ({ reason }) => reason ?? '–' },
    {
      id: 'details',
      header: t('audit.details'),
      cell: ({ entityType, entityId, details }) => (
        <details className="admin-details">
          <summary>{t('audit.show')}</summary>
          <pre>{JSON.stringify({ entityType, entityId, ...details }, null, 2)}</pre>
        </details>
      ),
    },
  ]

  return (
    <>
      <h1>{t('audit.title')}</h1>
      <AdminTabs />
      <div className="admin-stack">
        <div className="admin-filter">
          <SelectField
            label={t('audit.action')}
            value={action}
            onChange={(event) => setParams(toQuery({ ...scope, action: event.target.value }))}
          >
            <option value="">{t('audit.anyAction')}</option>
            {actions.map((code) => (
              <option key={code} value={code}>
                {nameOf('actions', code)}
              </option>
            ))}
          </SelectField>
        </div>
        {isScoped && (
          <p>
            {t(scope.actorId ? 'audit.byOne' : 'audit.aboutOne')}{' '}
            <Link to={`/admin/audit?${toQuery({ action })}`}>{t('audit.showAll')}</Link>
          </p>
        )}
        <QueryContent query={log}>
          {() =>
            items.length === 0 ? (
              <EmptyState title={t('audit.empty')} />
            ) : (
              <>
                <Table
                  caption={t('audit.caption')}
                  columns={columns}
                  rows={items}
                  rowKey={(item) => String(item.id)}
                />
                <LoadMore query={log} />
              </>
            )
          }
        </QueryContent>
      </div>
    </>
  )
}
