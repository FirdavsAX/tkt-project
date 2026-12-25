// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { Question, QuestionVersion } from '@exam-prep/contracts/question-bank'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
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
const [moduleId, otherModuleId, topicId, otherTopicId, setId] = [1, 2, 3, 4, 5].map(uuid) as [
  string,
  string,
  string,
  string,
  string,
]
const now = '2026-01-02T10:00:00.000Z'

const version = (id: number, values: Partial<QuestionVersion> = {}): QuestionVersion => ({
  id: uuid(id),
  versionNumber: 1,
  instruction: null,
  prompt: 'Pick the noun',
  options: [
    { key: 'A', text: 'run' },
    { key: 'B', text: 'table' },
  ],
  correctOptionKey: 'B',
  explanation: 'A table is a thing.',
  topicId,
  difficulty: 'easy',
  isOriginal: true,
  source: null,
  publishedAt: null,
  ...values,
})

const question = (id: number, values: Partial<Question> = {}): Question => ({
  id: uuid(id),
  type: 'multiple_choice',
  moduleId,
  collectionId: null,
  setId: null,
  setPosition: 0,
  status: 'draft',
  publishedVersionId: null,
  current: version(id + 100),
  tags: [],
  createdAt: now,
  updatedAt: now,
  ...values,
})

const module = (id: string, title: string) => ({
  id,
  slug: 'm',
  title,
  description: null,
  hasAccess: false,
})

type Answer = (body: never) => unknown
let answers: Record<string, Answer>
let requests: { route: string; query: string; body: unknown; key: string | null }[]

const single = question(10, { tags: [{ id: uuid(30), name: 'grammar' }] })
const published = question(11, {
  status: 'published',
  publishedVersionId: uuid(111),
  current: version(112, { versionNumber: 2, prompt: 'Changed text' }),
})
const member = (id: number, setPosition: number, values: Partial<Question> = {}) =>
  question(id, {
    type: 'matching',
    setId,
    setPosition,
    current: version(id + 100, { instruction: 'Match them', prompt: `Item ${setPosition + 1}` }),
    ...values,
  })
const set = {
  id: setId,
  moduleId,
  instruction: 'Match them',
  options: version(1).options,
  questions: [member(20, 0, { status: 'published', publishedVersionId: uuid(120) }), member(21, 1)],
}

beforeEach(() => {
  requests = []
  answers = {
    'GET /v1/catalog/courses': () => ({
      courses: [
        {
          id: uuid(9),
          slug: 'c',
          title: 'Course',
          description: null,
          modules: [module(moduleId, 'First module'), module(otherModuleId, 'Second module')],
        },
      ],
    }),
    [`GET /v1/catalog/studio/modules/${moduleId}/topics`]: () => ({
      topics: [{ id: topicId, title: 'Nouns' }],
    }),
    [`GET /v1/catalog/studio/modules/${otherModuleId}/topics`]: () => ({
      topics: [{ id: otherTopicId, title: 'Planning' }],
    }),
    'GET /v1/question-bank/tags': () => ({ items: [] }),
    'GET /v1/question-bank/collections': () => ({ items: [] }),
    'GET /v1/question-bank/sources': () => ({ items: [] }),
    'GET /v1/question-bank/questions': () => ({ items: [single, published], total: 120 }),
    [`GET /v1/question-bank/questions/${single.id}`]: () => ({
      ...single,
      versions: [single.current],
    }),
    [`GET /v1/question-bank/questions/${published.id}`]: () => ({
      ...published,
      versions: [
        published.current,
        version(111, { prompt: 'First text', publishedAt: now, difficulty: 'hard' }),
      ],
    }),
    [`GET /v1/question-bank/questions/${uuid(20)}`]: () => ({
      ...set.questions[0],
      versions: [],
    }),
    [`GET /v1/question-bank/sets/${setId}`]: () => set,
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    const route = `${init.method} ${url.pathname}`
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    const key = new Headers(init.headers).get('idempotency-key')
    requests.push({ route, query: url.search, body, key })
    const answer = answers[route]
    if (!answer)
      return Response.json({ error: { code: 'not_found', message: '' } }, { status: 404 })
    const result = await answer(body as never)
    return result instanceof Response ? result : Response.json(result)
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
const lastList = () =>
  new URLSearchParams(sent('GET /v1/question-bank/questions').at(-1)?.query ?? '')
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } })
const dialog = () => within(screen.getByRole('dialog'))
const chooseFirst = async () =>
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Choose: Pick the noun' }))
const bulk = 'POST /v1/question-bank/questions'

