import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import Database from 'better-sqlite3'
import { createSvgApi } from '../src/api/index.ts'

const migration = readFileSync(
  new URL('../src-tauri/migrations/0001_initial.sql', import.meta.url),
  'utf8'
)
const legacyMigrations = [
  '../../../packages/database/src/db/migrations/0000_rainy_bromley.sql',
  '../../../packages/database/src/db/migrations/0001_icon_name_trigram.sql',
].map(path => readFileSync(new URL(path, import.meta.url), 'utf8'))

function fixture() {
  const db = new Database(':memory:')
  db.exec(migration)
  const addCollection = db.prepare(
    'INSERT INTO collection (source_id, name, is_favorite) VALUES (?, ?, ?)'
  )
  addCollection.run(42, 'Outline arrows', 1)
  addCollection.run(43, '50% shapes', 0)
  addCollection.run(44, 'x_y', 0)
  const addIcon = db.prepare(`INSERT INTO icon
    (source_id, collection_source_id, name, show_svg_path, origin_svg_path, is_favorite)
    VALUES (?, ?, ?, ?, ?, ?)`)
  for (const [index, name] of ['arrow-right', 'arrow-left', '50%', 'x_y', 'a\\b'].entries()) {
    addIcon.run(
      index + 1,
      42,
      name,
      `svg/42/${index + 1}/show.svg`,
      `svg/42/${index + 1}/origin.svg`,
      index === 0 ? 1 : 0
    )
  }
  const api = createSvgApi(
    async () =>
      ({
        select: async (sql: string, values: unknown[] = []) => db.prepare(sql).all(...values),
      }) as never
  )
  return { db, api }
}

void test('desktop migration is idempotent and maintains the icon search index', () => {
  const { db } = fixture()
  try {
    db.exec(migration)
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM icon_name_fts WHERE name LIKE '%arrow%'").get()
        .count,
      2
    )
    db.prepare('UPDATE icon SET name = ? WHERE source_id = 1').run('renamed-arrow')
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM icon_name_fts WHERE name LIKE '%renamed%'").get()
        .count,
      1
    )
  } finally {
    db.close()
  }
})

void test('desktop migration accepts the existing Server and Spider database schema', () => {
  const db = new Database(':memory:')
  try {
    for (const sql of legacyMigrations) db.exec(sql)
    db.prepare('INSERT INTO collection (source_id, name, is_favorite) VALUES (42, ?, 1)').run(
      'Legacy'
    )
    db.exec(migration)
    assert.equal(
      db.prepare('SELECT is_favorite AS favorite FROM collection WHERE source_id = 42').get()
        .favorite,
      1
    )
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'icon_name_fts'").get()
        .count,
      1
    )
  } finally {
    db.close()
  }
})

void test('desktop queries preserve search, paging, detail, and favorite behavior', async () => {
  const { db, api } = fixture()
  try {
    assert.deepEqual(
      (await api.getCollections('Outline', 1, true)).items.map(item => item.sourceId),
      [42]
    )
    assert.equal((await api.getCollections()).items[0].sourceId, 44)
    assert.equal((await api.getCollectionDetail(42, 1, 'arrow')).iconsTotal, 2)
    assert.deepEqual(
      (await api.searchIcons('arrow')).items.map(item => item.name),
      ['arrow-right', 'arrow-left']
    )
    for (const query of ['50%', 'x_y', 'a\\b']) {
      assert.deepEqual(
        (await api.searchIcons(query)).items.map(item => item.name),
        [query]
      )
    }
    assert.deepEqual(
      (await api.getCollections('50%')).items.map(item => item.name),
      ['50% shapes']
    )
    assert.equal((await api.getCollections('   ')).total, 0)
    assert.equal((await api.searchIcons('   ')).total, 5)
    assert.equal((await api.searchIcons('', 1, true)).total, 1)
    assert.deepEqual(await api.toggleIconFav(1), { isFavorite: false })
    assert.equal((await api.searchIcons('', 1, true)).total, 0)
    assert.deepEqual(await api.toggleCollectionFav(42), { isFavorite: false })
    assert.equal((await api.getCollections('', 1, true)).total, 0)
    await assert.rejects(api.getCollectionDetail(999), /Not Found/)
  } finally {
    db.close()
  }
})

void test('desktop lists use the original 16 and 36 item page sizes', async () => {
  const db = new Database(':memory:')
  db.exec(migration)
  try {
    const addCollection = db.prepare('INSERT INTO collection (source_id, name) VALUES (?, ?)')
    const addIcon = db.prepare(`INSERT INTO icon
      (source_id, collection_source_id, name, show_svg_path, origin_svg_path)
      VALUES (?, 1, ?, ?, ?)`)
    for (let id = 1; id <= 37; id++) {
      if (id <= 17) addCollection.run(id, `group-${id}`)
      addIcon.run(id, `icon-${id}`, `svg/1/${id}/show.svg`, `svg/1/${id}/origin.svg`)
    }
    const api = createSvgApi(
      async () =>
        ({
          select: async (sql: string, values: unknown[] = []) => db.prepare(sql).all(...values),
        }) as never
    )
    assert.equal((await api.getCollections('', 1)).items.length, 16)
    assert.equal((await api.getCollections('', 2)).items.length, 1)
    assert.equal((await api.searchIcons('', 1)).items.length, 36)
    assert.equal((await api.searchIcons('', 2)).items.length, 1)
    assert.equal((await api.getCollectionDetail(1, 2)).icons.length, 1)
  } finally {
    db.close()
  }
})
