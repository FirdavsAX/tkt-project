// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type {
  AttemptSummary,
  ClosedAttempt,
  OpenAttempt,
  StudentAssessment,
} from '@exam-prep/contracts/assessment-attempts'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Outlet } from 'react-router'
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
const attemptId = uuid(500)
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
const options = [
  { key: 'A', text: 'run' },
  { key: 'B', text: 'table' },
]

const mock = (values: Partial<StudentAssessment> = {}): StudentAssessment => ({
  id: uuid(1),
  kind: 'mock',
  moduleId: uuid(101),
  lessonId: null,
  title: 'First mock',
  description: null,
  questionCount: 4,
  timeLimitMinutes: 30,
  passScore: 3,
  passPercent: null,
  attemptLimit: 1,
  attemptWindowHours: 24,
  hasAccess: true,
  activeAttemptId: null,
  nextAttemptAt: null,
  ...values,
})
const shared = () => ({
  id: attemptId,
  assessmentId: uuid(1),
  moduleId: uuid(101),
  kind: 'mock' as const,
  title: 'First mock',
  passScore: 3,
  passPercent: null,
  startedAt: minutesFromNow(-10),
  deadlineAt: minutesFromNow(20),
})
/** One single question, a set of two, one more single question. */
const questions = (): OpenAttempt['questions'] =>
  [null, uuid(70), uuid(70), null].map((setId, index) => ({
    id: uuid(201 + index),
    questionId: uuid(301 + index),
    questionVersionId: uuid(401 + index),
    type: setId ? 'matching' : 'multiple_choice',
    setId,
    instruction: setId && 'Match the words',
    prompt: `Prompt ${index + 1}`,
    options,
    selectedOptionKey: null,
  }))
const open = (values: Partial<OpenAttempt> = {}): OpenAttempt => ({
  ...shared(),
  status: 'in_progress',
  serverTime: new Date().toISOString(),
  questions: questions(),
  ...values,
})
const closed = (values: Partial<ClosedAttempt> = {}): ClosedAttempt => ({
  ...shared(),
  status: 'submitted',
  closedAt: new Date().toISOString(),
  result: { score: 2, maxScore: 4, passed: false },
  topics: [
    { topicId: uuid(31), title: 'Grammar', score: 2, maxScore: 2 },
    { topicId: uuid(32), title: 'Lexis', score: 0, maxScore: 2 },
  ],
  questions: questions().map((question, index) => ({
    ...question,
    selectedOptionKey: index < 2 ? 'B' : 'A',
    topicId: null,
    review: { isCorrect: index < 2, correctOptionKey: 'B', explanation: `Why ${index + 1}` },
  })),
  ...values,
})
const summary = (values: Partial<AttemptSummary> = {}): AttemptSummary => ({
  ...shared(),
  status: 'submitted',
  closedAt: new Date().toISOString(),
  result: { score: 2, maxScore: 4, passed: false },
  ...values,
})

let assessment: StudentAssessment
let attempt: OpenAttempt | ClosedAttempt
let history: AttemptSummary[]
let salesOpen: boolean
let answers: Record<string, () => Response | Promise<Response>>
let sent: { route: string; body: unknown; key: string | null }[]

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const attemptUrl = `/v1/assessment/attempts/${attemptId}`

