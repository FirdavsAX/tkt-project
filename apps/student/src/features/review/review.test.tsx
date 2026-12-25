// @vitest-environment jsdom
import { createTestApp } from '@exam-prep/app-core/testing'
import type { StudentCard } from '@exam-prep/contracts/learning-flashcards'
import type { Mistake } from '@exam-prep/contracts/learning-progress'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Outlet } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { routes } from './routes'

const localeFiles = import.meta.glob('../../locales/*/*.json', { eager: true, import: 'default' })

const uuid = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const later = '2030-01-02T10:00:00.000Z'
const evenLater = '2030-03-04T10:00:00.000Z'
const schedule = (dueAt: string) => ({
  dueAt,
  intervalDays: 1,
  repetitions: 1,
  lastReviewedAt: '2026-01-01T10:00:00.000Z',
})
const textCard = (id: number, dueAt: string | null = null): StudentCard => ({
  id: uuid(id),
  deckId: uuid(1),
  content: { type: 'text', front: `Front ${id}`, back: `Back ${id}` },
  schedule: dueAt ? schedule(dueAt) : null,
})
const questionCard: StudentCard = {
  id: uuid(20),
  deckId: uuid(1),
  content: {
    type: 'question',
    questionId: uuid(21),
    instruction: null,
    prompt: 'Which one is a noun?',
    options: [
      { key: 'A', text: 'run' },
      { key: 'B', text: 'table' },
    ],
    correctOptionKey: 'B',
    explanation: 'It names a thing.',
  },
  schedule: null,
}

let hasAccess: boolean
/** Every card of the only deck. */
let cards: StudentCard[]
let due: StudentCard[]
let dueTotal: number
let mistakes: Mistake[]
let review: (cardId: string, rating: string) => Response | Promise<Response>
let sent: { cardId: string; rating: string; key: string | null }[]
let paths: string[]

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: '' } }, { status })
const deck = () => ({
  id: uuid(1),
  moduleId: uuid(100),
  topicId: null,
  lessonIds: [],
  title: 'Parts of speech',
  description: null,
})

