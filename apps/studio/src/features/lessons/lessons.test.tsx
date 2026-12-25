// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { StudioLesson } from '@exam-prep/contracts/catalog'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { youtubeKey } from './form'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const [moduleId, topicId, lessonId, secondId, hiddenId, testId, deckId, fileId] = [
  1, 2, 3, 4, 5, 6, 7, 8,
].map(uuid) as [string, string, string, string, string, string, string, string]
const now = '2026-01-02T10:00:00.000Z'
const oldKey = 'aaaaaaaaaaa'
const newKey = 'bbbbbbbbbbb'
const file = {
  id: fileId,
  title: 'Handout',
  fileName: 'handout.pdf',
  contentType: 'application/pdf',
  sizeBytes: 2_097_152,
}

type Version = NonNullable<StudioLesson['draft']>
const version = (values: Partial<Version> = {}): Version => ({
  id: uuid(100),
  versionNumber: 1,
  title: 'Nouns',
  topicId: null,
  video: { provider: 'youtube', key: oldKey },
  explanation: 'A **noun** names a thing.',
  glossary: [{ term: 'noun', definition: 'a naming word' }],
  resources: [file],
  ...values,
})

type Answer = (body: never) => unknown
let answers: Record<string, Answer>
let requests: { route: string; query: string; body: unknown; type: string | null }[]
let lesson: StudioLesson

const row = (id: string, title: string, status = 'published') => ({
  id,
  status,
  title,
  masteryPercent: 65,
  hasDraft: false,
})
const list = `GET /v1/catalog/studio/modules/${moduleId}/lessons`
const order = `PUT /v1/catalog/studio/modules/${moduleId}/lesson-order`
const lessonPath = `/v1/catalog/studio/lessons/${lessonId}`
const deck = {
  id: deckId,
  moduleId,
  topicId,
  lessonIds: [secondId],
  status: 'draft',
  title: 'Key words',
  description: 'About words',
  updatedAt: now,
}
const assessment = {
  id: testId,
  kind: 'practice',
  moduleId,
  lessonId: null as string | null,
  status: 'published',
  title: 'Nouns test',
  questionCount: 5,
  hasDraft: false,
  updatedAt: now,
}