test('lists questions with their topic, tags and unpublished changes', async () => {
  await open('/questions')
  expect(await screen.findAllByText('Multiple choice · First module · Nouns')).toHaveLength(2)
  expect(screen.getByText('grammar')).toBeDefined()
  expect(screen.getByText('Has unpublished changes')).toBeDefined()
  expect(screen.getByText('Page 1 of 3')).toBeDefined()
  expect(screen.getByRole('link', { name: 'Import' }).getAttribute('href')).toBe(
    '/questions/import',
  )
})

test('searches, filters, sorts and turns pages through the address', async () => {
  const { router } = await open('/questions?status=wrong&page=2')
  await screen.findByRole('table')
  expect(lastList().get('status')).toBeNull()
  expect(lastList().get('offset')).toBe('50')

  type('Search', 'noun')
  await waitFor(() => expect(lastList().get('search')).toBe('noun'))
  expect(lastList().get('offset')).toBe('0')
  type('Module', moduleId)
  await waitFor(() => expect(lastList().get('moduleId')).toBe(moduleId))
  await screen.findByRole('option', { name: 'Nouns' })
  type('Topic', topicId)
  await waitFor(() => expect(lastList().get('topicId')).toBe(topicId))
  // A topic belongs to one module.
  type('Module', otherModuleId)
  await waitFor(() => expect(lastList().get('topicId')).toBeNull())
  click('Difficulty')
  await waitFor(() => expect(lastList().get('sort')).toBe('difficulty'))
  expect(lastList().get('order')).toBe('asc')
  expect(router.state.location.search).toContain('search=noun')
})

test('tells an empty bank from an empty search', async () => {
  answers['GET /v1/question-bank/questions'] = () => ({ items: [], total: 0 })
  await open('/questions?search=zzz')
  expect(await screen.findByText('Nothing found')).toBeDefined()
  click('Clear filters')
  expect(await screen.findByText('No questions yet')).toBeDefined()
})

test('offers to try again when the list does not load', async () => {
  const list = answers['GET /v1/question-bank/questions']
  answers['GET /v1/question-bank/questions'] = () => refuse(500, 'internal_error')
  await open('/questions')
  await screen.findByRole('alert')
  if (list) answers['GET /v1/question-bank/questions'] = list
  click('Try again')
  expect(await screen.findByRole('table')).toBeDefined()
})

test('tags, edits, moves and archives the chosen questions', async () => {
  const done = () => ({ questionIds: [single.id, published.id] })
  for (const name of ['tag', 'edit', 'move', 'archive']) answers[`${bulk}/${name}`] = done
  await open('/questions')
  fireEvent.click(await screen.findByRole('checkbox', { name: /every question/ }))
  const questionIds = [single.id, published.id]

  click('Tags')
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  expect(dialog().getByText('Add or remove at least one tag.')).toBeDefined()
  type(/Add tags/, 'verbs, , verbs, forms')
  fireEvent.click(dialog().getByRole('checkbox', { name: 'grammar' }))
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  await screen.findByText('Tags changed on 2 questions')
  expect(sent(`${bulk}/tag`)[0]?.body).toEqual({
    questionIds,
    add: ['verbs', 'forms'],
    remove: [uuid(30)],
  })

  click('Edit details')
  fireEvent.change(dialog().getByLabelText('Difficulty'), { target: { value: 'hard' } })
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  await screen.findByText('2 questions changed')
  expect(sent(`${bulk}/edit`)[0]?.body).toEqual({ questionIds, changes: { difficulty: 'hard' } })

  click('Move')
  fireEvent.change(dialog().getByLabelText('Module'), { target: { value: otherModuleId } })
  await dialog().findByRole('option', { name: 'Planning' })
  fireEvent.change(dialog().getByLabelText('Topic'), { target: { value: otherTopicId } })
  fireEvent.click(dialog().getByRole('button', { name: 'Move' }))
  await screen.findByText('2 questions moved')
  expect(sent(`${bulk}/move`)[0]?.body).toEqual({
    questionIds,
    moduleId: otherModuleId,
    topicId: otherTopicId,
  })

  click('Archive')
  expect(sent(`${bulk}/archive`)).toHaveLength(0)
  fireEvent.click(dialog().getByRole('button', { name: 'Archive' }))
  await screen.findByText('2 questions archived')
  expect(sent(`${bulk}/archive`)[0]?.body).toEqual({ questionIds })
})

