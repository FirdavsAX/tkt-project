// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import {
  type Assessment,
  type AssessmentCheck,
  assessmentContentSchema,
  createAssessmentSchema,
} from '@exam-prep/contracts/assessment-authoring'
import type { Question } from '@exam-prep/contracts/question-bank'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { type ChosenQuestion, newestVersion } from './form'
import { routes } from './routes'

// jsdom has no modal dialogs.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const moduleId = uuid(1)
const topicId = uuid(2)
const testId = uuid(3)
const setId = uuid(4)
const lessonId = uuid(5)
const now = '2026-01-05T10:00:00.000Z'

type Difficulty = NonNullable<ChosenQuestion['difficulty']>
const chosen = (n: number, difficulty: Difficulty = 'easy', set: string | null = null) =>
  ({
    id: uuid(n),
    setId: set,
    status: 'published',
    prompt: `Question ${n}`,
    topicId,
    difficulty,
  }) satisfies ChosenQuestion

function bankQuestion(n: number, set: string | null = null): Question {
  return {
    id: uuid(n),
    type: set ? 'matching' : 'multiple_choice',
    moduleId,
    collectionId: null,
    setId: set,
    setPosition: 0,
    status: 'published',
    publishedVersionId: uuid(n + 1000),
    current: {
      id: uuid(n + 1000),
      versionNumber: 1,
      instruction: null,
      prompt: `Question ${n}`,
      options: [],
      correctOptionKey: null,
      explanation: null,
      topicId,
      difficulty: 'easy',
      isOriginal: true,
      source: null,
      publishedAt: now,
    },
    tags: [],
    createdAt: now,
    updatedAt: now,
  }
}

const settings = {
  title: 'First test',
  description: null,
  questionCount: 2,
  timeLimitMinutes: null,
  passScore: null,
  passPercent: 70,
  attemptLimit: null,
  attemptWindowHours: null,
}
const noProblems: AssessmentCheck = { problems: [], warnings: [], pool: [] }

function assessment(
  kind: Assessment['kind'],
  questions: ChosenQuestion[],
  changes: Partial<typeof settings> | { timeLimitMinutes: number } = {},
): Assessment {
  const version = {
    ...settings,
    questionCount: questions.length || 1,
    ...changes,
    id: uuid(6),
    versionNumber: 1,
    questions,
    blueprint: [],
  }
  return {
    id: testId,
    kind,
    moduleId,
    lessonId: null,
    status: 'draft',
    draft: version,
    published: null,
    history: [],
  }
}

type Answer = (body: unknown) => unknown
let stored: Assessment
let answers: Record<string, Answer>
let requests: { route: string; body: unknown }[]

const root = '/v1/assessment/studio/assessments'
const bodiesOf = (route: string) =>
  requests.filter((request) => request.route === route).map(({ body }) => body)
