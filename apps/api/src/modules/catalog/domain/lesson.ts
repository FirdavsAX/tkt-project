import type { LessonStatus } from '@exam-prep/contracts/catalog'

export interface LessonState {
  status: LessonStatus
  draftVersionId: string | null
  publishedVersionId: string | null
}

export type PublishPlan =
  | { kind: 'publish_draft'; versionId: string }
  /** An archived lesson without a draft comes back with the version students saw before. */
  | { kind: 'restore'; versionId: string }
  | { kind: 'nothing_to_publish' }

export function planPublish(lesson: LessonState): PublishPlan {
  if (lesson.draftVersionId) return { kind: 'publish_draft', versionId: lesson.draftVersionId }
  if (lesson.status === 'archived' && lesson.publishedVersionId) {
    return { kind: 'restore', versionId: lesson.publishedVersionId }
  }
  return { kind: 'nothing_to_publish' }
}

/** An order is accepted only when it names every current item once, so a new item is never lost. */
export function isCompleteOrder(current: readonly string[], ordered: readonly string[]) {
  const expected = new Set(current)
  return (
    ordered.length === expected.size &&
    new Set(ordered).size === ordered.length &&
    ordered.every((id) => expected.has(id))
  )
}
