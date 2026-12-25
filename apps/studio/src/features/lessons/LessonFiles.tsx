import { useApi } from '@exam-prep/app-core'
import {
  fileLinkSchema,
  maxResourceBytes,
  type Resource,
  resourceSchema,
  uploadQuerySchema,
} from '@exam-prep/contracts/catalog'
import { Button, IconButton, TextField, useToast } from '@exam-prep/ui/components'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { swap, useChange, useErrorText } from './api'
import { contentTypeOf, fileExtensions, nameWithoutExtension } from './files'
import { FormDialog, MoveButtons } from './parts'

const maxFiles = 50
const megabyte = 1024 * 1024

function useFileSize() {
  const { t } = useTranslation('lessons')
  return (bytes: number) =>
    t('files.size', { value: Math.max(0.1, Math.round((bytes / megabyte) * 10) / 10) })
}

/** Opens a file through a link that works for a short time. */
export function FileLink({ resource }: { resource: Resource }) {
  const api = useApi()
  const toast = useToast()
  const errorText = useErrorText()
  const size = useFileSize()

  async function open() {
    // Browsers allow a new tab only at the moment of the click, before the link arrives.
    const tab = window.open('about:blank', '_blank')
    try {
      const { url } = await api(
        fileLinkSchema,
        `/v1/catalog/studio/resources/${resource.id}/link`,
        {
          method: 'POST',
        },
      )
      if (tab) {
        tab.opener = null
        tab.location.href = url
      } else window.location.assign(url)
    } catch (error) {
      tab?.close()
      toast(errorText(error as Error), 'danger')
    }
  }

  return (
    <span className="builder-tight">
      <button type="button" className="builder-link" onClick={() => void open()}>
        {resource.title}
      </button>
      <span className="builder-note">
        {resource.fileName}, {size(resource.sizeBytes)}
      </span>
    </span>
  )
}

export function LessonFiles({
  resources,
  onChange,
}: {
  resources: Resource[]
  onChange: (resources: Resource[]) => void
}) {
  const { t } = useTranslation('lessons')
  const [isUploading, setIsUploading] = useState(false)
  const add = useRef<HTMLDivElement>(null)
  return (
    <fieldset className="builder-group">
      <legend>{t('fields.files')}</legend>
      {resources.length > 0 && (
        <ul className="builder-list">
          {resources.map((resource, index) => (
            <li key={resource.id}>
              <FileLink resource={resource} />
              <span className="builder-tools">
                <MoveButtons
                  name={resource.title}
                  index={index}
                  count={resources.length}
                  onMove={(to) => onChange(swap(resources, index, to))}
                />
                <IconButton
                  icon="close"
                  label={t('files.remove', { name: resource.title })}
                  onClick={() => {
                    onChange(resources.filter(({ id }) => id !== resource.id))
                    add.current?.querySelector('button')?.focus()
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div ref={add}>
        <Button disabled={resources.length >= maxFiles} onClick={() => setIsUploading(true)}>
          {t('files.add')}
        </Button>
      </div>
      {isUploading && (
        <UploadDialog
          onUploaded={(resource) => {
            onChange([...resources, resource])
            setIsUploading(false)
          }}
          onClose={() => setIsUploading(false)}
        />
      )}
    </fieldset>
  )
}

function UploadDialog({
  onUploaded,
  onClose,
}: {
  onUploaded: (resource: Resource) => void
  onClose: () => void
}) {
  const { t } = useTranslation('lessons')
  const api = useApi()
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [checked, setChecked] = useState(false)
  // A closed dialog must not add its file to the lesson later.
  const isClosed = useRef(false)
  const upload = useChange(
    ({ file, query }: { file: Blob; query: Record<string, string> }) =>
      api(resourceSchema, `/v1/catalog/studio/resources?${new URLSearchParams(query)}`, {
        method: 'POST',
        body: file,
      }),
    {
      inDialog: true,
      onDone: (resource) => {
        if (!isClosed.current) onUploaded(resource)
      },
    },
  )
  const type = file && contentTypeOf(file.name)
  const query = uploadQuerySchema.safeParse({ title, fileName: file?.name ?? '' })

  function fileProblem() {
    if (!file) return t('needed.file')
    if (!type) return t('files.wrongType')
    if (file.size === 0) return t('files.empty')
    if (file.size > maxResourceBytes) return t('files.tooBig')
    if (query.error?.issues.some(({ path }) => path[0] === 'fileName')) return t('files.badName')
    return undefined
  }
  const problem = fileProblem()

  function submit() {
    setChecked(true)
    if (file && type && !problem && query.success) {
      upload.mutate({ file: file.slice(0, file.size, type), query: query.data })
    }
  }

  return (
    <FormDialog
      title={t('files.add')}
      submit={t('files.upload')}
      pending={upload.isPending}
      error={upload.error}
      onSubmit={submit}
      onClose={() => {
        isClosed.current = true
        onClose()
      }}
    >
      <TextField
        type="file"
        label={t('files.file')}
        hint={t('files.hint', {
          types: fileExtensions.join(', '),
          size: maxResourceBytes / megabyte,
        })}
        accept={fileExtensions.map((extension) => `.${extension}`).join(',')}
        onChange={(event) => {
          const next = event.target.files?.[0] ?? null
          setFile(next)
          if (next) setTitle(nameWithoutExtension(next.name).slice(0, 200))
        }}
        error={checked || file ? problem : undefined}
      />
      <TextField
        label={t('files.title')}
        hint={t('files.titleHint')}
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={checked && !title.trim() ? t('needed.title') : undefined}
      />
    </FormDialog>
  )
}
