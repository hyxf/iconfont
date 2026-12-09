import path from 'node:path'
import { CrawlerCore, crawlerArgs } from '../core/crawler.js'
import type { Id, JsonObject, Options, RefreshState } from '../core/types.js'
import {
  dataOf,
  exists,
  integer,
  log,
  message,
  object,
  readJson,
  saveJson,
  smallInteger,
  sorted,
} from '../core/json.js'
import { readRefreshState, recordCompletedIcons, saveRefreshState } from '../core/refresh-state.js'
import { errorKey } from '../core/utils.js'
import { Progress } from '../core/progress.js'
import { listedCollections } from '../core/listed-collections.js'

export class RunCrawler extends CrawlerCore {
  async runListings(limit: number): Promise<void> {
    let page = 1
    let expectedCount: number | null = null
    const seenIds = new Set<Id>()
    let listingProgress: Progress | null = null
    log('INFO', 'Fetching collection listing pages')
    while (true) {
      const currentPage = page
      const valid = (payload: JsonObject): boolean => {
        const data = dataOf(payload)
        return (
          !!data &&
          Array.isArray(data.lists) &&
          data.lists.every(item => integer(object(item)?.id)) &&
          smallInteger(data.count) &&
          (expectedCount === null || data.count === expectedCount) &&
          data.page === currentPage &&
          data.limit === limit
        )
      }
      const listing = await this.fetch(
        this.mainWorker,
        '/api/collections.json',
        { type: 3, sort: 'time', page, limit, keyword: '' },
        path.join(this.output, 'pages', `page_${page}.json`),
        { validator: valid, responseValidator: valid }
      )
      const data = dataOf(listing)
      const items = data?.lists
      if (!Array.isArray(items)) throw new Error(`Missing data.lists on page ${page}`)
      for (const item of items) {
        const id = object(item)?.id
        if (integer(id)) seenIds.add(id)
      }
      const count = data?.count
      const effectiveLimit = data?.limit
      if (!smallInteger(count) || !smallInteger(effectiveLimit) || effectiveLimit <= 0) {
        throw new Error(`Missing count/limit on page ${page}`)
      }
      if (expectedCount === null) expectedCount = count
      else if (count !== expectedCount)
        throw new Error(`Collection count changed while reading page ${page}; rerun listings`)
      if (page === 1) {
        log(
          'INFO',
          `Listing reports ${count} collections across ${Math.ceil(count / effectiveLimit)} pages`
        )
        if (process.stderr.isTTY)
          listingProgress = new Progress(
            'Listing pages',
            Math.max(1, Math.ceil(count / effectiveLimit))
          )
      }
      if (listingProgress) listingProgress.update()
      else {
        const totalPages = Math.max(1, Math.ceil(count / effectiveLimit))
        if (
          page === 1 ||
          page % Math.max(1, Math.floor(totalPages / 100)) === 0 ||
          page === totalPages
        )
          log('INFO', `Listing pages progress: ${page}/${totalPages}`)
      }
      if (page * effectiveLimit >= count || items.length === 0) break
      page++
    }
    listingProgress?.finish()
    if (seenIds.size !== expectedCount) {
      throw new Error(
        `List pages contain ${seenIds.size} unique groups, but API reported ${expectedCount}; refresh listings and retry`
      )
    }
    log('INFO', `Listings complete: ${page} pages, ${seenIds.size} unique groups`)
  }

