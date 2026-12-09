import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { collections, createDb, icons, readSvg } from '@svghub/database'
import { importCommand } from '../src/commands/import.js'
import { VerifyCrawler } from '../src/commands/verify.js'

const originSvg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" /></svg>'
const showSvg = '<svg><path d="M0 0" /></svg>'

async function createInput(directory: string, iconPayload: unknown) {
  const collectionsDirectory = path.join(directory, 'collections')
  const iconsDirectory = path.join(directory, 'icons')
  await fs.mkdir(collectionsDirectory, { recursive: true })
  await fs.mkdir(iconsDirectory, { recursive: true })
  await fs.writeFile(
    path.join(collectionsDirectory, '42.json'),
    JSON.stringify({
      code: 200,
      data: {
        collection: { id: 42, name: 'Test arrows' },
        icons: [{ id: 101, name: 'arrow-right' }],
      },
    })
  )
  if (iconPayload !== undefined) {
    await fs.writeFile(path.join(iconsDirectory, '101.json'), JSON.stringify(iconPayload))
  }
}

test('rejects invalid worker counts before creating or replacing output', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-workers-'))
  const svgHome = path.join(tempDirectory, 'output')
  try {
    for (const workers of [0, -1, 1.5, 65, NaN, Infinity]) {
      await assert.rejects(
        importCommand(path.join(tempDirectory, 'input'), workers, { svgHome }),
        /worker 数量/
      )
    }
    await assert.rejects(fs.access(svgHome), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('rejects a database outside the SVG data directory before touching either output', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-paths-'))
  const svgHome = path.join(tempDirectory, 'svg-home')
  const databasePath = path.join(tempDirectory, 'other', 'icon.db')
  try {
    await assert.rejects(
      importCommand(path.join(tempDirectory, 'input'), 1, { svgHome, databasePath }),
      /数据库必须位于 SVG 数据目录中/
    )
    await assert.rejects(fs.access(svgHome), { code: 'ENOENT' })
    await assert.rejects(fs.access(path.dirname(databasePath)), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('rejects database paths overlapping the import journal or SVG directory', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-conflicts-'))
  const svgHome = path.join(tempDirectory, 'output')
  const alias = path.join(tempDirectory, 'output-alias')
  try {
    await fs.mkdir(svgHome)
    await fs.symlink(svgHome, alias, 'dir')
    const journal = path.join(svgHome, '.svghub-import-journal.json')
    const svgDirectory = path.join(svgHome, 'svg')
    await fs.writeFile(journal, 'existing journal')
    await fs.mkdir(svgDirectory)
    await fs.writeFile(path.join(svgDirectory, 'existing.svg'), 'existing SVG')

    for (const databasePath of [
      path.join(svgHome, '.svghub-import-journal.json'),
      path.join(alias, '.svghub-import-journal.json'),
      path.join(svgHome, '.SVGHUB-IMPORT-JOURNAL.JSON'),
      path.join(alias, '.SVGHUB-IMPORT-JOURNAL.JSON'),
      path.join(svgHome, 'svg'),
      path.join(svgHome, 'SVG'),
      path.join(alias, 'svg', 'icon.db'),
      path.join(alias, 'SVG', 'icon.db'),
    ]) {
      await assert.rejects(
        importCommand(path.join(tempDirectory, 'input'), 1, { svgHome, databasePath }),
        /数据库路径不能与导入日志或 SVG 目录重叠/
      )
    }
    assert.equal(await fs.readFile(journal, 'utf8'), 'existing journal')
    assert.equal(await fs.readFile(path.join(svgDirectory, 'existing.svg'), 'utf8'), 'existing SVG')
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('rejects reserved database names even when the output directory does not exist', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-reserved-'))
  const svgHome = path.join(tempDirectory, 'output')
  try {
    for (const databasePath of [
      path.join(svgHome, '.SVGHUB-IMPORT-JOURNAL.JSON'),
      path.join(svgHome, 'SVG'),
    ]) {
      await assert.rejects(
        importCommand(path.join(tempDirectory, 'input'), 1, { svgHome, databasePath }),
        /数据库路径不能与导入日志或 SVG 目录重叠/
      )
    }
    await assert.rejects(fs.access(svgHome), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('recovers an older pending import before rejecting a separated database path', async () => {
  const tempDirectory = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-recovery-'))
  )
  const svgHome = path.join(tempDirectory, 'svg-home')
  const databaseHome = path.join(tempDirectory, 'database')
  const databasePath = path.join(databaseHome, 'icon.db')
  try {
    await fs.mkdir(svgHome)
    await fs.mkdir(databaseHome)
    const stagedDatabaseDirectory = await fs.mkdtemp(path.join(databaseHome, '.svghub-db-import-'))
    const stagedSvgHome = await fs.mkdtemp(path.join(svgHome, '.svghub-svg-import-'))
    const journalPath = path.join(svgHome, '.svghub-import-journal.json')
    await fs.writeFile(
      journalPath,
      JSON.stringify({
        version: 1,
        phase: 'committed',
        transactionId: '00000000-0000-4000-8000-000000000000',
        pid: process.pid,
        databasePath,
        svgDirectory: path.join(svgHome, 'svg'),
        stagedDatabase: path.join(stagedDatabaseDirectory, 'icon.db'),
        stagedSvgHome,
        existed: [false, false, false, false, false],
      })
    )
    await assert.rejects(
      importCommand(path.join(tempDirectory, 'input'), 1, { svgHome, databasePath }),
      /数据库必须位于 SVG 数据目录中/
    )
    await assert.rejects(fs.access(journalPath), { code: 'ENOENT' })
    await assert.rejects(fs.access(stagedDatabaseDirectory), { code: 'ENOENT' })
    await assert.rejects(fs.access(stagedSvgHome), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('imports collection and SVG records into an isolated database and directory', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-test-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  await createInput(inputDirectory, {
    code: 200,
    data: { id: 101, name: 'Arrow Right', origin_file: originSvg, show_svg: showSvg },
  })
  try {
    await importCommand(inputDirectory, 1, { svgHome })

    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      const imported = await db.select().from(icons)
      assert.equal(imported.length, 1)
      assert.equal(imported[0]?.name, 'Arrow Right')
      assert.equal(
        await fs.readFile(path.join(svgHome, imported[0]!.originSvgPath), 'utf8'),
        originSvg
      )
      assert.equal(await fs.readFile(path.join(svgHome, imported[0]!.showSvgPath), 'utf8'), showSvg)
    } finally {
      db.$client.close()
    }
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('imports only collections present in the current listings', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-listed-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  try {
    await createInput(inputDirectory, {
      code: 200,
      data: { id: 101, name: 'Arrow', origin_file: originSvg, show_svg: showSvg },
    })
    await fs.mkdir(path.join(inputDirectory, 'pages'))
    await fs.writeFile(
      path.join(inputDirectory, 'pages/page_1.json'),
      JSON.stringify({
        code: 200,
        data: { count: 1, limit: 15, page: 1, lists: [{ id: 42 }] },
      })
    )
    await fs.writeFile(path.join(inputDirectory, 'collections/99.json'), '{obsolete and invalid')
    assert.deepEqual(new VerifyCrawler(inputDirectory, 0, 1, 0, '', false).verifyDownloads(), [])
    await importCommand(inputDirectory, 1, { svgHome })
    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      const imported = await db.select().from(collections)
      assert.deepEqual(
        imported.map(item => item.sourceId),
        [42]
      )
    } finally {
      db.$client.close()
    }
    await fs.unlink(path.join(inputDirectory, 'collections/42.json'))
    await assert.rejects(importCommand(inputDirectory, 1, { svgHome }))
    const existing = createDb(path.join(svgHome, 'icon.db'))
    try {
      assert.deepEqual(
        (await existing.select().from(collections)).map(item => item.sourceId),
        [42]
      )
    } finally {
      existing.$client.close()
    }
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('imports an empty verified listing and replaces old database and SVG contents', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-empty-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  try {
    await createInput(inputDirectory, {
      code: 200,
      data: { id: 101, name: 'Arrow', origin_file: originSvg, show_svg: showSvg },
    })
    await importCommand(inputDirectory, 1, { svgHome })
    await fs.mkdir(path.join(inputDirectory, 'pages'))
    await fs.writeFile(
      path.join(inputDirectory, 'pages/page_1.json'),
      JSON.stringify({ code: 200, data: { count: 0, limit: 15, page: 1, lists: [] } })
    )
    assert.deepEqual(new VerifyCrawler(inputDirectory, 0, 1, 0, '', false).verifyDownloads(), [])
    assert.equal(await importCommand(inputDirectory, 1, { svgHome }), 0)
    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      assert.equal((await db.select().from(collections)).length, 0)
      assert.equal((await db.select().from(icons)).length, 0)
    } finally {
      db.$client.close()
    }
    assert.deepEqual(await fs.readdir(path.join(svgHome, 'svg')), [])
    assert.equal((await fs.stat(path.join(inputDirectory, 'collections/42.json'))).isFile(), true)
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('imports a fresh empty listing without collection or icon directories', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-first-empty-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  try {
    await fs.mkdir(path.join(inputDirectory, 'pages'), { recursive: true })
    await fs.writeFile(
      path.join(inputDirectory, 'pages/page_1.json'),
      JSON.stringify({ code: 200, data: { count: 0, limit: 15, page: 1, lists: [] } })
    )
    assert.deepEqual(new VerifyCrawler(inputDirectory, 0, 1, 0, '', false).verifyDownloads(), [])
    assert.equal(await importCommand(inputDirectory, 1, { svgHome }), 0)
    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      assert.equal((await db.select().from(collections)).length, 0)
      assert.equal((await db.select().from(icons)).length, 0)
    } finally {
      db.$client.close()
    }
    assert.deepEqual(await fs.readdir(path.join(svgHome, 'svg')), [])
    await assert.rejects(fs.access(path.join(inputDirectory, 'collections')), { code: 'ENOENT' })
    await assert.rejects(fs.access(path.join(inputDirectory, 'icons')), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('rejects missing input directories when the listing is not empty', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-missing-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  try {
    await fs.mkdir(path.join(inputDirectory, 'pages'), { recursive: true })
    await fs.writeFile(
      path.join(inputDirectory, 'pages/page_1.json'),
      JSON.stringify({ code: 200, data: { count: 1, limit: 15, page: 1, lists: [{ id: 42 }] } })
    )
    await assert.rejects(
      importCommand(inputDirectory, 1, { svgHome: path.join(tempDirectory, 'output') }),
      { code: 'ENOENT' }
    )
    await assert.rejects(fs.access(path.join(tempDirectory, 'output')), { code: 'ENOENT' })
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('rejects empty standalone collections without a listing', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-no-list-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  try {
    await fs.mkdir(path.join(inputDirectory, 'collections'), { recursive: true })
    await fs.mkdir(path.join(inputDirectory, 'icons'))
    await assert.rejects(
      importCommand(inputDirectory, 1, { svgHome: path.join(tempDirectory, 'output') }),
      /collections\/ 中没有可导入的 JSON 文件/
    )
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('accepts a database directory alias that resolves to the SVG home', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-alias-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  const alias = path.join(tempDirectory, 'output-alias')
  try {
    await createInput(inputDirectory, {
      code: 200,
      data: { id: 101, name: 'Arrow Right', origin_file: originSvg, show_svg: showSvg },
    })
    await fs.mkdir(svgHome)
    await fs.symlink(svgHome, alias, 'dir')
    const databasePath = path.join(alias, 'icon.db')
    await importCommand(inputDirectory, 1, { svgHome, databasePath })
    const db = createDb(databasePath)
    try {
      const imported = await db.select().from(icons)
      assert.equal(await readSvg(imported[0]!.originSvgPath, databasePath), originSvg)
    } finally {
      db.$client.close()
    }
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('cleans partial output when an icon payload is invalid', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-failure-test-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  await createInput(inputDirectory, { code: 500, data: null })
  try {
    await assert.rejects(importCommand(inputDirectory, 1, { svgHome }), /图标 JSON 不可用/)
    await assert.rejects(fs.access(path.join(svgHome, 'icon.db')))
    await assert.rejects(fs.access(path.join(svgHome, 'svg')))
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('skips only missing icons recorded as deleted when explicitly requested', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-deleted-test-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  await createInput(inputDirectory, undefined)
  const errorsPath = path.join(inputDirectory, 'errors.json')
  try {
    await fs.writeFile(
      errorsPath,
      JSON.stringify({
        errors: [
          {
            stage: 'Icon details',
            id: 101,
            error: 'API error: {"code":404,"message":"找不到这个图标"}',
          },
        ],
      })
    )
    await assert.rejects(importCommand(inputDirectory, 1, { svgHome }), /图标 JSON 不可用/)
    await importCommand(inputDirectory, 1, { svgHome, skipDeleted: true })
    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      assert.equal((await db.select().from(icons)).length, 0)
    } finally {
      db.$client.close()
    }
    await fs.writeFile(
      errorsPath,
      JSON.stringify({ errors: [{ stage: 'Icon details', id: 101, error: 'timeout' }] })
    )
    await assert.rejects(
      importCommand(inputDirectory, 1, { svgHome, skipDeleted: true }),
      /图标 JSON 不可用/
    )
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('skips invalid SVG only when requested and keeps JSON errors fatal', async () => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-import-invalid-svg-'))
  const inputDirectory = path.join(tempDirectory, 'input')
  const svgHome = path.join(tempDirectory, 'output')
  await createInput(inputDirectory, {
    code: 200,
    data: { id: 101, origin_file: '<svg', show_svg: showSvg },
  })
  try {
    await assert.rejects(importCommand(inputDirectory, 1, { svgHome }), /不是有效 SVG/)
    await importCommand(inputDirectory, 1, { svgHome, skipInvalidSvg: true })
    const db = createDb(path.join(svgHome, 'icon.db'))
    try {
      assert.equal((await db.select().from(icons)).length, 0)
    } finally {
      db.$client.close()
    }
    await fs.writeFile(path.join(inputDirectory, 'icons', '101.json'), '{invalid')
    await assert.rejects(
      importCommand(inputDirectory, 1, { svgHome, skipInvalidSvg: true }),
      /图标 JSON 不可用/
    )
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true })
  }
})

test('workspace CLI rejects ambiguous relative paths and accepts absolute paths', async t => {
  const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
  const tempDirectory = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-cli-paths-'))
  )
  t.after(async () => fs.rm(tempDirectory, { recursive: true, force: true }))
  const inputDirectory = path.join(tempDirectory, 'downloads')
  const svgHome = path.join(tempDirectory, 'data')
  await createInput(inputDirectory, {
    code: 200,
    data: { id: 101, name: 'Arrow Right', origin_file: originSvg, show_svg: showSvg },
  })
  await fs.mkdir(path.join(inputDirectory, 'pages'))
  await fs.writeFile(
    path.join(inputDirectory, 'pages', 'page_1.json'),
    JSON.stringify({ code: 200, data: { page: 1, count: 1, limit: 15, lists: [{ id: 42 }] } })
  )
  const run = promisify(execFile)
  const args = ['--filter', 'svghub-spider', 'exec', 'node', '--import', 'tsx', 'src/cli.ts']
  const options = {
    cwd: repositoryRoot,
    env: { ...process.env, SVG_HOME: svgHome },
  }
  const relativeInput = path.relative(repositoryRoot, inputDirectory)
  const changedDirectoryScript = `process.chdir('app/spider'); await import('./packages/database/dist/config.js')`
  await assert.rejects(
    run('pnpm', ['exec', 'node', '--input-type=module', '-e', changedDirectoryScript], {
      cwd: repositoryRoot,
      env: { ...process.env, SVG_HOME: 'relative-home' },
    }),
    /相对路径的调用目录不明确/
  )
  await assert.rejects(
    run('pnpm', [...args, '--output', inputDirectory, 'verify'], {
      cwd: repositoryRoot,
      env: { ...process.env, SVG_HOME: path.relative(repositoryRoot, svgHome) },
    }),
    /相对路径的调用目录不明确/
  )
  await assert.rejects(
    run('pnpm', [...args, '--output', relativeInput, 'verify'], options),
    /相对路径的调用目录不明确/
  )
  await assert.rejects(
    run('pnpm', [...args, 'import', '--input', relativeInput, '--workers', '1'], options),
    /相对路径的调用目录不明确/
  )
  await run('pnpm', [...args, '--output', inputDirectory, 'verify'], options)
  await run('pnpm', [...args, 'import', '--input', inputDirectory, '--workers', '1'], options)
  assert.ok((await fs.stat(path.join(svgHome, 'icon.db'))).isFile())
  assert.equal(
    await fs.readFile(path.join(svgHome, 'svg', '42', '101', 'origin.svg'), 'utf8'),
    originSvg
  )
})
