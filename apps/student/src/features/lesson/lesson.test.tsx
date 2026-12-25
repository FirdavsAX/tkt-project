// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { AttemptSummary } from '@exam-prep/contracts/assessment-attempts'
import type { Mastery, NextStep } from '@exam-prep/contracts/learning-progress'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes as catalogRoutes } from '../catalog/routes'
import { routes as homeRoutes } from '../home/routes'
import { routes as lessonRoutes } from './routes'
import { playerState } from './youtube'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })
const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const videoKey = 'abcdefghijk'
const paidContent = {
  explanation: 'Read **this** first',
  glossary: [{ term: 'Noun', definition: 'A naming word' }],
  resources: [
    {
      id: uuid(40),
      title: 'Handout',
      fileName: 'handout.pdf',
      contentType: 'application/pdf',
      sizeBytes: 2_097_152,
    },
  ],
}

let owned: string[]
let offers: { productId: string; moduleIds: string[] }[]
let salesOpen: (channel: string | null) => boolean
let requests: string[]
let positions: unknown[]
let steps: NextStep[]
let completed: string[]
let mastery: Mastery | null
let videoSeconds: number | null
let openFails: boolean
let attempts: AttemptSummary[]

const module = (id: number) => ({
  id: uuid(id),
  slug: 'm',
  title: `Module ${id}`,
  description: null,
  hasAccess: owned.includes(uuid(id)),
})
const lessons = [
  { id: uuid(20), topicId: uuid(30), title: 'Word classes' },
  { id: uuid(21), topicId: uuid(30), title: 'Verb forms' },
  { id: uuid(22), topicId: null, title: 'Phonology' },
].map((lesson) => ({ ...lesson, masteryPercent: 70, hasVideo: true }))

const now = '2026-01-02T10:00:00.000Z'
const progressOf = (lessonId: string) => ({
  lessonId,
  startedAt: now,
  completedAt: completed.includes(lessonId) ? now : null,
  mastery: lessonId === uuid(20) ? mastery : null,
})

function answer(route: string, url: URL): unknown {
  if (route === 'GET /v1/catalog/courses') {
    const modules = [module(1), module(2)]
    return { courses: [{ id: uuid(9), slug: 'c', title: 'Course', description: null, modules }] }
  }
  if (route === 'GET /v1/commerce/offers') {
    const open = salesOpen(url.searchParams.get('channel'))
    const list = offers.map((offer) => ({ name: 'P', description: null, amount: 1000, ...offer }))
    return { salesOpen: open, offers: open ? list : [] }
  }
  if (route === 'GET /v1/learning/next-steps') return { steps }
  if (route === 'GET /v1/assessment/attempts') return { total: attempts.length, attempts }
  if (route === 'GET /v1/learning/decks') {
    const deck = { id: uuid(60), moduleId: uuid(1), topicId: null, lessonIds: [uuid(20)] }
    const counts = { cardCount: 12, newCount: 12, dueCount: 0 }
    return { hasAccess: true, decks: [{ ...deck, ...counts, title: 'Terms', description: null }] }
  }
  if (route === 'GET /v1/assessment/assessments') {
    const test = { id: uuid(80), kind: 'practice', moduleId: uuid(1), title: 'Word test' }
    const limits = { timeLimitMinutes: null, attemptLimit: null, attemptWindowHours: null }
    const state = { hasAccess: true, activeAttemptId: null, nextAttemptAt: null }
    const target = { passScore: null, passPercent: 70, questionCount: 5, description: null }
    const lessonId = url.searchParams.get('lessonId')
    return { assessments: [{ ...test, ...limits, ...state, ...target, lessonId }] }
  }
  if (route === 'GET /v1/learning/progress') {
    const counts = { lessonCount: 3, completedCount: completed.length }
    const tests = { testedCount: 1, masteredCount: mastery?.isMastered ? 1 : 0 }
    return {
      modules: [1, 2].map((number) => ({
        moduleId: uuid(number),
        ...counts,
        ...tests,
        lessons: lessons.map(({ id }) => progressOf(id)),
      })),
    }
  }
  const [, lessonId, action] = route.match(/^POST \/v1\/learning\/lessons\/(.+)\/(.+)$/) ?? []
  if (lessonId) {
    if (action === 'open' && openFails) return undefined
    if (action === 'complete') completed.push(lessonId)
    return { ...progressOf(lessonId), videoSeconds }
  }
  const [, kind, id] = route.match(/^GET \/v1\/catalog\/(modules|lessons)\/(.+)$/) ?? []
  if (kind === 'modules' && [uuid(1), uuid(2)].includes(id ?? '')) {
    const topics = [{ id: uuid(30), title: 'Grammar' }]
    return { ...module(id === uuid(1) ? 1 : 2), courseId: uuid(9), topics, lessons }
  }
  const lesson = lessons.find((item) => item.id === id)
  if (!lesson) return undefined
  return {
    ...lesson,
    versionId: uuid(50),
    moduleId: uuid(1),
    video: { provider: 'youtube', key: videoKey },
    paidContent: owned.includes(uuid(1)) ? paidContent : null,
  }
}

