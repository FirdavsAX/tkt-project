import type {
  Assessment,
  AssessmentContent,
  AssessmentList,
  AssessmentListQuery,
  AssessmentPreview,
  AssessmentVersion,
  CreateAssessment,
  PublishAssessmentResult,
} from '@exam-prep/contracts/assessment-authoring'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../../../core/database'
import { notFound } from '../../../core/errors'
import { schema } from '../../../db'
import { writeAudit } from '../../operations/audit'
import { authoringError } from './errors'
import {
  type AssessmentRow,
  checkSavedVersion,
  drawForAttempt,
  loadBlueprint,
  loadQuestions,
  type VersionRow,
} from './versions'

const {
  assessments,
  assessmentVersionQuestions,
  assessmentVersions,
  blueprintRules,
  lessons,
  modules,
  questions,
  topics,
} = schema

/** The newest version: the draft when there is one, otherwise the published version. */
const isNewestVersion = and(
  eq(assessmentVersions.assessmentId, assessments.id),
  sql`${assessmentVersions.versionNumber} = (
    select max(v.version_number) from assessment_versions v where v.assessment_id = ${assessments.id}
  )`,
)

export async function listAssessments(
  db: Database,
  { moduleId, kind, lessonId, status }: AssessmentListQuery,
): Promise<AssessmentList['assessments']> {
  const rows = await db
    .select({ assessment: assessments, version: assessmentVersions })
    .from(assessments)
    .innerJoin(assessmentVersions, isNewestVersion)
    .where(
      and(
        eq(assessments.moduleId, moduleId),
        kind && eq(assessments.kind, kind),
        lessonId ? eq(assessments.lessonId, lessonId) : undefined,
        status && eq(assessments.status, status),
      ),
    )
    .orderBy(desc(assessments.updatedAt), asc(assessments.id))
  return rows.map(({ assessment, version }) => ({
    ...summaryOf(assessment),
    title: version.title,
    questionCount: version.questionCount,
    hasDraft: version.publishedAt === null,
    updatedAt: assessment.updatedAt.toISOString(),
  }))
}

const summaryOf = ({ id, kind, moduleId, lessonId, status }: AssessmentRow) => ({
  id,
  kind,
  moduleId,
  lessonId,
  status,
})

const settingsOf = (version: VersionRow) => ({
  title: version.title,
  description: version.description,
  questionCount: version.questionCount,
  timeLimitMinutes: version.timeLimitMinutes,
  passScore: version.passScore,
  passPercent: version.passPercent,
  attemptLimit: version.attemptLimit,
  attemptWindowHours: version.attemptWindowHours,
})

async function findAssessment(db: Database, assessmentId: string) {
  const [assessment] = await db.select().from(assessments).where(eq(assessments.id, assessmentId))
  if (!assessment) throw notFound()
  return assessment
}

/** Changes to one test wait for each other, so two people cannot open two drafts. */
async function lockAssessment(tx: Database, assessmentId: string) {
  const [assessment] = await tx
    .select()
    .from(assessments)
    .where(eq(assessments.id, assessmentId))
    .for('update')
  if (!assessment) throw notFound()
  return assessment
}

async function findVersions(db: Database, assessment: AssessmentRow) {
  const versions = await db
    .select()
    .from(assessmentVersions)
    .where(eq(assessmentVersions.assessmentId, assessment.id))
    .orderBy(desc(assessmentVersions.versionNumber))
  return {
    versions,
    draft: versions.find((version) => version.publishedAt === null),
    published: versions.find((version) => version.id === assessment.publishedVersionId),
  }
}

async function viewVersion(db: Database, version: VersionRow): Promise<AssessmentVersion> {
  const rows = await loadQuestions(db, version.id)
  return {
    ...settingsOf(version),
    id: version.id,
    versionNumber: version.versionNumber,
    questions: rows.map(({ question, version: { prompt, topicId, difficulty } }) => ({
      id: question.id,
      setId: question.setId,
      status: question.status,
      prompt,
      topicId,
      difficulty,
    })),
    blueprint: await loadBlueprint(db, version.id),
  }
}

