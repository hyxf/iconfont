import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { config } from '../config.js'
import * as schema from './schema.js'

export type DbInstance = ReturnType<typeof createDb>

export function createDb(dbPath = config.database) {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true })
  const sqlite = new Database(dbPath)
  return drizzle(sqlite, { schema })
}

export function migrateDb(db: DbInstance) {
  migrate(db, { migrationsFolder: config.migrationsFolder })
}

export { readSvg } from './svg-storage.js'
export * from './schema.js'
