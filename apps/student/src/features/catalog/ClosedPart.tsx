import { buttonClass } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../../app/icons'
import { usePurchasePath } from './api'

/** Names what a closed module holds back. It never stands in front of a video. */
export function ClosedPart({ moduleId, children }: { moduleId: string; children: string }) {
  const { t } = useTranslation('catalog')
  const purchasePath = usePurchasePath(moduleId)
  return (
    <div className="catalog-closed">
      <Icon name="lock" />
      <p>{children}</p>
      {purchasePath && (
        <Link className={buttonClass()} to={purchasePath}>
          {t('open')}
        </Link>
      )}
    </div>
  )
}
