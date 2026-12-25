// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes as catalogRoutes } from '../catalog/routes'
import { routes as homeRoutes } from '../home/routes'
import { readVideoPosition, saveVideoPosition } from './progress'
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
  events = undefined
  seconds = 0
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const url = new URL(path, 'http://localhost')
    requests.push(url.pathname + url.search)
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

test('home starts with the first lesson of an owned module, then continues the last one', async () => {
  owned = [uuid(2)]
  const { router } = await open('/')
  expect(href(await screen.findByRole('link', { name: 'Start learning' }))).toBe(lessonPath)
  expect(requests).toContain(`/v1/catalog/modules/${uuid(2)}`)
  expect(screen.queryByRole('link', { name: /Module 1/ })).toBeNull()

  await act(() => router.navigate(`/learn/lessons/${uuid(21)}`))
  await screen.findByRole('heading', { name: 'Verb forms' })
  await act(() => router.navigate('/'))
  const next = await screen.findByRole('link', { name: 'Continue learning' })
  expect(href(next)).toBe(`/learn/lessons/${uuid(21)}`)
})

test('the catalog marks closed modules and a module lists lessons in order', async () => {
  const { router } = await open('/learn')
  const closed = await screen.findByRole('link', { name: /Module 2/ })
  expect(closed.textContent).toContain('Videos are free')
  expect(screen.getByRole('link', { name: /Module 1/ }).textContent).not.toContain('closed')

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

  fireEvent.click(screen.getByRole('button', { name: /Handout/ }))
  expect(await screen.findByText(/The file did not open/)).toBeDefined()
  expect(requests).toContain(`/v1/catalog/lessons/${uuid(20)}/resources/${uuid(40)}/link`)
})

test('the video resumes, saves its place and explains a failure', async () => {
  saveVideoPosition('test', videoKey, 95.7)
  const { unmount } = await open(lessonPath)
  const frame = await screen.findByTitle<HTMLIFrameElement>('Video: Word classes')
  expect(new URL(frame.src).searchParams.get('start')).toBe('95')
  expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  await youTubeLoads()

  act(() => events?.onReady())
  seconds = 200
  // Not played yet, so the saved place stays.
  document.dispatchEvent(new Event('visibilitychange'))
  expect(readVideoPosition('test', videoKey)).toBe(95)
  act(() => events?.onStateChange({ data: playerState.playing }))
  act(() => events?.onStateChange({ data: playerState.paused }))
  expect(readVideoPosition('test', videoKey)).toBe(200)

  act(() => events?.onError({ data: 150 }))
  expect(screen.getByRole('alert').textContent).toContain('cannot be played')
  expect(href(screen.getByRole('link', { name: 'Open on YouTube' }))).toContain(videoKey)

  act(() => events?.onStateChange({ data: playerState.playing }))
  expect(screen.queryByRole('alert')).toBeNull()
  seconds = 300
  unmount()
  expect(readVideoPosition('test', videoKey)).toBe(300)
})

test('a video watched to the end starts over next time', async () => {
  saveVideoPosition('test', videoKey, 500)
  await open(lessonPath)
  await screen.findByTitle('Video: Word classes')
  await waitFor(() => expect(events).toBeDefined())
  act(() => events?.onStateChange({ data: playerState.playing }))
  seconds = 600
  act(() => events?.onStateChange({ data: playerState.ended }))
  expect(readVideoPosition('test', videoKey)).toBe(0)
})

test('a wrong address leads back to the modules', async () => {
  await open(`/learn/lessons/${uuid(99)}`)
  expect(await screen.findByText('Lesson not found')).toBeDefined()
  expect(href(screen.getByRole('link', { name: 'All modules' }))).toBe('/learn')
})
