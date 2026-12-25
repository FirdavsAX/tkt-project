import { studentUrl } from '../stack/settings'
import {
  adminPerson,
  type Client,
  initDataOf,
  newMethodist,
  newPerson,
  signIn,
} from '../support/api'
import { expect, signInToStudent, test } from '../support/browser'
import { type Content, createModule } from '../support/content'

let admin: Client
let content: Content

test.beforeAll(async () => {
  admin = await signIn(adminPerson)
  content = await createModule(await signIn(await newMethodist(admin)), admin, { title: 'Mini' })
  await admin.ok(`/v1/commerce/products/${content.productId}/price`, {
    method: 'PUT',
    body: { amount: 123_456 },
  })
})

test('one setting hides the sales in the Mini App and leaves them on the web', async ({
  openBrowser,
}) => {
  const settings = await admin.ok('/v1/commerce/sales-settings')
  const setSales = (miniAppSalesEnabled: boolean) =>
    admin.ok('/v1/commerce/sales-settings', {
      method: 'PUT',
      body: { ...settings, miniAppSalesEnabled },
    })

  const person = newPerson('Telegram')
  const page = await openBrowser(person, { phone: true })
  const webApp = { initData: initDataOf(person), initDataUnsafe: { user: { id: person.id } } }
  await page.route('https://telegram.org/js/telegram-web-app.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        const nothing = () => {}
        window.Telegram = { WebApp: {
          ...${JSON.stringify(webApp)},
          colorScheme: 'light', ready: nothing, expand: nothing, onEvent: nothing,
          isVersionAtLeast: () => false,
        } }`,
    }),
  )

  await setSales(false)
  try {
    // Signs in without a click. Telegram said already that the bot may write.
    await page.goto(`${studentUrl}/#tgWebAppVersion=8.0`)
    await page.getByLabel('I agree to my data being kept this way').check()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible()

    await page.goto(`${studentUrl}/purchase#tgWebAppVersion=8.0`)
    await expect(page.getByText('Not open yet').first()).toBeVisible()
    await expect(page.getByRole('main')).not.toContainText(/soʻm|Choose|Pay/)
    await page.goto(`${studentUrl}/learn/modules/${content.moduleId}#tgWebAppVersion=8.0`)
    await expect(page.getByRole('heading', { level: 1, name: 'Mini' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open the module' })).toBeHidden()

    const web = await openBrowser(newPerson('Web'))
    await signInToStudent(web)
    await web.goto(`${studentUrl}/purchase/${content.productId}`)
    await expect(web.getByText('123,456 soʻm')).toBeVisible()
  } finally {
    await setSales(true)
  }
  await page.goto(`${studentUrl}/purchase/${content.productId}#tgWebAppVersion=8.0`)
  await expect(page.getByText('123,456 soʻm')).toBeVisible()
})

test('a video goes on where it stopped, also on another device', async ({ openBrowser }) => {
  const person = newPerson('Viewer')
  const address = `${studentUrl}/learn/lessons/${content.lessonIds[0]}`
  const computer = await openBrowser(person)
  await signInToStudent(computer)
  await computer.goto(address)
  await computer.waitForFunction(() => 'testVideo' in window)
  const saved = computer.waitForResponse((answer) => answer.url().endsWith('/video-position'))
  await computer.evaluate('window.testVideo.stopAt(75)')
  expect((await saved).ok()).toBe(true)

  const phone = await openBrowser(person, { phone: true })
  await signInToStudent(phone, { again: true })
  await phone.goto(address)
  await expect(phone.locator('iframe')).toHaveAttribute('src', /start=7\d/)
})
