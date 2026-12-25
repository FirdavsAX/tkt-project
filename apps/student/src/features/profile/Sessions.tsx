import { ApiError, noContent, QueryContent, useApi, useFormatDate } from '@exam-prep/app-core'
import { type SessionList, sessionListSchema } from '@exam-prep/contracts/identity'
import { Button, EmptyState, useToast } from '@exam-prep/ui/components'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

const queryKey = ['sessions']

export function Sessions() {
  const { t } = useTranslation('profile')
  const api = useApi()
  const list = useQuery({
    queryKey,
    queryFn: ({ signal }) => api(sessionListSchema, '/v1/identity/sessions', { signal }),
  })
  return (
    <QueryContent query={list}>
      {({ sessions }) =>
        sessions.length === 0 ? (
          <EmptyState title={t('sessions.empty')} />
        ) : (
          <ul className="profile-list">
            {sessions.map((session) => (
              <SessionItem key={session.id} session={session} />
            ))}
          </ul>
        )
      }
    </QueryContent>
  )
}

function SessionItem({ session }: { session: SessionList['sessions'][number] }) {
  const { t } = useTranslation('profile')
  const api = useApi()
  const queryClient = useQueryClient()
  const showToast = useToast()
  const formatDate = useFormatDate({ time: true })
  const device = session.deviceLabel ?? t('unknownDevice')

  const close = useMutation({
    mutationFn: async () => {
      try {
        await api(noContent, `/v1/identity/sessions/${session.id}`, { method: 'DELETE' })
      } catch (error) {
        // Closed meanwhile, which is what the student wanted.
        if (!(error instanceof ApiError && error.code === 'not_found')) throw error
      }
    },
    onSuccess: () => {
      showToast(t('sessions.closed'))
      return queryClient.invalidateQueries({ queryKey })
    },
    onError: () => showToast(t('sessions.failed'), 'danger'),
  })

  return (
    <li>
      <span className="profile-item">
        <span>{device}</span>
        <span className="profile-note">
          {session.isCurrent
            ? t('sessions.current')
            : t('lastUsed', { date: formatDate(session.lastUsedAt) })}
          {session.status === 'paused' && ` · ${t('sessions.paused')}`}
        </span>
      </span>
      {!session.isCurrent && (
        <Button
          aria-label={t('sessions.closeNamed', { device })}
          loading={close.isPending}
          onClick={() => close.mutate()}
        >
          {t('sessions.close')}
        </Button>
      )}
    </li>
  )
}
