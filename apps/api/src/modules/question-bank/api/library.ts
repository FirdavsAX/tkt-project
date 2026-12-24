import {
  collectionInputSchema,
  collectionListSchema,
  collectionSchema,
  createCollectionSchema,
  createSourceSchema,
  sourceListSchema,
  sourceSchema,
  tagListSchema,
} from '@exam-prep/contracts/question-bank'
import { apiRoute } from '../../../core/route'
import { createRouter } from '../../../module'
import {
  createCollection,
  createSource,
  deleteCollection,
  listCollections,
  listSources,
  listTags,
  renameCollection,
} from '../data/library'
import { idParams, jsonBody, jsonResponse, readRules, writeRules } from './shared'

export const libraryRoutes = createRouter()

libraryRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/tags',
    responses: { 200: jsonResponse('Tags in use', tagListSchema) },
  }),
  async (c) => c.json({ items: await listTags(c.var.db) }, 200),
)

libraryRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/sources',
    responses: { 200: jsonResponse('Every source', sourceListSchema) },
  }),
  async (c) => c.json({ items: await listSources(c.var.db) }, 200),
)

libraryRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/sources',
    request: { body: jsonBody(createSourceSchema) },
    responses: { 201: jsonResponse('The new source', sourceSchema) },
  }),
  async (c) => c.json(await createSource(c.var.db, c.req.valid('json')), 201),
)

libraryRoutes.openapi(
  apiRoute(readRules, {
    method: 'get',
    path: '/collections',
    responses: { 200: jsonResponse('Every collection', collectionListSchema) },
  }),
  async (c) => c.json({ items: await listCollections(c.var.db) }, 200),
)

libraryRoutes.openapi(
  apiRoute(writeRules, {
    method: 'post',
    path: '/collections',
    request: { body: jsonBody(createCollectionSchema) },
    responses: { 201: jsonResponse('The new collection', collectionSchema) },
  }),
  async (c) => c.json(await createCollection(c.var.db, c.req.valid('json')), 201),
)

libraryRoutes.openapi(
  apiRoute(writeRules, {
    method: 'patch',
    path: '/collections/{id}',
    request: { params: idParams, body: jsonBody(collectionInputSchema) },
    responses: { 200: jsonResponse('The renamed collection', collectionSchema) },
  }),
  async (c) => {
    const { name } = c.req.valid('json')
    return c.json(await renameCollection(c.var.db, c.req.valid('param').id, name), 200)
  },
)

libraryRoutes.openapi(
  apiRoute(writeRules, {
    method: 'delete',
    path: '/collections/{id}',
    request: { params: idParams },
    responses: { 204: { description: 'Deleted. Its questions stay in the bank' } },
  }),
  async (c) => {
    await c.var.db.transaction((tx) => deleteCollection(tx, c.req.valid('param').id))
    return c.body(null, 204)
  },
)
