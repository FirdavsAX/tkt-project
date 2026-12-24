import type {
  CreateQuestionSet,
  PublishResult,
  Question,
  QuestionDetail,
  QuestionSet,
} from '@exam-prep/contracts/question-bank'
import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, expect, test } from 'vitest'
import type { CurrentUser } from '../../core/services'
import { createTestApp, createTestUser } from '../../core/testing'
import { schema } from '../../db'
import { seed } from '../../db/seed/seed'
import { createTestDatabase, type TestDatabase } from '../../db/testing'

const unknownId = '00000000-0000-4000-8000-000000000001'

let db: TestDatabase
let request: ReturnType<typeof createTestApp>['request']
let methodist: CurrentUser
let student: CurrentUser
let moduleId: string
let otherModuleId: string
let topicId: string
let otherTopicId: string

beforeAll(async () => {
  db = await createTestDatabase()
  await seed(db)
  request = createTestApp({ db }).request
  methodist = await createTestUser(db, 'methodist')
  student = await createTestUser(db, 'student')
  const modules = await db.select().from(schema.modules).orderBy(schema.modules.position)
  moduleId = modules[0]?.id ?? ''
  otherModuleId = modules[1]?.id ?? ''
  const topics = await db
    .insert(schema.topics)
    .values([
      { moduleId, title: 'Grammar' },
      { moduleId: otherModuleId, title: 'Planning' },
    ])
    .returning()
  topicId = topics[0]?.id ?? ''
  otherTopicId = topics[1]?.id ?? ''
}, 30_000)

beforeEach(async () => {
  await db.update(schema.questions).set({ status: 'archived' })
})

async function call<T>(method: string, path: string, json?: unknown, status = 200): Promise<T> {
  const response = await request(`/v1/question-bank${path}`, {
    method,
    user: methodist,
    json,
    headers: { 'idempotency-key': crypto.randomUUID() },
  })
  const body = response.status === 204 ? undefined : await response.json()
  expect({ status: response.status, body }).toMatchObject({ status })
  return body as T
}

const bulk = (action: string, questionIds: string[], rest = {}, status = 200) =>
  call<{ questionIds: string[] }>('POST', `/questions/${action}`, { questionIds, ...rest }, status)
const publish = (...questionIds: string[]) =>
  call<PublishResult>('POST', '/questions/publish', { questionIds })
const get = (id: string) => call<QuestionDetail>('GET', `/questions/${id}`)
const list = (query: Record<string, string>) =>
  call<{ items: Question[]; total: number }>('GET', `/questions?${new URLSearchParams(query)}`)
const refusal = (code: string) => ({ error: { code } })

const own = () => ({
  prompt: 'Which word is a noun?',
  correctOptionKey: 'B' as string | null,
  explanation: 'It names a thing.',
  topicId: topicId as string | null,
  difficulty: 'easy' as const,
  isOriginal: true,
  sourceId: null as string | null,
})
const options = [
  { key: 'A', text: 'run' },
  { key: 'B', text: 'table' },
]
const content = (changes = {}) => ({ ...own(), instruction: null, options, ...changes })
const newQuestion = (changes = {}) =>
  call<QuestionDetail>('POST', '/questions', { moduleId, ...content(changes) }, 201)
const setInput = (): CreateQuestionSet => ({
  moduleId,
  instruction: 'Match the words',
  options,
  questions: [
    { ...own(), prompt: 'First' },
    { ...own(), prompt: 'Second', correctOptionKey: 'A' },
  ],
})
const newSet = () => call<QuestionSet>('POST', '/sets', setInput(), 201)
const idsOf = (set: QuestionSet) => set.questions.map(({ id }) => id)
const ownOf = ({ id, current }: Question) => ({
  id,
  prompt: current.prompt,
  correctOptionKey: current.correctOptionKey,
  explanation: current.explanation,
  topicId: current.topicId,
  difficulty: current.difficulty,
  isOriginal: current.isOriginal,
  sourceId: current.source?.id ?? null,
})

