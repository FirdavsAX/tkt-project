import { QueryContent, useApi, useFormatDate } from '@exam-prep/app-core'
import {
  type AccessGrant,
  accessGrantListSchema,
  accessGrantSchema,
} from '@exam-prep/contracts/commerce-access'
import { productListSchema } from '@exam-prep/contracts/commerce-products'
import { Notice, SelectField } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ReasonAction } from './ReasonAction'
import { adminKey, toQuery } from './shared'

export function Grants({ userId }: { userId: string }) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const list = useQuery({
    queryKey: [adminKey, 'grants', userId],
    queryFn: ({ signal }) =>
      api(accessGrantListSchema, `/v1/commerce/grants?${toQuery({ userId })}`, { signal }),
  })
  return (
    <>
      <QueryContent query={list}>
        {({ grants }) =>
          grants.length === 0 ? (
            <p className="admin-note">{t('access.empty')}</p>
          ) : (
            <ul className="admin-list">
              {grants.map((grant) => (
                <GrantItem key={grant.id} grant={grant} />
              ))}
            </ul>
          )
        }
      </QueryContent>
      <div>
        <GrantAccess userId={userId} />
      </div>
    </>
  )
}

function GrantItem({ grant }: { grant: AccessGrant }) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const formatDate = useFormatDate()
  const { id, productName, source, status, reason, grantedAt, revokedAt, revokeReason } = grant
  return (
    <li>
      <span className="admin-item">
        <strong>{productName}</strong>
        <span className="admin-note">
          {t('access.granted', {
            date: formatDate(grantedAt),
            source: t(`access.source.${source}`),
          })}
          {reason && ` · ${reason}`}
        </span>
        {status === 'revoked' && (
          <span className="admin-note">
            {t('access.revoked', { date: revokedAt ? formatDate(revokedAt) : '' })}
            {revokeReason && ` · ${revokeReason}`}
          </span>
        )}
        <Link to={`/admin/audit?${toQuery({ entityType: 'access_grant', entityId: id })}`}>
          {t('access.history')}
        </Link>
      </span>
      {status === 'active' && (
        <ReasonAction
          danger
          label={t('access.revoke')}
          title={t('access.revokeTitle', { product: productName })}
          description={t('access.revokeDescription')}
          done={t('access.revokeDone')}
          onConfirm={(text) =>
            api(accessGrantSchema, `/v1/commerce/grants/${id}/revoke`, {
              method: 'POST',
              body: { reason: text },
            })
          }
        />
      )}
    </li>
  )
}

function GrantAccess({ userId }: { userId: string }) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const [productId, setProductId] = useState('')
  const [missing, setMissing] = useState(false)
  // A retry of the same grant keeps its key, so it cannot open access twice.
  const attempt = useRef({ content: '', key: '' })

  async function grant(reason: string) {
    const body = { userId, productId, reason }
    const content = JSON.stringify(body)
    if (attempt.current.content !== content) {
      attempt.current = { content, key: crypto.randomUUID() }
    }
    await api(accessGrantSchema, '/v1/commerce/grants', {
      method: 'POST',
      headers: { 'Idempotency-Key': attempt.current.key },
      body,
    })
    attempt.current = { content: '', key: '' }
    setProductId('')
  }

  return (
    <ReasonAction
      label={t('access.grant')}
      title={t('access.grantTitle')}
      description={t('access.grantDescription')}
      done={t('access.grantDone')}
      fields={
        <ProductField
          value={productId}
          error={missing ? t('access.productMissing') : undefined}
          onChange={(id) => {
            setProductId(id)
            setMissing(false)
          }}
        />
      }
      validate={() => {
        setMissing(productId === '')
        return productId !== ''
      }}
      onConfirm={grant}
    />
  )
}

type ProductFieldProps = {
  value: string
  error: string | undefined
  onChange: (id: string) => void
}

function ProductField({ value, error, onChange }: ProductFieldProps) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const list = useQuery({
    queryKey: [adminKey, 'products'],
    queryFn: ({ signal }) => api(productListSchema, '/v1/commerce/products', { signal }),
  })
  return (
    <QueryContent query={list}>
      {({ products }) =>
        products.length === 0 ? (
          <Notice tone="warning">{t('access.noProducts')}</Notice>
        ) : (
          <SelectField
            label={t('access.product')}
            required
            error={error}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{t('access.chooseProduct')}</option>
            {products.map(({ id, name, isActive }) => (
              <option key={id} value={id}>
                {isActive ? name : t('access.inactiveProduct', { name })}
              </option>
            ))}
          </SelectField>
        )
      }
    </QueryContent>
  )
}
