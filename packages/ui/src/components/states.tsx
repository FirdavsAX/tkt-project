import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Icon } from './Icon'

type StateProps = {
  title: string
  description?: string | undefined
  action?: ReactNode
}

function State({
  kind,
  role,
  icon,
  title,
  description,
  action,
}: StateProps & {
  kind: 'loading' | 'empty' | 'error' | 'success'
  role?: 'status' | 'alert'
  icon: ReactNode
}) {
  return (
    <div className="ui-state" data-kind={kind} role={role}>
      {icon}
      <p className="ui-state-title">{title}</p>
      {description && <p className="ui-state-description">{description}</p>}
      {action && <div className="ui-state-action">{action}</div>}
    </div>
  )
}

export function LoadingState({ title }: { title?: string }) {
  const { t } = useTranslation('ui')
  return (
    <State
      kind="loading"
      role="status"
      icon={<span className="ui-spinner" aria-hidden="true" />}
      title={title ?? t('loading')}
    />
  )
}

export function EmptyState(props: StateProps) {
  return <State {...props} kind="empty" icon={<Icon name="empty" />} />
}

type ErrorStateProps = Partial<Omit<StateProps, 'action'>> & {
  onRetry?: () => void
  retrying?: boolean
}

export function ErrorState({ title, description, onRetry, retrying = false }: ErrorStateProps) {
  const { t } = useTranslation('ui')
  return (
    <State
      kind="error"
      role="alert"
      icon={<Icon name="danger" />}
      title={title ?? t('errorTitle')}
      // The default advice fits only the default title.
      description={description ?? (title ? undefined : t('errorDescription'))}
      action={
        onRetry && (
          <Button onClick={onRetry} loading={retrying}>
            {t('retry')}
          </Button>
        )
      }
    />
  )
}

export function SuccessState(props: StateProps) {
  return <State {...props} kind="success" role="status" icon={<Icon name="success" />} />
}
