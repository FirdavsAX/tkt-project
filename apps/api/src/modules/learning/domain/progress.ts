import type { Mastery, NextStep } from '@exam-prep/contracts/learning-progress'

/** Null when the lesson has no test and never had a result. */
export function masteryOf(
  masteryPercent: number,
  hasTest: boolean,
  bestPercent: number | null,
): Mastery | null {
  if (!hasTest && bestPercent === null) return null
  return {
    bestPercent,
    masteryPercent,
    isMastered: bestPercent !== null && bestPercent >= masteryPercent,
  }
}

export interface LessonState {
  id: string
  moduleId: string
  title: string
  startedAt: Date | null
  completedAt: Date | null
}

type Step<Type extends NextStep['type']> = Extract<NextStep, { type: Type }>

const latest = (lessons: LessonState[], time: 'startedAt' | 'completedAt') =>
  lessons.reduce<LessonState | undefined>((best, lesson) => {
    const value = lesson[time]
    return value && value > (best?.[time] ?? new Date(0)) ? lesson : best
  }, undefined)

const lessonStep = <Type extends 'continue_lesson' | 'start_lesson'>(
  type: Type,
  { id, moduleId, title }: LessonState,
) => ({ type, lessonId: id, moduleId, title })

/**
 * What the student could do next, the most useful first. `lessons` are in the course's order. The
 * new lesson is the one after the last finished lesson, so a student who chose another module stays
 * there, and earlier lessons come once nothing is left after it. Modules open for the student go
 * before the others, whose lessons have only a video for them.
 */
export function nextSteps(
  lessons: LessonState[],
  retake: Step<'retake_test'> | null,
  dueCount: number,
  open: ReadonlySet<string>,
): NextStep[] {
  const unfinished = latest(
    lessons.filter((lesson) => !lesson.completedAt),
    'startedAt',
  )
  const last = latest(lessons, 'completedAt')
  const after = last ? lessons.indexOf(last) + 1 : 0
  const unopened = [...lessons.slice(after), ...lessons.slice(0, after)].filter(
    (lesson) => !lesson.startedAt && !lesson.completedAt,
  )
  const fresh = unopened.find(({ moduleId }) => open.has(moduleId)) ?? unopened[0]
  return [
    ...(unfinished ? [lessonStep('continue_lesson', unfinished)] : []),
    ...(retake ? [retake] : []),
    ...(dueCount > 0 ? [{ type: 'review_cards' as const, dueCount }] : []),
    ...(fresh ? [lessonStep('start_lesson', fresh)] : []),
  ]
}
