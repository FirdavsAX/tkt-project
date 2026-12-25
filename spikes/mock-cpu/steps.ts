import { randomUUID } from 'node:crypto'
import type { Student } from './dataset'

export const stepNames = {
  health: 'Bo‘sh so‘rov (`/health`), taqqoslash uchun',
  start: 'Mockni boshlash',
  resume: 'Ochiq mockni qayta ochish',
  save1: '1 ta javobni saqlash',
  save80: '80 ta javobni birdan saqlash',
  submit: 'Topshirish va baholash',
  result: 'Natija va izohlarni ko‘rish',
} as const
export type Step = keyof typeof stepNames

/** Sends the request with this header, so its measurement can be found later. */
export const markHeader = 'x-spike'

export type Send = (step: Step, path: string, init: RequestInit) => Promise<Response>

type Attempt = {
  id: string
  status: string
  questions: { id: string; options: { key: string }[] }[]
}

/** One student takes the whole mock. The first request is the start, so a new Worker meets it cold. */
export async function takeMock(send: Send, assessmentId: string, { token }: Student) {
  const call = async (step: Step, method: string, path: string, json?: unknown) => {
    const response = await send(step, path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'idempotency-key': randomUUID(),
        ...(json !== undefined && { 'content-type': 'application/json' }),
      },
      ...(json !== undefined && { body: JSON.stringify(json) }),
    })
    const body = await response.text()
    if (!response.ok) throw new Error(`${step}: ${response.status} ${body.slice(0, 300)}`)
    return body ? JSON.parse(body) : undefined
  }

  const attempt: Attempt = await call(
    'start',
    'POST',
    `/v1/assessment/assessments/${assessmentId}/attempts`,
  )
  if (attempt.questions.length !== 80) {
    throw new Error(`Expected 80 questions, got ${attempt.questions.length}`)
  }
  const path = `/v1/assessment/attempts/${attempt.id}`
  const answers = attempt.questions.map(({ id }, index) => ({
    attemptQuestionId: id,
    optionKey: index % 3 === 0 ? 'A' : 'B',
  }))
  await call('save1', 'PUT', `${path}/answers`, { answers: answers.slice(0, 1) })
  await call('save80', 'PUT', `${path}/answers`, { answers })
  await call('resume', 'GET', path)
  const summary = await call('submit', 'POST', `${path}/submit`)
  if (summary.result.score !== 53) throw new Error(`Wrong score: ${summary.result.score}`)
  const result: Attempt = await call('result', 'GET', path)
  if (result.status !== 'submitted') throw new Error(`Wrong status: ${result.status}`)
  await send('health', '/health', {})
}
