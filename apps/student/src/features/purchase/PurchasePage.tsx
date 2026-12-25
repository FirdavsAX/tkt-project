import type { Offer } from '@exam-prep/contracts/commerce-prices'
import { buttonClass, EmptyState, ErrorState, LoadingState } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { type Sales, useFormats, useSales } from './api'
import { ClosedRequest, OpenRequest } from './Requests'

/** What can be bought, what waits for payment and what was asked for before. */
export function PurchasePage() {
  const { t } = useTranslation('purchase')
  const { data, isError, isFetching, refetch } = useSales()
  return (
    <div className="purchase">
      <h1>{t('title')}</h1>
      {data ? (
        <SalesContent sales={data} />
      ) : isError ? (
        <ErrorState onRetry={refetch} retrying={isFetching} />
      ) : (
        <LoadingState />
      )}
    </div>
  )
}

function SalesContent({ sales }: { sales: Sales }) {
  const { t } = useTranslation('purchase')
  if (!sales.salesOpen) return <ModulesWithoutSales sales={sales} />

  const open = sales.own.requests.filter(({ status }) => status === 'open')
  const closed = sales.own.requests.filter(({ status }) => status !== 'open')
  const waiting = new Set(open.map(({ productId }) => productId))
  const offers = sales.offers.filter(({ productId }) => !waiting.has(productId))

  return (
    <>
      <p className="purchase-note">{t('intro')}</p>
      {open.length > 0 && (
        <section className="purchase-section">
          <h2>{t('waiting')}</h2>
          {open.map((request) => (
            <OpenRequest key={request.id} request={request} own={sales.own} headingLevel={3} />
          ))}
        </section>
      )}
      {offers.length > 0 && (
        <section className="purchase-section">
          <h2>{t('offers')}</h2>
          <ul className="purchase-list">
            {offers.map((offer) => (
              <OfferCard key={offer.productId} offer={offer} sales={sales} />
            ))}
          </ul>
        </section>
      )}
      {sales.offers.length === 0 && open.length === 0 && (
        <EmptyState title={t('empty')} description={t('emptyHint')} />
      )}
      {closed.length > 0 && (
        <section className="purchase-section">
          <h2>{t('history')}</h2>
          <ul className="purchase-list">
            {closed.map((request) => (
              <ClosedRequest key={request.id} request={request} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** The server refuses to sell a product whose modules are all open already. */
export const isOwned = ({ moduleIds }: Offer, { modules }: Sales) =>
  moduleIds.every((id) => modules.some((module) => module.id === id && module.hasAccess))

function OfferCard({ offer, sales }: { offer: Offer; sales: Sales }) {
  const { t } = useTranslation('purchase')
  const { money } = useFormats()
  return (
    <li className="purchase-card">
      <h3>{offer.name}</h3>
      {offer.description && <p className="purchase-text">{offer.description}</p>}
      {isOwned(offer, sales) ? (
        <p className="purchase-badge" data-status="confirmed">
          {t('owned')}
        </p>
      ) : (
        <div className="purchase-row">
          <strong className="purchase-price">{money(offer.amount)}</strong>
          <Link
            className={buttonClass('primary')}
            to={`/purchase/${offer.productId}`}
            aria-label={t('chooseNamed', { name: offer.name })}
          >
            {t('choose')}
          </Link>
        </div>
      )}
    </li>
  )
}

/** For the Mini App while its sales are switched off: no price, no way to pay, no hint at either. */
export function ModulesWithoutSales({ sales }: { sales: Sales }) {
  const { t } = useTranslation('purchase')
  if (sales.modules.length === 0) return <EmptyState title={t('empty')} />
  return (
    <ul className="purchase-list">
      {sales.modules.map(({ id, title, hasAccess }) => (
        <li className="purchase-card" key={id}>
          <h2>{title}</h2>
          <p className="purchase-badge" data-status={hasAccess ? 'confirmed' : undefined}>
            {t(hasAccess ? 'owned' : 'closed')}
          </p>
        </li>
      ))}
    </ul>
  )
}
