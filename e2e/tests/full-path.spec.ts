import type { Page } from '@playwright/test'
import { studentUrl, studioUrl } from '../stack/settings'
import { adminPerson, newPerson } from '../support/api'
import { botMessagesTo, expect, signInToStudent, signInToStudio, test } from '../support/browser'

/** The whole product in three browsers, with nothing prepared: an admin, a methodist, a student. */
const moduleTitle = /Module 1:/
const product = 'First module'
const methodist = newPerson('Malika')
const student = newPerson('Sardor')

const letters = ['A', 'B', 'C']
/** For the import: one line for each question, and B is always right. */
const csv = [
  'question;option_a;option_b;option_c;correct;explanation;topic;difficulty;original',
  ...Array.from({ length: 6 }, (_, index) => {
    const difficulty = index < 4 ? 'easy' : 'medium'
    return `Imported question ${index + 1};${letters.map((key) => `Choice ${key}`).join(';')};B;B fits here;Nouns;${difficulty};yes`
  }),
].join('\r\n')

const openSection = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name }).click()

const said = (page: Page, text: string) => expect(page.getByText(text)).toBeVisible()

test('from an empty course to a finished mock', async ({ openBrowser }) => {
  test.setTimeout(180_000)
  const admin = await openBrowser(adminPerson)
  const studio = await openBrowser(methodist)

  await test.step('the admin gives the methodist a role', async () => {
    await studio.goto(studioUrl)
    await studio.getByRole('button', { name: 'Log in with Telegram' }).click()
    await said(studio, 'This account cannot open Studio')

    await signInToStudio(admin)
    await openSection(admin, 'Users')
    await admin.getByLabel('Search').fill(String(methodist.id))
    await admin.getByRole('button', { name: 'Find' }).click()
    await admin.getByRole('link', { name: methodist.name }).click()
    await admin.getByRole('button', { name: 'Give the Methodist role' }).click()
    const dialog = admin.getByRole('dialog')
    await dialog.getByLabel('Reason').fill('Writes the lessons')
    await dialog.getByRole('button', { name: 'Give the Methodist role' }).click()
    await said(admin, 'The Methodist role was given')
  })

  await test.step('the methodist adds a topic and publishes a lesson', async () => {
    await studio.getByRole('button', { name: 'Use another account' }).click()
    await openSection(studio, 'Courses')
    await studio.getByRole('link', { name: moduleTitle }).click()
    await studio.getByLabel('New topic').fill('Nouns')
    await studio.getByRole('button', { name: 'Add topic' }).click()
    await said(studio, 'Topic added')

    await studio.getByRole('link', { name: 'Module lessons' }).click()
    await studio.getByRole('button', { name: 'New lesson' }).click()
    const dialog = studio.getByRole('dialog')
    await dialog.getByLabel('Title').fill('What is a noun?')
    await dialog.getByLabel('Mastery threshold').fill('70')
    await dialog.getByRole('button', { name: 'Create' }).click()

    await studio.getByLabel('Topic', { exact: true }).selectOption('Nouns')
    await studio.getByLabel('YouTube link').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
    await studio.getByLabel('Explanation', { exact: true }).fill('A noun **names** a thing.')
    await studio.getByRole('button', { name: 'Add a file' }).click()
    await studio
      .getByRole('dialog')
      .getByLabel('File', { exact: true })
      .setInputFiles({
        name: 'nouns.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF'),
      })
    await studio.getByRole('dialog').getByLabel('Title that students see').fill('Noun list')
    await studio.getByRole('dialog').getByRole('button', { name: 'Upload' }).click()
    await expect(studio.getByRole('dialog')).toBeHidden()
    await studio.getByRole('button', { name: 'Save draft' }).click()
    await said(studio, 'Draft saved')
    await studio.getByRole('button', { name: 'Publish', exact: true }).click()
    await said(studio, 'Lesson published')
  })

  await test.step('the methodist writes one question and imports the others', async () => {
    await openSection(studio, 'Questions')
    await studio.getByRole('link', { name: 'New question' }).click()
    await expect(studio.getByRole('heading', { name: 'New question' })).toBeVisible()
    await studio
      .getByRole('combobox', { name: /^Module/ })
      .selectOption({ label: await fullTitle(studio) })
    await studio.getByRole('textbox', { name: /^Question/ }).fill('Which word is a noun?')
    for (const [index, word] of ['run', 'table', 'quickly'].entries()) {
      const option = studio.getByLabel(`Option ${letters[index]}`, { exact: true })
      if (!(await option.isVisible())) {
        await studio.getByRole('button', { name: 'Add an option' }).click()
      }
      await option.fill(word)
    }
    await studio.getByLabel('Correct answer', { exact: true }).selectOption({ label: 'B. table' })
    await studio.getByLabel('Explanation', { exact: true }).fill('A table is a thing.')
    await studio.getByLabel('Topic', { exact: true }).selectOption('Nouns')
    await studio.getByLabel('Difficulty', { exact: true }).selectOption('Easy')
    await studio.getByLabel('Original question').check()
    await studio.getByRole('button', { name: 'Save draft' }).click()
    await said(studio, 'Draft saved')
    await studio.getByRole('button', { name: 'Publish', exact: true }).click()
    await said(studio, '1 question published')

    await openSection(studio, 'Questions')
    await studio.getByRole('link', { name: 'Import' }).click()
    await expect(
      studio.getByRole('heading', { name: 'Import questions from a file' }),
    ).toBeVisible()
    await studio
      .getByRole('combobox', { name: /^Module/ })
      .selectOption({ label: await fullTitle(studio) })
    await studio
      .getByLabel(/^File/)
      .setInputFiles({ name: 'nouns.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
    await studio.getByRole('button', { name: 'Check', exact: true }).click()
    await studio.getByRole('button', { name: 'Save as drafts (6)' }).click()
    await said(studio, 'Questions saved: 6')
    await openSection(studio, 'Questions')
    await studio.getByLabel('Status', { exact: true }).selectOption('Draft')
    await studio.getByLabel('Search').fill('Imported question')
    await said(studio, '6 questions')
    await studio.getByLabel('Choose every question on the page').check()
    await studio.getByRole('button', { name: 'Publish', exact: true }).click()
    await said(studio, '6 questions published')
  })

  await test.step('the methodist publishes a test of the lesson and a mock', async () => {
    await createTest(studio, 'Test', 'Nouns: test')
    await addQuestions(studio, 'Which word', 1)
    await addQuestions(studio, 'Imported question', 6)
    await studio.getByLabel('Lesson', { exact: true }).selectOption('What is a noun?')
    await said(studio, 'The lesson was changed.')
    await publishTest(studio)

    await createTest(studio, 'Mock exam', 'Nouns: mock')
    await studio.getByLabel('Number of questions').fill('3')
    await studio.getByLabel('Points', { exact: true }).fill('2')
    await addQuestions(studio, 'Imported question', 6)
    await studio.getByLabel(/^Nouns.*Easy/).fill('2')
    await studio.getByLabel(/^Nouns.*Medium/).fill('1')
    await publishTest(studio)
  })

  await test.step('the admin puts the module on sale', async () => {
    await openSection(admin, 'Sales')
    const pages = admin.getByRole('navigation', { name: 'Sales pages' })
    await pages.getByRole('link', { name: 'Settings' }).click()
    await admin.getByLabel('Payment instructions').fill('Transfer to the card 0000.')
    await admin.getByLabel('Contact for receipts').fill('@receipts')
    await admin.getByRole('button', { name: 'Save' }).click()
    await said(admin, 'The settings are saved')

    await pages.getByRole('link', { name: 'Products and prices' }).click()
    await admin.getByRole('button', { name: 'New product' }).click()
    const dialog = admin.getByRole('dialog')
    await dialog.getByLabel('Name').fill(product)
    await dialog.getByLabel(moduleTitle).check()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await admin.getByRole('button', { name: `Price: ${product}` }).click()
    await dialog.getByLabel('Price, soʻm').fill('150 000')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await said(admin, 'The price is saved')
  })

  const phone = await openBrowser(student, { phone: true })
  await test.step('the student signs in, sees the video and asks for the module', async () => {
    await signInToStudent(phone)
    await phone.getByRole('link', { name: 'Start learning' }).click()
    await expect(phone.locator('iframe')).toHaveAttribute('src', /dQw4w9WgXcQ/)
    await said(phone, 'appear when the module is open')
    await expect(phone.getByText('names', { exact: true })).toBeHidden()

    await phone.getByRole('link', { name: 'Open the module' }).click()
    await phone.getByRole('button', { name: 'Send a request' }).click()
    await said(phone, 'Transfer to the card 0000.')
  })

  await test.step('the admin confirms the payment and the bot tells the student', async () => {
    await admin
      .getByRole('navigation', { name: 'Sales pages' })
      .getByRole('link', { name: 'Requests' })
      .click()
    const row = admin.getByRole('row').filter({ hasText: student.name })
    await row.getByRole('button', { name: 'Confirm' }).click()
    await admin.getByRole('dialog').getByRole('button', { name: 'Confirm the payment' }).click()
    await said(admin, 'The request is confirmed and the module is open')
    await expect.poll(() => botMessagesTo(student)).toHaveLength(1)
  })

  await test.step('the student studies the lesson and finishes it', async () => {
    await phone.goto(studentUrl)
    await phone.getByRole('link', { name: /Start|Continue learning/ }).click()
    await expect(phone.getByText('names', { exact: true })).toBeVisible()
    const download = phone.waitForEvent('download')
    await phone.getByRole('button', { name: /Noun list/ }).click()
    expect((await download).suggestedFilename()).toBe('nouns.pdf')
    await phone.getByRole('button', { name: 'Finish the lesson' }).click()
    await said(phone, 'Lesson completed')
  })

  await test.step('the student takes the test with one mistake', async () => {
    await phone.getByRole('link', { name: 'Practice' }).click()
    await phone.getByRole('link', { name: 'Nouns: test' }).click()
    await phone.getByRole('button', { name: 'Start' }).click()
    await answerAll(phone, 7, (number) => (number === 2 ? 'A' : 'B'))
    await said(phone, 'You reached the target')
    await expect(phone.getByRole('main')).toContainText('6/7')
    await phone.getByText('Imported question').click()
    await said(phone, 'B fits here')
  })

  await test.step('the student closes the mock, comes back and reaches the target', async () => {
    await phone.getByRole('link', { name: 'Practice' }).first().click()
    await phone.getByRole('link', { name: 'Nouns: mock' }).click()
    await phone.getByRole('button', { name: 'Start' }).click()
    await expect(phone.getByRole('timer')).toBeVisible()
    const saved = phone.waitForResponse(
      (response) => response.url().endsWith('/answers') && response.ok(),
    )
    await choose(phone, 'B')
    await saved
    await phone.goto(`${studentUrl}/practice`)
    await phone.getByRole('link', { name: 'Continue', exact: true }).click()
    await expect(phone.getByText('2 / 3')).toBeVisible()
    await phone.getByRole('button', { name: 'Back' }).click()
    await answerAll(phone, 3, () => 'B')
    await said(phone, 'You reached the target')
    await expect(phone.getByRole('main')).toContainText('3/3')
  })

  await test.step('the lesson is completed and mastered', async () => {
    await phone.getByRole('link', { name: 'Learn' }).click()
    await phone.getByRole('link', { name: moduleTitle }).click()
    await said(phone, 'Completed: 1 / 1')
    await said(phone, 'Mastered: 1 / 1')
  })
})

/** The option as the list writes it, because a select needs the whole text. */
const fullTitle = async (page: Page) =>
  (await page
    .getByRole('combobox', { name: /^Module/ })
    .getByRole('option', { name: moduleTitle })
    .textContent()) ?? ''

async function createTest(studio: Page, kind: string, title: string) {
  await openSection(studio, 'Tests and mocks')
  await expect(studio.getByRole('heading', { name: 'Tests and mocks' })).toBeVisible()
  await studio
    .getByRole('combobox', { name: /^Module/ })
    .selectOption({ label: await fullTitle(studio) })
  await studio.getByRole('button', { name: 'New test' }).first().click()
  const dialog = studio.getByRole('dialog')
  await dialog.getByLabel('Type').selectOption(kind)
  await dialog.getByLabel('Title').fill(title)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(studio.getByRole('heading', { level: 1, name: title })).toBeVisible()
}

async function addQuestions(studio: Page, search: string, found: number) {
  await studio.getByRole('button', { name: 'Add questions' }).first().click()
  const dialog = studio.getByRole('dialog')
  await dialog.getByLabel('Search').fill(search)
  await expect(dialog.getByText(`Found: ${found}`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Choose all on this page' }).click()
  await dialog.getByRole('button', { name: 'Add selected' }).click()
  await expect(dialog).toBeHidden()
}

async function publishTest(studio: Page) {
  await studio.getByRole('button', { name: 'Publish', exact: true }).click()
  await studio.getByRole('dialog').getByRole('button', { name: 'Publish' }).click()
  await said(studio, 'Published. Students can see it now.')
}

const choose = (page: Page, letter: string) =>
  page.getByRole('radio').nth(letters.indexOf(letter)).check()

async function answerAll(page: Page, total: number, pick: (number: number) => string) {
  for (let number = 1; number <= total; number++) {
    await expect(page.getByText(`${number} / ${total}`)).toBeVisible()
    await choose(page, pick(number))
    if (number < total) await page.getByRole('button', { name: 'Next' }).click()
  }
  await page.getByRole('button', { name: 'Finish' }).click()
  await said(page, 'Every question is answered')
  await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click()
}
