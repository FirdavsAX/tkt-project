import { LoadMore, useApi, useFormatDate } from '@exam-prep/app-core'
import {
  type PromoCode,
  promoCodeSchema,
  type UpdatePromoCode,
} from '@exam-prep/contracts/commerce-promo'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SelectField,
  Table,
  TextField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCourses, useIdempotencyKey } from '../questions/api'
import {
  requestNumber,
  salesKey,
  useErrorText,
  usePromoCodes,
  useRedemptions,
  useSalesSettings,
} from './api'
import { FormDialog } from './FormDialog'
import {
  changesOf,
  emptyForm,
  lastMoment,
  type PromoForm,
  promoState,
  readForm,
  toForm,
} from './promo'

function useUpdatePromo() {
  const api = useApi()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: UpdatePromoCode }) =>
      api(promoCodeSchema, `/v1/commerce/promo-codes/${id}`, { method: 'PATCH', body: change }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: salesKey }),
  })
}

const stateTone = {
  active: 'success',
  planned: 'warning',
  disabled: 'neutral',
  expired: 'muted',
  usedUp: 'muted',
} as const

export function PromoCodesPage() {
  const { t } = useTranslation('sales')
  const { data, isError, isFetching, refetch } = usePromoCodes()
  const { data: courses = [] } = useCourses()
  const date = useFormatDate()
  const [editing, setEditing] = useState<PromoCode | 'new' | null>(null)
  const [shown, setShown] = useState<PromoCode | null>(null)
  const titles = new Map(
    courses.flatMap(({ modules }) => modules.map(({ id, title }) => [id, title])),
  )
  const period = ({ startsAt, expiresAt }: PromoCode) =>
    startsAt || expiresAt
      ? `${startsAt ? date(startsAt) : '…'} – ${expiresAt ? date(lastMoment(expiresAt)) : '…'}`
      : t('promo.always')

  if (!data) {
    if (!isError) return <LoadingState />
    return <ErrorState onRetry={() => void refetch()} retrying={isFetching} />
  }

  return (
    <>
      <div className="sales-header">
        <p className="sales-note">{t('promo.note')}</p>
        <Button variant="primary" onClick={() => setEditing('new')}>
          {t('promo.new')}
        </Button>
      </div>
      {data.length === 0 ? (
        <EmptyState title={t('promo.empty')} description={t('promo.emptyHint')} />
      ) : (
        <Table
          captionHidden
          caption={t('promo.caption')}
          rows={data}
          rowKey={({ id }) => id}
          columns={[
            {
              id: 'code',
              header: t('promo.code'),
              rowHeader: true,
              cell: (promo) => (
                <div className="sales-cell">
                  <strong>{promo.code}</strong>
                  <span className="sales-note">
                    {promo.moduleId ? (titles.get(promo.moduleId) ?? '…') : t('promo.everyModule')}
                  </span>
                  <span className="sales-note">{period(promo)}</span>
                </div>
              ),
            },
            {
              id: 'discount',
              header: t('promo.discount'),
              align: 'end',
              cell: ({ discountPercent }) => `${discountPercent}%`,
            },
            {
              id: 'uses',
              header: t('promo.uses'),
              align: 'end',
              cell: ({ useCount, totalLimit }) => (
                <span className="sales-nowrap">
                  {useCount} / {totalLimit ?? '∞'}
                </span>
              ),
            },
            {
              id: 'status',
              header: t('promo.status'),
              cell: (promo) => (
                <Badge tone={stateTone[promoState(promo)]}>
                  {t(`promo.state.${promoState(promo)}`)}
                </Badge>
              ),
            },
            {
              id: 'actions',
              header: t('actions'),
              cell: (promo) => (
                <div className="sales-actions">
                  <Button
                    aria-label={t('promo.editNamed', { code: promo.code })}
                    onClick={() => setEditing(promo)}
                  >
                    {t('edit')}
                  </Button>
                  <Button
                    variant="quiet"
                    aria-label={t('promo.usesOf', { code: promo.code })}
                    onClick={() => setShown(promo)}
                  >
                    {t('promo.history')}
                  </Button>
                  <SwitchButton promo={promo} />
                </div>
              ),
            },
          ]}
        />
      )}
      {editing && (
        <PromoDialog promo={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      {shown && <UsesDialog promo={shown} onClose={() => setShown(null)} />}
    </>
  )
}

/** Works at once, because switching the code back on undoes it. */
function SwitchButton({ promo }: { promo: PromoCode }) {
  const { t } = useTranslation('sales')
  const toast = useToast()
  const errorText = useErrorText()
  const update = useUpdatePromo()
  const name = promo.isEnabled ? 'disable' : 'enable'
  return (
    <Button
      variant="quiet"
      aria-label={t(`promo.${name}Named`, { code: promo.code })}
      loading={update.isPending}
      onClick={() =>
        update.mutate(
          { id: promo.id, change: { isEnabled: !promo.isEnabled } },
          {
            onSuccess: () => toast(t(`promo.${name}d`)),
            onError: (error) => toast(errorText(error), 'danger'),
          },
        )
      }
    >
      {t(`promo.${name}`)}
    </Button>
  )
}

function PromoDialog({ promo, onClose }: { promo: PromoCode | null; onClose: () => void }) {
  const { t } = useTranslation('sales')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const idempotency = useIdempotencyKey()
  const { data: courses = [] } = useCourses()
  const { data: settings } = useSalesSettings()
  const [initial] = useState(() => (promo ? toForm(promo) : emptyForm))
  const [form, setForm] = useState(initial)
  const [checked, setChecked] = useState(false)
  const { data, invalid } = readForm(form)
  const done = () => {
    toast(t(promo ? 'promo.changed' : 'promo.created'))
    onClose()
  }
  const update = useUpdatePromo()
  const create = useMutation({
    mutationFn: (body: object) =>
      api(promoCodeSchema, '/v1/commerce/promo-codes', {
        method: 'POST',
        headers: idempotency.headersFor(body),
        body,
      }),
    onSuccess: async () => {
      done()
      await queryClient.invalidateQueries({ queryKey: salesKey })
    },
  })

  function submit() {
    setChecked(true)
    if (!data) return
    if (!promo) return create.mutate(data)
    const change = changesOf(initial, form, data)
    if (Object.keys(change).length === 0) onClose()
    else update.mutate({ id: promo.id, change }, { onSuccess: done })
  }

  const field = (name: keyof PromoForm) => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
    error: checked && invalid.has(name) ? t(`promo.invalid.${name}`) : undefined,
  })

  return (
    <FormDialog
      title={promo ? t('promo.editNamed', { code: promo.code }) : t('promo.new')}
      submitLabel={t('save')}
      pending={create.isPending || update.isPending}
      error={create.error ?? update.error}
      onClose={onClose}
      onSubmit={submit}
    >
      {!promo && (
        <TextField
          label={t('promo.code')}
          hint={t('promo.codeHint')}
          required
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          {...field('code')}
        />
      )}
      <TextField
        label={t('promo.percent')}
        type="number"
        min={1}
        max={100}
        required
        {...field('discountPercent')}
      />
      {form.discountPercent.trim() === '100' && settings && (
        <Notice tone={settings.freeCodeOpensAccess ? 'warning' : 'info'}>
          {t(settings.freeCodeOpensAccess ? 'promo.fullOpens' : 'promo.fullWaits')}
        </Notice>
      )}
      <SelectField label={t('promo.scope')} hint={t('promo.scopeHint')} {...field('moduleId')}>
        <option value="">{t('promo.everyModule')}</option>
        {courses
          .flatMap(({ modules }) => modules)
          .map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
      </SelectField>
      <div className="sales-pair">
        <TextField label={t('promo.firstDay')} type="date" {...field('firstDay')} />
        <TextField label={t('promo.lastDay')} type="date" {...field('lastDay')} />
      </div>
      <div className="sales-pair">
        <TextField label={t('promo.totalLimit')} type="number" min={1} {...field('totalLimit')} />
        <TextField
          label={t('promo.perUserLimit')}
          type="number"
          min={1}
          {...field('perUserLimit')}
        />
      </div>
      <p className="sales-note">{t(promo ? 'promo.editNote' : 'promo.optional')}</p>
    </FormDialog>
  )
}

function UsesDialog({ promo, onClose }: { promo: PromoCode; onClose: () => void }) {
  const { t } = useTranslation('sales')
  const date = useFormatDate({ time: true })
  const uses = useRedemptions(promo.id)
  const rows = uses.data?.pages.flatMap(({ redemptions }) => redemptions)
  return (
    <Dialog open title={t('promo.usesOf', { code: promo.code })} onClose={onClose}>
      {!rows && uses.isError && (
        <ErrorState onRetry={() => void uses.refetch()} retrying={uses.isFetching} />
      )}
      {!rows && !uses.isError && <LoadingState />}
      {rows?.length === 0 && <EmptyState title={t('promo.noUses')} />}
      {rows && rows.length > 0 && (
        <Table
          caption={t('promo.usesCaption')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              id: 'request',
              header: t('requests.number'),
              rowHeader: true,
              cell: ({ purchaseRequestId }) => requestNumber(purchaseRequestId),
            },
            {
              id: 'discount',
              header: t('promo.discount'),
              align: 'end',
              cell: ({ discountPercent }) => `${discountPercent}%`,
            },
            {
              id: 'status',
              header: t('promo.status'),
              cell: ({ status }) => t(`promo.use.${status}`),
            },
            {
              id: 'date',
              header: t('requests.created'),
              cell: ({ createdAt }) => <span className="sales-nowrap">{date(createdAt)}</span>,
            },
          ]}
        />
      )}
      <LoadMore query={uses} />
    </Dialog>
  )
}