  async runCollections(workers: number): Promise<void> {
    const collections = listedCollections(this.output)
    const changed = new Set<Id>()
    const marker = path.join(this.output, '.changed_collection_ids.json')
    const progress = new Progress('Checking collection cache', collections.size)
    for (const [id, updatedAt] of collections) {
      const file = path.join(this.output, 'collections', `${id}.json`)
      try {
        const data = dataOf(readJson(file))
        const collection = object(data?.collection)
        if (
          this.refresh ||
          collection?.id !== id ||
          (updatedAt !== null && updatedAt !== undefined && collection.updated_at !== updatedAt) ||
          !Array.isArray(data?.icons)
        ) {
          changed.add(id)
        }
      } catch {
        changed.add(id)
      }
      progress.update()
    }
    progress.finish()
    let state: RefreshState
    try {
      state = readRefreshState(marker)
    } catch (error) {
      throw new Error(`Invalid changed-collection marker ${marker}: ${message(error)}`, {
        cause: error,
      })
    }
    this.resolvedErrorKeys.add(errorKey('Icon enumeration', 'marker'))
    for (const id of changed) state.collections.add(id)
    saveRefreshState(marker, state)
    const ids = sorted(
      [...collections]
        .filter(
          ([id, updatedAt]) =>
            this.refresh ||
            changed.has(id) ||
            !!updatedAt ||
            !exists(path.join(this.output, 'collections', `${id}.json`))
        )
        .map(([id]) => id)
    )
    await this.parallelFetch(
      ids,
      workers,
      '/api/collection/detail.json',
      id => ({ id }),
      id => path.join(this.output, 'collections', `${id}.json`),
      'Collection details',
      (payload, id) => {
        const data = dataOf(payload)
        const collection = object(data?.collection)
        return (
          !!collection &&
          Array.isArray(data?.icons) &&
          !changed.has(id) &&
          collection.id === id &&
          (!collections.get(id) || collection.updated_at === collections.get(id))
        )
      },
      {
        responseValidator: (payload, id) => {
          const data = dataOf(payload)
          return object(data?.collection)?.id === id && Array.isArray(data?.icons)
        },
      }
    )
    log(
      'INFO',
      `Collection details complete: ${collections.size} checked; ${changed.size} new or updated`
    )
  }

  async runIcons(workers: number): Promise<void> {
    const collections = listedCollections(this.output)
    const marker = path.join(this.output, '.changed_collection_ids.json')
    let stateValid = true
    let state: RefreshState
    try {
      state = readRefreshState(marker)
    } catch (error) {
      this.errors.push({
        stage: 'Icon enumeration',
        id: 'marker',
        error: `Invalid changed-collection marker ${marker}: ${message(error)}`,
      })
      state = { collections: new Set(), icons: new Set() }
      stateValid = false
    }
    state.collections = new Set([...state.collections].filter(id => collections.has(id)))
    const iconIds = new Set<Id>()
    const expanded = new Set<Id>()
    const progress = new Progress('Reading collection icons', collections.size)
    for (const id of sorted(collections.keys())) {
      const file = path.join(this.output, 'collections', `${id}.json`)
      if (!exists(file)) {
        this.errors.push({
          stage: 'Icon enumeration',
          id,
          error: `Missing collection detail: ${file}`,
        })
        progress.update()
        continue
      }
      let icons: unknown[]
      try {
        const data = dataOf(readJson(file))
        const collection = object(data?.collection)
        if (collection?.id !== id) throw new Error(`Collection ID does not match listing: ${file}`)
        if (!Array.isArray(data?.icons)) throw new Error(`Missing icons in ${file}`)
        if (collections.get(id) && collection.updated_at !== collections.get(id)) {
          throw new Error(`Collection detail is stale: ${file}`)
        }
        icons = data.icons
      } catch (error) {
        this.errors.push({ stage: 'Icon enumeration', id, error: message(error) })
        progress.update()
        continue
      }
      let allValid = true
      for (const icon of icons) {
        const iconId = object(icon)?.id
        if (!integer(iconId)) {
          this.errors.push({ stage: 'Icon enumeration', id, error: `Missing icon ID in ${file}` })
          allValid = false
          continue
        }
        iconIds.add(iconId)
        if (state.collections.has(id)) state.icons.add(iconId)
      }
      if (allValid) {
        expanded.add(id)
        this.resolvedErrorKeys.add(errorKey('Icon enumeration', id))
      }
      progress.update()
    }
    progress.finish()
    for (const id of expanded) state.collections.delete(id)
    if (!this.errors.length)
      for (const id of state.icons) if (!iconIds.has(id)) state.icons.delete(id)
    if (this.refresh) for (const id of iconIds) state.icons.add(id)
    if (stateValid) saveRefreshState(marker, state)
    const ordered = sorted(iconIds)
    const refreshCount = ordered.filter(id => state.icons.has(id)).length
    log(
      'INFO',
      `Found ${ordered.length} unique visible icons in ${collections.size} collection details`
    )
    const ignored = this.ignoredErrors.get('Icon details') ?? new Set<Id>()
    const fetchIds: Id[] = []
    const cacheProgress = new Progress('Checking icon cache', ordered.length)
    for (const id of ordered) {
      let reusable = false
      if (!ignored.has(id) && !state.icons.has(id) && !this.refresh) {
        try {
          const data = dataOf(readJson(path.join(this.output, 'icons', `${id}.json`)))
          reusable = data?.id === id && typeof data.show_svg === 'string' && !!data.show_svg.trim()
          if (reusable) this.resolvedErrorKeys.add(errorKey('Icon details', id))
        } catch {
          /* invalid cache is fetched below */
        }
      }
      if (!reusable && !ignored.has(id)) fetchIds.push(id)
      cacheProgress.update()
    }
    cacheProgress.finish()
    const ignoredCount = ordered.filter(id => ignored.has(id)).length
    const reusableCount = ordered.length - fetchIds.length - ignoredCount
    log(
      'INFO',
      `Icon cache scan complete: ${reusableCount} reusable, ${ignoredCount} ignored, ${fetchIds.length} need network requests`
    )
    await this.parallelFetch(
      fetchIds,
      workers,
      '/api/icon/iconInfo.json',
      id => ({ id, pid: '', cid: '' }),
      id => path.join(this.output, 'icons', `${id}.json`),
      'Icon details',
      (payload, id) => {
        const data = dataOf(payload)
        return (
          !state.icons.has(id) &&
          data?.id === id &&
          typeof data.show_svg === 'string' &&
          !!data.show_svg.trim()
        )
      },
      {
        responseValidator: (payload, id) => {
          const data = dataOf(payload)
          return data?.id === id && typeof data.show_svg === 'string' && !!data.show_svg.trim()
        },
        onBatchSuccess: successful => {
          const completed = new Set<Id>(successful.filter(id => state.icons.has(id)))
          if (stateValid && completed.size) {
            recordCompletedIcons(marker, completed)
            for (const id of completed) state.icons.delete(id)
          }
        },
      }
    )
    if (stateValid && !state.collections.size && !state.icons.size) saveRefreshState(marker, state)
    log(
      'INFO',
      `Icon details complete: ${ordered.length} checked; ${refreshCount} scheduled for refresh`
    )
  }
}

