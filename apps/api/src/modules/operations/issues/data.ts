import type { Issue, IssueStatus, IssueTarget } from '@exam-prep/contracts/issues'
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { schema } from '../../../db'
import { statusesBefore } from '../domain/issue-status'

const { issueReports, lessonVersions, questionVersions } = schema

/** Students see only published versions, so a draft is reported as missing. */
export async function isPublished(db: Database, { type, versionId }: IssueTarget) {
  const versions = type === 'lesson' ? lessonVersions : questionVersions
  const found = await db
    .select({ id: versions.id })
    .from(versions)
    .where(and(eq(versions.id, versionId), isNotNull(versions.publishedAt)))
  return found.length > 0
}

export async function createIssue(
  db: Database,
  issue: { userId: string; target: IssueTarget; message: string },
) {
  const { type, versionId } = issue.target
  const [created] = await db
    .insert(issueReports)
    .values({
      userId: issue.userId,
      message: issue.message,
      ...(type === 'lesson' ? { lessonVersionId: versionId } : { questionVersionId: versionId }),
    })
    .returning({ id: issueReports.id })
  if (!created) throw new Error('The issue report was not saved')
  return created
}

const selectIssues = (db: Database) =>
  db
    .select({ issue: issueReports, lesson: lessonVersions, question: questionVersions })
    .from(issueReports)
    .leftJoin(lessonVersions, eq(lessonVersions.id, issueReports.lessonVersionId))
    .leftJoin(questionVersions, eq(questionVersions.id, issueReports.questionVersionId))

function targetOf({ lesson, question }: Awaited<ReturnType<typeof selectIssues>>[number]) {
  if (lesson) {
    const { id, lessonId, versionNumber, title } = lesson
    return { type: 'lesson' as const, versionId: id, contentId: lessonId, versionNumber, title }
  }
  if (question) {
    const { id, questionId, versionNumber, prompt } = question
    return {
      type: 'question' as const,
      versionId: id,
      contentId: questionId,
      versionNumber,
      title: prompt,
    }
  }
  throw new Error('The issue report has no target')
}

function toIssue(row: Awaited<ReturnType<typeof selectIssues>>[number]): Issue {
  const { id, message, status, userId, handledBy, createdAt, updatedAt } = row.issue
  return {
    id,
    target: targetOf(row),
    message,
    status,
    reporterId: userId,
    handledBy,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  }
}

export async function listIssues(
  db: Database,
  query: { status?: IssueStatus | undefined; cursor?: string | undefined; limit: number },
) {
  const { status, cursor, limit } = query
  const rows = await selectIssues(db)
    .where(
      and(
        status && eq(issueReports.status, status),
        // Compared inside the database, because a JavaScript date loses its microseconds.
        cursor === undefined
          ? undefined
          : sql`(${issueReports.createdAt}, ${issueReports.id}) < (select c.created_at, c.id from ${issueReports} c where c.id = ${cursor})`,
      ),
    )
    .orderBy(desc(issueReports.createdAt), desc(issueReports.id))
    .limit(limit + 1)
  const items = rows.slice(0, limit).map(toIssue)
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null }
}

export async function findIssue(db: Database, id: string) {
  const [row] = await selectIssues(db).where(eq(issueReports.id, id))
  return row && toIssue(row)
}

/** Returns false when the current status does not allow the change. */
export async function changeIssueStatus(
  db: Database,
  change: { id: string; status: IssueStatus; handledBy: string },
) {
  const { id, status, handledBy } = change
  const changed = await db
    .update(issueReports)
    .set({ status, handledBy })
    .where(and(eq(issueReports.id, id), inArray(issueReports.status, [...statusesBefore(status)])))
    .returning({ id: issueReports.id })
  return changed.length > 0
}
