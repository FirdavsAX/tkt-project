import { expect, test } from 'vitest'
import { createI18n, toResources } from './i18n'

test('groups language files by language and feature', () => {
  expect(
    toResources({
      './locales/en/home.json': { title: 'Home' },
      './locales/en/profile.json': { title: 'Profile' },
      './locales/uz-Latn/home.json': { title: 'Bosh sahifa' },
    }),
  ).toEqual({
    en: { home: { title: 'Home' }, profile: { title: 'Profile' } },
    'uz-Latn': { home: { title: 'Bosh sahifa' } },
  })
})

test('starts in Uzbek Latin and switches to every supported language', async () => {
  const i18n = await createI18n({
    './locales/uz-Latn/home.json': { title: 'Bosh sahifa' },
    './locales/en/home.json': { title: 'Home' },
    './locales/uz-Cyrl/home.json': { title: 'Бош саҳифа' },
  })
  expect(i18n.t('title', { ns: 'home' })).toBe('Bosh sahifa')
  await i18n.changeLanguage('uz-Cyrl')
  expect(i18n.t('title', { ns: 'home' })).toBe('Бош саҳифа')
  await i18n.changeLanguage('en')
  expect(i18n.t('title', { ns: 'home' })).toBe('Home')
})