beforeEach(() => {
  hasAccess = true
  cards = []
  due = []
  dueTotal = 0
  mistakes = []
  sent = []
  paths = []
  review = () => Response.json(schedule(later))
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    paths.push(path)
    const { pathname, searchParams } = new URL(path, 'http://localhost')
    if (pathname === '/v1/catalog/courses') {
      const module = { id: uuid(100), slug: 'm', title: 'First module', description: null }
      const course = { id: uuid(9), slug: 'c', title: 'Course', description: null }
      return Response.json({ courses: [{ ...course, modules: [{ ...module, hasAccess }] }] })
    }
    if (pathname === '/v1/learning/decks') {
      const newCount = cards.filter((card) => !card.schedule).length
      const counts = { cardCount: cards.length, newCount, dueCount: dueTotal }
      return Response.json({ hasAccess, decks: [{ ...deck(), ...counts }] })
    }
    if (pathname === `/v1/learning/decks/${uuid(1)}`) {
      return hasAccess ? Response.json({ ...deck(), cards }) : refuse(403, 'access_required')
    }
    if (pathname === '/v1/learning/cards/due') {
      return Response.json({ total: dueTotal, cards: due })
    }
    if (pathname === '/v1/learning/mistakes') {
      const offset = Number(searchParams.get('offset'))
      const page = mistakes.slice(offset, offset + Number(searchParams.get('limit')))
      return Response.json({ total: mistakes.length, mistakes: page })
    }
    const cardId = /cards\/(.+)\/reviews$/.exec(pathname)?.[1]
    if (!cardId) return refuse(404, 'not_found')
    const { rating } = JSON.parse(String(init.body))
    sent.push({ cardId, rating, key: new Headers(init.headers).get('idempotency-key') })
    return review(cardId, rating)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string) {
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

const deckPath = `/practice/decks/${uuid(1)}`
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
const progress = () => screen.getByRole('progressbar').getAttribute('aria-valuetext')
/** The card on the screen, without the one on its way out. */
const shown = () => {
  const card = document.querySelector<HTMLElement>('.review-card:not([aria-hidden])')
  if (!card) throw new Error('No card')
  return within(card)
}

test('offers waiting cards first and lists the decks', async () => {
  cards = [textCard(1, later), textCard(2)]
  dueTotal = 1
  await open('/practice/cards')
  expect(await screen.findByText('1 card is ready to review')).toBeDefined()
  expect(screen.getByRole('link', { name: 'Start' }).getAttribute('href')).toBe('/practice/review')
  expect(screen.getByRole('link', { name: 'Parts of speech' }).getAttribute('href')).toBe(deckPath)
  expect(screen.getByText('1 due')).toBeDefined()
  expect(screen.queryByRole('link', { name: 'Work on mistakes' })).toBeNull()
})

test('says when the next card comes back if nothing waits', async () => {
  cards = [textCard(1, evenLater), textCard(2, later), textCard(3)]
  await open('/practice/cards')
  expect(await screen.findByText('Nothing to review right now')).toBeDefined()
  expect((await screen.findByText(/^Next card:/)).textContent).toContain('Jan 2, 2030')
  expect(screen.queryByRole('link', { name: 'Start' })).toBeNull()
})

test('asks for no cards of a module that is not open', async () => {
  hasAccess = false
  await open('/practice/cards')
  expect(await screen.findByText('Cards are not open yet')).toBeDefined()
  expect(paths.some((path) => path.startsWith('/v1/learning/decks'))).toBe(false)
})

test('explains a deck the server refuses', async () => {
  hasAccess = false
  await open(deckPath)
  expect(await screen.findByText('This module is not open for you yet')).toBeDefined()
})

test('rates cards, and a forgotten one comes back at the end', async () => {
  due = [textCard(1, later), textCard(2, later)]
  dueTotal = 2
  await open('/practice/review')
  await screen.findByText('Front 1')
  expect(screen.queryByText('Back 1')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Good' })).toBeNull()

  await click('Show answer')
  expect(shown().getByText('Back 1')).toBeDefined()
  await click('Again')
  await waitFor(() => shown().getByText('Front 2'))
  expect(progress()).toBe('0/2')
  expect(shown().queryByText('Back 2')).toBeNull()

  await click('Show answer')
  await click('Good')
  await waitFor(() => shown().getByText('Front 1'))
  expect(progress()).toBe('1/2')
  await click('Show answer')
  await click('Easy')

  expect(await screen.findByText('2 cards reviewed')).toBeDefined()
  expect(screen.getByText(/Jan 2, 2030/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
  expect(sent.map(({ cardId, rating }) => [cardId, rating])).toEqual([
    [uuid(1), 'again'],
    [uuid(2), 'good'],
    [uuid(1), 'easy'],
  ])
  expect(new Set(sent.map(({ key }) => key)).size).toBe(3)
})

test('works from the keyboard and ignores a second press while saving', async () => {
  due = [textCard(1, later), textCard(2, later)]
  dueTotal = 2
  await open('/practice/review')
  await screen.findByText('Front 1')
  const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key })
  press('3')
  press(' ')
  expect(shown().getByText('Back 1')).toBeDefined()
  press('3')
  press('4')
  await waitFor(() => shown().getByText('Front 2'))
  expect(sent.map(({ rating }) => rating)).toEqual(['good'])
})

test('keeps the card and its key when a rating is not saved', async () => {
  due = [textCard(1, later)]
  dueTotal = 1
  review = () => Promise.reject(new TypeError('Failed to fetch'))
  await open('/practice/review')
  await click('Show answer')
  await click('Good')
  expect((await screen.findByRole('alert')).textContent).toContain('was not saved')
  expect(shown().getByText('Back 1')).toBeDefined()
  review = () => Response.json(schedule(later))
  await click('Good')
  expect(await screen.findByText('1 card reviewed')).toBeDefined()
  expect(sent).toHaveLength(2)
  expect(sent[1]?.key).toBe(sent[0]?.key)
})

test('skips a card that is gone', async () => {
  due = [textCard(1, later), textCard(2, later)]
  dueTotal = 2
  review = () => refuse(404, 'not_found')
  await open('/practice/review')
  await click('Show answer')
  await click('Good')
  await waitFor(() => shown().getByText('Front 2'))
  expect(progress()).toBe('0/1')
  expect(screen.getByText(/it was skipped/)).toBeDefined()
})

test('a deck starts with due cards, adds new ones and offers the rest', async () => {
  due = [textCard(50, later)]
  dueTotal = 1
  cards = [...Array.from({ length: 25 }, (_, index) => textCard(index + 1)), ...due]
  await open(deckPath)
  await screen.findByText('Front 50')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Parts of speech')
  expect(progress()).toBe('0/20')
  for (let step = 1; step <= 20; step++) {
    await click('Show answer')
    await click('Good')
    if (step < 20) await waitFor(() => expect(progress()).toBe(`${step}/20`))
  }
  await screen.findByText('20 cards reviewed')
  due = []
  dueTotal = 0
  cards = cards.slice(19, 25)
  await click('Continue')
  await waitFor(() => shown().getByText('Front 20'))
  expect(progress()).toBe('0/6')
})

test('a deck with nothing due says when, and can be repeated anyway', async () => {
  cards = [textCard(1, evenLater), textCard(2, later)]
  await open(deckPath)
  expect((await screen.findByText(/^Next card:/)).textContent).toContain('Jan 2, 2030')
  await click('Review anyway')
  expect(await screen.findByText('Front 1')).toBeDefined()
  expect(progress()).toBe('0/2')
})

test('a question card checks the chosen answer', async () => {
  cards = [questionCard]
  await open(deckPath)
  fireEvent.click(await screen.findByRole('radio', { name: 'A run' }))
  expect(screen.queryByText('It names a thing.')).toBeNull()
  await click('Check')
  expect(shown().getByText('Your answer')).toBeDefined()
  expect(shown().getByText('Correct answer')).toBeDefined()
  expect(shown().getByText('It names a thing.')).toBeDefined()
  await click('Hard')
  expect(await screen.findByText('1 card reviewed')).toBeDefined()
})

const mistake = (number: number, wrongCount = 1): Mistake => ({
  questionId: uuid(200 + number),
  moduleId: uuid(100),
  topicId: null,
  attemptId: uuid(300),
  type: 'multiple_choice',
  instruction: null,
  prompt: `Question ${number}`,
  options: [
    { key: 'A', text: 'run' },
    { key: 'B', text: 'table' },
    { key: 'C', text: 'slowly' },
  ],
  selectedOptionKey: 'A',
  correctOptionKey: 'B',
  explanation: `Because ${number}`,
  wrongCount,
  lastWrongAt: '2026-01-01T10:00:00.000Z',
})

test('opens mistakes from the overview, also without any deck', async () => {
  mistakes = [mistake(1), mistake(2)]
  await open('/practice/cards')
  const link = await screen.findByRole('link', { name: 'Work on mistakes' })
  expect(screen.getByText('2 questions')).toBeDefined()
  fireEvent.click(link)
  expect(await screen.findByRole('heading', { name: 'My mistakes' })).toBeDefined()
})

test('a mistake shows both answers and the explanation, and more load on request', async () => {
  mistakes = Array.from({ length: 25 }, (_, index) => mistake(index + 1, index === 0 ? 3 : 1))
  await open('/practice/mistakes')
  const row = (await screen.findByText('Question 1')).closest('li')
  if (!row) throw new Error('No row')
  expect(row.querySelector('details')?.open).toBe(false)
  expect(row.textContent).toContain('Your answer: run')
  expect(row.textContent).toContain('Correct answer: table')
  expect(row.textContent).toContain('Because 1')
  expect(row.textContent).toContain('Answered wrong 3 times')
  expect(screen.getByText('Question 2').closest('li')?.textContent).not.toContain('Answered wrong')
  expect(screen.getAllByRole('listitem')).toHaveLength(20)
  const [more] = screen.getAllByRole('button')
  if (more) fireEvent.click(more)
  await screen.findByText('Question 25')
  expect(screen.getAllByRole('listitem')).toHaveLength(25)
  expect(screen.queryByRole('button')).toBeNull()
})

test('says when there are no mistakes', async () => {
  await open('/practice/mistakes')
  expect(await screen.findByText('No mistakes right now')).toBeDefined()
})
