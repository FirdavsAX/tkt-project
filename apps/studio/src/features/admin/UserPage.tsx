import {
  ApiError,
  QueryContent,
  useApi,
  useFormatDate,
  useSession,
  useUser,
} from '@exam-prep/app-core'
import {
  type AccountDetails,
  accountDetailsSchema,
  type StaffRole,
  staffRoleSchema,
} from '@exam-prep/contracts/identity'
import { buttonClass, EmptyState } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Grants } from './Grants'
import { ReasonAction } from './ReasonAction'
import { adminKey, toQuery } from './shared'

export function UserPage() {
  const { t } = useTranslation('admin')
  const { userId = '' } = useParams()
  const api = useApi()
  const account = useQuery({
    queryKey: [adminKey, 'user', userId],
    queryFn: ({ signal }) =>
      api(accountDetailsSchema, `/v1/identity/users/${encodeURIComponent(userId)}`, { signal }),
  })
  const missing =
    account.error instanceof ApiError &&
    ['not_found', 'invalid_request'].includes(account.error.code)

  return (
    <>
      <h1>{account.data ? account.data.name || t('noName') : t('user.title')}</h1>
      <p className="admin-back">
        <Link to="/admin">{t('user.back')}</Link>
      </p>
      {missing ? (
        <EmptyState
          title={t('user.missing')}
          description={t('user.missingDescription')}
          action={
            <Link className={buttonClass()} to={`/admin/audit?${userAudit(userId)}`}>
              {t('user.changes')}
            </Link>
          }
        />
      ) : (
        <QueryContent query={account}>{(user) => <Account user={user} />}</QueryContent>
      )}
    </>
  )
}

const userAudit = (userId: string) => toQuery({ entityType: 'user', entityId: userId })

function Account({ user }: { user: AccountDetails }) {
  const { t } = useTranslation('admin')
  const formatDate = useFormatDate()
  return (
    <div className="admin-stack">
      <dl className="admin-facts">
        <dt>{t('telegramId')}</dt>
        <dd>{user.telegramUserId}</dd>
        <dt>{t('registered')}</dt>
        <dd>{formatDate(user.createdAt)}</dd>
      </dl>
      <Section title={t('access.title')}>
        <Grants userId={user.id} />
      </Section>
      <Section title={t('devices.title')}>
        <Devices user={user} />
      </Section>
      <Section title={t('roles.title')}>
        <ul className="admin-list">
          {staffRoleSchema.options.map((role) => (
            <RoleItem key={role} user={user} role={role} />
          ))}
        </ul>
      </Section>
      <Section title={t('tabs.audit')}>
        <div className="admin-links">
          <Link to={`/admin/audit?${userAudit(user.id)}`}>{t('user.changes')}</Link>
          <Link to={`/admin/audit?${toQuery({ actorId: user.id })}`}>{t('user.actions')}</Link>
        </div>
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="admin-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}

function RoleItem({ user, role }: { user: AccountDetails; role: StaffRole }) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const self = useUser()
  const { refetch } = useSession()
  const has = user.roles.includes(role)
  const action = has ? 'revoke' : 'grant'
  const isSelf = user.id === self.id
  const names = { role: t(`roles.${role}`), name: user.name || t('noName') }

  async function change(reason: string) {
    await api(accountDetailsSchema, `/v1/identity/users/${user.id}/roles/${action}`, {
      method: 'POST',
      body: { role, reason },
    })
    // The menu depends on the admin's own roles.
    if (isSelf) await refetch()
  }

  return (
    <li>
      <span className="admin-item">
        <strong>{names.role}</strong>
        <span className="admin-note">{t(has ? 'roles.has' : 'roles.hasNot')}</span>
      </span>
      {isSelf && has && role === 'admin' ? (
        <span className="admin-note">{t('roles.ownAdmin')}</span>
      ) : (
        <ReasonAction
          danger={has}
          label={t(`roles.${action}`, names)}
          title={t(`roles.${action}Title`, names)}
          description={t(`roles.${action}Description.${role}`)}
          done={t(`roles.${action}Done`, names)}
          onConfirm={change}
        />
      )}
    </li>
  )
}

function Devices({ user: { id, devices, limits } }: { user: AccountDetails }) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const formatDate = useFormatDate()
  return (
    <>
      <p>
        {limits
          ? t('devices.limit', { total: limits.devices, left: limits.replacementsLeft })
          : t('devices.noLimit')}
        {limits?.nextReplacementAt &&
          ` ${t('devices.next', { date: formatDate(limits.nextReplacementAt) })}`}
      </p>
      {devices.length === 0 ? (
        <p className="admin-note">{t('devices.empty')}</p>
      ) : (
        <ul className="admin-list">
          {devices.map((device) => (
            <li key={device.id}>
              <span className="admin-item">
                <strong>{device.label ?? t('devices.unknown')}</strong>
                <span className="admin-note">
                  {t('devices.lastSeen', { date: formatDate(device.lastSeenAt) })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {limits && (
        <div>
          <ReasonAction
            label={t('devices.reset')}
            title={t('devices.resetTitle')}
            description={t('devices.resetDescription')}
            done={t('devices.resetDone')}
            onConfirm={(reason) =>
              api(accountDetailsSchema, `/v1/identity/users/${id}/device-limit/reset`, {
                method: 'POST',
                body: { reason },
              })
            }
          />
        </div>
      )}
    </>
  )
}
