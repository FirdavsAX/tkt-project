import { Notice } from '@exam-prep/ui/components'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useSales } from '../purchase/api'

/** Where sales are switched off, nothing may lead to them (docs/decisions/07). */
export function ModuleClosed() {
  const { t } = useTranslation('tests')
  const sales = useSales()
  return (
    <Notice title={t('closed')}>
      {sales.data?.salesOpen && (
        <Link className="tests-link" to="/purchase">
          {t('openModule')}
        </Link>
      )}
    </Notice>
  )
}
