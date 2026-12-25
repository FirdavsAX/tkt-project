import { useApi, useFormatDate } from '@exam-prep/app-core'
import {
  currentPriceSchema,
  type Price,
  setPriceSchema,
} from '@exam-prep/contracts/commerce-prices'
import { type Product, productSchema } from '@exam-prep/contracts/commerce-products'
import {
  Badge,
  Button,
  CheckboxField,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Table,
  TextAreaField,
  TextField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCourses, useIdempotencyKey } from '../questions/api'
import { salesKey, useMoney, usePrices, useProducts } from './api'
import { FormDialog } from './FormDialog'

type Editing = { name: 'price'; product: Product } | { name: 'product'; product: Product | null }

/** What is sold and for how much. A product needs a price and the switch to be on sale. */
const stateTone = { on: 'success', noPrice: 'warning', off: 'neutral' } as const

export function ProductsPage() {
  const { t } = useTranslation('sales')
  const products = useProducts()
  const prices = usePrices()
  const { data: courses = [] } = useCourses()
  const money = useMoney()
  const [editing, setEditing] = useState<Editing | null>(null)
  const close = () => setEditing(null)

  if (!products.data || !prices.data) {
    if (!products.isError && !prices.isError) return <LoadingState />
    return (
      <ErrorState
        onRetry={() => void Promise.all([products.refetch(), prices.refetch()])}
        retrying={products.isFetching || prices.isFetching}
      />
    )
  }

  const pricesOf = (id: string) => prices.data.filter(({ productId }) => productId === id)
  const currentOf = (id: string) => pricesOf(id).find(({ endedAt }) => endedAt === null)
  const titles = new Map(
    courses.flatMap(({ modules }) => modules.map(({ id, title }) => [id, title])),
  )
  const statusOf = ({ id, isActive }: Product) =>
    !isActive ? 'off' : currentOf(id) ? 'on' : 'noPrice'

  return (
    <>
      <div className="sales-header">
        <p className="sales-note">{t('products.note')}</p>
        <Button variant="primary" onClick={() => setEditing({ name: 'product', product: null })}>
          {t('products.new')}
        </Button>
      </div>
      {products.data.length === 0 ? (
        <EmptyState title={t('products.empty')} description={t('products.emptyHint')} />
      ) : (
        <Table
          captionHidden
          caption={t('products.caption')}
          rows={products.data}
          rowKey={({ id }) => id}
          columns={[
            {
              id: 'name',
              header: t('products.name'),
              rowHeader: true,
              cell: ({ name, moduleIds }) => (
                <div className="sales-cell">
                  <strong>{name}</strong>
                  <span className="sales-note">
                    {moduleIds.map((id) => titles.get(id) ?? '…').join(', ')}
                  </span>
                </div>
              ),
            },
            {
              id: 'price',
              header: t('products.price'),
              align: 'end',
              cell: ({ id }) => {
                const price = currentOf(id)
                return <span className="sales-nowrap">{price ? money(price.amount) : '—'}</span>
              },
            },
            {
              id: 'status',
              header: t('products.status'),
              cell: (product) => (
                <Badge tone={stateTone[statusOf(product)]}>
                  {t(`products.state.${statusOf(product)}`)}
                </Badge>
              ),
            },
            {
              id: 'actions',
              header: t('actions'),
              cell: (product) => (
                <div className="sales-actions">
                  <Button
                    aria-label={t('products.priceOf', { name: product.name })}
                    onClick={() => setEditing({ name: 'price', product })}
                  >
                    {t('products.setPrice')}
                  </Button>
                  <Button
                    variant="quiet"
                    aria-label={t('products.editNamed', { name: product.name })}
                    onClick={() => setEditing({ name: 'product', product })}
                  >
                    {t('edit')}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}
      {editing?.name === 'price' && (
        <PriceDialog
          product={editing.product}
          prices={pricesOf(editing.product.id)}
          onClose={close}
        />
      )}
      {editing?.name === 'product' && (
        <ProductDialog
          product={editing.product}
          nextPosition={Math.max(-1, ...products.data.map(({ position }) => position)) + 1}
          onClose={close}
        />
      )}
    </>
  )
}

function PriceDialog({
  product,
  prices,
  onClose,
}: {
  product: Product
  prices: Price[]
  onClose: () => void
}) {
  const { t } = useTranslation('sales')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const money = useMoney()
  const date = useFormatDate()
  const current = prices.find(({ endedAt }) => endedAt === null)
  const [text, setText] = useState(current ? String(current.amount) : '')
  const [checked, setChecked] = useState(false)
  // People type "150 000". An empty field takes the product off sale.
  const digits = text.replace(/\s/g, '')
  const parsed = setPriceSchema.safeParse({
    amount: digits === '' ? null : /^\d+$/.test(digits) ? Number(digits) : Number.NaN,
  })
  const save = useMutation({
    mutationFn: (body: { amount: number | null }) =>
      api(currentPriceSchema, `/v1/commerce/products/${product.id}/price`, { method: 'PUT', body }),
    onSuccess: async () => {
      toast(t('price.done'))
      onClose()
      await queryClient.invalidateQueries({ queryKey: salesKey })
    },
  })

  return (
    <FormDialog
      title={t('price.title', { name: product.name })}
      submitLabel={t('save')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true)
        if (parsed.success) save.mutate(parsed.data)
      }}
    >
      <TextField
        label={t('price.amount')}
        hint={t('price.hint')}
        inputMode="numeric"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={checked && !parsed.success ? t('price.invalid') : undefined}
      />
      {parsed.data?.amount ? <p>{money(parsed.data.amount)}</p> : null}
      {parsed.data?.amount === null && current && (
        <Notice tone="warning">{t('price.offSale')}</Notice>
      )}
      <p className="sales-note">{t('price.note')}</p>
      {prices.length > 0 && (
        <details>
          <summary>{t('price.history')}</summary>
          <ul className="sales-history">
            {prices.map(({ id, amount, createdAt, endedAt }) => (
              <li key={id}>
                {money(amount)}{' '}
                <span className="sales-note">
                  {date(createdAt)} – {endedAt ? date(endedAt) : t('price.now')}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </FormDialog>
  )
}

function ProductDialog({
  product,
  nextPosition,
  onClose,
}: {
  product: Product | null
  nextPosition: number
  onClose: () => void
}) {
  const { t } = useTranslation('sales')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const idempotency = useIdempotencyKey()
  const courses = useCourses()
  const modulesErrorId = useId()
  const [name, setName] = useState(product?.name ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [moduleIds, setModuleIds] = useState<readonly string[]>(product?.moduleIds ?? [])
  const [isActive, setIsActive] = useState(product?.isActive ?? true)
  const [checked, setChecked] = useState(false)
  const save = useMutation({
    mutationFn: () => {
      const fields = {
        name: name.trim(),
        description: description.trim() || null,
        moduleIds,
        isActive,
      }
      if (product) {
        return api(productSchema, `/v1/commerce/products/${product.id}`, {
          method: 'PATCH',
          body: fields,
        })
      }
      const body = { ...fields, position: nextPosition }
      return api(productSchema, '/v1/commerce/products', {
        method: 'POST',
        headers: idempotency.headersFor(body),
        body,
      })
    },
    onSuccess: async () => {
      toast(t(product ? 'product.changed' : 'product.created'))
      onClose()
      await queryClient.invalidateQueries({ queryKey: salesKey })
    },
  })
  const noModules = checked && moduleIds.length === 0

  return (
    <FormDialog
      title={t(product ? 'product.editTitle' : 'product.newTitle')}
      submitLabel={t('save')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true)
        if (name.trim() && moduleIds.length > 0) save.mutate()
      }}
    >
      <TextField
        label={t('product.name')}
        required
        maxLength={200}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={checked && !name.trim() ? t('product.nameMissing') : undefined}
      />
      <TextAreaField
        label={t('product.description')}
        hint={t('product.descriptionHint')}
        rows={3}
        maxLength={2000}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <fieldset className="sales-group" aria-describedby={noModules ? modulesErrorId : undefined}>
        <legend>{t('product.modules')}</legend>
        {courses.data
          ?.flatMap(({ modules }) => modules)
          .map(({ id, title }) => (
            <CheckboxField
              key={id}
              label={title}
              checked={moduleIds.includes(id)}
              onChange={(event) =>
                setModuleIds(
                  event.target.checked
                    ? [...moduleIds, id]
                    : moduleIds.filter((other) => other !== id),
                )
              }
            />
          ))}
        {courses.isPending && <p className="sales-note">{t('product.modulesLoading')}</p>}
        {courses.isError && <Notice tone="danger">{t('product.modulesFailed')}</Notice>}
        {noModules && (
          <p className="sales-error" id={modulesErrorId}>
            {t('product.modulesMissing')}
          </p>
        )}
      </fieldset>
      <CheckboxField
        label={t('product.active')}
        checked={isActive}
        onChange={(event) => setIsActive(event.target.checked)}
      />
      {product && <p className="sales-note">{t('product.note')}</p>}
    </FormDialog>
  )
}