test('students and guests are refused everywhere', async () => {
  const endpoints: [string, string][] = [
    ['GET', '/questions'],
    ['GET', `/questions/${unknownId}`],
    ['POST', '/questions'],
    ['PUT', `/questions/${unknownId}`],
    ['GET', `/sets/${unknownId}`],
    ['POST', '/sets'],
    ['PUT', `/sets/${unknownId}`],
    ...['edit', 'move', 'group', 'tag', 'archive', 'restore', 'publish', 'copy'].map(
      (action): [string, string] => ['POST', `/questions/${action}`],
    ),
    ['GET', '/tags'],
    ['GET', '/sources'],
    ['POST', '/sources'],
    ['GET', '/collections'],
    ['POST', '/collections'],
    ['PATCH', `/collections/${unknownId}`],
    ['DELETE', `/collections/${unknownId}`],
  ]
  for (const [method, path] of endpoints) {
    const url = `/v1/question-bank${path}`
    const refused = await request(url, { method, user: student })
    const guest = await request(url, { method })
    expect([method, path, refused.status, guest.status]).toEqual([method, path, 403, 401])
  }
})

test('editing a published question opens a new version and keeps the old one', async () => {
  const { id } = await newQuestion()
  expect(await publish(id)).toEqual({ publishedIds: [id], refused: [] })
  const first = await get(id)
  expect(first.status).toBe('published')

  await call('PUT', `/questions/${id}`, content())
  expect((await get(id)).versions).toHaveLength(1)

  await call('PUT', `/questions/${id}`, content({ prompt: 'Changed' }))
  await call('PUT', `/questions/${id}`, content({ prompt: 'Changed again' }))
  const edited = await get(id)
  expect(edited.publishedVersionId).toBe(first.current.id)
  expect(edited.versions.map((v) => [v.versionNumber, v.prompt])).toEqual([
    [2, 'Changed again'],
    [1, 'Which word is a noun?'],
  ])

  await publish(id)
  expect((await get(id)).publishedVersionId).toBe(edited.current.id)
  const audit = await db
    .select()
    .from(schema.auditEntries)
    .where(eq(schema.auditEntries.entityId, id))
  expect(audit.map(({ action }) => action)).toEqual(['question.published', 'question.published'])
})

test('a question that is not original needs a source', async () => {
  const { id } = await newQuestion({ isOriginal: false })
  const refused = await publish(id)
  expect(refused).toEqual({
    publishedIds: [],
    refused: [{ questionId: id, problems: ['source_missing'] }],
  })
  expect((await get(id)).status).toBe('draft')

  const source = await call<{ id: string }>(
    'POST',
    '/sources',
    { title: null, author: 'An author', url: null },
    201,
  )
  await bulk('edit', [id], { changes: { sourceId: source.id } })
  expect((await publish(id)).publishedIds).toEqual([id])
  expect((await get(id)).current.source?.author).toBe('An author')
  expect((await list({ sourceId: source.id })).total).toBe(1)
})

test('invalid references and content are refused', async () => {
  const create = (changes: object, status: number) =>
    call('POST', '/questions', { moduleId, ...content(), ...changes }, status)
  expect(await create({ moduleId: unknownId }, 422)).toMatchObject(refusal('module_not_found'))
  expect(await create({ topicId: otherTopicId }, 422)).toMatchObject(refusal('topic_not_in_module'))
  expect(await create({ sourceId: unknownId }, 422)).toMatchObject(refusal('source_not_found'))
  expect(await create({ correctOptionKey: 'Z' }, 400)).toMatchObject(refusal('invalid_request'))
  await bulk('archive', [unknownId], {}, 404)
})

test('a repeated create returns the first question', async () => {
  const send = () =>
    request('/v1/question-bank/questions', {
      user: methodist,
      json: { moduleId, ...content({ prompt: 'Once' }) },
      headers: { 'idempotency-key': 'same' },
    })
  const [first, second] = [await send(), await send()]
  expect(await second.json()).toEqual(await first.json())
  expect((await list({ search: 'Once' })).total).toBe(1)
})

test('a set is published whole or not at all', async () => {
  const input = setInput()
  input.questions[1] = { ...own(), explanation: null }
  const set = await call<QuestionSet>('POST', '/sets', input, 201)
  const [first = '', second = ''] = idsOf(set)
  expect(await publish(first)).toEqual({
    publishedIds: [],
    refused: [{ questionId: second, problems: ['explanation_missing'] }],
  })
  await bulk('edit', [first], { changes: { difficulty: 'hard' } })
  await call('PUT', `/sets/${set.id}`, {
    ...setInput(),
    questions: set.questions.map(ownOf).map((q) => ({ ...q, explanation: 'Because' })),
  })
  expect((await publish(first)).publishedIds.toSorted()).toEqual([first, second].toSorted())
})