type Events = {
  onReady(): void
  onStateChange(event: { data: number }): void
  onError(event: { data: number }): void
}
let events: Events | undefined
let seconds: number

/** Stands in for YouTube's script, which calls back when it has loaded. */
async function youTubeLoads() {
  await waitFor(() => expect(window.onYouTubeIframeAPIReady).toBeDefined())
  window.YT = {
    Player: class {
      constructor(_iframe: HTMLIFrameElement, options: { events: Events }) {
        events = options.events
      }
      getCurrentTime = () => seconds
      getDuration = () => 600
    },
  }
  await act(async () => window.onYouTubeIframeAPIReady?.())
  await waitFor(() => expect(events).toBeDefined())
}

beforeEach(() => {
  localStorage.clear()
  owned = [uuid(1)]
  offers = [{ productId: uuid(70), moduleIds: [uuid(1)] }]
  salesOpen = () => true
  requests = []
  positions = []
  steps = []
  completed = []
  mastery = null
  videoSeconds = null
  openFails = false
  attempts = []
  events = undefined
  seconds = 0
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    requests.push(url.pathname + url.search)
    if (url.pathname.endsWith('/video-position')) {
      positions.push(JSON.parse(String(init.body)))
      return new Response(null, { status: 204 })
    }
    const body = answer(`${init.method} ${url.pathname}`, url)
    if (body) return Response.json(body)
    return Response.json({ error: { code: 'not_found', message: '' } }, { status: 404 })
  })
})
afterEach(() => {
  cleanup()
  delete window.Telegram
  vi.unstubAllGlobals()
})

async function open(path: string) {
  const app = await createTestApp({
    shell: <Outlet />,
    sections: [],
    features: [...homeRoutes, ...catalogRoutes, ...lessonRoutes],
    localeFiles,
    path,
  })
  const view = render(app.element)
  return { ...app, ...view }
}
const lessonPath = `/learn/lessons/${uuid(20)}`
const href = (element: HTMLElement) => element.getAttribute('href')

const lessonStep = { lessonId: uuid(21), moduleId: uuid(1), title: 'Verb forms' }

test('home opens the step the server chose and offers waiting cards', async () => {
  steps = [
    { type: 'continue_lesson', ...lessonStep },
    { type: 'review_cards', dueCount: 4 },
  ]
  await open('/')
  const next = await screen.findByRole('link', { name: 'Continue learning' })
  expect(href(next)).toBe(`/learn/lessons/${uuid(21)}`)
  expect(screen.getByRole('heading', { name: 'Verb forms' })).toBeDefined()
  expect(href(screen.getByRole('link', { name: 'Cards to review: 4' }))).toBe('/practice/review')
  expect(screen.queryByRole('link', { name: /Module 2/ })).toBeNull()
})

