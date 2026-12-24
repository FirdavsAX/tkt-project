import * as schema from './schema'

/** Pass this to every Drizzle client. Column names are derived from it. */
export const databaseConfig = { schema, casing: 'snake_case' } as const

export { schema }
