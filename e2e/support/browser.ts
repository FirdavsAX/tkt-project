import { type BrowserContext, test as base, expect, type Page } from '@playwright/test'
import { studentUrl, studioUrl, telegramUrl } from '../stack/settings'
import { type BotMessage, encodeCode } from '../stack/telegram'
import type { TelegramAccount } from './api'

export interface Watch {
  /** What went wrong in the pages since the last `clear`. */
  problems: string[]
  clear(): void
}

type OpenOptions = { phone?: boolean; dark?: boolean }

interface Fixtures {
  /** A browser of its own for one person. Every page it opens is watched. */
  openBrowser(person: TelegramAccount, options?: OpenOptions): Promise<Page>
  watch: Watch
}

export const test = base.extend<Fixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixture names from here.
  watch: async ({}, use) => {
    const problems: string[] = []
    await use({ problems, clear: () => problems.splice(0) })
    expect(problems, 'failed requests and errors in the pages').toEqual([])
  },
  openBrowser: async ({ browser, watch }, use) => {
    const contexts: BrowserContext[] = []
    await use(async (person, { phone = false, dark = false } = {}) => {
      const context = await browser.newContext({
        viewport: phone ? { width: 360, height: 740 } : { width: 1280, height: 900 },
        hasTouch: phone,
        colorScheme: dark ? 'dark' : 'light',
        reducedMotion: 'reduce',
      })
      contexts.push(context)
      await playTelegram(context, person)
      await playYouTube(context)
      const page = await context.newPage()
      listen(page, watch.problems)
      return page
    })
    for (const context of contexts) await context.close()
  },
})

function listen(page: Page, problems: string[]) {
  page.on('pageerror', (error) => problems.push(`Page error: ${error.message}`))
  page.on('console', (message) => {
    // Failed requests are reported below with their address.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      problems.push(`Console: ${message.text()}`)
    }
  })
  page.on('response', (response) => {
    const { pathname } = new URL(response.url())
    // A visitor's first request asks whether an earlier session goes on.
    if (pathname === '/v1/identity/sessions/refresh' && response.status() === 401) return
    if (response.status() >= 400) {
      problems.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })
}

/** Telegram's page: this person agrees at once and goes back with a code. */
const playTelegram = (context: BrowserContext, { id, name }: TelegramAccount) =>
  context.route('https://oauth.telegram.org/auth?*', (route) => {
    const asked = new URL(route.request().url()).searchParams
    const back = new URL(asked.get('redirect_uri') ?? '')
    back.searchParams.set('state', asked.get('state') ?? '')
    back.searchParams.set(
      'code',
      encodeCode({ id, name, challenge: asked.get('code_challenge') ?? '' }),
    )
    return route.fulfill({ status: 302, headers: { location: back.href } })
  })

const playerScript = `
  window.YT = {
    Player: class {
      constructor(frame, { events }) {
        window.testVideo = {
          seconds: Number(new URL(frame.src).searchParams.get('start') ?? 0),
          stopAt(seconds) {
            events.onStateChange({ data: 1 })
            this.seconds = seconds
            events.onStateChange({ data: 2 })
          },
        }
        setTimeout(() => events.onReady())
      }
      getCurrentTime() { return window.testVideo.seconds }
      getDuration() { return 600 }
      destroy() {}
    },
  }
  window.onYouTubeIframeAPIReady()
`

/** The tests do not depend on YouTube. `window.testVideo` plays the part of the viewer. */
async function playYouTube(context: BrowserContext) {
  await context.route('https://www.youtube.com/**', (route) => {
    const isScript = new URL(route.request().url()).pathname === '/iframe_api'
    return route.fulfill(
      isScript
        ? { contentType: 'text/javascript', body: playerScript }
        : { contentType: 'text/html', body: '<title>Video</title>' },
    )
  })
}

/** `again` is a device of someone who has already let the bot write. */
export async function signInToStudent(page: Page, { again = false } = {}) {
  await page.goto(studentUrl)
  await page.getByRole('button', { name: 'Log in with Telegram' }).click()
  await page.getByLabel('I agree to my data being kept this way').check()
  await page.getByRole('button', { name: 'Continue' }).click()
  if (!again) await page.getByRole('button', { name: 'Allow' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible()
}

export async function signInToStudio(page: Page) {
  await page.goto(studioUrl)
  await page.getByRole('button', { name: 'Log in with Telegram' }).click()
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible()
}

/** What the bot wrote to this person. */
export async function botMessagesTo({ id }: TelegramAccount) {
  const messages = (await (await fetch(`${telegramUrl}/messages`)).json()) as BotMessage[]
  return messages.filter(({ chat_id }) => chat_id === String(id)).map(({ text }) => text)
}

export { expect }