test('a retried grouping does not create the collection twice', async () => {
  const collection = { id: uuid(40), moduleId, name: 'Week 1' }
  answers['POST /v1/question-bank/collections'] = () => {
    answers['GET /v1/question-bank/collections'] = () => ({ items: [collection] })
    return Response.json(collection, { status: 201 })
  }
  answers[`${bulk}/group`] = () => refuse(500, 'internal_error')
  await open('/questions')
  await chooseFirst()
  click('Collection')
  const field = dialog().getByLabelText('Collection')
  await waitFor(() => expect(field).toHaveProperty('disabled', false))
  fireEvent.change(field, { target: { value: 'new' } })
  type('Collection name', 'Week 1')
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  await dialog().findByRole('alert')
  answers[`${bulk}/group`] = () => ({ questionIds: [single.id] })
  fireEvent.click(dialog().getByRole('button', { name: 'Save' }))
  await screen.findByText('Collection changed for 1 question')
  expect(sent('POST /v1/question-bank/collections')).toHaveLength(1)
  expect(sent(`${bulk}/group`)[1]?.body).toMatchObject({ collectionId: collection.id })
})

test('says why a question was not published', async () => {
  answers[`${bulk}/publish`] = () => ({
    publishedIds: [],
    refused: [{ questionId: single.id, problems: ['source_missing'] }],
  })
  await open('/questions')
  await chooseFirst()
  click('Publish')
  expect(await screen.findByText('The source is missing.')).toBeDefined()
  expect(dialog().getByRole('link', { name: 'Pick the noun' })).toBeDefined()
})

test('a retried copy keeps its key and a new copy gets another', async () => {
  answers[`${bulk}/copy`] = () => refuse(500, 'internal_error')
  await open('/questions')
  await chooseFirst()
  click('Copy')
  await screen.findByText('Something went wrong. Try again.')
  answers[`${bulk}/copy`] = () => Response.json({ questionIds: [uuid(50)] }, { status: 201 })
  click('Copy')
  await screen.findByText('1 copy created')
  click('Copy')
  await waitFor(() => expect(sent(`${bulk}/copy`)).toHaveLength(3))
  const [first, second, third] = sent(`${bulk}/copy`).map(({ key }) => key)
  expect(first).toBeTruthy()
  expect(second).toBe(first)
  expect(third).not.toBe(first)
})

test('edits a question, shows it in the preview and saves the draft', async () => {
  const path = `/v1/question-bank/questions/${single.id}`
  answers[`PUT ${path}`] = (body: { prompt: string }) => {
    const current = { ...single.current, prompt: body.prompt }
    const saved = { ...single, current, versions: [current] }
    answers[`GET ${path}`] = () => saved
    return saved
  }
  await open(`/questions/${single.id}`)
  await screen.findByLabelText(/^Question/)
  type(/^Question/, 'Which word is a noun?')
  const preview = within(screen.getByRole('group', { name: 'Which word is a noun?' }))
  fireEvent.click(preview.getByRole('radio', { name: 'A run' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Show the correct answer/ }))
  expect(preview.getByText('Your answer')).toBeDefined()
  expect(button('Publish')).toHaveProperty('disabled', true)
  click('Save draft')
  await screen.findByText('Draft saved')
  expect(sent(`PUT ${path}`)[0]?.body).toEqual({
    prompt: 'Which word is a noun?',
    instruction: null,
    options: single.current.options,
    correctOptionKey: 'B',
    explanation: 'A table is a thing.',
    topicId,
    difficulty: 'easy',
    isOriginal: true,
    sourceId: null,
  })
  await waitFor(() => expect(button('Publish')).toHaveProperty('disabled', false))
})

test('removing an option keeps the right answer with its text', async () => {
  const path = `PUT /v1/question-bank/questions/${single.id}`
  await open(`/questions/${single.id}`)
  await screen.findByLabelText('Option A')
  click('Add an option')
  type('Option C', 'jump')
  click('Remove option A')
  click('Save draft')
  await waitFor(() => expect(sent(path)).toHaveLength(1))
  expect(sent(path)[0]?.body).toMatchObject({
    options: [
      { key: 'A', text: 'table' },
      { key: 'B', text: 'jump' },
    ],
    correctOptionKey: 'A',
  })
})

