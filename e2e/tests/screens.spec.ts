import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { studentUrl, studioUrl } from '../stack/settings'
import {
  adminPerson,
  type Client,
  newMethodist,
  newPerson,
  signIn,
  type TelegramAccount,
} from '../support/api'
import { expect, signInToStudent, signInToStudio, test, type Watch } from '../support/browser'
import { type Content, createModule } from '../support/content'

/** Opens every screen with real data. It must load, fit the phone and be accessible. */
let admin: Client
let methodist: TelegramAccount
let content: Content

test.beforeAll(async () => {
  admin = await signIn(adminPerson)
  methodist = await newMethodist(admin)
  content = await createModule(await signIn(methodist), admin, { title: 'Screens' })
})

async function visit(page: Page, watch: Watch, paths: string[]) {
  for (const path of paths) {
    await test.step(path, async () => {
      watch.clear()
      await page.goto(path)
      await expect.soft(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      await page.waitForLoadState('networkidle')
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const found = violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html}`))
      expect.soft(found, `${path}: accessibility`).toEqual([])
      const tooWide = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect.soft(tooWide, `${path}: wider than the screen`).toBe(0)
      expect.soft(watch.problems, `${path}: errors`).toEqual([])
      watch.clear()
    })
  }
}

for (const dark of [false, true]) {
  test(`student screens on a phone, ${dark ? 'dark' : 'light'}`, async ({ openBrowser, watch }) => {
    test.setTimeout(120_000)
    const person = newPerson('Phone')
    const page = await openBrowser(person, { phone: true, dark })
    await signInToStudent(page)
    const { userId } = await signIn(person)
    const { moduleId, lessonIds, practiceId, mockId, deckId, productId } = content
    const paths = [
      '/',
      '/learn',
      `/learn/modules/${moduleId}`,
      `/learn/lessons/${lessonIds[0]}`,
      '/practice',
      `/practice?module=${moduleId}`,
      `/practice/tests/${practiceId}`,
      `/practice/tests/${mockId}`,
      '/practice/history',
      '/practice/cards',
      '/practice/mistakes',
      '/practice/review',
      `/practice/decks/${deckId}`,
      '/purchase',
      `/purchase/${productId}`,
      '/profile',
      '/profile/achievements',
    ].map((path) => studentUrl + path)
    await page.goto(studentUrl)
    await page.getByRole('button', { name: 'Continue here' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible()
    await visit(
      page,
      watch,
      paths.filter((path) => !path.includes('/decks/')),
    )
    await admin.ok('/v1/commerce/grants', { body: { userId, productId, reason: 'Screens' } })
    await visit(page, watch, paths)
  })
}

test('Studio screens of the methodist', async ({ openBrowser, watch }) => {
  test.setTimeout(120_000)
  const page = await openBrowser(methodist)
  await signInToStudio(page)
  const { moduleId, lessonIds, questionIds, practiceId, mockId, deckId } = content
  const paths = [
    '/',
    '/courses',
    `/courses/modules/${moduleId}`,
    '/questions',
    '/questions/new',
    '/questions/import',
    `/questions/${questionIds[0]}`,
    `/lessons?module=${moduleId}`,
    `/lessons/${lessonIds[0]}`,
    `/lessons/${lessonIds[0]}/preview`,
    `/decks?module=${moduleId}`,
    `/decks/${deckId}`,
    `/assessments?module=${moduleId}`,
    `/assessments/${practiceId}`,
    `/assessments/${mockId}`,
    `/assessments/${mockId}?preview=1`,
    '/issues',
    '/analytics',
    '/analytics/questions',
  ]
  await visit(
    page,
    watch,
    paths.map((path) => studioUrl + path),
  )
})

test('Studio screens of the admin', async ({ openBrowser, watch }) => {
  test.setTimeout(120_000)
  const page = await openBrowser(adminPerson)
  await signInToStudio(page)
  const paths = [
    '/',
    '/issues',
    '/analytics',
    '/sales',
    '/sales/products',
    '/sales/promo-codes',
    '/sales/settings',
    '/admin',
    `/admin/users/${admin.userId}`,
    '/admin/audit',
  ]
  await visit(
    page,
    watch,
    paths.map((path) => studioUrl + path),
  )
})
