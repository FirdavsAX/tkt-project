import type { Offer } from '@exam-prep/contracts/commerce-prices'
import { promoCodeTextSchema } from '@exam-prep/contracts/commerce-promo'
import {
  Button,
  buttonClass,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SuccessState,
  TextField,
} from '@exam-prep/ui/components'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { type Sales, useCreateRequest, useErrorText, useFormats, useQuote, useSales } from './api'
import { isOwned, ModulesWithoutSales } from './PurchasePage'
import { OpenRequest } from './Requests'

/** One product: its price and promo code first, then how to pay for the request. */
export function ProductPage() {
  const { t } = useTranslation('purchase')
  const { productId = '' } = useParams()
  const { data, isError, isFetching, refetch } = useSales()
  if (!data) {
    return (
      <div className="purchase">
        <h1>{t('title')}</h1>
        {isError ? <ErrorState onRetry={refetch} retrying={isFetching} /> : <LoadingState />}
      </div>
    )
  }
  return (
    <div className="purchase">
      {/* A new product starts with an empty form. */}
      <Product key={productId} productId={productId} sales={data} />
    </div>
  )
}

function Product({ productId, sales }: { productId: string; sales: Sales }) {
  const { t } = useTranslation('purchase')
  const offer = sales.offers.find((item) => item.productId === productId)
  const request = sales.own.requests.find(
    (item) => item.productId === productId && item.status === 'open',
  )
  const back = (
    <Link className={buttonClass()} to="/purchase">
      {t('back')}
    </Link>
  )

  if (!sales.salesOpen) {
    return (
      <>
        <h1>{t('title')}</h1>
        <ModulesWithoutSales sales={sales} />
      </>
    )
  }
  if (request) {
    return (
      <>
        <h1>{t('request.title')}</h1>
        <OpenRequest request={request} own={sales.own} headingLevel={2} />
        <div>{back}</div>
      </>
    )
  }
  if (!offer) {
    return (
      <>
        <h1>{t('title')}</h1>
        <EmptyState title={t('notForSale')} description={t('notForSaleHint')} action={back} />
      </>
    )
  }
  if (isOwned(offer, sales)) {
    return (
      <>
        <h1>{offer.name}</h1>
        <SuccessState title={t('opened')} description={t('openedHint')} action={back} />
      </>
    )
  }
  return <OrderForm offer={offer} />
}

function OrderForm({ offer }: { offer: Offer }) {
  const { t } = useTranslation('purchase')
  const { money } = useFormats()
  const errorText = useErrorText()
  const quote = useQuote()
  const create = useCreateRequest()
  const [code, setCode] = useState('')
  const [applied, setApplied] = useState<string | null>(null)
  const [codeError, setCodeError] = useState<string>()
  const priced = applied === null ? undefined : quote.data
  const hasUnusedText = code.trim() !== '' && applied === null

  function forgetCode() {
    setApplied(null)
    setCodeError(undefined)
    create.reset()
  }

  function apply(event: FormEvent) {
    event.preventDefault()
    if (quote.isPending) return
    forgetCode()
    const parsed = promoCodeTextSchema.safeParse(code)
    if (!parsed.success) {
      setCodeError(t(code.trim() ? 'errors.promo_not_valid' : 'promo.missing'))
      return
    }
    quote.mutate(
      { productId: offer.productId, promoCode: parsed.data },
      {
        onSuccess: () => setApplied(parsed.data),
        onError: (error) => setCodeError(errorText(error)),
      },
    )
  }

  function send() {
    // Nobody should pay the full price because they forgot to apply a code they typed.
    if (hasUnusedText) setCodeError(t('promo.notApplied'))
    else create.mutate({ productId: offer.productId, promoCode: applied })
  }

  return (
    <>
      <h1>{offer.name}</h1>
      {offer.description && <p className="purchase-text">{offer.description}</p>}
      <p className="purchase-note">{t('intro')}</p>
      <form className="purchase-promo" onSubmit={apply} noValidate>
        <TextField
          label={t('promo.label')}
          value={code}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          readOnly={quote.isPending || create.isPending}
          error={codeError}
          onChange={(event) => {
            setCode(event.target.value)
            forgetCode()
          }}
        />
        <Button type="submit" loading={quote.isPending} disabled={create.isPending}>
          {t('promo.apply')}
        </Button>
      </form>
      <dl className="purchase-facts purchase-total" aria-live="polite">
        {priced && (
          <>
            <div>
              <dt>{t('total.list')}</dt>
              <dd>{money(priced.listAmount)}</dd>
            </div>
            <div>
              <dt>{t('total.discount', { code: applied, percent: priced.discountPercent })}</dt>
              <dd>−{money(priced.listAmount - priced.finalAmount)}</dd>
            </div>
          </>
        )}
        <div>
          <dt>{t('total.final')}</dt>
          <dd className="purchase-price">{money(priced?.finalAmount ?? offer.amount)}</dd>
        </div>
      </dl>
      {create.error && (
        <Notice tone="danger" announce>
          {errorText(create.error)}
        </Notice>
      )}
      <Button
        variant="primary"
        loading={create.isPending}
        disabled={quote.isPending}
        onClick={send}
      >
        {t(priced?.opensAccess ? 'send.free' : 'send.request')}
      </Button>
      <p className="purchase-note">{t(priced?.opensAccess ? 'send.freeNote' : 'send.note')}</p>
    </>
  )
}
