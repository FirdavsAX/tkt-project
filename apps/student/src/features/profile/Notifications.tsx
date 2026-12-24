import { QueryContent, useApi } from '@exam-prep/app-core'
import { notificationSettingsSchema } from '@exam-prep/contracts/notifications'
import { CheckboxField, Notice } from '@exam-prep/ui/components'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { askWriteAccess } from '../onboarding/write-access'

const path = '/v1/operations/notification-settings'
const queryKey = ['notification-settings']

export function Notifications() {
  const { t } = useTranslation('profile')
  const api = useApi()
  const queryClient = useQueryClient()
  const settings = useQuery({
    queryKey,
    queryFn: ({ signal }) => api(notificationSettingsSchema, path, { signal }),
  })
  const change = useMutation({
    /** Returns false when the student refused in Telegram's own window. */
    mutationFn: async (botAllowed: boolean) => {
      if (botAllowed && !(await askWriteAccess())) return false
      const saved = await api(notificationSettingsSchema, path, {
        method: 'PUT',
        body: { botAllowed },
      })
      queryClient.setQueryData(queryKey, saved)
      return true
    },
  })

  return (
    <QueryContent query={settings}>
      {({ botAllowed }) => (
        <>
          <CheckboxField
            label={t('notifications.bot')}
            checked={change.isPending ? change.variables : botAllowed}
            aria-disabled={change.isPending || undefined}
            onChange={(event) => {
              if (!change.isPending) change.mutate(event.target.checked)
            }}
          />
          <p className="profile-note">{t('notifications.description')}</p>
          {change.data === false && (
            <Notice tone="warning" announce>
              {t('notifications.refused')}
            </Notice>
          )}
          {change.isError && (
            <Notice tone="danger" announce>
              {t('notifications.failed')}
            </Notice>
          )}
        </>
      )}
    </QueryContent>
  )
}
