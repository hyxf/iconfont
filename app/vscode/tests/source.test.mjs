import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'

test('bundled styles combine with search, favorites, and pagination', async t => {
  const result = await build({
    entryPoints: ['src/adapters/sources/bundled-svg-source.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['vscode'],
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-styles-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const variant of ['outline', 'filled']) {
    const root = path.join(dir, 'dist', 'test', variant)
    fs.mkdirSync(root, { recursive: true })
    for (const name of ['arrow', 'arrow-left', 'house'])
      fs.writeFileSync(path.join(root, `${name}.svg`), '<svg/>')
  }
  const uri = value => ({ fsPath: value })
  const vscode = { Uri: { joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) } }
  const module = { exports: {} },
    require = createRequire(import.meta.url)
  vm.runInNewContext(result.outputFiles[0].text, {
    module,
    exports: module.exports,
    require: id => (id === 'vscode' ? vscode : require(id)),
  })
  const stored = new Map([['test.favorites', ['filled--arrow-left']]])
  const source = new module.exports.BundledSvgSource(
    {
      extensionUri: uri(dir),
      globalState: {
        get: (key, fallback) => stored.get(key) ?? fallback,
        update: async (key, value) => {
          await new Promise(resolve => setImmediate(resolve))
          stored.set(key, value)
        },
      },
    },
    'test',
    'Test',
    [
      { id: 'outline', label: 'Outline', directory: 'outline' },
      { id: 'filled', label: 'Filled', directory: 'filled' },
    ]
  )
  const query = { keyword: 'arrow', page: 1, pageSize: 1, favoritesOnly: false, style: 'filled' }
  const first = await source.listIcons(query)
  assert.equal(first.total, 2)
  assert.equal(first.items[0].id, 'filled--arrow')
  assert.equal((await source.listIcons({ ...query, page: 2 })).items[0].id, 'filled--arrow-left')
  const favorites = await source.listIcons({ ...query, favoritesOnly: true })
  assert.equal(favorites.total, 1)
  assert.equal(favorites.items[0].id, 'filled--arrow-left')
  assert.equal((await source.listIcons({ ...query, style: '' })).total, 4)
  await Promise.all([
    source.setIconFavorite('outline--arrow', true),
    source.setIconFavorite('filled--arrow', true),
    source.setIconFavorite('filled--arrow-left', false),
  ])
  const updated = await source.listIcons({ ...query, style: '', pageSize: 10, favoritesOnly: true })
  assert.deepEqual(
    Array.from(updated.items, item => item.id),
    ['filled--arrow', 'outline--arrow']
  )
})

test('SVG Hub adapter preserves collection IDs, favorites, and distinct preview and original SVG', async t => {
  let Database
  try {
    ;({ DatabaseSync: Database } = await import('node:sqlite'))
  } catch (error) {
    if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error
    t.skip('node:sqlite unavailable')
    return
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-source-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const db = new Database(path.join(dir, 'icon.db'))
  for (const name of ['0000_rainy_bromley.sql', '0001_icon_name_trigram.sql'])
    db.exec(
      fs.readFileSync(path.resolve('../../packages/database/src/db/migrations', name), 'utf8')
    )
  db.prepare("INSERT INTO collection (source_id, name) VALUES (42, 'arrows')").run()
  db.prepare(
    "INSERT INTO icon (source_id, collection_source_id, name, origin_svg_path, show_svg_path) VALUES (5, 42, 'arrow', 'svg/original.svg', 'svg/show.svg')"
  ).run()
  db.close()
  fs.mkdirSync(path.join(dir, 'svg'))
  fs.writeFileSync(path.join(dir, 'svg/original.svg'), '<svg id="original"/>')
  fs.writeFileSync(path.join(dir, 'svg/show.svg'), '<svg id="preview"/>')
  const result = await build({
    entryPoints: ['src/adapters/sources/svghub-source.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
  })
  const module = { exports: {} },
    require = createRequire(import.meta.url)
  vm.runInNewContext(result.outputFiles[0].text, {
    module,
    exports: module.exports,
    require,
    process,
    console,
  })
  const source = new module.exports.SvgHubSource(dir)
  const query = { keyword: '', page: 1, pageSize: 50, favoritesOnly: false }
  assert.equal((await source.collections.listCollections(query)).items[0].id, '42')
  assert.equal((await source.collections.listIcons('42', query)).items[0].id, '1')
  await source.setIconFavorite('1', true)
  assert.equal((await source.listIcons({ ...query, favoritesOnly: true })).total, 1)
  await source.setIconFavorite('1', false)
  assert.equal((await source.listIcons({ ...query, favoritesOnly: true })).total, 0)
  await source.setIconFavorite('1', true)
  assert.match(await source.getOriginalSvg('1'), /original/)
  assert.equal(await source.getPreviewPath('1'), fs.realpathSync(path.join(dir, 'svg/show.svg')))
  const reader = await source.getOriginalReader('1')
  source.dispose()
  assert.match(await reader(), /original/)
})

test('Phosphor Fill search results remain favorites when reopened and filtered by style', async t => {
  const result = await build({
    entryPoints: ['src/adapters/sources/phosphor-source.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['vscode'],
  })
  const uri = value => ({ fsPath: value })
  const vscode = { Uri: { joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) } }
  const module = { exports: {} }
  const require = createRequire(import.meta.url)
  vm.runInNewContext(result.outputFiles[0].text, {
    module,
    exports: module.exports,
    require: id => (id === 'vscode' ? vscode : require(id)),
  })
  const stored = new Map()
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'svghub-phosphor-'))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  for (const style of ['thin', 'light', 'regular', 'bold', 'fill', 'duotone']) {
    const root = path.join(directory, 'dist', 'phosphor', style)
    fs.mkdirSync(root, { recursive: true })
    for (const name of ['number-seven', 'number-circle-seven'])
      fs.writeFileSync(path.join(root, `${name}.svg`), '<svg/>')
  }
  const context = {
    extensionUri: uri(directory),
    globalState: {
      get: (key, fallback) => stored.get(key) ?? fallback,
      update: async (key, value) => {
        stored.set(key, value)
      },
    },
  }
  const source = new module.exports.PhosphorSource(context)
  const query = { keyword: 'seven', page: 1, pageSize: 100, favoritesOnly: false, style: '' }
  const icons = (await source.listIcons(query)).items
  const ids = ['fill--number-seven', 'fill--number-circle-seven']
  for (const id of ids)
    assert.ok(
      icons.some(icon => icon.id === id),
      id
    )
  await Promise.all(ids.map(id => source.setIconFavorite(id, true)))
  const reopened = new module.exports.PhosphorSource(context)
  const fill = await reopened.listIcons({ ...query, favoritesOnly: true, style: 'fill' })
  assert.deepEqual(Array.from(fill.items, item => item.id).sort(), [...ids].sort())
  assert.equal(
    (await reopened.listIcons({ ...query, favoritesOnly: true, style: 'regular' })).total,
    0
  )
})
