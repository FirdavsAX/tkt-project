import { QueryContent, useApi } from '@exam-prep/app-core'
import {
  type ChangeNotificationSettings,
  notificationSettingsSchema,
} from '@exam-prep/contracts/notifications'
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
    mutationFn: async (body: ChangeNotificationSettings) => {
      if (body.botAllowed && !(await askWriteAccess())) return false
      const saved = await api(notificationSettingsSchema, path, { method: 'PUT', body })
      queryClient.setQueryData(queryKey, saved)
      return true
    },
  })

  /** Shown at once, before the server answers. */
  const pending = change.isPending ? change.variables : undefined

  return (
    <QueryContent query={settings}>
      {({ botAllowed, remindersEnabled }) => (
        <>
          <CheckboxField
            label={t('notifications.bot')}
            checked={pending?.botAllowed ?? botAllowed}
            aria-disabled={change.isPending || undefined}
            onChange={(event) => {
              if (!change.isPending) change.mutate({ botAllowed: event.target.checked })
            }}
          />
          <p className="profile-note">{t('notifications.description')}</p>
          <CheckboxField
            label={t('notifications.reminders')}
            checked={
              pending?.remindersEnabled ?? (remindersEnabled && pending?.botAllowed !== false)
            }
            aria-disabled={change.isPending || undefined}
            onChange={(event) => {
              if (change.isPending) return
              const remindersEnabled = event.target.checked
              // The bot sends the reminders, so they need its permission too.
              const needsBot = remindersEnabled && !botAllowed
              change.mutate({ remindersEnabled, ...(needsBot && { botAllowed: true }) })
            }}
          />
          <p className="profile-note">{t('notifications.remindersDescription')}</p>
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