test('home leads to practice and shows the last three tests', async () => {
  attempts = [1, 2, 3, 4].map((number) => ({
    id: uuid(90 + number),
    assessmentId: uuid(80),
    moduleId: uuid(1),
    kind: 'practice',
    title: `Test ${number}`,
    status: 'submitted',
    startedAt: now,
    deadlineAt: null,
    closedAt: now,
    passScore: null,
    passPercent: 70,
    result: { score: 4, maxScore: 5, passed: true },
  }))
  await open('/')
  expect(href(await screen.findByRole('link', { name: 'Test 3' }))).toBe(
    `/practice/results/${uuid(93)}`,
  )
  expect(screen.queryByRole('link', { name: 'Test 4' })).toBeNull()
  expect(href(screen.getByRole('link', { name: 'All test history' }))).toBe('/practice/history')
  expect(href(screen.getByRole('link', { name: 'Tests and mock exams' }))).toBe('/practice')
  expect(href(screen.getByRole('link', { name: 'My mistakes' }))).toBe('/practice/mistakes')
})

test('home explains a weak test and leads to it', async () => {
  steps = [
    {
      type: 'retake_test',
      assessmentId: uuid(80),
      bestPercent: 55,
      masteryPercent: 70,
      ...lessonStep,
    },
  ]
  await open('/')
  const link = await screen.findByRole('link', { name: 'Retake the test' })
  expect(href(link)).toBe(`/practice/tests/${uuid(80)}`)
  expect(screen.getByText('Test result 55%, 70% needed to master')).toBeDefined()
})

test('home says so when every lesson is completed', async () => {
  await open('/')
  expect(await screen.findByText('All lessons are completed')).toBeDefined()
})

test('a module shows completion and mastery apart', async () => {
  completed = [uuid(20), uuid(21)]
  mastery = { bestPercent: 80, masteryPercent: 70, isMastered: true }
  await open(`/learn/modules/${uuid(1)}`)
  expect(await screen.findByText('Completed: 2 / 3')).toBeDefined()
  expect(screen.getByText('Mastered: 1 / 1')).toBeDefined()
  const row = (name: string) => screen.getByRole('link', { name }).closest('li')?.textContent
  expect(row('Word classes')).toBe('CompletedWord classesMastered')
  expect(row('Verb forms')).toBe('CompletedVerb forms')
  expect(row('Phonology')).toBe('3Phonology')
})

test('finishing a lesson is saved and does not claim mastery', async () => {
  mastery = { bestPercent: 40, masteryPercent: 70, isMastered: false }
  await open(lessonPath)
  fireEvent.click(await screen.findByRole('button', { name: 'Finish the lesson' }))
  expect(await screen.findByText('Lesson completed')).toBeDefined()
  expect(completed).toEqual([uuid(20)])
  expect(screen.getByText('Test result 40%, 70% needed to master')).toBeDefined()
  expect(screen.queryByText('Mastered')).toBeNull()
  expect(document.activeElement?.textContent).toContain('Lesson completed')
})

test('the catalog marks closed modules and a module lists lessons in order', async () => {
  const { router } = await open('/learn')
  const closed = await screen.findByRole('link', { name: /Module 2/ })
  expect(closed.closest('li')?.textContent).toContain('Not open yet')
  expect(screen.getByRole('link', { name: /Module 1/ }).closest('li')?.textContent).not.toContain(
    'Not open yet',
  )

  await act(() => router.navigate(`/learn/modules/${uuid(1)}`))
  expect(await screen.findAllByRole('heading', { name: 'Grammar' })).toHaveLength(1)
  const links = screen.getAllByRole('link').map(href)
  expect(links).toEqual(['/learn', ...lessons.map(({ id }) => `/learn/lessons/${id}`)])
})

test('a closed module still plays the video and points to the purchase', async () => {
  owned = []
  await open(lessonPath)
  expect(await screen.findByTitle('Video: Word classes')).toBeDefined()
  expect(screen.queryByText('Glossary')).toBeNull()
  const link = await screen.findByRole('link', { name: 'Open the module' })
  expect(href(link)).toBe(`/purchase/${uuid(70)}`)
  expect(requests).toContain('/v1/commerce/offers?channel=web')
})

