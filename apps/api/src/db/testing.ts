import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { databaseConfig } from '.'

/** An in-memory PostgreSQL with every migration applied. For tests only. */
export async function createTestDatabase() {
  const db = drizzle(new PGlite(), databaseConfig)
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../migrations', import.meta.url)),
  })
  return db
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>
