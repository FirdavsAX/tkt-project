import type {
  CardInput,
  CardSchedule,
  CreateDeck,
  Deck,
  DeckList,
  DueCards,
  StudioDeck,
  StudioDeckList,
} from '@exam-prep/contracts/learning-flashcards'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../../core/services'
import { createTestApp, createTestUser } from '../../../core/testing'
import { schema } from '../../../db'
import { seed } from '../../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../../db/testing'

const unknownId = '00000000-0000-4000-8000-000000000001'
const studio = '/learning/studio'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let buyer: CurrentUser
let visitor: CurrentUser
let moduleId: string
let otherModuleId: string
let topicId: string
let otherTopicId: string
let lessonIds: string[]
let otherLessonId: string
let open: Set<string>

async function call<T>(
  user: CurrentUser | undefined,
  method: string,
  path: string,
  json?: unknown,
  status = 200,
  key: string = crypto.randomUUID(),
): Promise<T> {
  const response = await request(`/v1${path}`, {
    method,
    ...(user && { user }),
    json,
    headers: { 'idempotency-key': key },
  })
  const body = response.status === 204 ? undefined : await response.json()
  expect({ status: response.status, body }).toMatchObject({ status })
  return body as T
}
const refusal = (code: string) => ({ error: { code, message: expect.any(String) } })

const first = <T>(rows: T[]): T => {
  const [row] = rows
  if (!row) throw new Error('Nothing was saved')
  return row
}

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  const access = {
    openModuleIds: async (_: unknown, userId: string) =>
      userId === buyer.id ? open : new Set<string>(),
  }
  request = createTestApp({ db, services: { access } }).request
  methodist = await createTestUser(db, 'methodist')
  visitor = await createTestUser(db, 'student')
  const modules = await db.select({ id: schema.modules.id }).from(schema.modules).limit(2)
  moduleId = modules[0]?.id ?? ''
  otherModuleId = modules[1]?.id ?? ''
  const topic = (id: string, title: string) =>
    call<{ id: string }>(methodist, 'POST', `/catalog/studio/modules/${id}/topics`, { title }, 201)
  topicId = (await topic(moduleId, 'Cards')).id
  otherTopicId = (await topic(otherModuleId, 'Cards')).id
  const lesson = async (id: string) =>
    (
      await call<{ id: string }>(
        methodist,
        'POST',
        `/catalog/studio/modules/${id}/lessons`,
        { title: 'Lesson', masteryPercent: 60 },
        201,
      )
    ).id
  lessonIds = [await lesson(moduleId), await lesson(moduleId)]
  otherLessonId = await lesson(otherModuleId)
}, 30_000)

/** Every test gets its own student and starts without decks on show. */
beforeEach(async () => {
  buyer = await createTestUser(db, 'student')
  open = new Set([moduleId])
  await db.update(schema.decks).set({ status: 'archived' })
})

const details = (changes: Partial<CreateDeck> = {}): CreateDeck => ({
  moduleId,
  topicId: null,
  lessonIds: [],
  title: 'Deck',
  description: null,
  ...changes,
})
const newDeck = async (changes: Partial<CreateDeck> = {}) =>
  (await call<{ id: string }>(methodist, 'POST', `${studio}/decks`, details(changes), 201)).id
const newCard = async (deckId: string, input: CardInput) =>
  (await call<{ id: string }>(methodist, 'POST', `${studio}/decks/${deckId}/cards`, input, 201)).id
const text = (front: string): CardInput => ({ type: 'text', front, back: `${front} back` })
const publish = (deckId: string) =>
  call(methodist, 'POST', `${studio}/decks/${deckId}/publish`, undefined, 204)
const readStudio = (deckId: string) =>
  call<StudioDeck>(methodist, 'GET', `${studio}/decks/${deckId}`)

/** A published deck with one text card for each front. */
async function deckWith(...fronts: string[]) {
  const deckId = await newDeck()
  const cardIds: string[] = []
  for (const front of fronts) cardIds.push(await newCard(deckId, text(front)))
  await publish(deckId)
  return { deckId, cardIds, cardId: cardIds[0] ?? '' }
}

async function newQuestion(module = moduleId, topic = topicId) {
  const question = {
    moduleId: module,
    prompt: `Which one is a noun? ${crypto.randomUUID()}`,
    instruction: null,
    options: [
      { key: 'A', text: 'run' },
      { key: 'B', text: 'table' },
    ],
    correctOptionKey: 'B',
    explanation: 'It names a thing.',
    topicId: topic,
    difficulty: 'easy',
    isOriginal: true,
    sourceId: null,
  }
  return (await call<{ id: string }>(methodist, 'POST', '/question-bank/questions', question, 201))
    .id
}
const bank = (action: 'publish' | 'archive', questionId: string) =>
  call(methodist, 'POST', `/question-bank/questions/${action}`, { questionIds: [questionId] })