test('shows no way to buy in the Mini App while its sales are off', async () => {
  owned = []
  salesOpen = (channel) => channel === 'web'
  window.Telegram = { WebApp: { initData: 'signed' } as never }
  await open(lessonPath)
  await screen.findByText(/appear when the module is open/)
  await waitFor(() => expect(requests).toContain('/v1/commerce/offers?channel=mini_app'))
  expect(screen.queryByRole('link', { name: 'Open the module' })).toBeNull()
})

test('an open lesson shows its content, the next lesson and the report button', async () => {
  await open(lessonPath)
  expect(await screen.findByText('A naming word')).toBeDefined()
  expect(screen.getByRole('button', { name: /Handout/ }).textContent).toContain('2 MB')
  expect(screen.getByRole('button', { name: 'Report an issue' })).toBeDefined()
  const next = await screen.findByRole('link', { name: 'Verb forms' })
  expect(href(next)).toBe(`/learn/lessons/${uuid(21)}`)
  expect(requests.some((path) => path.includes('offers'))).toBe(false)
  expect(href(await screen.findByRole('link', { name: 'Terms' }))).toBe(
    `/practice/decks/${uuid(60)}`,
  )
  expect(href(await screen.findByRole('link', { name: 'Word test' }))).toBe(
    `/practice/tests/${uuid(80)}`,
  )

  fireEvent.click(screen.getByRole('button', { name: /Handout/ }))
  expect(await screen.findByText(/The file did not open/)).toBeDefined()
  expect(requests).toContain(`/v1/catalog/lessons/${uuid(20)}/resources/${uuid(40)}/link`)
})

test('the video resumes, saves its place and explains a failure', async () => {
  videoSeconds = 95
  const { unmount } = await open(lessonPath)
  const frame = await screen.findByTitle<HTMLIFrameElement>('Video: Word classes')
  expect(new URL(frame.src).searchParams.get('start')).toBe('95')
  expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  await youTubeLoads()

  act(() => events?.onReady())
  seconds = 200
  // Not played yet, so the saved place stays.
  document.dispatchEvent(new Event('visibilitychange'))
  expect(positions).toEqual([])
  act(() => events?.onStateChange({ data: playerState.playing }))
  act(() => events?.onStateChange({ data: playerState.paused }))
  expect(positions).toEqual([{ videoKey, seconds: 200 }])

  act(() => events?.onError({ data: 150 }))
  expect(screen.getByRole('alert').textContent).toContain('cannot be played')
  expect(href(screen.getByRole('link', { name: 'Open on YouTube' }))).toContain(videoKey)

  act(() => events?.onStateChange({ data: playerState.playing }))
  expect(screen.queryByRole('alert')).toBeNull()
  seconds = 300
  unmount()
  expect(positions.at(-1)).toEqual({ videoKey, seconds: 300 })
})

test('a video watched to the end starts over next time', async () => {
  videoSeconds = 500
  await open(lessonPath)
  await screen.findByTitle('Video: Word classes')
  await waitFor(() => expect(events).toBeDefined())
  act(() => events?.onStateChange({ data: playerState.playing }))
  seconds = 600
  act(() => events?.onStateChange({ data: playerState.ended }))
  expect(positions).toEqual([{ videoKey, seconds: 0 }])
})

test('keeps the saved place on the server when it could not be read', async () => {
  openFails = true
  await open(lessonPath)
  await screen.findByTitle('Video: Word classes', undefined, { timeout: 3000 })
  await waitFor(() => expect(events).toBeDefined())
  act(() => events?.onStateChange({ data: playerState.playing }))
  seconds = 30
  act(() => events?.onStateChange({ data: playerState.paused }))
  expect(positions).toEqual([])
  expect(screen.getByRole('button', { name: 'Finish the lesson' })).toBeDefined()
})

test('a wrong address leads back to the modules', async () => {
  await open(`/learn/lessons/${uuid(99)}`)
  expect(await screen.findByText('Lesson not found')).toBeDefined()
  expect(href(screen.getByRole('link', { name: 'All modules' }))).toBe('/learn')
})