test('changing the shared options opens a draft for every question of the set', async () => {
  const set = await newSet()
  await publish(...idsOf(set))
  const items = set.questions.map(ownOf)

  const oneChanged = await call<QuestionSet>('PUT', `/sets/${set.id}`, {
    ...setInput(),
    questions: items.map((item, i) => (i === 0 ? { ...item, prompt: 'New' } : item)),
  })
  expect(oneChanged.questions.map(({ current }) => current.versionNumber)).toEqual([2, 1])

  const newOptions = [...options, { key: 'C', text: 'blue' }]
  const allChanged = await call<QuestionSet>('PUT', `/sets/${set.id}`, {
    ...setInput(),
    options: newOptions,
    questions: items,
  })
  for (const { current, status } of allChanged.questions) {
    expect(current).toMatchObject({ versionNumber: 2, options: newOptions, publishedAt: null })
    expect(status).toBe('published')
  }
})

test('a set loses a draft question but never a published one', async () => {
  const set = await newSet()
  const [first, second] = set.questions.map(ownOf)
  const save = (questions: unknown[], status = 200) =>
    call<QuestionSet>('PUT', `/sets/${set.id}`, { ...setInput(), questions }, status)

  const added = await save([second, first, { ...own(), prompt: 'Third' }])
  expect(added.questions.map(({ current }) => current.prompt)).toEqual(['Second', 'First', 'Third'])
  expect((await save([first, second])).questions).toHaveLength(2)

  await db
    .insert(schema.decks)
    .values({ title: 'Deck', moduleId })
    .returning()
    .then(([deck]) =>
      db.insert(schema.cards).values({ deckId: deck?.id ?? '', questionId: second?.id }),
    )
  expect(await save([first], 409)).toMatchObject(refusal('question_in_use'))
  await publish(...idsOf(set))
  expect(await save([first], 409)).toMatchObject(refusal('set_question_published'))
  await save([first, first], 404)
  await save([first, second, { ...own(), id: unknownId }], 404)
  expect(await call('PUT', `/questions/${first?.id}`, content(), 409)).toMatchObject(
    refusal('question_in_set'),
  )
})

test('naming one question of a set archives, restores, groups and tags all of it', async () => {
  const set = await newSet()
  const all = idsOf(set).toSorted()
  const [first = ''] = all
  await publish(first)

  expect((await bulk('archive', [first])).questionIds.toSorted()).toEqual(all)
  expect((await list({ moduleId })).total).toBe(0)
  expect(await call('PUT', `/sets/${set.id}`, setInput(), 409)).toMatchObject(
    refusal('question_archived'),
  )
  expect((await publish(first)).refused).toHaveLength(2)
  await bulk('restore', [first])
  expect((await list({ status: 'published' })).total).toBe(2)

  const collection = await call<{ id: string }>(
    'POST',
    '/collections',
    { name: 'Group', moduleId },
    201,
  )
  await bulk('group', [first], { collectionId: collection.id })
  expect((await list({ collectionId: collection.id })).total).toBe(2)
  await call('PATCH', `/collections/${collection.id}`, { name: 'Renamed' })
  expect(await call('GET', '/collections')).toMatchObject({ items: [{ name: 'Renamed' }] })
  await call('DELETE', `/collections/${collection.id}`, undefined, 204)
  expect((await get(first)).collectionId).toBeNull()
  await bulk('group', [first], { collectionId: collection.id }, 422)

  await bulk('tag', [first], { add: ['verbs', 'verbs'] })
  const { items } = await call<{ items: { id: string; questionCount: number }[] }>('GET', '/tags')
  expect(items).toMatchObject([{ name: 'verbs', questionCount: 2 }])
  const tagId = items[0]?.id ?? ''
  expect((await list({ tagId })).total).toBe(2)
  await bulk('tag', [first], { remove: [tagId] })
  expect(await call('GET', '/tags')).toEqual({ items: [] })
})

