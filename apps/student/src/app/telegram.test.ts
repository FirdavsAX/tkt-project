// @vitest-environment jsdom
import { createMemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { isInTelegram, loadTelegram, type TelegramWebApp, telegramHost } from './telegram'

afterEach(() => {
  window.location.hash = ''
  document.head.innerHTML = ''
  delete window.Telegram
})

function fakeWebApp(version = 9) {
  let goBack = () => {}
  const webApp = {
    initData: 'signed',
    initDataUnsafe: { user: { language_code: 'en' } },
    colorScheme: 'dark',
    ready: vi.fn(),
    expand: vi.fn(),
    isVersionAtLeast: (wanted: string) => version >= Number.parseFloat(wanted),
    onEvent: vi.fn(),
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    setBottomBarColor: vi.fn(),
    BackButton: {
      show: vi.fn(),
      hide: vi.fn(),
      onClick: (listener: () => void) => {
        goBack = listener
      },
    },
  } satisfies TelegramWebApp
  return { webApp, goBack: () => goBack() }
}

test('a plain browser never loads the Telegram script', async () => {
  expect(await loadTelegram()).toBeUndefined()
  expect(document.querySelector('script')).toBeNull()
  expect(isInTelegram()).toBe(false)
})

test('loads the script inside Telegram and works as on the web when it fails', async () => {
  window.location.hash = '#tgWebAppData=x&tgWebAppVersion=9.0'
  const loading = loadTelegram()
  document.querySelector('script')?.dispatchEvent(new Event('error'))
  expect(await loading).toBeUndefined()
  window.location.hash = ''
  expect(isInTelegram()).toBe(true)
  window.location.hash = '#tgWebAppData=x&tgWebAppVersion=9.0'

  const { webApp } = fakeWebApp()
  const loadingAgain = loadTelegram()
  window.Telegram = { WebApp: webApp }
  document.querySelector('script:last-of-type')?.dispatchEvent(new Event('load'))
  expect(await loadingAgain).toBe(webApp)
})

test('uses the language and color scheme of Telegram and paints its bars', () => {
  const { webApp } = fakeWebApp()
  const host = telegramHost(webApp, ['/'])
  expect(host.languages).toEqual(['en'])
  expect(host.colorScheme()).toBe('dark')
  document.body.style.backgroundColor = 'rgb(21, 24, 26)'
  host.themeApplied()
  expect(webApp.setHeaderColor).toHaveBeenCalledWith('#15181a')
})

test('the back button shows outside the main sections and leads back', async () => {
  const { webApp, goBack } = fakeWebApp()
  const router = createMemoryRouter([{ path: '*', element: null }], {
    initialEntries: ['/lesson/1'],
  })
  telegramHost(webApp, ['/', '/learn']).attachRouter(router)
  expect(webApp.BackButton.show).toHaveBeenCalled()
  // Opened from a link, so there is no earlier page.
  goBack()
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'))
  expect(webApp.BackButton.hide).toHaveBeenCalled()

  await router.navigate('/learn')
  await router.navigate('/lesson/2')
  goBack()
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/learn'))
})
