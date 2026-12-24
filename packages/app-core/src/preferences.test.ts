// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { detectLanguage, initialLanguage, rememberLanguage } from './language'
import { createThemeStore } from './theme'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

test.each([
  [['uz'], 'uz-Latn'],
  [['uz-Cyrl-UZ'], 'uz-Cyrl'],
  [['ru-RU', 'en-GB'], 'en'],
  [['ru'], 'uz-Latn'],
  [[], 'uz-Latn'],
])('detects a language from %j', (tags, expected) => {
  expect(detectLanguage(tags)).toBe(expected)
})

test('a remembered language wins over the detected one', () => {
  rememberLanguage('uz-Cyrl')
  expect(initialLanguage(['en'])).toBe('uz-Cyrl')
  rememberLanguage('fr')
  expect(initialLanguage(['en'])).toBe('en')
})

test('a chosen theme is remembered, and "system" leaves it to the browser', () => {
  const store = createThemeStore()
  expect(document.documentElement.dataset.theme).toBeUndefined()
  store.set('dark')
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(createThemeStore().get()).toBe('dark')
  store.set('system')
  expect(document.documentElement.dataset.theme).toBeUndefined()
})

test('inside a host "system" follows the host, a choice does not', () => {
  let scheme: 'light' | 'dark' = 'dark'
  let changed = () => {}
  const themeApplied = vi.fn()
  const store = createThemeStore({
    colorScheme: () => scheme,
    onColorSchemeChange: (listener) => {
      changed = listener
    },
    themeApplied,
  })
  expect(document.documentElement.dataset.theme).toBe('dark')
  scheme = 'light'
  changed()
  expect(document.documentElement.dataset.theme).toBe('light')
  store.set('dark')
  changed()
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(themeApplied).toHaveBeenCalledTimes(4)
})
