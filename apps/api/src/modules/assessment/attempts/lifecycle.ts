import type { AttemptStatus, SaveAnswers } from '@exam-prep/contracts/assessment-attempts'
import { and, count, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { drawForAttempt } from '../authoring'
import { isPassed, nextAttemptAt } from '../domain/attempt'
import { isOverdue, isPublishedVersion, loadCurrentAttempts } from './current'
import { attemptError } from './errors'

const {
  answers,
  assessments,
  assessmentVersions,
  attemptQuestions,
  attempts,
  questionVersions,
  results,
  users,
} = schema

/** Requests for one attempt wait here, so no answer arrives while it is being graded. */
async function lockAttempt(tx: Database, userId: string, attemptId: string) {
  const [locked] = await tx
    .select({
      attempt: attempts,
      isOverdue,
      target: {
        passScore: assessmentVersions.passScore,
        passPercent: assessmentVersions.passPercent,
      },
    })
    .from(attempts)
    .innerJoin(assessmentVersions, eq(assessmentVersions.id, attempts.assessmentVersionId))
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
    .for('update', { of: attempts })
  if (!locked) throw notFound()
  return locked
}

type LockedAttempt = Awaited<ReturnType<typeof lockAttempt>>

/** Grades the saved answers against the versions the student saw. */
async function close(
  tx: Database,
  { attempt, target }: LockedAttempt,
  status: Exclude<AttemptStatus, 'in_progress'>,
) {
  const [points] = await tx
    .select({
      score: sql`count(*) filter (
        where ${answers.optionKey} = ${questionVersions.correctOptionKey}
      )`.mapWith(Number),
      maxScore: count(),
    })
    .from(attemptQuestions)
    .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
    .leftJoin(answers, eq(answers.attemptQuestionId, attemptQuestions.id))
    .where(eq(attemptQuestions.attemptId, attempt.id))
  if (!points) throw new Error('The attempt was not graded')
  const { score, maxScore } = points
  await tx
    .insert(results)
    .values({ attemptId: attempt.id, score, maxScore, passed: isPassed(target, score, maxScore) })
  await tx
    .update(attempts)
    .set({ status, closedAt: status === 'expired' ? attempt.deadlineAt : sql`now()` })
    .where(eq(attempts.id, attempt.id))
}

/** Locks the attempt and closes it if its time is over. */
async function settle(tx: Database, userId: string, attemptId: string) {
  const locked = await lockAttempt(tx, userId, attemptId)
  const isOpen = locked.attempt.status === 'in_progress'
  if (isOpen && locked.isOverdue) await close(tx, locked, 'expired')
  return { locked, isOpen: isOpen && !locked.isOverdue }
}

/** Closes the student's attempts whose time is over. No background job does it. */
export async function closeOverdue(db: Database, userId: string) {
  const overdue = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.status, 'in_progress'), isOverdue))
    .orderBy(attempts.id)
  for (const { id } of overdue) await db.transaction((tx) => settle(tx, userId, id))
}

/** Continues the open attempt or starts a new one. The caller has checked access. */
export async function startAttempt(tx: Database, userId: string, assessmentId: string) {
  // The student's starts wait for each other, so two of them cannot both pass the limit.
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update')
  await closeOverdue(tx, userId)
  const currentOf = await loadCurrentAttempts(tx, userId, [assessmentId])
  const { activeAttemptId, startedAt } = currentOf(assessmentId)
  if (activeAttemptId) return { attemptId: activeAttemptId, isNew: false }

  const [test] = await tx
    .select({ kind: assessments.kind, version: assessmentVersions })
    .from(assessments)
    .innerJoin(assessmentVersions, isPublishedVersion)
    .where(and(eq(assessments.id, assessmentId), eq(assessments.status, 'published')))
  if (!test) throw notFound()
  const { kind, version } = test
  if (nextAttemptAt(version, startedAt, new Date())) {
    throw attemptError(409, 'attempt_limit_reached', 'No attempt is left for now')
  }

  const drawn = await drawForAttempt(tx, version.id)
  const attemptId = crypto.randomUUID()
  await tx.insert(attempts).values({
    id: attemptId,
    userId,
    assessmentId,
    kind,
    assessmentVersionId: version.id,
    // `startedAt` is the same `now()`.
    deadlineAt:
      version.timeLimitMinutes === null
        ? null
        : sql`now() + make_interval(mins => ${version.timeLimitMinutes})`,
  })
  await tx.insert(attemptQuestions).values(
    drawn.map(({ version: { id: questionVersionId } }, position) => ({
      attemptId,
      questionVersionId,
      position,
    })),
  )
  return { attemptId, isNew: true }
}

export async function saveAnswers(
  db: Database,
  userId: string,
  attemptId: string,
  changes: SaveAnswers['answers'],
) {
  const isSaved = await db.transaction(async (tx) => {
    const { isOpen } = await settle(tx, userId, attemptId)
    if (!isOpen) return false

    const asked = await tx
      .select({ id: attemptQuestions.id, options: questionVersions.options })
      .from(attemptQuestions)
      .innerJoin(questionVersions, eq(questionVersions.id, attemptQuestions.questionVersionId))
      .where(
        and(
          eq(attemptQuestions.attemptId, attemptId),
          inArray(
            attemptQuestions.id,
            changes.map((change) => change.attemptQuestionId),
          ),
        ),
      )
    const optionsOf = new Map(asked.map(({ id, options }) => [id, options]))
    for (const { attemptQuestionId, optionKey } of changes) {
      const options = optionsOf.get(attemptQuestionId)
      if (!options) {
        throw attemptError(422, 'question_not_in_attempt', 'The attempt has no such question')
      }
      if (!options.some((option) => option.key === optionKey)) {
        throw attemptError(422, 'option_not_found', 'The question has no such option')
      }
    }
    await tx
      .insert(answers)
      .values(changes)
      .onConflictDoUpdate({
        target: answers.attemptQuestionId,
        set: { optionKey: sql`excluded.option_key`, savedAt: sql`now()` },
      })
    return true
  })
  // Thrown only now, because throwing above would also undo the closing of an overdue attempt.
  if (!isSaved) throw attemptError(409, 'attempt_closed', 'The attempt is closed')
}

/** Repeating it, or submitting too late, changes nothing. Returns whether this call submitted. */
export async function submitAttempt(db: Database, userId: string, attemptId: string) {
  return db.transaction(async (tx) => {
    const { locked, isOpen } = await settle(tx, userId, attemptId)
    if (isOpen) await close(tx, locked, 'submitted')
    return isOpen
  })
}
