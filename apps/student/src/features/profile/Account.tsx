import { type IdentitySession, noContent, useApi, useSession } from '@exam-prep/app-core'
import { Button, CheckboxField, Dialog, Notice } from '@exam-prep/ui/components'
import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

export function SignOut({ session }: { session: IdentitySession }) {
  const { t } = useTranslation('profile')
  const { refetch } = useSession()
  const signOut = useMutation({
    mutationFn: async () => {
      await session.signOut()
      await refetch()
    },
  })
  return (
    <>
      {signOut.isError && (
        <Notice tone="danger" announce>
          {t('account.signOutFailed')}
        </Notice>
      )}
      <Button loading={signOut.isPending} onClick={() => signOut.mutate()}>
        {t('account.signOut')}
      </Button>
    </>
  )
}

export function DeleteAccount({ session }: { session: IdentitySession }) {
  const { t } = useTranslation('profile')
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        {t('account.delete')}
      </Button>
      {open && <DeleteDialog session={session} onClose={() => setOpen(false)} />}
    </>
  )
}

function DeleteDialog({ session, onClose }: { session: IdentitySession; onClose: () => void }) {
  const { t } = useTranslation('profile')
  const api = useApi()
  const { refetch } = useSession()
  const formId = useId()
  const [confirmed, setConfirmed] = useState(false)
  const [missing, setMissing] = useState(false)

  const remove = useMutation({
    mutationFn: async () => {
      await api(noContent, '/v1/identity/me', { method: 'DELETE' })
      // The server has ended the session. This forgets the token and, inside Telegram, stops the
      // app from signing in again at once, which would open a new account.
      await session.signOut().catch(() => {})
      await refetch()
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    setMissing(!confirmed)
    if (confirmed && !remove.isPending) remove.mutate()
  }

  return (
    <Dialog
      open
      title={t('account.deleteTitle')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('account.cancel')}</Button>
          <Button variant="danger" type="submit" form={formId} loading={remove.isPending}>
            {t('account.deleteConfirm')}
          </Button>
        </>
      }
    >
      <form className="profile-form" id={formId} onSubmit={submit} noValidate>
        <p>{t('account.deleteDescription')}</p>
        <p>{t('account.deleteAccess')}</p>
        <CheckboxField
          label={t('account.understand')}
          required
          checked={confirmed}
          error={missing ? t('account.understandMissing') : undefined}
          onChange={(event) => {
            setConfirmed(event.target.checked)
            setMissing(false)
          }}
        />
        {remove.isError && (
          <Notice tone="danger" announce>
            {t('account.deleteFailed')}
          </Notice>
        )}
      </form>
    </Dialog>
  )
}
