import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import type { Env } from '../../apps/api/src/env'
import { signToken } from '../../apps/api/src/modules/identity/tokens'

export type Student = { token: string }

/** Fills an empty, migrated database once. Refuses a database that somebody uses. */
export async function prepareDataset(databaseUrl: string, studentCount: number, secret: string) {
  const db = new Client({ connectionString: databaseUrl })
  await db.connect()
  try {
    const { rows } = await db.query<{ strangers: number; ready: number }>(`
      SELECT count(*) FILTER (WHERE display_name IS DISTINCT FROM 'spike')::int AS strangers,
        count(*)::int AS ready
      FROM users`)
    if (rows[0]?.strangers) {
      throw new Error('This database has real users. Give the measurement its own empty database.')
    }
    if (!rows[0]?.ready) {
      await db.query('BEGIN')
      await db.query(readFileSync(new URL('dataset.sql', import.meta.url), 'utf8'))
      await db.query('COMMIT')
    }
    const assessment = await db.query<{ id: string }>('SELECT id FROM assessments')
    const assessmentId = assessment.rows[0]?.id
    if (!assessmentId) throw new Error('The mock was not saved')

    const students: Student[] = []
    for (let i = 0; i < studentCount; i++) {
      const { rows: created } = await db.query<{ userId: string; sessionId: string }>(
        `WITH student AS (INSERT INTO users (display_name) VALUES ('spike') RETURNING id),
          staff AS (SELECT id FROM users ORDER BY created_at, id LIMIT 1),
          role AS (INSERT INTO user_roles (user_id, role) SELECT id, 'student' FROM student),
          opened AS (
            INSERT INTO access_grants (user_id, product_id, source, reason, granted_by)
            SELECT student.id, (SELECT id FROM products), 'admin', 'spike', staff.id
            FROM student, staff RETURNING id
          ),
          modules AS (
            INSERT INTO grant_modules (grant_id, module_id)
            SELECT opened.id, (SELECT module_id FROM assessments) FROM opened
          )
        INSERT INTO sessions (user_id, refresh_token_hash, expires_at)
        SELECT id, $1, now() + interval '1 day' FROM student
        RETURNING user_id AS "userId", id AS "sessionId"`,
        [randomUUID()],
      )
      const [student] = created
      if (!student) throw new Error('The student was not saved')
      const token = await signToken(
        { SESSION_SECRET: secret } as Env,
        'access',
        { sub: student.userId, sid: student.sessionId, roles: ['student'] },
        new Date(Date.now() + 6 * 3_600_000),
      )
      students.push({ token })
    }
    return { assessmentId, students }
  } finally {
    await db.end()
  }
}
