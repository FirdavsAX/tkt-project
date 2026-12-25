import { QueryContent, useApi, useFormatDate } from '@exam-prep/app-core'
import { deviceListSchema } from '@exam-prep/contracts/identity'
import { EmptyState } from '@exam-prep/ui/components'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

/** Read only: a device is replaced while signing in on the new one. */
export function Devices() {
  const { t } = useTranslation('profile')
  const api = useApi()
  const formatDate = useFormatDate()
  const list = useQuery({
    queryKey: ['devices'],
    queryFn: ({ signal }) => api(deviceListSchema, '/v1/identity/devices', { signal }),
  })
  return (
    <QueryContent query={list}>
      {({ devices, limits }) => (
        <>
          {limits && (
            <p className="profile-note">
              {t('devices.limit', { total: limits.devices, left: limits.replacementsLeft })}
              {limits.nextReplacementAt &&
                ` ${t('devices.next', { date: formatDate(limits.nextReplacementAt) })}`}
            </p>
          )}
          {devices.length === 0 ? (
            <EmptyState title={t('devices.empty')} />
          ) : (
            <ul className="profile-list">
              {devices.map((device) => (
                <li key={device.id}>
                  <span className="profile-item">
                    <span>{device.label ?? t('unknownDevice')}</span>
                    <span className="profile-note">
                      {t('lastUsed', { date: formatDate(device.lastSeenAt) })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </QueryContent>
  )
}