export async function readAssessment(db: Database, assessmentId: string): Promise<Assessment> {
  const assessment = await findAssessment(db, assessmentId)
  const { versions, draft, published } = await findVersions(db, assessment)
  return {
    ...summaryOf(assessment),
    draft: draft ? await viewVersion(db, draft) : null,
    published: published ? await viewVersion(db, published) : null,
    history: versions.flatMap(({ id, versionNumber, title, publishedAt }) =>
      publishedAt ? [{ id, versionNumber, title, publishedAt: publishedAt.toISOString() }] : [],
    ),
  }
}

async function requireLesson(db: Database, moduleId: string, lessonId: string | null) {
  if (lessonId === null) return
  const isHere = and(eq(lessons.id, lessonId), eq(lessons.moduleId, moduleId))
  if ((await db.$count(lessons, isHere)) === 0) {
    throw authoringError(422, 'lesson_not_in_module', 'The module has no such lesson')
  }
}

/** Puts every matching set together, whole, where its first named question stands. */
async function withWholeSets(tx: Database, moduleId: string, questionIds: string[]) {
  // Locked, so no question is deleted before it joins the test.
  const named = await tx
    .select({ id: questions.id, setId: questions.setId })
    .from(questions)
    .where(and(inArray(questions.id, questionIds), eq(questions.moduleId, moduleId)))
    .orderBy(asc(questions.id))
    .for('share')
  if (named.length < questionIds.length) {
    throw authoringError(422, 'question_not_in_module', 'The module has no such question')
  }
  const setOf = new Map(named.map(({ id, setId }) => [id, setId]))
  const setIds = [...new Set(named.flatMap(({ setId }) => setId ?? []))]
  // Locked by ID, as the question bank does, so the two never wait for each other in a circle.
  const locked = await tx
    .select({ id: questions.id, setId: questions.setId, setPosition: questions.setPosition })
    .from(questions)
    .where(inArray(questions.setId, setIds))
    .orderBy(asc(questions.id))
    .for('share')
  const members = locked.toSorted((a, b) => a.setPosition - b.setPosition)
  const ordered = questionIds.flatMap((id) => {
    const setId = setOf.get(id)
    return setId ? members.filter((member) => member.setId === setId).map(({ id }) => id) : [id]
  })
  return [...new Set(ordered)]
}

/** Replaces the draft, or opens a new one when every version is published. */
async function writeDraft(
  tx: Database,
  assessment: AssessmentRow,
  { questionIds, blueprint, ...settings }: AssessmentContent,
  userId: string,
) {
  if (assessment.kind !== 'mock' && blueprint.length > 0) {
    throw authoringError(422, 'blueprint_not_allowed', 'Only a mock has a blueprint')
  }
  const topicIds = [...new Set(blueprint.map(({ topicId }) => topicId))]
  const areHere = and(inArray(topics.id, topicIds), eq(topics.moduleId, assessment.moduleId))
  if ((await tx.$count(topics, areHere)) < topicIds.length) {
    throw authoringError(422, 'topic_not_in_module', 'The module has no such topic')
  }
  const ordered = await withWholeSets(tx, assessment.moduleId, questionIds)

  const { versions, draft } = await findVersions(tx, assessment)
  const assessmentVersionId = draft?.id ?? crypto.randomUUID()
  if (draft) {
    await tx.update(assessmentVersions).set(settings).where(eq(assessmentVersions.id, draft.id))
    await tx
      .delete(assessmentVersionQuestions)
      .where(eq(assessmentVersionQuestions.assessmentVersionId, draft.id))
    await tx.delete(blueprintRules).where(eq(blueprintRules.assessmentVersionId, draft.id))
  } else {
    await tx.insert(assessmentVersions).values({
      ...settings,
      id: assessmentVersionId,
      assessmentId: assessment.id,
      versionNumber: (versions[0]?.versionNumber ?? 0) + 1,
      createdBy: userId,
    })
  }
  if (ordered.length > 0) {
    await tx
      .insert(assessmentVersionQuestions)
      .values(
        ordered.map((questionId, position) => ({ assessmentVersionId, questionId, position })),
      )
  }
  if (blueprint.length > 0) {
    await tx
      .insert(blueprintRules)
      .values(blueprint.map((rule) => ({ ...rule, assessmentVersionId })))
  }
}