export async function runCommand(options: Options): Promise<number> {
  const crawler = new RunCrawler(...crawlerArgs(options))
  try {
    crawler.loadPreviousErrors(options.ignoreErrors)
  } catch (error) {
    log('ERROR', message(error))
    return 1
  }
  let activeStage = 'Crawl'
  try {
    if (options.stage === 'all' || options.stage === 'listings') {
      activeStage = 'Collection listings'
      log('INFO', 'Stage 1/3: collection listings')
      await crawler.runListings(options.limit)
      crawler.resolvedErrorKeys.add(errorKey(activeStage, 'run'))
    }
    if (options.stage === 'all' || options.stage === 'collections') {
      activeStage = 'Collection details'
      log('INFO', 'Stage 2/3: collection details')
      await crawler.runCollections(options.workers)
      crawler.resolvedErrorKeys.add(errorKey(activeStage, 'run'))
    }
    if (options.stage === 'all' || options.stage === 'icons') {
      activeStage = 'Icon details'
      log('INFO', 'Stage 3/3: icon details')
      await crawler.runIcons(options.workers)
      crawler.resolvedErrorKeys.add(errorKey(activeStage, 'run'))
    }
  } catch (error) {
    crawler.errors.push({ stage: activeStage, id: 'run', error: message(error) })
  }
  const newKeys = new Set(crawler.errors.map(error => errorKey(error.stage, error.id)))
  const unresolved = crawler.preservedErrorRecords.filter(item => {
    const record = object(item)
    if (
      !record ||
      typeof record.stage !== 'string' ||
      !(integer(record.id) || typeof record.id === 'string')
    )
      return true
    const key = errorKey(record.stage, record.id)
    return !crawler.resolvedErrorKeys.has(key) && !newKeys.has(key)
  })
  saveJson(path.join(options.output, 'errors.json'), { errors: [...unresolved, ...crawler.errors] })
  if (crawler.errors.length) {
    log(
      'ERROR',
      `Crawl finished with ${crawler.errors.length} new errors; see ${path.join(options.output, 'errors.json')}`
    )
    return 1
  }
  if (unresolved.length)
    log('INFO', `Run completed; retained ${unresolved.length} unresolved previous errors`)
  return 0
}
