import type { FileLink, Resource } from '@exam-prep/contracts/catalog'
import { eq } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import type { Env } from '../../../env'
import { signFileLink } from '../domain/file-link'
import { catalogError } from './errors'

const { resources } = schema

export async function saveResource(
  { env, db }: { env: Env; db: Database },
  file: { title: string; fileName: string; contentType: string; body: ReadableStream },
  userId: string,
): Promise<Resource> {
  const bucket = env.FILES
  if (!bucket) throw catalogError(409, 'file_storage_off', 'File storage is not switched on')
  const id = crypto.randomUUID()
  const objectKey = `resources/${id}`
  const { title, fileName, contentType, body } = file
  const stored = await bucket.put(objectKey, body, { httpMetadata: { contentType } })
  try {
    const saved = { id, title, fileName, contentType, sizeBytes: stored.size }
    await db.insert(resources).values({ ...saved, objectKey, createdBy: userId })
    return saved
  } catch (error) {
    await bucket.delete(objectKey)
    throw error
  }
}

export async function findResource(db: Database, resourceId: string) {
  const [resource] = await db.select().from(resources).where(eq(resources.id, resourceId))
  if (!resource) throw notFound()
  return resource
}

/** Check access before calling it: whoever has the link can open the file until it expires. */
export async function createFileLink(
  env: Env,
  requestUrl: string,
  resourceId: string,
): Promise<FileLink> {
  const { expires, signature } = await signFileLink(env.FILE_LINK_SECRET, resourceId, new Date())
  const url = new URL(`/v1/catalog/files/${resourceId}`, requestUrl)
  url.search = new URLSearchParams({ expires: String(expires), signature }).toString()
  return { url: url.href, expiresAt: new Date(expires * 1000).toISOString() }
}

/** Always a download, so a file can never run as a page of this address. */
export function fileHeaders(resource: {
  fileName: string
  contentType: string
}): Record<string, string> {
  const encoded = encodeURIComponent(resource.fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return {
    'content-type': resource.contentType,
    'content-disposition': `attachment; filename*=UTF-8''${encoded}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, no-store',
  }
}
