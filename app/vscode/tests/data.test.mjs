import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { build } from 'esbuild'

let Database
try {
  ;({ DatabaseSync: Database } = await import('node:sqlite'))
} catch (error) {
  if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error
}
let openData, resolveDirectory, svgPath, datasetIdentity
if (Database) {
  await build({
    entryPoints: ['src/adapters/data.ts'],
    outfile: 'dist/test-data.cjs',
    bundle: true,
    platform: 'node',
    format: 'cjs',
  })
  ;({ openData, resolveDirectory, svgPath, datasetIdentity } = createRequire(import.meta.url)(
    '../dist/test-data.cjs'
  ))
}
const sqliteTest = (name, fn) => test(name, { skip: !Database && 'node:sqlite is unavailable' }, fn)

sqliteTest('dataset identity survives writes but changes when the database is replaced', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-identity-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const target = path.join(dir, 'icon.db')
  const staged = path.join(dir, 'staged.db')
  fs.writeFileSync(target, 'old')
  fs.writeFileSync(staged, 'new')
  const identity = datasetIdentity(dir)
  fs.appendFileSync(target, ' changed')
  assert.equal(datasetIdentity(dir), identity)
  fs.renameSync(target, path.join(dir, 'backup.db'))
  fs.renameSync(staged, target)
  assert.notEqual(datasetIdentity(dir), identity)
})

sqliteTest('opens existing data, searches, and shares favorite state', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-vscode-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  assert.throws(() => openData(dir), /Database not found/)
  assert.equal(fs.existsSync(path.join(dir, 'icon.db')), false)
  const db = new Database(path.join(dir, 'icon.db'))
  for (const migration of ['0000_rainy_bromley.sql', '0001_icon_name_trigram.sql']) {
    db.exec(
      fs.readFileSync(path.resolve('../../packages/database/src/db/migrations', migration), 'utf8')
    )
  }
  db.prepare("INSERT INTO collection (source_id, name) VALUES (1, 'test')").run()
  db.prepare(
    "INSERT INTO icon (source_id, collection_source_id, name, origin_svg_path, show_svg_path) VALUES (1, 1, 'arrow-left', 'svg/test.svg', 'svg/test.svg')"
  ).run()
  db.close()
  fs.mkdirSync(path.join(dir, 'svg'))
  fs.writeFileSync(path.join(dir, 'svg/test.svg'), '<svg/>')
  const data = openData(dir)
  t.after(() => data.sqlite.close())
  assert.equal((await data.icons.findMany({ q: 'arrow', p: 1, fav: '0', pageSize: 50 })).total, 1)
  assert.equal(
    (await data.icons.findMany({ q: '  arrow  ', p: 1, fav: '0', pageSize: 50 })).total,
    1
  )
  assert.equal((await data.icons.findMany({ q: 'ar', p: 1, fav: '0', pageSize: 50 })).total, 1)
  assert.equal(
    (await data.collections.findMany({ q: ' test ', p: 1, fav: '0', pageSize: 50 })).total,
    1
  )
  assert.equal(
    (await data.collections.findMany({ q: '   ', p: 1, fav: '0', pageSize: 50 })).total,
    1
  )
  assert.equal((await data.collections.getDetail(1, 1, 50, ' arrow ')).iconsTotal, 1)
  assert.equal((await data.collections.getDetail(1, 1, 50, 'ar')).iconsTotal, 1)
  assert.equal(await data.icons.setFavorite(1, true), true)
  assert.equal((await data.icons.findMany({ q: '', p: 1, fav: '1', pageSize: 50 })).total, 1)
  assert.equal((await data.collections.getDetail(1, 1, 50, '', true)).iconsTotal, 1)
  assert.equal((await data.collections.getDetail(1, 1, 50, 'arrow', true)).iconsTotal, 1)
  assert.equal(await data.collections.setFavorite(1, true), true)
  assert.equal((await data.collections.findMany({ q: '', p: 1, fav: '1', pageSize: 50 })).total, 1)
  const addIcon = data.sqlite.prepare(
    'INSERT INTO icon (source_id, collection_source_id, name, origin_svg_path, show_svg_path) VALUES (?, 1, ?, ?, ?)'
  )
  for (const [id, name] of [
    [2, 'arrow_left'],
    [3, 'arrowXleft'],
    [4, '10%'],
    [5, 'back\\slash'],
  ]) {
    addIcon.run(id, name, 'svg/test.svg', 'svg/test.svg')
  }
  data.sqlite.prepare('INSERT INTO collection (source_id, name) VALUES (?, ?)').run(2, 'sale_10%')
  const find = q => data.icons.findMany({ q, p: 1, fav: '0', pageSize: 50 })
  assert.deepEqual(
    (await find('arrow_left')).items.map(icon => icon.name),
    ['arrow_left']
  )
  assert.deepEqual(
    (await find('%')).items.map(icon => icon.name),
    ['10%']
  )
  assert.deepEqual(
    (await find('\\')).items.map(icon => icon.name),
    ['back\\slash']
  )
  assert.equal((await data.collections.getDetail(1, 1, 50, '_')).iconsTotal, 1)
  assert.equal((await data.collections.findMany({ q: '_', p: 1, fav: '0', pageSize: 50 })).total, 1)
  data.sqlite.exec('BEGIN')
  for (let i = 0; i < 2100; i++) {
    addIcon.run(100 + i, `common-${i}`, 'svg/test.svg', 'svg/test.svg')
  }
  data.sqlite.exec('COMMIT')
  const commonPage = await data.icons.findMany({ q: 'common', p: 42, fav: '0', pageSize: 50 })
  assert.equal(commonPage.total, 2100)
  assert.equal(commonPage.items.length, 50)
  assert.equal((await find('common-2099')).total, 1)
  assert.equal((await data.icons.findMany({ q: 'common', p: 1, fav: '1', pageSize: 50 })).total, 0)
  assert.equal(svgPath(dir, 'svg/test.svg'), fs.realpathSync(path.join(dir, 'svg/test.svg')))
  assert.throws(() => resolveDirectory('relative'), /absolute path/)
  await t.test('rejects a symlink escaping the SVG directory', t => {
    try {
      fs.symlinkSync(path.join(dir, 'icon.db'), path.join(dir, 'svg/escape.svg'))
    } catch (error) {
      if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error.code)) {
        t.skip('The current user cannot create symbolic links')
        return
      }
      throw error
    }
    assert.throws(() => svgPath(dir, 'svg/escape.svg'), /outside/)
  })
})

sqliteTest('rejects incompatible databases', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-vscode-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  new Database(path.join(dir, 'icon.db')).close()
  assert.throws(() => openData(dir), /Incompatible database schema/)
})
