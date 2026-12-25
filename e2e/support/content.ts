import { randomUUID } from 'node:crypto'
import type { Client } from './api'

/** Stands in every paid text, so a leak is found wherever it appears. */
export const paidMark = 'PAID-TEXT'
const fileText = `%PDF-1.4 ${paidMark}`

export const difficulties = ['easy', 'medium', 'hard'] as const

/** A module of its own with one of everything a student can open. Made by the methodist's API. */
export async function createModule(
  methodist: Client,
  admin: Client,
  { title, questions = 12, mockSize = 6 }: { title: string; questions?: number; mockSize?: number },
) {
  const { courses } = await methodist.ok('/v1/catalog/courses')
  const { id: moduleId } = await methodist.ok(
    `/v1/catalog/studio/courses/${courses[0].id}/modules`,
    { body: { slug: `m-${randomUUID().slice(0, 8)}`, title } },
  )
  const studio = `/v1/catalog/studio/modules/${moduleId}`
  const topics: string[] = []
  for (const name of ['Grammar', 'Lexis']) {
    topics.push((await methodist.ok(`${studio}/topics`, { body: { title: name } })).id)
  }

  const file = await methodist.ok(
    '/v1/catalog/studio/resources?title=Worksheet&fileName=worksheet.pdf',
    { body: new Blob([fileText]), headers: { 'content-type': 'application/pdf' } },
  )
  const lessonIds: string[] = []
  for (const lessonTitle of ['Parts of speech', 'Word formation']) {
    const { id } = await methodist.ok(`${studio}/lessons`, {
      body: { title: lessonTitle, masteryPercent: 70 },
    })
    await methodist.ok(`/v1/catalog/studio/lessons/${id}/draft`, {
      method: 'PUT',
      body: {
        title: lessonTitle,
        topicId: topics[0],
        video: { provider: 'youtube', key: 'dQw4w9WgXcQ' },
        explanation: `## ${paidMark}\n\nA noun names a thing.`,
        glossary: [{ term: 'Noun', definition: `${paidMark} a naming word` }],
        resourceIds: lessonIds.length === 0 ? [file.id] : [],
      },
    })
    await methodist.ok(`/v1/catalog/studio/lessons/${id}/publish`, { method: 'POST' })
    lessonIds.push(id)
  }

  // Option B is always right.
  const questionIds: string[] = []
  for (let number = 0; number < questions; number++) {
    const { id } = await methodist.ok('/v1/question-bank/questions', {
      body: {
        moduleId,
        instruction: null,
        prompt: `${paidMark} question ${number + 1} of ${title}`,
        options: ['A', 'B', 'C'].map((key) => ({ key, text: `Answer ${key}` })),
        correctOptionKey: 'B',
        explanation: `${paidMark} because B`,
        topicId: topics[number % 2],
        difficulty: difficulties[Math.floor(number / 2) % 3],
        isOriginal: true,
        sourceId: null,
      },
    })
    questionIds.push(id)
  }
  const { refused } = await methodist.ok('/v1/question-bank/questions/publish', {
    body: { questionIds },
  })
  if (refused.length > 0) throw new Error(`Not published: ${JSON.stringify(refused)}`)

  const createTest = async (kind: 'practice' | 'mock', content: object) => {
    const { id } = await methodist.ok('/v1/assessment/studio/assessments', {
      body: {
        moduleId,
        kind,
        lessonId: kind === 'practice' ? lessonIds[0] : null,
        content: {
          description: null,
          timeLimitMinutes: null,
          passScore: null,
          passPercent: null,
          attemptLimit: null,
          attemptWindowHours: null,
          blueprint: [],
          ...content,
        },
      },
    })
    const result = await methodist.ok(`/v1/assessment/studio/assessments/${id}/publish`, {
      method: 'POST',
    })
    if (!result.published) throw new Error(`Not published: ${JSON.stringify(result.problems)}`)
    return id as string
  }
  const practiceId = await createTest('practice', {
    title: `${title}: practice`,
    questionCount: 4,
    passPercent: 70,
    questionIds: questionIds.slice(0, 4),
  })
  const mockId = await createTest('mock', {
    title: `${title}: mock`,
    questionCount: mockSize,
    timeLimitMinutes: 80,
    passScore: Math.ceil(mockSize / 2),
    questionIds,
    blueprint: topics.flatMap((topicId) =>
      difficulties.map((difficulty) => ({ topicId, difficulty, questionCount: mockSize / 6 })),
    ),
  })

  const { id: deckId } = await methodist.ok('/v1/learning/studio/decks', {
    body: {
      moduleId,
      title: `${title}: cards`,
      description: null,
      topicId: null,
      lessonIds: [lessonIds[0]],
    },
  })
  for (const front of ['Noun', 'Verb']) {
    await methodist.ok(`/v1/learning/studio/decks/${deckId}/cards`, {
      body: { type: 'text', front: `${paidMark} ${front}`, back: `${paidMark} ${front} meaning` },
    })
  }
  await methodist.ok(`/v1/learning/studio/decks/${deckId}/publish`, { method: 'POST' })

  const { id: productId } = await admin.ok('/v1/commerce/products', {
    body: { name: title, isActive: true, moduleIds: [moduleId] },
  })
  return {
    title,
    moduleId,
    topics,
    lessonIds,
    fileId: file.id,
    questionIds,
    practiceId,
    mockId,
    deckId,
    productId,
  }
}

export type Content = Awaited<ReturnType<typeof createModule>>
