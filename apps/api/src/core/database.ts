import { Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { databaseConfig, type schema } from '../db'
import type { Env } from '../env'

/** The database or an open transaction. Services accept it so the caller decides the transaction. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>

export interface DatabaseConnection {
  db: Database
  close(): Promise<void>
}

/**
 * Workers cannot share a connection between requests, so each one opens its own and closes it.
 * Nothing connects before the first query.
 */
export function openDatabase(env: Env): DatabaseConnection {
  // A Worker may hold six open connections, and other calls need some of them.
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 4 })
  // Without a listener, a dropped idle connection would crash the request.
  pool.on('error', (error: Error) => console.error('Database connection lost:', error.message))
  return { db: drizzle(pool, databaseConfig), close: () => pool.end() }
}

/** For scheduled jobs. Requests use `c.var.db`. */
export async function withDatabase<T>(env: Env, work: (db: Database) => Promise<T>): Promise<T> {
  const connection = openDatabase(env)
  try {
    return await work(connection.db)
  } finally {
    await connection.close()
  }
}
