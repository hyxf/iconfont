import fs from 'node:fs/promises'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { randomUUID } from 'node:crypto'
import { config } from '@svghub/database/config'
import { createDb, createImportWriter, migrateDb } from '@svghub/database'
import { dataOf, object, parseJson, readJson } from '../core/json.js'
import { listedCollections } from '../core/listed-collections.js'

type ImportResult =
  | { kind: 'imported'; iconId: number; name: string; originSvgPath: string; showSvgPath: string }
  | { kind: 'error'; iconId: number; reason: string; invalidSvg?: boolean }

interface ImportTask {
  collectionId: number
  iconId: number
  fallbackName: string
}

interface ImportJournal {
  version: 1
  phase: 'preparing' | 'committing' | 'committed'
  transactionId: string
  pid: number
  databasePath: string
  svgDirectory: string
  stagedDatabase: string
  stagedSvgHome: string
  existed: boolean[]
}

export interface ImportCommandOptions {
  svgHome?: string
  databasePath?: string
  skipDeleted?: boolean
  skipInvalidSvg?: boolean
}

function isInside(parent: string, child: string) {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

async function canonicalPath(target: string): Promise<string> {
  const missing: string[] = []
  let current = target
  while (true) {
    try {
      return path.join(await fs.realpath(current), ...missing.reverse())
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      const parent = path.dirname(current)
      if (parent === current) throw error
      missing.push(path.basename(current))
      current = parent
    }
  }
}

function safeId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function stringOrNull(value: unknown) {
  return typeof value === 'string' ? value : null
}

function numberOrZero(value: unknown) {
  return safeId(value) ? value : 0
}

async function askWorker(worker: Worker, task: ImportTask): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const onMessage = (result: ImportResult) => {
      cleanup()
      resolve(result)
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    const onExit = (code: number) => onError(new Error(`Import worker exited with code ${code}`))
    const cleanup = () => {
      worker.off('message', onMessage)
      worker.off('error', onError)
      worker.off('exit', onExit)
    }
    worker.once('message', onMessage)
    worker.once('error', onError)
    worker.once('exit', onExit)
    worker.postMessage(task)
  })
}