test('warns before unsaved changes are lost', async () => {
  const { router } = await open(`/questions/${single.id}`)
  await screen.findByLabelText(/^Question/)
  const closeTab = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  expect(closeTab()).toBe(false)
  type(/^Question/, 'Unsaved')
  expect(closeTab()).toBe(true)

  fireEvent.click(screen.getByRole('link', { name: 'Back to the question bank' }))
  await screen.findByText('Leave without saving?')
  click('Keep editing')
  expect(router.state.location.pathname).toBe(`/questions/${single.id}`)
  expect(screen.getByLabelText(/^Question/)).toHaveProperty('value', 'Unsaved')

  fireEvent.click(screen.getByRole('link', { name: 'Back to the question bank' }))
  await screen.findByText('Leave without saving?')
  click('Leave without saving')
  expect(await screen.findByRole('table')).toBeDefined()
})

test('keeps the text and the key when creating fails, then opens the new question', async () => {
  const route = 'POST /v1/question-bank/questions'
  answers[route] = () => refuse(500, 'internal_error')
  const { router } = await open('/questions/new')
  await screen.findByRole('button', { name: 'Save draft' })
  click('Save draft')
  expect(screen.getByText('Choose a module.')).toBeDefined()
  expect(screen.getByText('Enter the question text.')).toBeDefined()
  expect(sent(route)).toHaveLength(0)

  await screen.findByRole('option', { name: 'First module' })
  type(/^Module/, moduleId)
  type(/^Question/, 'Pick the noun')
  click('Save draft')
  await screen.findByText('The question was not saved')
  answers[route] = () => Response.json({ ...single, versions: [single.current] }, { status: 201 })
  click('Save draft')
  await waitFor(() => expect(router.state.location.pathname).toBe(`/questions/${single.id}`))
  expect(screen.queryByText('Leave without saving?')).toBeNull()
  const [first, second] = sent(route)
  expect(first?.key).toBeTruthy()
  expect(second?.key).toBe(first?.key)
})

test('saves a matching set whole and never adds a new question twice', async () => {
  const path = `/v1/question-bank/sets/${setId}`
  const added = member(22, 2, {
    current: version(122, { instruction: 'Match them', prompt: 'Item 3' }),
  })
  answers[`PUT ${path}`] = () => {
    const saved = { ...set, questions: [...set.questions, added] }
    answers[`GET ${path}`] = () => saved
    return saved
  }
  await open(`/questions/${uuid(20)}`)
  await screen.findByRole('group', { name: 'Question 1' })
  expect(screen.queryByRole('button', { name: 'Remove question 1' })).toBeNull()
  expect(button('Remove question 2')).toBeDefined()
  click('Add a question')
  const third = within(screen.getByRole('group', { name: 'Question 3' }))
  fireEvent.change(third.getByLabelText(/^Question/), { target: { value: 'Item 3' } })
  click('Save draft')
  await screen.findByText('Draft saved')
  type('Instruction for the set', 'Match again')
  click('Save draft')
  await waitFor(() => expect(sent(`PUT ${path}`)).toHaveLength(2))
  const ids = sent(`PUT ${path}`).map(({ body }) =>
    (body as { questions: { id?: string }[] }).questions.map(({ id }) => id),
  )
  expect(ids).toEqual([
    [uuid(20), uuid(21), undefined],
    [uuid(20), uuid(21), uuid(22)],
  ])
})

test('adds a source without leaving or saving the question', async () => {
  const source = { id: uuid(60), title: 'Handbook', author: null, url: null }
  answers['POST /v1/question-bank/sources'] = () => {
    answers['GET /v1/question-bank/sources'] = () => ({ items: [source] })
    return Response.json(source, { status: 201 })
  }
  await open(`/questions/${single.id}`)
  await screen.findByLabelText(/^Question/)
  click('Add a new source')
  type('Title', 'Handbook')
  fireEvent.click(dialog().getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.getByLabelText('Source')).toHaveProperty('value', source.id))
  expect(requests.some(({ route }) => route.startsWith('PUT'))).toBe(false)
})

test('shows an old version and does not let an archived question change', async () => {
  answers[`GET /v1/question-bank/questions/${published.id}`] = () => ({
    ...published,
    status: 'archived',
    versions: [published.current, version(111, { prompt: 'First text', publishedAt: now })],
  })
  await open(`/questions/${published.id}`)
  expect(await screen.findByText(/This question is archived/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull()
  expect(button('Restore')).toBeDefined()
  click('View: Version 1')
  expect(dialog().getByText('First text')).toBeDefined()
  expect(dialog().getByText('A table is a thing.')).toBeDefined()
})

test('says that a question does not exist', async () => {
  await open(`/questions/${uuid(99)}`)
  expect(await screen.findByText('This question does not exist')).toBeDefined()
})
