import { useApi, useFormatDate } from '@exam-prep/app-core'
import {
  purchaseStatusSchema,
  type StaffPurchase,
  staffPurchaseSchema,
} from '@exam-prep/contracts/commerce-requests'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SelectField,
  Table,
  TextAreaField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { requestNumber, salesKey, useMoney, useRequests } from './api'
import { FormDialog } from './FormDialog'

const statusTone = {
  open: 'warning',
  confirmed: 'success',
  rejected: 'danger',
  cancelled: 'muted',
  expired: 'muted',
} as const

type Decision = 'confirm' | 'reject'

/** Open requests come first, because they are the ones that wait for the admin. */
export function RequestsPage() {
  const { t } = useTranslation('sales')
  const [params, setParams] = useSearchParams()
  const asked = params.get('status') ?? 'open'
  const parsed = purchaseStatusSchema.safeParse(asked)
  const status = parsed.success ? parsed.data : asked === 'all' ? '' : 'open'
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1)
  const { data, isError, isFetching, refetch } = useRequests(status, page)
  const [decision, setDecision] = useState<{ name: Decision; request: StaffPurchase } | null>(null)
  const money = useMoney()
  const date = useFormatDate({ time: true })
  const show = (values: { status?: string; page?: string }) =>
    setParams({ status: status || 'all', ...values }, { preventScrollReset: true })

  return (
    <>
      <div className="sales-filter">
        <SelectField
          label={t('requests.filter')}
          value={status || 'all'}
          onChange={(event) => show({ status: event.target.value })}
        >
          {purchaseStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {t(`status.${value}`)}
            </option>
          ))}
          <option value="all">{t('requests.all')}</option>
        </SelectField>
      </div>
      {!data && isError && <ErrorState onRetry={() => void refetch()} retrying={isFetching} />}
      {!data && !isError && <LoadingState />}
      {data?.requests.length === 0 && (
        <EmptyState
          title={t(status === 'open' ? 'requests.nothingOpen' : 'requests.empty')}
          description={status === 'open' ? t('requests.nothingOpenHint') : undefined}
        />
      )}
      {data && data.requests.length > 0 && (
        <div aria-busy={isFetching}>
          <Table
            captionHidden
            caption={t('requests.caption')}
            rows={data.requests}
            rowKey={({ id }) => id}
            columns={[
              {
                id: 'student',
                header: t('requests.student'),
                rowHeader: true,
                cell: ({ id, userId, userName, createdAt }) => (
                  <div className="sales-cell">
                    <Link className="sales-link" to={`/admin/users/${userId}`}>
                      {userName ?? t('requests.noName')}
                    </Link>
                    <span className="sales-note">
                      {date(createdAt)}, {requestNumber(id)}
                    </span>
                  </div>
                ),
              },
              {
                id: 'product',
                header: t('requests.product'),
                cell: ({ productName }) => <div className="sales-cell">{productName}</div>,
              },
              {
                id: 'amount',
                header: t('requests.amount'),
                align: 'end',
                cell: (request) => (
                  <div className="sales-amount">
                    <strong>{money(request.finalAmount)}</strong>
                    {request.promoCode && (
                      <span className="sales-note">
                        {request.promoCode} (−{request.discountPercent}%)
                      </span>
                    )}
                  </div>
                ),
              },
              {
                id: 'status',
                header: t('requests.status'),
                cell: (request) => (
                  <div className="sales-cell">
                    <Badge tone={statusTone[request.status]}>{t(`status.${request.status}`)}</Badge>
                    <span className="sales-note">
                      {request.status === 'open'
                        ? t('requests.expires', { date: date(request.expiresAt) })
                        : request.closedAt && date(request.closedAt)}
                    </span>
                    {request.decisionReason && (
                      <span className="sales-note">{request.decisionReason}</span>
                    )}
                  </div>
                ),
              },
              {
                id: 'actions',
                header: t('actions'),
                cell: (request) =>
                  request.status === 'open' && (
                    <div className="sales-actions">
                      <Button onClick={() => setDecision({ name: 'confirm', request })}>
                        {t('confirm.open')}
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => setDecision({ name: 'reject', request })}
                      >
                        {t('reject.open')}
                      </Button>
                    </div>
                  ),
              },
            ]}
          />
        </div>
      )}
      {data && (page > 1 || data.hasMore) && (
        <nav className="sales-pages" aria-label={t('requests.pages')}>
          <Button disabled={page <= 1} onClick={() => show({ page: String(page - 1) })}>
            {t('requests.newer')}
          </Button>
          <Button disabled={!data.hasMore} onClick={() => show({ page: String(page + 1) })}>
            {t('requests.older')}
          </Button>
        </nav>
      )}
      {decision && (
        <DecisionDialog
          key={`${decision.name}-${decision.request.id}`}
          {...decision}
          onClose={() => setDecision(null)}
        />
      )}
    </>
  )
}

function DecisionDialog({
  name,
  request,
  onClose,
}: {
  name: Decision
  request: StaffPurchase
  onClose: () => void
}) {
  const { t } = useTranslation('sales')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const money = useMoney()
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const decide = useMutation({
    mutationFn: () =>
      api(staffPurchaseSchema, `/v1/commerce/requests/${request.id}/${name}`, {
        method: 'POST',
        ...(name === 'reject' && { body: { reason: reason.trim() } }),
      }),
    onSuccess: () => {
      toast(t(`${name}.done`))
      onClose()
    },
    // Someone else may have decided first, so a refusal needs the new state too.
    onSettled: () => queryClient.invalidateQueries({ queryKey: salesKey }),
  })

  return (
    <FormDialog
      title={t(`${name}.title`)}
      submitLabel={t(`${name}.submit`)}
      danger={name === 'reject'}
      pending={decide.isPending}
      error={decide.error}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true)
        if (name === 'confirm' || reason.trim()) decide.mutate()
      }}
    >
      <dl className="sales-facts">
        <div>
          <dt>{t('requests.student')}</dt>
          <dd>{request.userName ?? t('requests.noName')}</dd>
        </div>
        <div>
          <dt>{t('requests.number')}</dt>
          <dd>{requestNumber(request.id)}</dd>
        </div>
        <div>
          <dt>{t('requests.product')}</dt>
          <dd>{request.productName}</dd>
        </div>
        <div>
          <dt>{t('requests.amount')}</dt>
          <dd>
            <strong>{money(request.finalAmount)}</strong>
          </dd>
        </div>
      </dl>
      {name === 'confirm' ? (
        <Notice tone={request.finalAmount === 0 ? 'info' : 'warning'}>
          {t(request.finalAmount === 0 ? 'confirm.free' : 'confirm.note')}
        </Notice>
      ) : (
        <TextAreaField
          label={t('reject.reason')}
          hint={t('reject.hint')}
          required
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={checked && !reason.trim() ? t('reject.missing') : undefined}
        />
      )}
    </FormDialog>
  )
}