export async function createAssessment(
  tx: Database,
  { moduleId, kind, lessonId, content }: CreateAssessment,
  userId: string,
): Promise<Assessment> {
  if ((await tx.$count(modules, eq(modules.id, moduleId))) === 0) {
    throw authoringError(422, 'module_not_found', 'The module does not exist')
  }
  await requireLesson(tx, moduleId, lessonId)
  const [assessment] = await tx
    .insert(assessments)
    .values({ moduleId, kind, lessonId, createdBy: userId })
    .returning()
  if (!assessment) throw new Error('The test was not saved')
  await writeDraft(tx, assessment, content, userId)
  return readAssessment(tx, assessment.id)
}

export async function saveDraft(
  db: Database,
  assessmentId: string,
  content: AssessmentContent,
  userId: string,
): Promise<Assessment> {
  return db.transaction(async (tx) => {
    const assessment = await lockAssessment(tx, assessmentId)
    await writeDraft(tx, assessment, content, userId)
    await tx
      .update(assessments)
      .set({ updatedAt: new Date() })
      .where(eq(assessments.id, assessmentId))
    return readAssessment(tx, assessmentId)
  })
}

/** Applies at once, without a new version. */
export async function moveToLesson(db: Database, assessmentId: string, lessonId: string | null) {
  await db.transaction(async (tx) => {
    const { moduleId } = await lockAssessment(tx, assessmentId)
    await requireLesson(tx, moduleId, lessonId)
    await tx.update(assessments).set({ lessonId }).where(eq(assessments.id, assessmentId))
  })
}

async function findNewest(db: Database, assessmentId: string) {
  const assessment = await findAssessment(db, assessmentId)
  const { draft, published } = await findVersions(db, assessment)
  const version = draft ?? published
  if (!version) throw notFound()
  return { assessment, version }
}

/** Checks the draft, or the published version when nothing has changed since. */
export async function checkAssessment(db: Database, assessmentId: string) {
  const { assessment, version } = await findNewest(db, assessmentId)
  return checkSavedVersion(db, assessment, version)
}

export async function previewAssessment(
  db: Database,
  assessmentId: string,
): Promise<AssessmentPreview> {
  const { version } = await findNewest(db, assessmentId)
  const drawn = await drawForAttempt(db, version.id)
  return {
    ...settingsOf(version),
    questions: drawn.map(({ question, version: { id, instruction, prompt, options } }) => ({
      questionId: question.id,
      questionVersionId: id,
      type: question.type,
      setId: question.setId,
      instruction,
      prompt,
      options,
    })),
  }
}

/** Publishes the draft, or brings back an archived test with the version students saw before. */
export async function publishAssessment(
  db: Database,
  assessmentId: string,
  userId: string,
): Promise<PublishAssessmentResult> {
  return db.transaction(async (tx) => {
    const assessment = await lockAssessment(tx, assessmentId)
    const { draft, published } = await findVersions(tx, assessment)
    const version = draft ?? (assessment.status === 'archived' ? published : undefined)
    if (!version) {
      throw authoringError(409, 'nothing_to_publish', 'The test has no changes to publish')
    }
    const check = await checkSavedVersion(tx, assessment, version)
    if (check.problems.length > 0) return { published: false, ...check }

    if (version === draft) {
      await tx
        .update(assessmentVersions)
        .set({ publishedAt: new Date(), publishedBy: userId })
        .where(eq(assessmentVersions.id, version.id))
    }
    await tx
      .update(assessments)
      .set({ status: 'published', publishedVersionId: version.id })
      .where(eq(assessments.id, assessmentId))
    await writeAudit(tx, {
      actorId: userId,
      action: 'assessment.published',
      entityType: 'assessment',
      entityId: assessmentId,
      reason: null,
      details: { versionId: version.id, previousVersionId: assessment.publishedVersionId },
    })
    return { published: true, ...check }
  })
}

/** Repeating it changes nothing. Versions, attempts and results stay. */
export async function archiveAssessment(db: Database, assessmentId: string, userId: string) {
  await db.transaction(async (tx) => {
    const assessment = await lockAssessment(tx, assessmentId)
    if (assessment.status === 'archived') return
    await tx.update(assessments).set({ status: 'archived' }).where(eq(assessments.id, assessmentId))
    await writeAudit(tx, {
      actorId: userId,
      action: 'assessment.archived',
      entityType: 'assessment',
      entityId: assessmentId,
      reason: null,
      details: { versionId: assessment.publishedVersionId },
    })
  })
}
