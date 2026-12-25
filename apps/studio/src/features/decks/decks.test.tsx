// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { StudioDeck } from '@exam-prep/contracts/learning-flashcards'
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
const [moduleId, topicId, lessonId, deckId, questionId, hiddenQuestionId, freeQuestionId] = [
  1, 2, 3, 4, 5, 6, 7,
].map(uuid) as [string, string, string, string, string, string, string]
const [textCard, questionCard, hiddenCard] = [11, 12, 13].map(uuid) as [string, string, string]
const now = '2026-01-02T10:00:00.000Z'

type Answer = (body: never) => unknown
let answers: Record<string, Answer>
let requests: { route: string; query: string; body: unknown; key: string | null }[]
let deck: StudioDeck

const deckPath = `/v1/learning/studio/decks/${deckId}`
const version = (id: string, prompt: string) => ({
  id,
  versionNumber: 1,
  instruction: 'Choose one',
  prompt,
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
  publishedAt: now,
})
const question = (id: string, prompt: string) => ({
  id,
  type: 'multiple_choice',
  moduleId,
  collectionId: null,
  setId: null,
  setPosition: 0,
  status: 'published',
  publishedVersionId: uuid(50),
  current: { ...version(uuid(51), prompt), versionNumber: 2, publishedAt: null },
  tags: [],
  createdAt: now,
  updatedAt: now,
})

beforeEach(() => {
  requests = []
  deck = {
    id: deckId,
    moduleId,
    topicId: null,
    lessonIds: [],
    status: 'draft',
    title: 'Key words',
    description: null,
    updatedAt: now,
    cards: [
      { id: textCard, content: { type: 'text', front: 'noun', back: 'a naming word' } },
      {
        id: questionCard,
        content: { type: 'question', questionId, status: 'published', prompt: 'Pick the noun' },
      },
      {
        id: hiddenCard,
        content: {
          type: 'question',
          questionId: hiddenQuestionId,
          status: 'draft',
          prompt: 'Unfinished',
        },
      },
    ],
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
    [`GET /v1/catalog/studio/modules/${moduleId}/lessons`]: () => ({
      lessons: [
        { id: lessonId, status: 'draft', title: 'Nouns', masteryPercent: 65, hasDraft: true },
      ],
    }),
    'GET /v1/learning/studio/decks': () => ({
      decks: [
        {
          id: deckId,
          moduleId,
          topicId: null,
          lessonIds: [],
          status: 'draft',
          title: 'Key words',
          description: null,
          updatedAt: now,
          cardCount: 3,
        },
      ],
    }),
    [`GET ${deckPath}`]: () => deck,
    'GET /v1/question-bank/questions': () => ({
      items: [question(questionId, 'Pick the noun'), question(freeQuestionId, 'Pick the verb')],
      total: 30,
    }),
    [`GET /v1/question-bank/questions/${questionId}`]: () => ({
      ...question(questionId, 'Unpublished rewrite'),
      versions: [version(uuid(50), 'Pick the noun')],
    }),
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    const route = `${init.method} ${url.pathname}`
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    const key = new Headers(init.headers).get('idempotency-key')
    requests.push({ route, query: url.search, body, key })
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
const created = () => Response.json({ id: uuid(60) }, { status: 201 })
const sent = (route: string) => requests.filter((request) => request.route === route)
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const inDialog = (name: string) => fireEvent.click(dialog().getByRole('button', { name }))
const fill = (name: string, value: string) =>
  fireEvent.change(dialog().getByLabelText(name), { target: { value } })

test('lists decks and creates one', async () => {
  const create = 'POST /v1/learning/studio/decks'
  answers[create] = () => Response.json({ id: deckId }, { status: 201 })
  const { router } = await open('/decks')
  await screen.findByRole('link', { name: 'Key words' })
  click('New deck')
  inDialog('Create')
  expect(dialog().getByText('Enter a title.')).toBeDefined()
  fill('Title', 'Verbs')
  inDialog('Create')
  await waitFor(() => expect(router.state.location.pathname).toBe(`/decks/${deckId}`))
  expect(sent(create)[0]?.body).toEqual({
    moduleId,
    title: 'Verbs',
    description: null,
    topicId: null,
    lessonIds: [],
  })
})

test('saves the details with the chosen lessons', async () => {
  answers[`PUT ${deckPath}`] = (body: object) => {
    deck = { ...deck, ...body }
  }
  await open(`/decks/${deckId}`)
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Nouns' }))
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: ' Words ' } })
  click('Save')
  await screen.findByText('Deck saved')
  expect(sent(`PUT ${deckPath}`)[0]?.body).toEqual({
    title: 'Words',
    description: null,
    topicId: null,
    lessonIds: [lessonId],
  })
  expect(screen.queryByText('You have unsaved changes.')).toBeNull()
})