const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status })

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {})
  stored = assessment('practice', [chosen(11), chosen(12)])
  requests = []
  const everyQuestion = [...newestVersion(stored).questions, chosen(13)].concat(
    chosen(21, 'easy', setId),
    chosen(22, 'easy', setId),
  )
  answers = {
    'GET /v1/catalog/courses': () => ({
      courses: [
        {
          id: uuid(7),
          slug: 'course',
          title: 'Course',
          description: null,
          modules: [
            { id: moduleId, slug: 'one', title: 'Module', description: null, hasAccess: true },
          ],
        },
      ],
    }),
    [`GET /v1/catalog/studio/modules/${moduleId}/topics`]: () => ({
      topics: [{ id: topicId, title: 'Grammar' }],
    }),
    [`GET /v1/catalog/studio/modules/${moduleId}/lessons`]: () => ({
      lessons: [
        { id: lessonId, status: 'published', title: 'Nouns', masteryPercent: 70, hasDraft: false },
      ],
    }),
    'GET /v1/question-bank/collections': () => ({ items: [] }),
    'GET /v1/question-bank/tags': () => ({ items: [] }),
    'GET /v1/question-bank/questions': () => ({
      items: [bankQuestion(11), bankQuestion(13), bankQuestion(21, setId)],
      total: 3,
    }),
    [`GET /v1/question-bank/sets/${setId}`]: () => ({
      id: setId,
      moduleId,
      instruction: 'Match',
      options: [],
      questions: [bankQuestion(21, setId), bankQuestion(22, setId)],
    }),
    'GET /v1/assessment/studio/assessment-defaults': () => ({
      practice: { ...settings, questionCount: null },
      mock: { ...settings, questionCount: 80, timeLimitMinutes: 80 },
    }),
    [`GET ${root}`]: () => ({
      assessments: [
        {
          id: testId,
          kind: 'practice',
          moduleId,
          lessonId: null,
          status: 'draft',
          title: 'First test',
          questionCount: 2,
          hasDraft: true,
          updatedAt: now,
        },
      ],
    }),
    [`POST ${root}`]: (body) => {
      createAssessmentSchema.parse(body)
      return stored
    },
    [`GET ${root}/${testId}`]: () => stored,
    [`PATCH ${root}/${testId}`]: () => new Response(null, { status: 204 }),
    [`GET ${root}/${testId}/check`]: () => noProblems,
    [`PUT ${root}/${testId}/draft`]: (body) => {
      const { questionIds, ...content } = assessmentContentSchema.parse(body)
      const questions = everyQuestion
        .filter(({ id }) => questionIds.includes(id))
        .toSorted((a, b) => questionIds.indexOf(a.id) - questionIds.indexOf(b.id))
      stored = { ...stored, draft: { ...newestVersion(stored), ...content, questions } }
      return stored
    },
    [`POST ${root}/${testId}/publish`]: () => {
      stored = { ...stored, status: 'published', published: stored.draft, draft: null }
      return { ...noProblems, published: true }
    },
    [`POST ${root}/${testId}/archive`]: () => {
      stored = { ...stored, status: 'archived' }
      return new Response(null, { status: 204 })
    },
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const [path = ''] = url.split('?')
    const route = `${init.method ?? 'GET'} ${path}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    requests.push({ route, body })
    const answer = answers[route]
    if (!answer) throw new Error(`Unexpected request: ${route}`)
    const result = answer(body)
    return result instanceof Response ? result : Response.json(result)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path = `/assessments/${testId}`) {
  const app = await createTestApp({
    shell: null,
    sections: [],
    features: routes.map((route) => ({ ...route, handle: { bare: true } })),
    localeFiles,
    roles: ['methodist'],
    path,
  })
  render(app.element)
  return app
}
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const click = async (name: string | RegExp) => fireEvent.click(await button(name))
const type = async (label: string | RegExp, value: string) =>
  fireEvent.change(await screen.findByLabelText(label), { target: { value } })
const inDialog = async () => within(await screen.findByRole('dialog'))
const draftRoute = `PUT ${root}/${testId}/draft`

test('lists the tests of the module and creates one from the defaults', async () => {
  const { router } = await open('/assessments')
  expect(await screen.findByRole('link', { name: 'First test' })).toBeDefined()
  await click('New test')
  await click('Create')
  expect(screen.getByText('Enter a title.')).toBeDefined()
  await type(/^Title/, 'Mock one')
  fireEvent.change((await inDialog()).getByLabelText('Type'), { target: { value: 'mock' } })
  await click('Create')
  await waitFor(() => expect(router.state.location.pathname).toBe(`/assessments/${testId}`))
  expect(bodiesOf(`POST ${root}`)).toEqual([
    expect.objectContaining({
      moduleId,
      kind: 'mock',
      content: expect.objectContaining({ title: 'Mock one', questionCount: 80 }),
    }),
  ])
})

test('shows an empty list, a failed list and a missing test', async () => {
  answers[`GET ${root}`] = () => ({ assessments: [] })
  await open('/assessments')
  expect(await screen.findByText('This module has no tests yet')).toBeDefined()
  cleanup()
  answers[`GET ${root}`] = () => refuse(500, 'internal_error')
  await open('/assessments')
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeDefined()
  cleanup()
  answers[`GET ${root}/${testId}`] = () => refuse(404, 'not_found')
  await open()
  expect(await screen.findByText('This test does not exist')).toBeDefined()
})

test('picks questions from the bank, a matching set whole, and orders them', async () => {
  await open()
  await click('Add questions')
  const dialog = await inDialog()
  const present = await dialog.findByRole<HTMLInputElement>('checkbox', { name: /Question 11/ })
  expect(present.disabled).toBe(true)
  fireEvent.click(dialog.getByRole('checkbox', { name: /Question 21/ }))
  fireEvent.click(dialog.getByRole('button', { name: 'Add selected' }))
  expect(await screen.findByText('Question 22')).toBeDefined()

  await click('Move question 3 up')
  await click('Remove question 1')
  await click('Save')
  await screen.findByText('Saved. Students see it after you publish.')
  expect(bodiesOf(draftRoute)).toEqual([
    expect.objectContaining({
      questionIds: [uuid(21), uuid(22), uuid(12)],
      questionCount: 3,
    }),
  ])
})

test('the blueprint shows missing questions while typing', async () => {
  const pool = [chosen(11), chosen(12), chosen(13, 'hard')]
  stored = assessment('mock', pool, { questionCount: 3 })
  await open()
  const easy = await screen.findByLabelText('Grammar, Easy')
  const cell = within(screen.getAllByRole('cell')[0] as HTMLElement)
  expect(cell.getByText('In the pool: 2')).toBeDefined()
  fireEvent.change(easy, { target: { value: '3' } })
  expect(cell.getByText('1 missing, in the pool: 2')).toBeDefined()
  expect(screen.getByText('Planned 3 of 3 questions.')).toBeDefined()
  expect(bodiesOf(draftRoute)).toEqual([])

  fireEvent.change(easy, { target: { value: '2' } })
  await type('Grammar, Hard', '1')
  await click('Save')
  await screen.findByText('Saved. Students see it after you publish.')
  expect(bodiesOf(draftRoute)).toEqual([
    expect.objectContaining({
      blueprint: [
        { topicId, difficulty: 'easy', questionCount: 2 },
        { topicId, difficulty: 'hard', questionCount: 1 },
      ],
    }),
  ])
})

test('does not save a wrong setting and moves to it', async () => {
  await open()
  await type(/^Attempts allowed/, '2')
  await click('Save')
  const hours = screen.getByLabelText('In how many hours')
  expect(hours.getAttribute('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(hours)
  expect(bodiesOf(draftRoute)).toEqual([])
  await type('In how many hours', '24')
  await click('Save')
  await screen.findByText('Saved. Students see it after you publish.')
  expect(bodiesOf(draftRoute)).toEqual([
    expect.objectContaining({ attemptLimit: 2, attemptWindowHours: 24, passPercent: 70 }),
  ])
})

test('publishes unsaved changes after saving them', async () => {
  await open()
  await type(/^Title/, 'Renamed')
  await click('Publish')
  fireEvent.click((await inDialog()).getByRole('button', { name: 'Publish' }))
  await screen.findByText('Published. Students can see it now.')
  expect(bodiesOf(draftRoute)).toHaveLength(1)
  expect(stored.published?.title).toBe('Renamed')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull())
})

test('says why the server refused to publish', async () => {
  answers[`POST ${root}/${testId}/publish`] = () => ({
    ...noProblems,
    published: false,
    problems: [{ code: 'question_not_published', questionIds: [uuid(12)] }],
  })
  await open()
  await click('Publish')
  fireEvent.click((await inDialog()).getByRole('button', { name: 'Publish' }))
  const panel = within(await screen.findByRole('region', { name: 'Check before publishing' }))
  expect(await panel.findByText(/Not published or archived questions: 1/)).toBeDefined()
  expect(panel.getByText('Question 12')).toBeDefined()
})

test('a refused save keeps the changes and explains why', async () => {
  answers[draftRoute] = () => refuse(422, 'question_not_in_module')
  await open()
  await type(/^Title/, 'Renamed')
  await click('Save')
  expect(await screen.findByText(/deleted or moved to another module/)).toBeDefined()
  expect(screen.getByLabelText<HTMLInputElement>(/^Title/).value).toBe('Renamed')
  expect(screen.getByText('Not saved yet')).toBeDefined()
})

test('asks before unsaved changes are lost', async () => {
  const { router } = await open()
  await type(/^Title/, 'Renamed')
  fireEvent.click(screen.getByRole('link', { name: 'All tests' }))
  fireEvent.click((await inDialog()).getByRole('button', { name: 'Cancel' }))
  expect(router.state.location.pathname).toBe(`/assessments/${testId}`)
  fireEvent.click(screen.getByRole('link', { name: 'All tests' }))
  fireEvent.click((await inDialog()).getByRole('button', { name: 'Leave' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/assessments'))
})

test('previews the questions a student gets, or says that nothing can be shown', async () => {
  const options = [
    { key: 'A', text: 'Noun' },
    { key: 'B', text: 'Verb' },
  ]
  const base = { questionVersionId: uuid(90), instruction: 'Match the words', options }
  answers[`GET ${root}/${testId}/preview`] = () => ({
    ...settings,
    questions: [
      { ...base, questionId: uuid(11), type: 'multiple_choice', setId: null, prompt: 'Single' },
      { ...base, questionId: uuid(21), type: 'matching', setId, prompt: 'run' },
      { ...base, questionId: uuid(22), type: 'matching', setId, prompt: 'table' },
    ],
  })
  await open()
  await click('Preview')
  expect(await screen.findByText('Target: 70%')).toBeDefined()
  const last = within(screen.getByRole('group', { name: /3\.\s*table/ }))
  fireEvent.click(last.getByRole('radio', { name: 'B. Verb' }))
  expect(last.getByText('B. Verb')).toBeDefined()
  await click('Back to editing')
  expect(await button('Save')).toBeDefined()

  answers[`GET ${root}/${testId}/preview`] = () => refuse(409, 'questions_unavailable')
  await click('Preview')
  expect(await screen.findByText('There is nothing to preview yet')).toBeDefined()
})

test('links a lesson at once and archives after a confirmation', async () => {
  await open()
  await screen.findByRole('option', { name: 'Nouns' })
  await type('Lesson', lessonId)
  await screen.findByText('The lesson was changed.')
  expect(bodiesOf(`PATCH ${root}/${testId}`)).toEqual([{ lessonId }])
  await click('Archive')
  fireEvent.click((await inDialog()).getByRole('button', { name: 'Archive' }))
  expect(await button('Publish again')).toBeDefined()
})
