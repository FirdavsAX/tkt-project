import { type IdentitySession, LanguageField, ThemeField, useUser } from '@exam-prep/app-core'
import { List, ListItem } from '@exam-prep/ui/components'
import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { RowIcon } from '../../app/icons'
import { DeleteAccount, SignOut } from './Account'
import { Devices } from './Devices'
import { Notifications } from './Notifications'
import { Sessions } from './Sessions'
import './profile.css'

export function ProfilePage({ session }: { session: IdentitySession }) {
  const { t } = useTranslation('profile')
  const { t: tAchievements } = useTranslation('achievements')
  const { name } = useUser()
  return (
    <>
      <h1>{t('title')}</h1>
      <div className="profile">
        {name && <p className="profile-name">{name}</p>}
        <List>
          <ListItem
            start={<RowIcon name="achievements" />}
            title={<Link to="/profile/achievements">{tAchievements('title')}</Link>}
          />
        </List>
        <Section title={t('preferences')}>
          <LanguageField />
          <ThemeField />
        </Section>
        <Section title={t('notifications.title')}>
          <Notifications />
        </Section>
        <Section title={t('devices.title')}>
          <Devices />
        </Section>
        <Section title={t('sessions.title')}>
          <Sessions />
        </Section>
        <Section title={t('account.title')}>
          <SignOut session={session} />
          <DeleteAccount session={session} />
        </Section>
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section className="profile-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  )
}