test('a move keeps a set whole and published, with its open draft on top', async () => {
  const set = await newSet()
  const [first = ''] = idsOf(set)
  await publish(first)
  const { id: collectionId } = await call<{ id: string }>(
    'POST',
    '/collections',
    { name: 'Old module', moduleId },
    201,
  )
  await bulk('group', [first], { collectionId })
  const [a, b] = set.questions.map(ownOf)
  await call('PUT', `/sets/${set.id}`, {
    ...setInput(),
    questions: [{ ...a, prompt: 'Open draft' }, b],
  })

  expect(await bulk('move', [first], { moduleId: otherModuleId, topicId }, 422)).toMatchObject(
    refusal('topic_not_in_module'),
  )
  await bulk('move', [first], { moduleId: otherModuleId, topicId: otherTopicId })

  const moved = await call<QuestionSet>('GET', `/sets/${set.id}`)
  expect(moved.moduleId).toBe(otherModuleId)
  for (const question of moved.questions) {
    expect(question).toMatchObject({
      moduleId: otherModuleId,
      collectionId: null,
      status: 'published',
      current: { topicId: otherTopicId },
    })
  }
  const { versions, publishedVersionId } = await get(first)
  expect(versions.map((v) => [v.versionNumber, v.prompt, v.topicId])).toEqual([
    [3, 'Open draft', otherTopicId],
    [2, 'First', otherTopicId],
    [1, 'First', topicId],
  ])
  expect(versions[1]?.id).toBe(publishedVersionId)
  expect(await bulk('group', [first], { collectionId }, 422)).toMatchObject(
    refusal('collection_not_in_module'),
  )
})

test('copies are new drafts in the order given, and a set is copied into a new set', async () => {
  const set = await newSet()
  const single = await newQuestion({ prompt: 'Single' })
  await bulk('tag', [single.id], { add: ['copied'] })
  await publish(single.id)
  const [, second = ''] = idsOf(set)

  const { questionIds } = await bulk('copy', [single.id, second], {}, 201)
  const copies = await Promise.all(questionIds.map(get))
  expect(copies.map(({ current }) => current.prompt)).toEqual(['Single', 'First', 'Second'])
  expect(copies.map(({ status }) => status)).toEqual(['draft', 'draft', 'draft'])
  expect(copies[0]?.tags).toMatchObject([{ name: 'copied' }])
  expect(copies[1]?.setId).toBe(copies[2]?.setId)
  expect(copies[1]?.setId).not.toBe(set.id)
})

test('a bulk edit changes the named fields only', async () => {
  const one = await newQuestion({ prompt: 'One' })
  const two = await newQuestion({ prompt: 'Two' })
  await publish(one.id)
  await bulk('edit', [one.id, two.id], { changes: { difficulty: 'hard' } })
  expect((await get(one.id)).current).toMatchObject({
    prompt: 'One',
    difficulty: 'hard',
    versionNumber: 2,
  })
  expect((await get(two.id)).current).toMatchObject({ difficulty: 'hard', versionNumber: 1 })
  await bulk('edit', [one.id], { changes: { topicId: otherTopicId } }, 422)
  await bulk('edit', [one.id], { changes: {} }, 400)
})

test('questions are found by text, filtered, sorted and paged', async () => {
  await newQuestion({ prompt: 'Banana 100%' })
  await newQuestion({ prompt: 'Apple', difficulty: 'hard' })
  await newQuestion({
    prompt: 'Cherry',
    difficulty: null,
    options: [{ key: 'B', text: 'Hidden word' }],
  })
  const set = await newSet()
  const prompts = async (query: Record<string, string>) =>
    (await list(query)).items.map(({ current }) => current.prompt)

  expect(await prompts({ search: '100%' })).toEqual(['Banana 100%'])
  expect(await prompts({ search: 'hidden' })).toEqual(['Cherry'])
  expect(await prompts({ search: 'text' })).toEqual([])
  expect(await prompts({ search: 'match the' })).toEqual(['First', 'Second'])
  expect(await prompts({ difficulty: 'hard' })).toEqual(['Apple'])
  expect(await prompts({ type: 'matching', topicId })).toEqual(['First', 'Second'])
  expect(await prompts({ moduleId: otherModuleId })).toEqual([])
  expect((await prompts({ sort: 'difficulty', order: 'desc' })).at(0)).toBe('Apple')
  expect((await prompts({ sort: 'difficulty', order: 'desc' })).at(-1)).toBe('Cherry')

  const page = await list({ sort: 'prompt', order: 'asc', limit: '2', offset: '1' })
  expect(page.items.map(({ current }) => current.prompt)).toEqual(['Banana 100%', 'Cherry'])
  expect(page.total).toBe(3 + set.questions.length)
})
