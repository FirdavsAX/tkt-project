import { z } from 'zod'

/** Codes this module adds to the common ones. */
export const catalogErrorCodes = [
  /** Another course or module of the same course has this slug. */
  'slug_taken',
  /** The module already has a topic with this title. */
  'topic_title_taken',
  /** The list changed since it was read, so it must be read again before ordering it. */
  'order_outdated',
  /** The topic belongs to another module or does not exist. */
  'topic_not_in_module',
  'resource_not_found',
  'file_storage_off',
  /** The lesson has no draft and is already published. */
  'nothing_to_publish',
  /** The file link is wrong or its time is over. Ask for a new one. */
  'file_link_expired',
] as const

export type CatalogErrorCode = (typeof catalogErrorCodes)[number]

// PostgreSQL returns lower case, so IDs are compared in lower case too.
const id = z.uuid().toLowerCase()
const title = z.string().trim().min(1).max(200)
const description = z.string().trim().min(1).max(2000).nullable()
const slug = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
const masteryPercent = z.number().int().min(1).max(100)

const unique = (ids: string[]) => new Set(ids).size === ids.length

export const lessonStatusSchema = z.enum(['draft', 'published', 'archived'])
export type LessonStatus = z.infer<typeof lessonStatusSchema>

export const videoSchema = z.object({
  provider: z.enum(['youtube']),
  /** The provider's own video ID, not a link. */
  key: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
})
export type Video = z.infer<typeof videoSchema>

export const glossaryEntrySchema = z.object({
  term: z.string().trim().min(1).max(200),
  definition: z.string().trim().min(1).max(2000),
})

export const resourceSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
})
export type Resource = z.infer<typeof resourceSchema>

// Paths

export const courseParamsSchema = z.object({ courseId: id })
export const moduleParamsSchema = z.object({ moduleId: id })
export const topicParamsSchema = z.object({ topicId: id })
export const lessonParamsSchema = z.object({ lessonId: id })
export const resourceParamsSchema = z.object({ resourceId: id })
export const lessonResourceParamsSchema = lessonParamsSchema.extend({ resourceId: id })

// Courses, modules and topics

const moduleSummarySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  /** Whether the user may open the paid content. Lessons and videos are open either way. */
  hasAccess: z.boolean(),
})

export const courseListSchema = z.object({
  courses: z.array(
    z.object({
      id: z.uuid(),
      slug: z.string(),
      title: z.string(),
      description: z.string().nullable(),
      modules: z.array(moduleSummarySchema),
    }),
  ),
})
export type CourseList = z.infer<typeof courseListSchema>

export const topicSchema = z.object({ id: z.uuid(), title: z.string() })
export type Topic = z.infer<typeof topicSchema>

export const topicListSchema = z.object({ topics: z.array(topicSchema) })

export const moduleDetailSchema = moduleSummarySchema.extend({
  courseId: z.uuid(),
  topics: z.array(topicSchema),
  /** Published lessons in the order the methodist chose. */
  lessons: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      topicId: z.uuid().nullable(),
      masteryPercent: z.number().int(),
      hasVideo: z.boolean(),
    }),
  ),
})
export type ModuleDetail = z.infer<typeof moduleDetailSchema>

export const createdSchema = z.object({ id: z.uuid() })

export const createCourseSchema = z.object({ slug, title, description: description.default(null) })
export const updateCourseSchema = z.object({
  title: title.optional(),
  description: description.optional(),
})
export const createModuleSchema = createCourseSchema
export const updateModuleSchema = updateCourseSchema
export const topicInputSchema = z.object({ title })

/** Every ID of the list, in the new order. */
export const orderSchema = z.object({
  ids: z.array(id).min(1).max(500).refine(unique, 'IDs must not repeat'),
})

// Lessons

/** What only a student with access to the module receives. */
const paidLessonContentSchema = z.object({
  /** Markdown. HTML inside it must be shown as text, never run. */
  explanation: z.string().nullable(),
  glossary: z.array(glossaryEntrySchema),
  resources: z.array(resourceSchema),
})

export const lessonViewSchema = z.object({
  id: z.uuid(),
  versionId: z.uuid(),
  moduleId: z.uuid(),
  title: z.string(),
  topicId: z.uuid().nullable(),
  masteryPercent: z.number().int(),
  /** Free for everyone who is signed in. */
  video: videoSchema.nullable(),
  /** Null when the module is not open for the user. */
  paidContent: paidLessonContentSchema.nullable(),
})
export type LessonView = z.infer<typeof lessonViewSchema>

export const lessonContentSchema = z.object({
  title,
  topicId: id.nullable(),
  video: videoSchema.nullable(),
  explanation: z.string().max(100_000).nullable(),
  glossary: z.array(glossaryEntrySchema).max(300),
  /** Uploaded files in the order they are shown. */
  resourceIds: z.array(id).max(50).refine(unique, 'IDs must not repeat'),
})
export type LessonContent = z.infer<typeof lessonContentSchema>

export const createLessonSchema = z.object({ title, masteryPercent })
export const updateLessonSchema = z.object({ masteryPercent })

export const studioLessonListSchema = z.object({
  lessons: z.array(
    z.object({
      id: z.uuid(),
      status: lessonStatusSchema,
      /** The draft's title when there is one, otherwise the published title. */
      title: z.string(),
      masteryPercent: z.number().int(),
      hasDraft: z.boolean(),
    }),
  ),
})
export type StudioLessonList = z.infer<typeof studioLessonListSchema>

const lessonVersionSchema = z.object({
  id: z.uuid(),
  versionNumber: z.number().int(),
  title: z.string(),
  topicId: z.uuid().nullable(),
  video: videoSchema.nullable(),
  explanation: z.string().nullable(),
  glossary: z.array(glossaryEntrySchema),
  resources: z.array(resourceSchema),
})

export const studioLessonSchema = z.object({
  id: z.uuid(),
  moduleId: z.uuid(),
  status: lessonStatusSchema,
  masteryPercent: z.number().int(),
  /** Saved changes that students do not see yet. */
  draft: lessonVersionSchema.nullable(),
  /** The last published version. Students see it only while `status` is `published`. */
  published: lessonVersionSchema.nullable(),
  /** Every published version, newest first. */
  history: z.array(
    z.object({
      id: z.uuid(),
      versionNumber: z.number().int(),
      title: z.string(),
      publishedAt: z.iso.datetime(),
    }),
  ),
})
export type StudioLesson = z.infer<typeof studioLessonSchema>

/** Without `versionId` the preview shows the draft, or the published version if there is none. */
export const previewQuerySchema = z.object({ versionId: id.optional() })

// Files

export const maxResourceBytes = 50 * 1024 * 1024

export const resourceContentTypes = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'image/png',
  'image/jpeg',
  'audio/mpeg',
  'audio/mp4',
] as const

/** The file itself is the request body. */
export const uploadHeadersSchema = z.object({
  'content-type': z.enum(resourceContentTypes),
  'content-length': z.coerce.number().int().min(1).max(maxResourceBytes),
})
export const uploadQuerySchema = z.object({
  title,
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    // Control characters and path separators have no place in a file name.
    .regex(/^[^\p{Cc}\p{Cs}/\\]+$/u),
})

/** Opens the file without a sign-in until `expiresAt`. */
export const fileLinkSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() })
export type FileLink = z.infer<typeof fileLinkSchema>

export const fileLinkQuerySchema = z.object({
  /** Unix time in seconds. */
  expires: z.coerce.number().int().positive(),
  signature: z.string().max(100),
})
