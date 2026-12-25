import {
  ApiError,
  LoadMore,
  QueryContent,
  useApi,
  useFormatDate,
  useUser,
} from '@exam-prep/app-core'
import {
  type Issue,
  type IssueStatus,
  issueListSchema,
  issueSchema,
  issueStatusConflict,
  issueStatuses,
  issueStatusSchema,
} from '@exam-prep/contracts/issues'
import { Button, EmptyState, SelectField, useToast } from '@exam-prep/ui/components'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import './issues.css'

const issuesKey = 'issues'

/** Only which buttons to show. The server decides whether a change is allowed. */
const nextStatuses: Record<IssueStatus, readonly IssueStatus[]> = {
  new: ['in_progress', 'resolved', 'rejected'],
  in_progress: ['resolved', 'rejected'],
  resolved: ['in_progress'],
  rejected: ['in_progress'],
}

export function IssuesPage() {
  const { t } = useTranslation('issues')
  const api = useApi()
  const [params, setParams] = useSearchParams()
  const status = issueStatusSchema.safeParse(params.get('status')).data

  const issues = useInfiniteQuery({
    queryKey: [issuesKey, status],
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({
        ...(status && { status }),
        ...(pageParam && { cursor: pageParam }),
      })
      return api(issueListSchema, `/v1/operations/issues?${query}`, { signal })
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })

  return (
    <>
      <h1>{t('title')}</h1>
      <div className="issues">
        <SelectField
          label={t('filter')}
          value={status ?? ''}
          onChange={({ target }) => setParams(target.value ? { status: target.value } : {})}
        >
          <option value="">{t('all')}</option>
          {issueStatuses.map((name) => (
            <option key={name} value={name}>
              {t(`status.${name}`)}
            </option>
          ))}
        </SelectField>
        <QueryContent query={issues}>
          {({ pages }) => {
            const items = pages.flatMap((page) => page.items)
            if (items.length === 0) {
              return <EmptyState title={t('empty')} description={t('emptyDescription')} />
            }
            return (
              <>
                <ul className="issues-list">
                  {items.map((issue) => (
                    <IssueItem key={issue.id} issue={issue} />
                  ))}
                </ul>
                <LoadMore query={issues} />
              </>
            )
          }}
        </QueryContent>
      </div>
    </>
  )
}

function IssueItem({ issue }: { issue: Issue }) {
  const { t } = useTranslation('issues')
  const { id, target, message, status, reporterId, createdAt } = issue
  const api = useApi()
  const { roles } = useUser()
  const queryClient = useQueryClient()
  const showToast = useToast()
  const formatDate = useFormatDate({ time: true })

  const change = useMutation({
    mutationFn: (next: IssueStatus) =>
      api(issueSchema, `/v1/operations/issues/${id}`, { method: 'PATCH', body: { status: next } }),
    onSuccess: (_, next) => showToast(t('changed', { status: t(`status.${next}`) })),
    onError: (error) => {
      const conflict = error instanceof ApiError && error.code === issueStatusConflict
      showToast(t(conflict ? 'conflict' : 'failed'), 'danger')
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [issuesKey] }),
  })

  return (
    <li className="issues-item">
      <p className="issues-meta">
        <strong>{t(`status.${status}`)}</strong>
        <span>{formatDate(createdAt)}</span>
        {roles.includes('admin') && <Link to={`/admin/users/${reporterId}`}>{t('reporter')}</Link>}
      </p>
      <p className="issues-message">{message}</p>
      <p className="issues-target">
        {t(`target.${target.type}`, { version: target.versionNumber })}: {target.title}
      </p>
      <div className="issues-actions">
        {nextStatuses[status].map((next) => (
          <Button
            key={next}
            loading={change.isPending && change.variables === next}
            disabled={change.isPending && change.variables !== next}
            onClick={() => change.mutate(next)}
          >
            {t(next === 'in_progress' && status !== 'new' ? 'action.reopen' : `action.${next}`)}
          </Button>
        ))}
      </div>
    </li>
  )
}