const readDeck = (deckId: string) => call<Deck>(buyer, 'GET', `/learning/decks/${deckId}`)
const due = (query = '') => call<DueCards>(buyer, 'GET', `/learning/cards/due${query}`)
const review = (cardId: string, rating: string, key?: string) =>
  call<CardSchedule>(buyer, 'POST', `/learning/cards/${cardId}/reviews`, { rating }, 200, key)

/** Moves the student's schedules into the past instead of waiting. */
const waitFor = async (cardId: string, dueAt: string) => {
  await db
    .update(schema.cardSchedules)
    .set({ dueAt: new Date(dueAt) })
    .where(eq(schema.cardSchedules.cardId, cardId))
}

test('only a methodist or an admin opens the studio endpoints', async () => {
  const { deckId, cardId } = await deckWith('One')
  const endpoints: [string, string, unknown?][] = [
    ['GET', `/decks?moduleId=${moduleId}`],
    ['POST', '/decks', details()],
    ['GET', `/decks/${deckId}`],
    ['PUT', `/decks/${deckId}`, details()],
    ['POST', `/decks/${deckId}/publish`],
    ['POST', `/decks/${deckId}/archive`],
    ['POST', `/decks/${deckId}/cards`, text('Two')],
    ['PUT', `/decks/${deckId}/card-order`, { ids: [cardId] }],
    ['PUT', `/cards/${cardId}`, text('Two')],
    ['POST', `/cards/${cardId}/archive`],
  ]
  for (const [method, path, json] of endpoints) {
    expect(await call(buyer, method, studio + path, json, 403)).toEqual(refusal('forbidden'))
    await call(undefined, method, studio + path, json, 401)
  }
  expect((await readStudio(deckId)).cards).toHaveLength(1)
})

test('student endpoints need a signed-in user', async () => {
  const { deckId, cardId } = await deckWith('One')
  await call(undefined, 'GET', `/learning/decks?moduleId=${moduleId}`, undefined, 401)
  await call(undefined, 'GET', `/learning/decks/${deckId}`, undefined, 401)
  await call(undefined, 'GET', '/learning/cards/due', undefined, 401)
  await call(undefined, 'POST', `/learning/cards/${cardId}/reviews`, { rating: 'good' }, 401)
})

test('a deck belongs to a module, a topic and lessons', async () => {
  const deckId = await newDeck({ topicId, lessonIds, title: 'Linked' })
  await newCard(deckId, text('One'))
  expect(await readStudio(deckId)).toMatchObject({ moduleId, topicId, lessonIds, status: 'draft' })

  const list = (query: string) =>
    call<StudioDeckList>(methodist, 'GET', `${studio}/decks?moduleId=${moduleId}&${query}`)
  for (const query of [`topicId=${topicId}`, `lessonId=${lessonIds[1]}`, 'status=draft']) {
    const { decks } = await list(query)
    expect(decks.find(({ id }) => id === deckId)).toMatchObject({ cardCount: 1, lessonIds })
  }

  await publish(deckId)
  const forStudent = (query: string) =>
    call<DeckList>(buyer, 'GET', `/learning/decks?moduleId=${moduleId}&${query}`)
  expect((await forStudent(`lessonId=${lessonIds[0]}`)).decks).toHaveLength(1)
  expect((await forStudent(`topicId=${topicId}`)).decks).toHaveLength(1)

  const changes = details({ lessonIds: lessonIds.slice(1), title: 'Changed' })
  await call(methodist, 'PUT', `${studio}/decks/${deckId}`, changes, 204)
  expect(await readStudio(deckId)).toMatchObject({
    title: 'Changed',
    topicId: null,
    lessonIds: lessonIds.slice(1),
  })
  expect((await forStudent(`lessonId=${lessonIds[0]}`)).decks).toHaveLength(0)
})

