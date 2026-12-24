import { z } from '@hono/zod-openapi'
import type { RouteRules } from '../../../core/route'

/** Everything here shows correct answers, so students never call it. */
export const readRules = { auth: ['methodist', 'admin'] } satisfies RouteRules
export const writeRules = { ...readRules, checkSession: true } satisfies RouteRules

export const idParams = z.object({ id: z.uuid() })

export const jsonBody = <T extends z.ZodType>(schema: T) => ({
  required: true as const,
  content: { 'application/json': { schema } },
})

export const jsonResponse = <T extends z.ZodType>(description: string, schema: T) => ({
  description,
  content: { 'application/json': { schema } },
})
