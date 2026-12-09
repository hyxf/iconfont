import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createDb, icons, migrateDb } from '../src/index.js'

test('applies migrations and keeps the icon search index in sync', async t => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-database-test-'))
  const db = createDb(path.join(tempDirectory, 'test.db'))
  t.after(async () => {
    db.$client.close()
    await fs.rm(tempDirectory, { recursive: true, force: true })
  })

  migrateDb(db)
  migrateDb(db)

  const table = db.$client
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get('icon_name_fts') as { name: string } | undefined
  assert.equal(table?.name, 'icon_name_fts')

  await db.insert(icons).values({
    sourceId: 101,
    collectionSourceId: 42,
    name: 'outline-arrow-right',
    originSvgPath: 'svg/42/101/origin.svg',
    showSvgPath: 'svg/42/101/show.svg',
  })

  const indexed = db.$client
    .prepare("SELECT rowid FROM icon_name_fts WHERE name LIKE '%arrow%' ")
    .get() as { rowid: number } | undefined
  assert.ok(indexed)

  await db.update(icons).set({ name: 'filled-star' })
  const removed = db.$client
    .prepare("SELECT rowid FROM icon_name_fts WHERE name LIKE '%arrow%' ")
    .get()
  assert.equal(removed, undefined)
})