test('links to another module are refused', async () => {
  const deckId = await newDeck()
  const refused: [Partial<CreateDeck>, string][] = [
    [{ topicId: otherTopicId }, 'topic_not_in_module'],
    [{ lessonIds: [otherLessonId] }, 'lesson_not_in_module'],
  ]
  for (const [changes, code] of refused) {
    const input = details(changes)
    expect(await call(methodist, 'POST', `${studio}/decks`, input, 422)).toEqual(refusal(code))
    expect(await call(methodist, 'PUT', `${studio}/decks/${deckId}`, input, 422)).toEqual(
      refusal(code),
    )
  }
  const nowhere = details({ moduleId: unknownId })
  expect(await call(methodist, 'POST', `${studio}/decks`, nowhere, 422)).toEqual(
    refusal('module_not_found'),
  )
  const card = { type: 'question', questionId: await newQuestion(otherModuleId, otherTopicId) }
  expect(await call(methodist, 'POST', `${studio}/decks/${deckId}/cards`, card, 422)).toEqual(
    refusal('question_not_in_module'),
  )
})

test('cards are edited, ordered and taken out', async () => {
  const { deckId, cardIds } = await deckWith('One', 'Two', 'Three')
  const [one = '', two = '', three = ''] = cardIds
  const order = `${studio}/decks/${deckId}/card-order`
  await call(methodist, 'PUT', order, { ids: [three, one, two] }, 204)
  expect(await call(methodist, 'PUT', order, { ids: [three, one] }, 409)).toEqual(
    refusal('order_outdated'),
  )
  await call(methodist, 'PUT', `${studio}/cards/${one}`, text('Uno'), 204)
  await review(two, 'again')
  await call(methodist, 'POST', `${studio}/cards/${two}/archive`, undefined, 204)
  await call(methodist, 'POST', `${studio}/cards/${two}/archive`, undefined, 404)

  const { cards } = await readDeck(deckId)
  expect(cards.map(({ content }) => content)).toEqual([text('Three'), text('Uno')])
  expect((await due()).total).toBe(0)
  await call(buyer, 'POST', `/learning/cards/${two}/reviews`, { rating: 'good' }, 404)
})

test('an empty deck is not published, and an archived one disappears', async () => {
  const deckId = await newDeck()
  const publishPath = `${studio}/decks/${deckId}/publish`
  expect(await call(methodist, 'POST', publishPath, undefined, 409)).toEqual(refusal('deck_empty'))
  const cardId = await newCard(deckId, text('One'))
  await call(buyer, 'GET', `/learning/decks/${deckId}`, undefined, 404)
  await call(buyer, 'POST', `/learning/cards/${cardId}/reviews`, { rating: 'good' }, 404)

  await publish(deckId)
  await publish(deckId)
  await review(cardId, 'again')
  expect((await due()).total).toBe(1)

  await call(methodist, 'POST', `${studio}/decks/${deckId}/archive`, undefined, 204)
  await call(buyer, 'GET', `/learning/decks/${deckId}`, undefined, 404)
  expect((await due()).total).toBe(0)

  await publish(deckId)
  expect((await due()).total).toBe(1)
  const audit = await db
    .select({ action: schema.auditEntries.action })
    .from(schema.auditEntries)
    .where(eq(schema.auditEntries.entityId, deckId))
  expect(audit.map(({ action }) => action).sort()).toEqual([
    'deck.archived',
    'deck.published',
    'deck.published',
  ])
})

test('a student without access gets no cards', async () => {
  const { deckId, cardId } = await deckWith('Secret')
  await review(cardId, 'again')

  const list = await call<DeckList>(visitor, 'GET', `/learning/decks?moduleId=${moduleId}`)
  expect(list).toMatchObject({ hasAccess: false, decks: [{ id: deckId, cardCount: 1 }] })
  expect(JSON.stringify(list)).not.toContain('Secret')
  const path = `/learning/decks/${deckId}`
  expect(await call(visitor, 'GET', path, undefined, 403)).toEqual(refusal('access_required'))
  const answer = { rating: 'good' }
  expect(await call(visitor, 'POST', `/learning/cards/${cardId}/reviews`, answer, 403)).toEqual(
    refusal('access_required'),
  )

  // Losing access hides the cards and keeps the schedule.
  open = new Set()
  await call(buyer, 'GET', path, undefined, 403)
  await call(buyer, 'POST', `/learning/cards/${cardId}/reviews`, answer, 403)
  expect(await due()).toEqual({ total: 0, cards: [] })
  open = new Set([moduleId])
  expect((await due()).total).toBe(1)
})

