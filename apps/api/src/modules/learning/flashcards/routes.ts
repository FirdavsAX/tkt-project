import { createdSchema } from '@exam-prep/contracts/catalog'
import { idempotencyHeadersSchema } from '@exam-prep/contracts/common'
import {
  cardInputSchema,
  cardOrderSchema,
  cardParamsSchema,
  cardScheduleSchema,
  createDeckSchema,
  deckInputSchema,
  deckListQuerySchema,
  deckListSchema,
  deckParamsSchema,
  deckSchema,
  dueCardsQuerySchema,
  dueCardsSchema,
  reviewCardSchema,
  studioDeckListQuerySchema,
  studioDeckListSchema,
  studioDeckSchema,
} from '@exam-prep/contracts/learning-flashcards'
import type { z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import { currentUser } from '../../../core/guards'
import { runOnce } from '../../../core/idempotency'
import { apiRoute, type RouteRules } from '../../../core/route'
import { type AppEnv, createRouter } from '../../../module'
import {
  addCard,
  archiveCard,
  archiveDeck,
  createDeck,
  listStudioDecks,
  orderCards,
  publishDeck,
  readStudioDeck,
  updateCard,
  updateDeck,
} from './decks'
import { listDecks, listDueCards, readDeck, saveReview } from './study'

const student = { auth: 'user' } satisfies RouteRules
const read = { auth: ['methodist', 'admin'] } satisfies RouteRules
const change = { ...read, checkSession: true } satisfies RouteRules

const json = <T extends z.ZodType>(schema: T) => ({ content: { 'application/json': { schema } } })
const body = <T extends z.ZodType>(schema: T) => ({ required: true as const, ...json(schema) })
const ok = <T extends z.ZodType>(description: string, schema: T) => ({
  200: { description, ...json(schema) },
})
const created = { 201: { description: 'Created', ...json(createdSchema) } }
const saved = { 204: { description: 'Saved' } }

const openModules = (c: Context<AppEnv>) =>
  c.var.services.access.openModuleIds(c.var.db, currentUser(c).id)

export const flashcardRoutes = createRouter()

// Students

flashcardRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/decks',
    request: { query: deckListQuerySchema },
    responses: ok('Published decks of the module, without their cards', deckListSchema),
  }),
  async (c) => {
    const query = c.req.valid('query')
    return c.json(await listDecks(c.var.db, currentUser(c).id, await openModules(c), query), 200)
  },
)

flashcardRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/decks/{deckId}',
    request: { params: deckParamsSchema },
    responses: ok('The deck with its cards. Needs access to the module', deckSchema),
  }),
  async (c) => {
    const { deckId } = c.req.valid('param')
    return c.json(await readDeck(c.var.db, currentUser(c).id, await openModules(c), deckId), 200)
  },
)

flashcardRoutes.openapi(
  apiRoute(student, {
    method: 'get',
    path: '/cards/due',
    request: { query: dueCardsQuerySchema },
    responses: ok('Cards to repeat now, from open modules', dueCardsSchema),
  }),
  async (c) => {
    const query = c.req.valid('query')
    return c.json(await listDueCards(c.var.db, currentUser(c).id, await openModules(c), query), 200)
  },
)

flashcardRoutes.openapi(
  apiRoute(student, {
    method: 'post',
    path: '/cards/{cardId}/reviews',
    request: {
      headers: idempotencyHeadersSchema,
      params: cardParamsSchema,
      body: body(reviewCardSchema),
    },
    responses: ok('When the card comes back', cardScheduleSchema),
  }),
  async (c) => {
    const { cardId } = c.req.valid('param')
    const { rating } = c.req.valid('json')
    const open = await openModules(c)
    const result = await runOnce(c, 'learning.review_card', async (tx) => ({
      status: 200,
      body: await saveReview(tx, currentUser(c).id, open, cardId, rating),
    }))
    return c.json(result.body, result.status)
  },
)

// Studio

flashcardRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/decks',
    request: { query: studioDeckListQuerySchema },
    responses: ok('Decks of the module, last changed first', studioDeckListSchema),
  }),
  async (c) => c.json({ decks: await listStudioDecks(c.var.db, c.req.valid('query')) }, 200),
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/decks',
    request: { headers: idempotencyHeadersSchema, body: body(createDeckSchema) },
    responses: created,
  }),
  async (c) => {
    const input = c.req.valid('json')
    const result = await runOnce(c, 'learning.create_deck', async (tx) => ({
      status: 201,
      body: await createDeck(tx, input, currentUser(c).id),
    }))
    return c.json(result.body, result.status)
  },
)

flashcardRoutes.openapi(
  apiRoute(read, {
    method: 'get',
    path: '/studio/decks/{deckId}',
    request: { params: deckParamsSchema },
    responses: ok('The deck with its cards', studioDeckSchema),
  }),
  async (c) => c.json(await readStudioDeck(c.var.db, c.req.valid('param').deckId), 200),
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/studio/decks/{deckId}',
    description: 'Decks have no versions: students see every change at once',
    request: { params: deckParamsSchema, body: body(deckInputSchema) },
    responses: saved,
  }),
  async (c) => {
    await updateDeck(c.var.db, c.req.valid('param').deckId, c.req.valid('json'))
    return c.body(null, 204)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/decks/{deckId}/publish',
    description: 'Also brings back an archived deck',
    request: { params: deckParamsSchema },
    responses: { 204: { description: 'Published' } },
  }),
  async (c) => {
    await publishDeck(c.var.db, c.req.valid('param').deckId, currentUser(c).id)
    return c.body(null, 204)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/decks/{deckId}/archive',
    request: { params: deckParamsSchema },
    responses: { 204: { description: 'Archived' } },
  }),
  async (c) => {
    await archiveDeck(c.var.db, c.req.valid('param').deckId, currentUser(c).id)
    return c.body(null, 204)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/decks/{deckId}/cards',
    description: 'Adds the card at the end',
    request: {
      headers: idempotencyHeadersSchema,
      params: deckParamsSchema,
      body: body(cardInputSchema),
    },
    responses: created,
  }),
  async (c) => {
    const { deckId } = c.req.valid('param')
    const input = c.req.valid('json')
    const result = await runOnce(c, 'learning.add_card', async (tx) => ({
      status: 201,
      body: await addCard(tx, deckId, input),
    }))
    return c.json(result.body, result.status)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/studio/decks/{deckId}/card-order',
    request: { params: deckParamsSchema, body: body(cardOrderSchema) },
    responses: saved,
  }),
  async (c) => {
    await orderCards(c.var.db, c.req.valid('param').deckId, c.req.valid('json').ids)
    return c.body(null, 204)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'put',
    path: '/studio/cards/{cardId}',
    request: { params: cardParamsSchema, body: body(cardInputSchema) },
    responses: saved,
  }),
  async (c) => {
    await updateCard(c.var.db, c.req.valid('param').cardId, c.req.valid('json'))
    return c.body(null, 204)
  },
)

flashcardRoutes.openapi(
  apiRoute(change, {
    method: 'post',
    path: '/studio/cards/{cardId}/archive',
    description: 'Takes the card out of its deck',
    request: { params: cardParamsSchema },
    responses: { 204: { description: 'Archived' } },
  }),
  async (c) => {
    await archiveCard(c.var.db, c.req.valid('param').cardId)
    return c.body(null, 204)
  },
)
