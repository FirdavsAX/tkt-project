import { z } from 'zod'

/** Codes the question bank adds to the common ones. */
export const questionBankErrorCodes = [
  'module_not_found',
  'topic_not_in_module',
  'source_not_found',
  'collection_not_found',
  'collection_not_in_module',
  'question_archived',
  'question_in_set',
  'question_in_use',
  'set_question_published',
] as const

export type QuestionBankErrorCode = (typeof questionBankErrorCodes)[number]

/** What a draft still lacks before it can be published. */
export const publishProblems = [
  'archived',
  'prompt_missing',
  'instruction_missing',
  'options_incomplete',
  'option_keys_repeated',
  'correct_option_missing',
  'explanation_missing',
  'topic_missing',
  'topic_not_in_module',
  'difficulty_missing',
  'source_missing',
] as const

export type PublishProblem = (typeof publishProblems)[number]

export const questionTypeSchema = z.enum(['multiple_choice', 'matching'])
export const difficultySchema = z.enum(['easy', 'medium', 'hard'])
export const questionStatusSchema = z.enum(['draft', 'published', 'archived'])

const longText = z.string().trim().max(5000)

export const questionOptionSchema = z.object({
  key: z.string().trim().min(1).max(5),
  text: z.string().trim().max(1000),
})

const optionsSchema = z
  .array(questionOptionSchema)
  .max(26)
  .refine((options) => new Set(options.map((option) => option.key)).size === options.length, {
    message: 'Option keys must differ',
  })

/** The part each question has of its own. A draft may leave the nullable fields empty. */
const ownContentSchema = z.object({
  prompt: longText.min(1),
  correctOptionKey: z.string().trim().nullable(),
  explanation: longText.nullable(),
  topicId: z.uuid().nullable(),
  difficulty: difficultySchema.nullable(),
  isOriginal: z.boolean(),
  sourceId: z.uuid().nullable(),
})

const hasOption = (options: { key: string }[], key: string | null) =>
  key === null || options.some((option) => option.key === key)

const multipleChoiceShape = ownContentSchema.extend({
  instruction: longText.nullable(),
  options: optionsSchema,
})

const correctOption = {
  message: 'The correct option must be one of the options',
  path: ['correctOptionKey'],
}

export const updateQuestionSchema = multipleChoiceShape.refine(
  (question) => hasOption(question.options, question.correctOptionKey),
  correctOption,
)

export const createQuestionSchema = multipleChoiceShape
  .extend({ moduleId: z.uuid() })
  .refine((question) => hasOption(question.options, question.correctOptionKey), correctOption)

const setShape = z.object({ instruction: longText, options: optionsSchema })

const setHasOptions = (set: {
  options: { key: string }[]
  questions: { correctOptionKey: string | null }[]
}) => set.questions.every((question) => hasOption(set.options, question.correctOptionKey))

const setCorrectOption = { ...correctOption, path: ['questions'] }

export const createQuestionSetSchema = setShape
  .extend({ moduleId: z.uuid(), questions: z.array(ownContentSchema).min(1).max(50) })
  .refine(setHasOptions, setCorrectOption)

/**
 * Replaces the whole set, in the order given. A question without `id` is new. A question left out is
 * deleted, which only works while it has never been published.
 */
export const updateQuestionSetSchema = setShape
  .extend({
    questions: z
      .array(ownContentSchema.extend({ id: z.uuid().optional() }))
      .min(1)
      .max(50),
  })
  .refine(setHasOptions, setCorrectOption)

export const sourceSchema = z.object({
  id: z.uuid(),
  title: z.string().nullable(),
  author: z.string().nullable(),
  url: z.string().nullable(),
})

export const sourceListSchema = z.object({ items: z.array(sourceSchema) })

export const createSourceSchema = z
  .object({
    title: z.string().trim().min(1).max(500).nullable(),
    author: z.string().trim().min(1).max(500).nullable(),
    url: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullable(),
  })
  .refine((source) => source.title !== null || source.author !== null, {
    message: 'Name the title or the author',
  })

export const tagSchema = z.object({ id: z.uuid(), name: z.string() })

/** Only tags in use. A tag appears when a question first gets it. */
export const tagListSchema = z.object({
  items: z.array(tagSchema.extend({ questionCount: z.number().int() })),
})

export const collectionInputSchema = z.object({ name: z.string().trim().min(1).max(200) })

/** Without a module the collection takes questions of any module. */
export const createCollectionSchema = collectionInputSchema.extend({
  moduleId: z.uuid().nullable(),
})

export const collectionSchema = z.object({
  id: z.uuid(),
  moduleId: z.uuid().nullable(),
  name: z.string(),
})

