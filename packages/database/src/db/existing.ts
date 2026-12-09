import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema.js'

/** Open an existing database without creating directories, files, or running migrations. */
export function openExistingDb(dbPath: string) {
  const sqlite = new Database(dbPath, { fileMustExist: true, timeout: 3000 })
  return drizzle(sqlite, { schema })
}
