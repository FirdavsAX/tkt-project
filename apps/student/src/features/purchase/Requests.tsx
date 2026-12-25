import type { OwnPurchases, PurchaseRequest } from '@exam-prep/contracts/commerce-requests'
import { Button, Dialog, Notice, useToast } from '@exam-prep/ui/components'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { requestNumber, useCancelRequest, useErrorText, useFormats } from './api'

/** A request that waits for payment: how much, how, until when. */
export function OpenRequest({
  request,
  own,
  headingLevel,
}: {
  request: PurchaseRequest
  own: OwnPurchases
  headingLevel: 2 | 3
}) {
  const { t } = useTranslation('purchase')
  const { money, date } = useFormats()
  const [cancelling, setCancelling] = useState(false)
  const Heading = `h${headingLevel}` as const
  const isFree = request.finalAmount === 0

  return (
    <article className="purchase-card">
      <Heading>{request.productName}</Heading>
      <dl className="purchase-facts">
        <div>
          <dt>{t('request.amount')}</dt>
          <dd className="purchase-price">{money(request.finalAmount)}</dd>
        </div>
        {request.promoCode && (
          <div>
            <dt>{t('request.promo')}</dt>
            <dd>
              {request.promoCode} (−{request.discountPercent}%)
            </dd>
          </div>
        )}
        <div>
          <dt>{t('request.number')}</dt>
          <dd>{requestNumber(request.id)}</dd>
        </div>
        <div>
          <dt>{t('request.expires')}</dt>
          <dd>{date(request.expiresAt)}</dd>
        </div>
      </dl>
      {isFree ? <Notice>{t('request.free')}</Notice> : <PaymentSteps own={own} />}
      <div>
        <Button variant="quiet" onClick={() => setCancelling(true)}>
          {t('cancel.open')}
        </Button>
      </div>
      {cancelling && <CancelDialog request={request} onClose={() => setCancelling(false)} />}
    </article>
  )
}

function PaymentSteps({ own }: { own: OwnPurchases }) {
  const { t } = useTranslation('purchase')
  if (!own.paymentInstructions) return <Notice tone="warning">{t('pay.missing')}</Notice>
  return (
    <ol className="purchase-steps">
      <li>
        <strong>{t('pay.step')}</strong>
        <p className="purchase-instructions">{own.paymentInstructions}</p>
      </li>
      <li>
        <strong>{t('pay.receipt')}</strong>
        {own.paymentContact && (
          <p className="purchase-text">
            <Contact value={own.paymentContact} />
          </p>
        )}
      </li>
      <li>{t('pay.wait')}</li>
    </ol>
  )
}

/** A Telegram username opens a chat. Anything else stays as the admin wrote it. */
function Contact({ value }: { value: string }) {
  const username = value.match(/^(?:@|(?:https:\/\/)?t\.me\/)(\w{4,32})$/)?.[1]
  if (!username) return value
  return (
    <a href={`https://t.me/${username}`} target="_blank" rel="noreferrer">
      @{username}
    </a>
  )
}

function CancelDialog({ request, onClose }: { request: PurchaseRequest; onClose: () => void }) {
  const { t } = useTranslation('purchase')
  const toast = useToast()
  const errorText = useErrorText()
  const cancel = useCancelRequest()
  return (
    <Dialog
      open
      title={t('cancel.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel.keep')}</Button>
          <Button
            variant="danger"
            loading={cancel.isPending}
            onClick={() =>
              cancel.mutate(request.id, {
                onSuccess: () => {
                  toast(t('cancel.done'))
                  onClose()
                },
              })
            }
          >
            {t('cancel.submit')}
          </Button>
        </>
      }
    >
      <p className="purchase-text">{t('cancel.note')}</p>
      {cancel.error && (
        <Notice tone="danger" announce>
          {errorText(cancel.error)}
        </Notice>
      )}
    </Dialog>
  )
}

export function ClosedRequest({ request }: { request: PurchaseRequest }) {
  const { t } = useTranslation('purchase')
  const { money, date } = useFormats()
  return (
    <li className="purchase-card">
      <div className="purchase-row">
        <h3>{request.productName}</h3>
        <span className="purchase-badge" data-status={request.status}>
          {t(`status.${request.status}`)}
        </span>
      </div>
      <p className="purchase-note">
        {[
          money(request.finalAmount),
          requestNumber(request.id),
          date(request.closedAt ?? request.createdAt),
        ].join(' · ')}
      </p>
      {request.decisionReason && (
        <p className="purchase-text">{t('reason', { reason: request.decisionReason })}</p>
      )}
    </li>
  )
}