test('due cards come back, the longest waiting first', async () => {
  const { deckId, cardIds } = await deckWith('One', 'Two', 'Three', 'New')
  const [one = '', two = '', three = ''] = cardIds
  const other = await deckWith('Other')
  for (const id of [one, two, three, other.cardId]) await review(id, 'good')
  expect((await due()).total).toBe(0)

  await waitFor(one, '2026-01-02T00:00:00Z')
  await waitFor(two, '2026-01-01T00:00:00Z')
  await waitFor(other.cardId, '2026-01-03T00:00:00Z')
  expect((await due()).cards.map(({ id }) => id)).toEqual([two, one, other.cardId])
  expect(await due('?limit=1')).toMatchObject({ total: 3, cards: [{ id: two }] })
  expect((await due(`?deckId=${deckId}`)).total).toBe(2)
  expect((await due(`?moduleId=${otherModuleId}`)).total).toBe(0)

  const { decks } = await call<DeckList>(buyer, 'GET', `/learning/decks?moduleId=${moduleId}`)
  expect(decks.find(({ id }) => id === deckId)).toMatchObject({
    cardCount: 4,
    newCount: 1,
    dueCount: 2,
  })
})

test('a review saves the schedule of that student once', async () => {
  const { deckId, cardId } = await deckWith('One')
  const key = crypto.randomUUID()
  const saved = await review(cardId, 'good', key)
  expect(saved).toMatchObject({ intervalDays: 1, repetitions: 1 })
  await waitFor(cardId, '2026-01-01T00:00:00Z')
  expect(await review(cardId, 'good', key)).toEqual(saved)

  expect(await review(cardId, 'good')).toMatchObject({ intervalDays: 6, repetitions: 2 })
  expect(first((await readDeck(deckId)).cards).schedule).toMatchObject({ intervalDays: 6 })

  buyer = await createTestUser(db, 'student')
  expect(first((await readDeck(deckId)).cards).schedule).toBeNull()
  await call(buyer, 'POST', `/learning/cards/${cardId}/reviews`, { rating: 'perfect' }, 400)
  await call(buyer, 'POST', `/learning/cards/${unknownId}/reviews`, { rating: 'good' }, 404)
})

test('a question card shows the published question only', async () => {
  const questionId = await newQuestion()
  const deckId = await newDeck()
  const card: CardInput = { type: 'question', questionId }
  await newCard(deckId, card)
  const cardsPath = `${studio}/decks/${deckId}/cards`
  expect(await call(methodist, 'POST', cardsPath, card, 409)).toEqual(
    refusal('question_already_in_deck'),
  )
  expect(first((await readStudio(deckId)).cards).content).toMatchObject({
    ...card,
    status: 'draft',
    prompt: expect.stringContaining('noun'),
  })
  const publishPath = `${studio}/decks/${deckId}/publish`
  expect(await call(methodist, 'POST', publishPath, undefined, 409)).toEqual(refusal('deck_empty'))

  await bank('publish', questionId)
  await publish(deckId)
  expect(first((await readDeck(deckId)).cards).content).toMatchObject({
    ...card,
    correctOptionKey: 'B',
    explanation: 'It names a thing.',
  })

  await bank('archive', questionId)
  expect((await readDeck(deckId)).cards).toEqual([])
})

test('a question in an open attempt keeps its answer until the attempt ends', async () => {
  const questionId = await newQuestion()
  await bank('publish', questionId)
  const deckId = await newDeck()
  const cardId = await newCard(deckId, { type: 'question', questionId })
  await newCard(deckId, text('Always'))
  await publish(deckId)
  await review(cardId, 'again')
  expect((await due()).total).toBe(1)

  const { questions, assessments, assessmentVersions, attempts, attemptQuestions } = schema
  const question = first(await db.select().from(questions).where(eq(questions.id, questionId)))
  const assessment = first(
    await db.insert(assessments).values({ moduleId, kind: 'practice' }).returning(),
  )
  const version = first(
    await db
      .insert(assessmentVersions)
      .values({ assessmentId: assessment.id, versionNumber: 1, title: 'Test', questionCount: 1 })
      .returning(),
  )
  const attempt = first(
    await db
      .insert(attempts)
      .values({
        userId: buyer.id,
        assessmentId: assessment.id,
        kind: 'practice',
        assessmentVersionId: version.id,
      })
      .returning(),
  )
  await db.insert(attemptQuestions).values({
    attemptId: attempt.id,
    questionVersionId: question.publishedVersionId ?? '',
    position: 0,
  })

  expect((await readDeck(deckId)).cards.map(({ content }) => content.type)).toEqual(['text'])
  expect((await due()).total).toBe(0)
  await call(buyer, 'POST', `/learning/cards/${cardId}/reviews`, { rating: 'good' }, 404)

  await db
    .update(attempts)
    .set({ status: 'submitted', closedAt: new Date() })
    .where(eq(attempts.id, attempt.id))
  expect((await readDeck(deckId)).cards).toHaveLength(2)
  expect((await due()).total).toBe(1)
})