test('adds cards one after another without repeating a retried one', async () => {
  const add = `POST ${deckPath}/cards`
  answers[add] = () => refuse(500, 'internal_error')
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('Add a card')
  inDialog('Add')
  expect(dialog().getByText('Fill in the front.')).toBeDefined()
  fill('Front', 'verb')
  fill('Back', 'an action')
  inDialog('Add')
  await dialog().findByRole('alert')
  answers[add] = created
  inDialog('Add')
  await dialog().findByText(/Cards added: 1/)
  expect(dialog().getByLabelText<HTMLTextAreaElement>('Front').value).toBe('')
  fill('Front', 'verb')
  fill('Back', 'an action')
  inDialog('Add')
  await dialog().findByText(/Cards added: 2/)
  const keys = sent(add).map(({ key }) => key)
  expect(keys[0]).toBe(keys[1])
  expect(keys[2]).not.toBe(keys[1])
})

test('adds a question that is not in the deck yet', async () => {
  const add = `POST ${deckPath}/cards`
  answers[add] = created
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('Add a card')
  fireEvent.click(dialog().getByRole('radio', { name: 'A question from the bank' }))
  const used = await dialog().findByRole<HTMLInputElement>('radio', { name: /Pick the noun/ })
  expect(used.disabled).toBe(true)
  fill('Search questions', 'verb')
  await waitFor(() =>
    expect(sent('GET /v1/question-bank/questions').at(-1)?.query).toContain('search=verb'),
  )
  fireEvent.click(await dialog().findByRole('radio', { name: 'Pick the verb' }))
  inDialog('Add')
  await dialog().findByText(/Cards added: 1/)
  expect(sent(add)[0]?.body).toEqual({ type: 'question', questionId: freeQuestionId })
})

test('edits, moves and removes cards', async () => {
  const [edit, order, remove] = [
    `PUT /v1/learning/studio/cards/${textCard}`,
    `PUT ${deckPath}/card-order`,
    `POST /v1/learning/studio/cards/${textCard}/archive`,
  ] as const
  for (const route of [edit, order, remove]) answers[route] = () => undefined
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('Edit: noun')
  fill('Back', 'a name')
  inDialog('Save')
  await screen.findByText('Card saved')
  expect(sent(edit)[0]?.body).toEqual({ type: 'text', front: 'noun', back: 'a name' })

  click('Move down: noun')
  await waitFor(() =>
    expect(sent(order)[0]?.body).toEqual({ ids: [questionCard, textCard, hiddenCard] }),
  )
  click('Remove: noun')
  expect(sent(remove)).toHaveLength(0)
  inDialog('Remove')
  await screen.findByText('Card removed')
  expect(sent(remove)).toHaveLength(1)
})

test('explains why an empty deck is not published', async () => {
  answers[`POST ${deckPath}/publish`] = () => refuse(409, 'deck_empty')
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('Publish')
  expect(await screen.findByText(/There is no card that students could see/)).toBeDefined()
})

test('previews only the cards students see, with the published question', async () => {
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('View as a student')
  expect(dialog().getByText('Card 1 of 2')).toBeDefined()
  expect(dialog().queryByText('a naming word')).toBeNull()
  inDialog('Show the answer')
  expect(dialog().getByText('a naming word')).toBeDefined()
  inDialog('Next')
  expect(await dialog().findByText('Pick the noun')).toBeDefined()
  expect(dialog().queryByText('A table is a thing.')).toBeNull()
  inDialog('Show the answer')
  expect(dialog().getByText('A table is a thing.')).toBeDefined()
})

test('archives after a confirmation', async () => {
  answers[`POST ${deckPath}/archive`] = () => {
    deck = { ...deck, status: 'archived' }
  }
  await open(`/decks/${deckId}`)
  await screen.findByText('noun')
  click('Archive')
  inDialog('Archive')
  await screen.findByText('Deck archived')
  expect(screen.getByRole('button', { name: 'Restore and publish' })).toBeDefined()
})
