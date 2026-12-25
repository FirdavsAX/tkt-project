import { buttonClass, EmptyState } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

export function Missing({ title }: { title: string }) {
  const { t } = useTranslation('catalog')
  return (
    <EmptyState
      title={title}
      description={t('missingHint')}
      action={
        <Link className={buttonClass()} to="/learn">
          {t('allModules')}
        </Link>
      }
    />
  )
}
