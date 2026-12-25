import { useApi } from '@exam-prep/app-core'
import { fileLinkSchema, type Resource } from '@exam-prep/contracts/catalog'
import { useToast } from '@exam-prep/ui/components'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../app/icons'

const megabyte = 1024 * 1024

export function LessonFiles({ lessonId, resources }: { lessonId: string; resources: Resource[] }) {
  return (
    <ul className="ui-list">
      {resources.map((resource) => (
        <li key={resource.id}>
          <FileButton lessonId={lessonId} resource={resource} />
        </li>
      ))}
    </ul>
  )
}

function FileButton({ lessonId, resource }: { lessonId: string; resource: Resource }) {
  const { t } = useTranslation('lesson')
  const api = useApi()
  const toast = useToast()
  const download = useMutation({
    // The link works for a short time, so each click asks for a new one.
    mutationFn: () =>
      api(fileLinkSchema, `/v1/catalog/lessons/${lessonId}/resources/${resource.id}/link`, {
        method: 'POST',
      }),
    onSuccess: ({ url }) => {
      const telegram = window.Telegram?.WebApp
      // Telegram's own window cannot save files. Elsewhere the answer is a download, so the page stays.
      if (telegram?.initData && telegram.openLink) telegram.openLink(url)
      else window.location.assign(url)
    },
    onError: () => toast(t('files.failed'), 'danger'),
  })
  const size = Math.max(0.1, Math.round((resource.sizeBytes / megabyte) * 10) / 10)

  return (
    <button
      type="button"
      className="lesson-file"
      aria-busy={download.isPending || undefined}
      onClick={() => {
        if (!download.isPending) download.mutate()
      }}
    >
      <span className="ui-list-text">
        <span className="ui-list-title">{resource.title}</span>
        <span className="ui-list-note">
          {resource.fileName}, {t('files.size', { value: size })}
        </span>
      </span>
      {download.isPending ? (
        <span className="ui-spinner" aria-hidden="true" />
      ) : (
        <Icon name="download" />
      )}
    </button>
  )
}