async function processBatch(workers: Worker[], tasks: ImportTask[]) {
  const results = new Array<ImportResult>(tasks.length)
  await Promise.all(
    workers.map(async (worker, workerIndex) => {
      for (let index = workerIndex; index < tasks.length; index += workers.length) {
        results[index] = await askWorker(worker, tasks[index])
      }
    })
  )
  return results
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.lstat(target)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function syncDirectories(directories: string[]): Promise<void> {
  for (const directory of new Set(directories)) {
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined
    try {
      handle = await fs.open(directory, 'r')
      await handle.sync()
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (!['EACCES', 'EBADF', 'EISDIR', 'EINVAL', 'ENOTSUP', 'EPERM'].includes(code ?? '')) {
        throw error
      }
      console.warn(`当前文件系统不支持目录同步，无法确认元数据持久化: ${directory}`)
    } finally {
      await handle?.close()
    }
  }
}

async function removeStagingDirectories(...directories: (string | undefined)[]): Promise<void> {
  const results = await Promise.allSettled(
    directories
      .filter((directory): directory is string => !!directory)
      .map(directory => fs.rm(directory, { recursive: true, force: true }))
  )
  for (const result of results) {
    if (result.status === 'rejected') {
      console.warn(`无法清理导入临时目录: ${String(result.reason)}`)
    }
  }
}

function importOutputs(journal: ImportJournal) {
  return [
    ...['', '-wal', '-shm', '-journal'].map(suffix => ({
      staged: `${journal.stagedDatabase}${suffix}`,
      target: `${journal.databasePath}${suffix}`,
    })),
    { staged: path.join(journal.stagedSvgHome, 'svg'), target: journal.svgDirectory },
  ]
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function readImportJournal(
  value: unknown,
  journalPath: string,
  databasePath: string,
  svgDirectory: string
): ImportJournal {
  const record = object(value)
  const phase = record?.phase
  const transactionId = record?.transactionId
  const pid = record?.pid
  const stagedDatabase = record?.stagedDatabase
  const stagedSvgHome = record?.stagedSvgHome
  const existed = record?.existed
  if (
    record?.version !== 1 ||
    !['preparing', 'committing', 'committed'].includes(String(phase)) ||
    typeof transactionId !== 'string' ||
    !/^[\da-f-]{36}$/.test(transactionId) ||
    typeof pid !== 'number' ||
    !Number.isSafeInteger(pid) ||
    pid < 1 ||
    record.databasePath !== databasePath ||
    record.svgDirectory !== svgDirectory ||
    typeof stagedDatabase !== 'string' ||
    typeof stagedSvgHome !== 'string' ||
    !Array.isArray(existed) ||
    (phase === 'preparing' ? existed.length !== 0 : existed.length !== 5) ||
    existed.some(item => typeof item !== 'boolean')
  ) {
    throw new Error(`Invalid pending import journal: ${journalPath}`)
  }

  const stagedDatabaseDirectory = path.dirname(stagedDatabase)
  if (
    path.dirname(stagedDatabaseDirectory) !== path.dirname(databasePath) ||
    !path.basename(stagedDatabaseDirectory).startsWith('.svghub-db-import-') ||
    path.basename(stagedDatabase) !== path.basename(databasePath) ||
    path.dirname(stagedSvgHome) !== path.dirname(svgDirectory) ||
    !path.basename(stagedSvgHome).startsWith('.svghub-svg-import-')
  ) {
    throw new Error(`Invalid staging paths in import journal: ${journalPath}`)
  }

  return {
    version: 1,
    phase: phase as ImportJournal['phase'],
    transactionId,
    pid,
    databasePath,
    svgDirectory,
    stagedDatabase,
    stagedSvgHome,
    existed: existed as boolean[],
  }
}

async function writeExclusiveJournal(file: string, journal: ImportJournal): Promise<void> {
  const temporary = `${file}.${journal.transactionId}.tmp`
  try {
    const handle = await fs.open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(journal, null, 2)}\n`, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.link(temporary, file)
  } finally {
    await fs.rm(temporary, { force: true })
  }
  await syncDirectories([path.dirname(file)])
}

async function saveImportJournal(file: string, journal: ImportJournal): Promise<void> {
  const temporary = `${file}.${journal.transactionId}.${randomUUID()}.tmp`
  try {
    const handle = await fs.open(temporary, 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(journal, null, 2)}\n`, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.rename(temporary, file)
  } finally {
    await fs.rm(temporary, { force: true })
  }
  await syncDirectories([path.dirname(file)])
}

async function cleanJournalArtifacts(
  journalPath: string,
  journal: ImportJournal,
  includeBackups: boolean
): Promise<void> {
  if (includeBackups) {
    for (const output of importOutputs(journal)) {
      await fs.rm(`${output.target}.svghub-backup-${journal.transactionId}`, {
        recursive: true,
        force: true,
      })
    }
  }
  await fs.rm(path.dirname(journal.stagedDatabase), { recursive: true, force: true })
  await fs.rm(journal.stagedSvgHome, { recursive: true, force: true })
  await syncDirectories([path.dirname(journal.databasePath), path.dirname(journal.svgDirectory)])
  await fs.rm(journalPath, { force: true })
  await syncDirectories([path.dirname(journalPath)])
}

async function recoverPendingImport(
  journalPath: string,
  databasePath: string,
  svgDirectory: string,
  ownedTransactionId?: string
): Promise<void> {
  if (!(await pathExists(journalPath))) return

  const journal = readImportJournal(parseJson(journalPath), journalPath, databasePath, svgDirectory)
  if (
    journal.phase !== 'committed' &&
    journal.transactionId !== ownedTransactionId &&
    isProcessAlive(journal.pid)
  ) {
    throw new Error('另一个 Spider 导入任务正在替换数据库和 SVG')
  }

  const outputs = importOutputs(journal)
  if (journal.phase === 'committing') {
    for (let index = outputs.length - 1; index >= 0; index--) {
      const output = outputs[index]
      const backup = `${output.target}.svghub-backup-${journal.transactionId}`
      const [backupExists, stagedExists, targetExists] = await Promise.all([
        pathExists(backup),
        pathExists(output.staged),
        pathExists(output.target),
      ])

      if (backupExists) {
        await fs.rm(output.target, { recursive: true, force: true })
        await fs.rename(backup, output.target)
      } else if (journal.existed[index]) {
        if (!targetExists) throw new Error(`Cannot restore missing import output: ${output.target}`)
      } else if (!stagedExists) {
        await fs.rm(output.target, { recursive: true, force: true })
      } else if (targetExists) {
        throw new Error(`Unexpected output while recovering import: ${output.target}`)
      }
    }
    await syncDirectories(outputs.map(output => path.dirname(output.target)))
  }

  await cleanJournalArtifacts(journalPath, journal, journal.phase === 'committed')
}

async function replaceOutputs(
  stagedDatabase: string,
  databasePath: string,
  stagedSvgDirectory: string,
  svgDirectory: string,
  journalPath: string
): Promise<void> {
  const transactionId = randomUUID()
  const journal: ImportJournal = {
    version: 1,
    phase: 'preparing',
    transactionId,
    pid: process.pid,
    databasePath,
    svgDirectory,
    stagedDatabase,
    stagedSvgHome: path.dirname(stagedSvgDirectory),
    existed: [],
  }
  await writeExclusiveJournal(journalPath, journal)
  try {
    const outputs = importOutputs(journal)
    journal.existed = await Promise.all(outputs.map(output => pathExists(output.target)))
    journal.phase = 'committing'
    await saveImportJournal(journalPath, journal)

    for (const [index, output] of outputs.entries()) {
      if (journal.existed[index]) {
        await fs.rename(output.target, `${output.target}.svghub-backup-${transactionId}`)
      }
    }
    await syncDirectories(outputs.map(output => path.dirname(output.target)))
    for (const output of outputs) {
      if (await pathExists(output.staged)) await fs.rename(output.staged, output.target)
    }
    await syncDirectories(outputs.map(output => path.dirname(output.target)))

    journal.phase = 'committed'
    await saveImportJournal(journalPath, journal)
  } catch (error) {
    try {
      await recoverPendingImport(journalPath, databasePath, svgDirectory, transactionId)
    } catch (recoveryError) {
      throw new AggregateError([error, recoveryError], '替换导入数据失败，且恢复旧数据时发生错误', {
        cause: recoveryError,
      })
    }
    throw error
  }

  try {
    await recoverPendingImport(journalPath, databasePath, svgDirectory, transactionId)
  } catch (error) {
    console.warn(`导入已完成，但旧数据备份尚未清理: ${String(error)}`)
  }
}

export async function importCommand(
  inputDirectory: string,
  workerCount: number,
  options: ImportCommandOptions = {}
): Promise<number> {
  if (!Number.isSafeInteger(workerCount) || workerCount < 1 || workerCount > 64) {
    throw new Error('导入 worker 数量必须是 1 到 64 之间的整数')
  }
  const requestedSvgHome = options.svgHome ?? config.svgHome
  const svgHome = await canonicalPath(path.resolve(requestedSvgHome))
  const databasePath = path.resolve(
    options.databasePath ??
      (options.svgHome ? path.join(requestedSvgHome, 'icon.db') : config.database)
  )
  const svgDirectory = path.join(svgHome, 'svg')
  if (svgHome === path.parse(svgHome).root) {
    throw new Error('不能使用文件系统根目录作为数据目录')
  }
  const journalPath = path.join(svgHome, '.svghub-import-journal.json')
  const databaseDirectory = await canonicalPath(path.dirname(databasePath))
  const databaseTarget = path.join(databaseDirectory, path.basename(databasePath))
  const databaseOutputs = ['', '-wal', '-shm', '-journal'].map(
    suffix => `${databaseTarget}${suffix}`
  )
  // Reserve case variants even before the destination directory exists.
  const reservedJournalPath = journalPath.toLowerCase()
  const reservedSvgDirectory = svgDirectory.toLowerCase()
  if (
    databaseOutputs.some(output => {
      const candidate = output.toLowerCase()
      return (
        candidate === reservedJournalPath ||
        isInside(candidate, reservedSvgDirectory) ||
        isInside(reservedSvgDirectory, candidate)
      )
    })
  ) {
    throw new Error('数据库路径不能与导入日志或 SVG 目录重叠')
  }
  await recoverPendingImport(journalPath, databasePath, svgDirectory)
  if (databaseDirectory !== svgHome) {
    throw new Error('数据库必须位于 SVG 数据目录中')
  }

  const inputDir = await fs.realpath(inputDirectory)
  const collectionsDir = path.join(inputDir, 'collections')
  const iconsDir = path.join(inputDir, 'icons')
  const hasListings = await pathExists(path.join(inputDir, 'pages'))
  const listed = hasListings ? listedCollections(inputDir) : undefined
  const allowMissingDirectories = listed?.size === 0
  for (const directory of [collectionsDir, iconsDir]) {
    try {
      if (!(await fs.stat(directory)).isDirectory()) {
        throw new Error('输入目录必须包含 collections/ 和 icons/')
      }
    } catch (error) {
      if (allowMissingDirectories && (error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
  }
  const collectionFiles = hasListings
    ? [...listed!.keys()].map(id => `${id}.json`)
    : (await fs.readdir(collectionsDir)).filter(file => /^\d+\.json$/.test(file))
  collectionFiles.sort((a, b) => Number(a.slice(0, -5)) - Number(b.slice(0, -5)))
  if (!hasListings && !collectionFiles.length)
    throw new Error('collections/ 中没有可导入的 JSON 文件')

  const deletedIcons = new Set<number>()
  if (options.skipDeleted) {
    const errorData = object(parseJson(path.join(inputDir, 'errors.json')))
    if (!Array.isArray(errorData?.errors)) throw new Error('errors.json 格式无效')
    for (const entry of errorData.errors) {
      const item = object(entry)
      if (
        item?.stage === 'Icon details' &&
        safeId(item.id) &&
        typeof item.error === 'string' &&
        /"code"\s*:\s*404\s*[,}]/.test(item.error)
      )
        deletedIcons.add(item.id)
    }
  }

  if (
    isInside(inputDir, databasePath) ||
    isInside(databasePath, inputDir) ||
    isInside(inputDir, svgDirectory) ||
    isInside(svgDirectory, inputDir)
  ) {
    throw new Error('导入目录不能与数据库或 SVG 目录重叠，也不能使用文件系统根目录')
  }

  let db: ReturnType<typeof createDb> | undefined
  const workers: Worker[] = []
  let stagedDatabaseDirectory: string | undefined
  let stagedSvgHome: string | undefined
  let stagedDatabase: string | undefined
  let succeeded = false
  let closeError: Error | undefined
  try {
    // The importer owns this database. Run it while other database clients are stopped.
    await fs.mkdir(svgHome, { recursive: true })
    await fs.mkdir(path.dirname(databasePath), { recursive: true })
    stagedDatabaseDirectory = await fs.mkdtemp(
      path.join(path.dirname(databasePath), '.svghub-db-import-')
    )
    stagedSvgHome = await fs.mkdtemp(path.join(svgHome, '.svghub-svg-import-'))
    stagedDatabase = path.join(stagedDatabaseDirectory, path.basename(databasePath))
    await fs.mkdir(path.join(stagedSvgHome, 'svg'))

    db = createDb(stagedDatabase)
    migrateDb(db)
    const importWriter = createImportWriter(db)

    const workerSource = import.meta.url.endsWith('.ts')
      ? './import-worker.ts'
      : './import-worker.js'
    const workerUrl = new URL(workerSource, import.meta.url)
    for (let index = 0; index < workerCount; index++) {
      workers.push(
        new Worker(workerUrl, {
          workerData: { inputDir, svgHome: stagedSvgHome },
        })
      )
    }

    let imported = 0
    let collections = 0
    let skipped = 0
    let skippedInvalid = 0
    const batchSize = workerCount * 8
    for (const file of collectionFiles) {
      const data = dataOf(readJson(path.join(collectionsDir, file)))
      const collection = object(data?.collection)
      if (!collection || !safeId(collection.id) || !Array.isArray(data?.icons)) {
        throw new Error(`分组 JSON 格式无效: ${file}`)
      }
      if (String(collection.id) !== file.slice(0, -5)) {
        throw new Error(`分组 ID 与文件名不匹配: ${file}`)
      }
      const collectionId = collection.id
      importWriter.insertCollection({
        sourceId: collection.id,
        name: typeof collection.name === 'string' ? collection.name : `分组 ${collection.id}`,
        description: stringOrNull(collection.description),
        slug: stringOrNull(collection.slug),
        visitsCount: numberOrZero(collection.visits_count),
        likesCount: numberOrZero(collection.likes_count),
        favoriteCount: numberOrZero(collection.favorite_count),
        createdAt: stringOrNull(collection.created_at),
        updatedAt: stringOrNull(collection.updated_at),
      })
      collections++

      const seen = new Set<number>()
      const tasks: ImportTask[] = []
      for (const entry of data.icons) {
        const icon = object(entry)
        if (!safeId(icon?.id)) throw new Error(`分组 JSON 中存在无效图标 ID: ${file}`)
        if (seen.has(icon.id)) continue
        seen.add(icon.id)
        if (deletedIcons.has(icon.id)) {
          try {
            await fs.access(path.join(iconsDir, `${icon.id}.json`))
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
            skipped++
            continue
          }
        }
        tasks.push({
          collectionId: collection.id,
          iconId: icon.id,
          fallbackName: typeof icon.name === 'string' ? icon.name : `icon_${icon.id}`,
        })
      }
      let collectionCount = 0
      for (let offset = 0; offset < tasks.length; offset += batchSize) {
        const results = await processBatch(workers, tasks.slice(offset, offset + batchSize))
        const failure = results.find(
          result => result.kind === 'error' && !(options.skipInvalidSvg && result.invalidSvg)
        )
        if (failure?.kind === 'error') {
          const hint = failure.invalidSvg ? '；如需跳过无效 SVG，可添加 --skip-invalid-svg' : ''
          throw new Error(`${collection.id}/${failure.iconId}: ${failure.reason}${hint}`)
        }
        const importedRecords = results.flatMap(result => {
          if (result.kind === 'error') {
            skippedInvalid++
            console.warn(`跳过无效图标 ${collectionId}/${result.iconId}: ${result.reason}`)
            return []
          }
          return [
            {
              sourceId: result.iconId,
              name: result.name,
              originSvgPath: result.originSvgPath,
              showSvgPath: result.showSvgPath,
            },
          ]
        })
        importWriter.writeIcons(collection.id, importedRecords)
        imported += importedRecords.length
        collectionCount += importedRecords.length
      }
      importWriter.updateIconCount(collection.id, collectionCount)
      if (collections % 100 === 0) {
        console.log(`已导入 ${collections}/${collectionFiles.length} 个分组，${imported} 个图标`)
      }
    }
    console.log(
      `导入完成：${collections} 个分组，${imported} 个图标，跳过 ${skipped} 个已删除图标、${skippedInvalid} 个无效 SVG`
    )
    succeeded = true
  } finally {
    const stopped = await Promise.allSettled(workers.map(worker => worker.terminate()))
    for (const result of stopped) {
      if (result.status === 'rejected')
        console.error(`无法停止导入 worker: ${String(result.reason)}`)
    }
    try {
      db?.$client.close()
    } catch (error) {
      closeError = error instanceof Error ? error : new Error('关闭数据库失败')
    }
    if (!succeeded) {
      await removeStagingDirectories(stagedDatabaseDirectory, stagedSvgHome)
      console.error('导入失败，已清理临时数据库和 SVG 文件；现有数据未更改')
    }
    if (closeError) {
      if (!succeeded) console.error(`关闭数据库时出错: ${closeError.message}`)
    }
  }
  try {
    if (closeError) throw closeError
    if (!stagedDatabase || !stagedSvgHome) throw new Error('导入临时目录未创建')
    await replaceOutputs(
      stagedDatabase,
      databasePath,
      path.join(stagedSvgHome, 'svg'),
      svgDirectory,
      journalPath
    )
  } finally {
    await removeStagingDirectories(stagedDatabaseDirectory, stagedSvgHome)
  }
  return 0
}
