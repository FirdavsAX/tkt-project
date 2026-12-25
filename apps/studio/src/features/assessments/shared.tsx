import type { Assessment } from '@exam-prep/contracts/assessment-authoring'
import { Badge, Button, Dialog } from '@exam-prep/ui/components'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export const statusTone = {
  draft: 'neutral',
  published: 'success',
  archived: 'muted',
} as const

export function StatusBadge({
  status,
  hasDraft,
}: {
  status: Assessment['status']
  hasDraft: boolean
}) {
  const { t } = useTranslation('assessments')
  return (
    <span className="assessment-badges">
      <Badge tone={statusTone[status]}>{t(`statuses.${status}`)}</Badge>
      {status !== 'draft' && hasDraft && (
        <span className="assessment-muted">{t('hasChanges')}</span>
      )}
    </span>
  )
}

type ConfirmDialogProps = {
  title: string
  children: ReactNode
  confirm: string
  danger?: boolean
  loading?: boolean
  onConfirm: () => void
  onClose: () => void
}

export function ConfirmDialog({
  title,
  children,
  confirm,
  danger = false,
  loading = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const { t } = useTranslation('assessments')
  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirm}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}
