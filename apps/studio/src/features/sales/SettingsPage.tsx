import { useApi } from '@exam-prep/app-core'
import { type SalesSettings, salesSettingsSchema } from '@exam-prep/contracts/commerce-prices'
import {
  Button,
  CheckboxField,
  ErrorState,
  LoadingState,
  Notice,
  TextAreaField,
  TextField,
  useToast,
} from '@exam-prep/ui/components'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { settingsKey, useErrorText, useSalesSettings } from './api'

export function SettingsPage() {
  const { data, isError, isFetching, refetch } = useSalesSettings()
  if (data) return <SettingsForm settings={data} />
  if (isError) return <ErrorState onRetry={() => void refetch()} retrying={isFetching} />
  return <LoadingState />
}

function SettingsForm({ settings }: { settings: SalesSettings }) {
  const { t } = useTranslation('sales')
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  const [form, setForm] = useState({
    ...settings,
    requestLifetimeDays: String(settings.requestLifetimeDays),
    paymentInstructions: settings.paymentInstructions ?? '',
    paymentContact: settings.paymentContact ?? '',
  })
  const [checked, setChecked] = useState(false)
  const parsed = salesSettingsSchema.safeParse({
    ...form,
    requestLifetimeDays: Number(form.requestLifetimeDays),
    paymentInstructions: form.paymentInstructions.trim() || null,
    paymentContact: form.paymentContact.trim() || null,
  })
  const save = useMutation({
    mutationFn: (body: SalesSettings) =>
      api(salesSettingsSchema, '/v1/commerce/sales-settings', { method: 'PUT', body }),
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsKey, saved)
      toast(t('settings.done'))
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    setChecked(true)
    if (parsed.success && !save.isPending) save.mutate(parsed.data)
  }

  return (
    <form className="sales-stack sales-settings" onSubmit={submit} noValidate>
      {(!settings.paymentInstructions || !settings.paymentContact) && (
        <Notice tone="warning">{t('settings.missing')}</Notice>
      )}
      <section className="sales-stack">
        <h2>{t('settings.payment')}</h2>
        <TextAreaField
          label={t('settings.instructions')}
          hint={t('settings.instructionsHint')}
          rows={6}
          maxLength={4000}
          value={form.paymentInstructions}
          onChange={(event) => setForm({ ...form, paymentInstructions: event.target.value })}
        />
        <TextField
          label={t('settings.contact')}
          hint={t('settings.contactHint')}
          maxLength={200}
          value={form.paymentContact}
          onChange={(event) => setForm({ ...form, paymentContact: event.target.value })}
        />
        <TextField
          label={t('settings.days')}
          hint={t('settings.daysHint')}
          type="number"
          min={1}
          max={90}
          value={form.requestLifetimeDays}
          onChange={(event) => setForm({ ...form, requestLifetimeDays: event.target.value })}
          error={checked && !parsed.success ? t('settings.daysInvalid') : undefined}
        />
      </section>
      <section className="sales-stack">
        <h2>{t('settings.miniApp')}</h2>
        <CheckboxField
          label={t('settings.miniAppSales')}
          checked={form.miniAppSalesEnabled}
          onChange={(event) => setForm({ ...form, miniAppSalesEnabled: event.target.checked })}
        />
        <p className="sales-note">{t('settings.miniAppNote')}</p>
      </section>
      <section className="sales-stack">
        <h2>{t('settings.freeCodes')}</h2>
        <CheckboxField
          label={t('settings.freeCodeOpens')}
          checked={form.freeCodeOpensAccess}
          onChange={(event) => setForm({ ...form, freeCodeOpensAccess: event.target.checked })}
        />
        <p className="sales-note">{t('settings.freeCodeNote')}</p>
      </section>
      {save.error && (
        <Notice tone="danger" announce>
          {errorText(save.error)}
        </Notice>
      )}
      <div>
        <Button variant="primary" type="submit" loading={save.isPending}>
          {t('save')}
        </Button>
      </div>
    </form>
  )
}