beforeEach(() => {
  requests = []
  lesson = {
    id: lessonId,
    moduleId,
    status: 'published',
    masteryPercent: 65,
    draft: null,
    published: version(),
    history: [{ id: uuid(100), versionNumber: 1, title: 'Nouns', publishedAt: now }],
  }
  answers = {
    'GET /v1/catalog/courses': () => ({
      courses: [
        {
          id: uuid(9),
          slug: 'c',
          title: 'Course',
          description: null,
          modules: [
            { id: moduleId, slug: 'm', title: 'First module', description: null, hasAccess: false },
          ],
        },
      ],
    }),
    [`GET /v1/catalog/studio/modules/${moduleId}/topics`]: () => ({
      topics: [{ id: topicId, title: 'Grammar' }],
    }),
    [list]: () => ({
      lessons: [
        row(lessonId, 'Nouns'),
        row(hiddenId, 'Old lesson', 'archived'),
        row(secondId, 'Verbs'),
      ],
    }),
    [`GET ${lessonPath}`]: () => lesson,
    'GET /v1/assessment/studio/assessments': () => ({ assessments: [assessment] }),
    'GET /v1/learning/studio/decks': () => ({ decks: [{ ...deck, cardCount: 3 }] }),
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    const route = `${init.method} ${url.pathname}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    requests.push({
      route,
      query: url.search,
      body,
      type: new Headers(init.headers).get('content-type'),
    })
    const answer = answers[route]
    if (!answer) return refuse(404, 'not_found')
    const result = answer(body as never)
    if (result instanceof Response) return result
    return result === undefined ? new Response(null, { status: 204 }) : Response.json(result)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string) {
  const { Outlet } = await import('react-router')
  const app = await createTestApp({
    shell: <Outlet />,
    sections: [],
    features: [...routes, { path: '/', element: <h1>Elsewhere</h1> }],
    localeFiles,
    roles: ['methodist'],
    path,
  })
  render(app.element)
  return app
}

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const sent = (route: string) => requests.filter((request) => request.route === route)
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })
const dialog = () => within(screen.getByRole('dialog'))
const isDisabled = (name: string) =>
  screen.getByRole<HTMLButtonElement>('button', { name }).disabled

test.each([
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'dQw4w9WgXcQ'],
  ['youtu.be/dQw4w9WgXcQ?si=x', 'dQw4w9WgXcQ'],
  ['https://m.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  [' dQw4w9WgXcQ ', 'dQw4w9WgXcQ'],
  ['https://example.com/watch?v=dQw4w9WgXcQ', null],
  ['https://www.youtube.com/@channel', null],
  ['not a link', null],
])('finds the video in %s', (link, key) => {
  expect(youtubeKey(link)).toBe(key)
})

test('moves a lesson past a hidden archived one and keeps every ID', async () => {
  let ids = [lessonId, hiddenId, secondId]
  const rows = [
    row(lessonId, 'Nouns'),
    row(hiddenId, 'Old lesson', 'archived'),
    row(secondId, 'Verbs'),
  ]
  answers[list] = () => ({ lessons: ids.map((id) => rows.find((item) => item.id === id)) })
  answers[order] = (body: { ids: string[] }) => {
    ids = body.ids
  }
  await open('/lessons')
  await screen.findByRole('link', { name: 'Nouns' })
  expect(screen.queryByRole('link', { name: 'Old lesson' })).toBeNull()

  click('Move up: Nouns')
  expect(sent(order)).toHaveLength(0)
  click('Move down: Nouns')
  await screen.findByText('Nouns: 2 of 2')
  await waitFor(() => expect(sent(order)[0]?.body).toEqual({ ids: [secondId, hiddenId, lessonId] }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Show archived too' }))
  expect(screen.getByRole('link', { name: 'Old lesson' })).toBeDefined()
})

test('puts the old order back when the list has changed elsewhere', async () => {
  answers[order] = () => refuse(409, 'order_outdated')
  await open('/lessons')
  await screen.findByRole('link', { name: 'Nouns' })
  click('Move down: Nouns')
  await screen.findByText(/The list was changed elsewhere/)
  await waitFor(() =>
    expect(
      screen
        .getAllByRole('link')
        .map(({ textContent }) => textContent)
        .slice(0, 2),
    ).toEqual(['Nouns', 'Verbs']),
  )
})

test('creates a lesson with the threshold of the last one', async () => {
  const create = `POST /v1/catalog/studio/modules/${moduleId}/lessons`
  answers[create] = () => Response.json({ id: lessonId }, { status: 201 })
  const { router } = await open('/lessons')
  await screen.findByRole('table')
  click('New lesson')
  fireEvent.click(dialog().getByRole('button', { name: 'Create' }))
  expect(dialog().getByText('Enter a title.')).toBeDefined()
  fireEvent.change(dialog().getByLabelText('Title'), { target: { value: ' Adverbs ' } })
  fireEvent.click(dialog().getByRole('button', { name: 'Create' }))
  await waitFor(() => expect(router.state.location.pathname).toBe(`/lessons/${lessonId}`))
  expect(sent(create)[0]?.body).toEqual({ title: 'Adverbs', masteryPercent: 65 })
})

test('shows the empty and the failed list', async () => {
  answers[list] = () => refuse(500, 'internal_error')
  await open('/lessons')
  await screen.findByRole('alert')
  answers[list] = () => ({ lessons: [] })
  click('Try again')
  expect(await screen.findByText('This module has no lessons yet')).toBeDefined()
})

test('replaces a broken video in a published lesson', async () => {
  answers[`PUT ${lessonPath}/draft`] = () => {
    lesson = {
      ...lesson,
      draft: version({ versionNumber: 2, video: { provider: 'youtube', key: newKey } }),
    }
  }
  answers[`POST ${lessonPath}/publish`] = () => {
    lesson = { ...lesson, published: lesson.draft, draft: null }
  }
  await open(`/lessons/${lessonId}`)
  expect((await screen.findByTitle('Video: Nouns')).getAttribute('src')).toContain(oldKey)
  expect(isDisabled('Publish')).toBe(true)

  type('YouTube link', 'https://example.com/video')
  click('Save draft')
  expect(screen.getByText('Enter the full link of a YouTube video.')).toBeDefined()
  expect(sent(`PUT ${lessonPath}/draft`)).toHaveLength(0)

  type('YouTube link', `https://www.youtube.com/watch?v=${newKey}`)
  expect(screen.getByTitle('Video: Nouns').getAttribute('src')).toContain(newKey)
  click('Save draft')
  await screen.findByText('Draft saved')
  expect(sent(`PUT ${lessonPath}/draft`)[0]?.body).toEqual({
    title: 'Nouns',
    topicId: null,
    video: { provider: 'youtube', key: newKey },
    explanation: 'A **noun** names a thing.',
    glossary: [{ term: 'noun', definition: 'a naming word' }],
    resourceIds: [fileId],
  })
  await waitFor(() => expect(isDisabled('Publish')).toBe(false))
  click('Publish')
  await screen.findByText('Lesson published')
  expect(screen.queryByText('Has unpublished changes')).toBeNull()
})

test('checks and saves the glossary', async () => {
  answers[`PUT ${lessonPath}/draft`] = () => undefined
  await open(`/lessons/${lessonId}`)
  await screen.findByLabelText('YouTube link')
  click('Add a term')
  click('Save draft')
  expect(screen.getByText('Enter the term.')).toBeDefined()
  fireEvent.change(screen.getAllByLabelText('Term')[1] as HTMLElement, {
    target: { value: 'verb ' },
  })
  fireEvent.change(screen.getAllByLabelText('Meaning')[1] as HTMLElement, {
    target: { value: 'an action' },
  })
  click('Remove the term: noun')
  click('Save draft')
  await screen.findByText('Draft saved')
  expect(sent(`PUT ${lessonPath}/draft`)[0]?.body).toMatchObject({
    glossary: [{ term: 'verb', definition: 'an action' }],
  })
})

test('uploads a file with the type of its extension and adds it to the lesson', async () => {
  const upload = 'POST /v1/catalog/studio/resources'
  answers[upload] = () => Response.json({ ...file, id: uuid(20), title: 'Slides' }, { status: 201 })
  answers[`PUT ${lessonPath}/draft`] = () => undefined
  await open(`/lessons/${lessonId}`)
  await screen.findByText('Handout')
  click('Add a file')
  const choose = (name: string) =>
    fireEvent.change(dialog().getByLabelText('File'), {
      target: { files: [new File(['x'], name)] },
    })
  choose('page.html')
  expect(dialog().getByText('This type of file is not accepted.')).toBeDefined()
  choose('slides.zip')
  fireEvent.click(dialog().getByRole('button', { name: 'Upload' }))
  await screen.findByText('Slides')
  expect(sent(upload)[0]).toMatchObject({
    query: '?title=slides&fileName=slides.zip',
    type: 'application/zip',
  })
  click('Move up: Slides')
  click('Save draft')
  await screen.findByText('Draft saved')
  expect(sent(`PUT ${lessonPath}/draft`)[0]?.body).toMatchObject({
    resourceIds: [uuid(20), fileId],
  })
})

test('changes the threshold, the test and the decks at once', async () => {
  answers[`PATCH ${lessonPath}`] = () => undefined
  answers[`PATCH /v1/assessment/studio/assessments/${testId}`] = () => undefined
  // Someone renamed the deck after the list was read.
  answers[`GET /v1/learning/studio/decks/${deckId}`] = () => ({
    ...deck,
    title: 'New name',
    cards: [],
  })
  answers[`PUT /v1/learning/studio/decks/${deckId}`] = () => undefined
  await open(`/lessons/${lessonId}`)
  await screen.findByLabelText('Deck')

  click('Change')
  fireEvent.change(dialog().getByLabelText('Mastery threshold, %'), { target: { value: '101' } })
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  expect(dialog().getByText('Enter a whole number from 1 to 100.')).toBeDefined()
  fireEvent.change(dialog().getByLabelText('Mastery threshold, %'), { target: { value: '80' } })
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  await screen.findByText('Threshold changed')
  expect(sent(`PATCH ${lessonPath}`)[0]?.body).toEqual({ masteryPercent: 80 })

  const attach = (name: string) => {
    const section = screen.getByRole('heading', { name }).closest('section') as HTMLElement
    fireEvent.click(within(section).getByRole('button', { name: 'Attach' }))
  }
  type('Test', testId)
  attach('Lesson test')
  const patch = `PATCH /v1/assessment/studio/assessments/${testId}`
  await waitFor(() => expect(sent(patch)[0]?.body).toEqual({ lessonId }))
  type('Deck', deckId)
  attach('Flashcards')
  const put = `PUT /v1/learning/studio/decks/${deckId}`
  await waitFor(() =>
    expect(sent(put)[0]?.body).toEqual({
      title: 'New name',
      description: 'About words',
      topicId,
      lessonIds: [secondId, lessonId],
    }),
  )
})

test('archives only after a confirmation and can restore', async () => {
  answers[`POST ${lessonPath}/archive`] = () => {
    lesson = { ...lesson, status: 'archived' }
  }
  answers[`POST ${lessonPath}/publish`] = () => undefined
  await open(`/lessons/${lessonId}`)
  await screen.findByText('Handout')
  click('Archive')
  expect(sent(`POST ${lessonPath}/archive`)).toHaveLength(0)
  fireEvent.click(dialog().getByRole('button', { name: 'Archive' }))
  await screen.findByText('Lesson archived')
  click('Restore and publish')
  await waitFor(() => expect(sent(`POST ${lessonPath}/publish`)).toHaveLength(1))
})

test('warns before unsaved changes are lost', async () => {
  const { router } = await open(`/lessons/${lessonId}`)
  await screen.findByText('Handout')
  type('Explanation', 'New text')
  fireEvent.click(screen.getByRole('link', { name: 'Back to lessons' }))
  await screen.findByText('Leave without saving?')
  click('Keep editing')
  expect(router.state.location.pathname).toBe(`/lessons/${lessonId}`)
  expect(screen.getByLabelText<HTMLTextAreaElement>('Explanation').value).toBe('New text')
})

test('previews the saved version with published tests and decks only', async () => {
  answers[`GET ${lessonPath}/preview`] = () => ({
    id: lessonId,
    versionId: uuid(100),
    moduleId,
    title: 'Nouns',
    topicId: null,
    masteryPercent: 65,
    video: { provider: 'youtube', key: oldKey },
    paidContent: {
      explanation: 'A **noun** <script>x</script>',
      glossary: [{ term: 'noun', definition: 'a naming word' }],
      resources: [file],
    },
  })
  answers['GET /v1/assessment/studio/assessments'] = () => ({
    assessments: [{ ...assessment, lessonId }],
  })
  answers['GET /v1/learning/studio/decks'] = () => ({
    decks: [{ ...deck, lessonIds: [lessonId], cardCount: 1 }],
  })
  await open(`/lessons/${lessonId}/preview?version=${uuid(100)}`)
  expect(await screen.findByRole('heading', { name: 'Nouns' })).toBeDefined()
  expect(sent(`GET ${lessonPath}/preview`)[0]?.query).toBe(`?versionId=${uuid(100)}`)
  expect(await screen.findByText('Nouns test')).toBeDefined()
  expect(screen.getByText('a naming word')).toBeDefined()
  // A draft deck is not there for students.
  expect(screen.queryByText('Key words')).toBeNull()
  expect(document.querySelector('script')).toBeNull()
})

test('says when the lesson does not exist', async () => {
  await open(`/lessons/${uuid(99)}`)
  expect(await screen.findByText('There is nothing here')).toBeDefined()
})