beforeEach(() => {
  assessment = mock()
  attempt = open()
  history = []
  salesOpen = true
  sent = []
  const modules = [101, 102].map((id) => ({
    id: uuid(id),
    slug: 'm',
    title: `Module ${id}`,
    description: null,
    hasAccess: assessment.hasAccess,
  }))
  answers = {
    'GET /v1/catalog/courses': () =>
      Response.json({
        courses: [{ id: uuid(9), slug: 'c', title: 'Course', description: null, modules }],
      }),
    'GET /v1/commerce/offers': () =>
      Response.json({
        salesOpen,
        offers: salesOpen
          ? [
              {
                productId: uuid(8),
                name: 'P',
                description: null,
                moduleIds: [uuid(101)],
                amount: 1,
              },
            ]
          : [],
      }),
    'GET /v1/learning/cards/due': () => Response.json({ cards: [], total: 5 }),
    'GET /v1/assessment/assessments': () => Response.json({ assessments: [assessment] }),
    [`GET /v1/assessment/assessments/${uuid(1)}`]: () => Response.json(assessment),
    [`POST /v1/assessment/assessments/${uuid(1)}/attempts`]: () => Response.json(attempt),
    'GET /v1/assessment/attempts': () =>
      Response.json({ attempts: history, total: history.length }),
    [`GET ${attemptUrl}`]: () => Response.json(attempt),
    [`PUT ${attemptUrl}/answers`]: () => new Response(null, { status: 204 }),
    [`POST ${attemptUrl}/submit`]: () => {
      attempt = closed()
      return Response.json(summary())
    },
  }
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const { pathname } = new URL(path, 'http://localhost')
    const route = `${init.method} ${pathname}`
    sent.push({
      route,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      key: new Headers(init.headers).get('idempotency-key'),
    })
    return answers[route]?.() ?? refuse(404, 'not_found')
  })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function visit(path: string) {
  const app = await createTestApp({
    shell: <Outlet />,
    sections: [],
    features: routes,
    localeFiles,
    path,
  })
  render(app.element)
  return app
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const savedAnswers = () =>
  sent.filter(({ route }) => route === `PUT ${attemptUrl}/answers`).map(({ body }) => body)
const answer = (question: number, optionKey: string) => ({
  attemptQuestionId: uuid(200 + question),
  optionKey,
})
const unsentKey = `unsent-answers:${attemptId}`

test('lists the tests of a module with the best result and the open attempt', async () => {
  history = [
    summary({ id: uuid(501), status: 'in_progress', closedAt: null, result: null }),
    summary({ id: uuid(502) }),
    summary({ id: uuid(503), result: { score: 3, maxScore: 4, passed: true } }),
  ]
  await visit('/practice')
  const list = await screen.findByRole('list', { name: 'Mock exams' })
  expect(list.textContent).toContain('4 questions · 30 minutes')
  await waitFor(() => expect(list.textContent).toContain('3/4'))
  expect(await screen.findByText('5 cards are ready to review')).toBeDefined()
  const running = screen.getByRole('region', { name: 'In progress' })
  expect(within(running).getByRole('link').getAttribute('href')).toBe(
    `/practice/attempts/${uuid(501)}`,
  )
})

test('starts a mock after naming its rules, and a retry keeps its key', async () => {
  const path = `POST /v1/assessment/assessments/${uuid(1)}/attempts`
  const works = answers[path]
  answers[path] = () => Promise.reject(new Error('offline'))
  const { router } = await visit(`/practice/tests/${uuid(1)}`)
  expect(await screen.findByText("The platform's target score")).toBeDefined()
  expect(screen.getByText('3/4')).toBeDefined()
  expect(screen.getByText(/after the time is over do not count/)).toBeDefined()
  click('Start')
  await screen.findByRole('alert')
  if (works) answers[path] = works
  click('Start')
  await screen.findByRole('group', { name: /Prompt 1/ })
  expect(router.state.location.pathname).toBe(`/practice/attempts/${attemptId}`)
  const keys = sent.filter(({ route }) => route === path).map(({ key }) => key)
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
})

test('a used up limit says when the next attempt opens', async () => {
  assessment = mock({ nextAttemptAt: minutesFromNow(600) })
  await visit(`/practice/tests/${uuid(1)}`)
  expect(await screen.findByText(/You can start again at/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
})

test.each([true, false])(
  'a closed module leads to sales only while they are open: %s',
  async (isOpen) => {
    salesOpen = isOpen
    assessment = mock({ hasAccess: false })
    await visit(`/practice/tests/${uuid(1)}`)
    await screen.findByText('This module is not open yet')
    await waitFor(() =>
      expect(sent.some(({ route }) => route === 'GET /v1/commerce/offers')).toBe(true),
    )
    if (isOpen) expect(await screen.findByRole('link', { name: 'Open the module' })).toBeDefined()
    else expect(screen.queryByRole('link', { name: 'Open the module' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  },
)

test('saves each answer, keeps a matching set together and shows the result after finishing', async () => {
  const { router } = await visit(`/practice/attempts/${attemptId}`)
  fireEvent.click(await screen.findByRole('radio', { name: /table/ }))
  await waitFor(() => expect(savedAnswers()).toEqual([{ answers: [answer(1, 'B')] }]))
  click('Next')
  expect(await screen.findByRole('group', { name: /Prompt 2/ })).toBeDefined()
  expect(screen.getByRole('group', { name: /Prompt 3/ })).toBeDefined()
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Question 2–3 of 4' }))
  click(/All questions/)
  click('Question 4, not answered')
  click('Finish')
  expect(screen.getByText('3 questions have no answer. They will count as wrong.')).toBeDefined()
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finish' }))
  expect(await screen.findByText('1 point short of the target')).toBeDefined()
  expect(router.state.location.pathname).toBe(`/practice/results/${attemptId}`)
})

test('continues at the first question without an answer', async () => {
  attempt = open({
    questions: questions().map((question, index) => ({
      ...question,
      selectedOptionKey: index === 0 ? 'A' : null,
    })),
  })
  await visit(`/practice/attempts/${attemptId}`)
  expect(await screen.findByRole('group', { name: /Prompt 2/ })).toBeDefined()
})

test('keeps answers on the device while offline and sends them when it is back', async () => {
  const path = `PUT ${attemptUrl}/answers`
  const works = answers[path]
  answers[path] = () => Promise.reject(new Error('offline'))
  await visit(`/practice/attempts/${attemptId}`)
  fireEvent.click(await screen.findByRole('radio', { name: /table/ }))
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Only those that arrive before the time is over count.',
  )
  expect(JSON.parse(localStorage.getItem(unsentKey) ?? '')).toEqual({ [uuid(201)]: 'B' })

  // The page closes and opens again.
  cleanup()
  await visit(`/practice/attempts/${attemptId}`)
  await screen.findByRole('group', { name: /Prompt 2/ })
  await screen.findByRole('alert')
  if (works) answers[path] = works
  fireEvent(window, new Event('online'))
  await waitFor(() => expect(localStorage.getItem(unsentKey)).toBeNull())
  expect(savedAnswers().at(-1)).toEqual({ answers: [answer(1, 'B')] })
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

test('does not submit while an answer cannot be sent', async () => {
  answers[`PUT ${attemptUrl}/answers`] = () => Promise.reject(new Error('offline'))
  await visit(`/practice/attempts/${attemptId}`)
  fireEvent.click(await screen.findByRole('radio', { name: /table/ }))
  click(/All questions/)
  click('Finish')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finish' }))
  expect(await screen.findByText(/No connection to the server/)).toBeDefined()
  expect(sent.some(({ route }) => route.endsWith('/submit'))).toBe(false)
})

test('says why the result stays closed when access ended during the attempt', async () => {
  answers[`POST ${attemptUrl}/submit`] = () => {
    answers[`GET ${attemptUrl}`] = () => refuse(403, 'access_required')
    return Response.json(summary())
  }
  await visit(`/practice/attempts/${attemptId}`)
  await screen.findByRole('group', { name: /Prompt 1/ })
  click(/All questions/)
  click('Finish')
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finish' }))
  expect(await screen.findByText('This module is not open yet')).toBeDefined()
})

test('the timer follows the server clock and opens the result at the end', async () => {
  // This device is a day behind the server.
  const day = 24 * 60 * 60_000
  const serverNow = Date.now() + day
  attempt = open({
    serverTime: new Date(serverNow).toISOString(),
    deadlineAt: new Date(serverNow + 1000).toISOString(),
  })
  await visit(`/practice/attempts/${attemptId}`)
  expect((await screen.findByRole('timer')).textContent).toContain('00:01')
  attempt = closed({ status: 'expired' })
  expect(await screen.findByText(/The time ran out/, undefined, { timeout: 4000 })).toBeDefined()
})

test('answers refused after the end are told once', async () => {
  localStorage.setItem(unsentKey, JSON.stringify({ [uuid(203)]: 'B', [uuid(201)]: 'B' }))
  attempt = closed({ status: 'expired' })
  await visit(`/practice/results/${attemptId}`)
  // The first of them had reached the server, only its confirmation was lost.
  expect(await screen.findByText(/^1 answer did not reach the server/)).toBeDefined()
  expect(localStorage.getItem(unsentKey)).toBeNull()
})

test('the result names the target as the platform own, sorts topics and explains mistakes', async () => {
  attempt = closed()
  await visit(`/practice/results/${attemptId}`)
  expect(
    await screen.findByText("The platform's target score is 3/4. It is not an official pass mark."),
  ).toBeDefined()
  const topics = screen.getByText('Lexis').closest('ul')
  expect(topics?.textContent).toMatch(/Lexis.*Grammar/)

  // Question 1 is right, so only the set and question 4 are listed.
  expect(screen.queryByText('Prompt 1')).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'All 4' }))
  expect(await screen.findByText('Prompt 1')).toBeDefined()

  const row = screen.getByText('Prompt 4').closest('details')
  if (!row) throw new Error('No row')
  row.open = true
  fireEvent(row, new Event('toggle'))
  expect(await screen.findByText('Why 4')).toBeDefined()
})

test('a held question shows no answer', async () => {
  attempt = closed({
    questions: closed().questions.map((question) => ({ ...question, review: null })),
  })
  await visit(`/practice/results/${attemptId}`)
  expect(await screen.findByText(/are in another test you have open/)).toBeDefined()
})

test('reports the version of the chosen question without revealing anything', async () => {
  answers['POST /v1/operations/issues'] = () => Response.json({ id: uuid(900) }, { status: 201 })
  await visit(`/practice/attempts/${attemptId}`)
  await screen.findByRole('group', { name: /Prompt 1/ })
  click('Next')
  fireEvent.change(await screen.findByLabelText('Question'), { target: { value: uuid(203) } })
  click('Report an issue')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A typo' } })
  click('Send')
  await screen.findByText('Thank you, the report was sent')
  expect(sent.at(-1)?.body).toEqual({
    target: { type: 'question', versionId: uuid(403) },
    message: 'A typo',
  })
})

test('after access ends the scores stay in the history', async () => {
  answers[`GET ${attemptUrl}`] = () => refuse(403, 'access_required')
  history = [summary()]
  const { router } = await visit(`/practice/results/${attemptId}`)
  fireEvent.click(await screen.findByRole('link', { name: 'History' }))
  expect(await screen.findByText('2/4')).toBeDefined()
  expect(router.state.location.pathname).toBe('/practice/history')
})

test('shows an error with a retry', async () => {
  const works = answers['GET /v1/assessment/attempts']
  answers['GET /v1/assessment/attempts'] = () => refuse(500, 'internal_error')
  await visit('/practice/history')
  const retry = await screen.findByRole('button', { name: 'Try again' })
  if (works) answers['GET /v1/assessment/attempts'] = works
  fireEvent.click(retry)
  expect(await screen.findByText('You have not taken a test yet')).toBeDefined()
})