export const collectionListSchema = z.object({ items: z.array(collectionSchema) })

export const questionVersionSchema = z.object({
  id: z.uuid(),
  versionNumber: z.number().int(),
  instruction: z.string().nullable(),
  prompt: z.string(),
  options: z.array(z.object({ key: z.string(), text: z.string() })),
  correctOptionKey: z.string().nullable(),
  explanation: z.string().nullable(),
  topicId: z.uuid().nullable(),
  difficulty: difficultySchema.nullable(),
  isOriginal: z.boolean(),
  source: sourceSchema.nullable(),
  publishedAt: z.iso.datetime().nullable(),
})

export const questionSchema = z.object({
  id: z.uuid(),
  type: questionTypeSchema,
  moduleId: z.uuid(),
  collectionId: z.uuid().nullable(),
  /** Matching questions with the same set share its instruction and options. */
  setId: z.uuid().nullable(),
  setPosition: z.number().int(),
  status: questionStatusSchema,
  publishedVersionId: z.uuid().nullable(),
  /** The newest version: the draft when there is one, otherwise the published version. */
  current: questionVersionSchema,
  tags: z.array(tagSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})

export const questionDetailSchema = questionSchema.extend({
  /** Newest first. */
  versions: z.array(questionVersionSchema),
})

export const questionSetSchema = z.object({
  id: z.uuid(),
  moduleId: z.uuid(),
  instruction: z.string(),
  options: z.array(z.object({ key: z.string(), text: z.string() })),
  questions: z.array(questionSchema),
})

export const questionListQuerySchema = z.object({
  /** Looks in the prompt, instruction and options of the newest version. */
  search: z.string().trim().max(200).optional(),
  moduleId: z.uuid().optional(),
  topicId: z.uuid().optional(),
  collectionId: z.uuid().optional(),
  tagId: z.uuid().optional(),
  sourceId: z.uuid().optional(),
  type: questionTypeSchema.optional(),
  difficulty: difficultySchema.optional(),
  /** Archived questions are listed only when asked for. */
  status: questionStatusSchema.optional(),
  sort: z.enum(['updatedAt', 'createdAt', 'prompt', 'difficulty']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export const questionListSchema = z.object({
  items: z.array(questionSchema),
  total: z.number().int(),
})

/** Every bulk action treats a set as one: naming one of its questions means all of them. */
export const questionIdsSchema = z.object({ questionIds: z.array(z.uuid()).min(1).max(100) })

/** The questions that the action covered, including the rest of their sets. */
export const affectedQuestionsSchema = z.object({ questionIds: z.array(z.uuid()) })

/** A published question gets a new draft. */
export const editQuestionsSchema = questionIdsSchema.extend({
  changes: ownContentSchema
    .pick({ topicId: true, difficulty: true, isOriginal: true, sourceId: true })
    .partial()
    .refine((changes) => Object.keys(changes).length > 0, { message: 'Name a change' }),
})

/** The topic is in the new module. Published questions stay published there. */
export const moveQuestionsSchema = questionIdsSchema.extend({
  moduleId: z.uuid(),
  topicId: z.uuid(),
})

/** `null` takes the questions out of their collection. */
export const groupQuestionsSchema = questionIdsSchema.extend({
  collectionId: z.uuid().nullable(),
})

export const tagQuestionsSchema = questionIdsSchema
  .extend({
    add: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
    /** Tag IDs. */
    remove: z.array(z.uuid()).max(20).default([]),
  })
  .refine((input) => input.add.length + input.remove.length > 0, { message: 'Name a tag' })

/** A set is published whole or not at all. Other questions do not wait for a refused one. */
export const publishResultSchema = z.object({
  publishedIds: z.array(z.uuid()),
  refused: z.array(z.object({ questionId: z.uuid(), problems: z.array(z.enum(publishProblems)) })),
})

export type CreateQuestion = z.infer<typeof createQuestionSchema>
export type UpdateQuestion = z.infer<typeof updateQuestionSchema>
export type CreateQuestionSet = z.infer<typeof createQuestionSetSchema>
export type UpdateQuestionSet = z.infer<typeof updateQuestionSetSchema>
export type CreateSource = z.infer<typeof createSourceSchema>
export type EditQuestions = z.infer<typeof editQuestionsSchema>
export type Question = z.infer<typeof questionSchema>
export type QuestionDetail = z.infer<typeof questionDetailSchema>
export type QuestionSet = z.infer<typeof questionSetSchema>
export type QuestionVersion = z.infer<typeof questionVersionSchema>
export type QuestionListQuery = z.infer<typeof questionListQuerySchema>
export type PublishResult = z.infer<typeof publishResultSchema>
