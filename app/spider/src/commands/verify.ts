import path from 'node:path'
import { CrawlerCore, crawlerArgs } from '../core/crawler.js'
import type { Id, Options } from '../core/types.js'
import {
  dataOf,
  integer,
  log,
  message,
  object,
  readJson,
  smallInteger,
  sorted,
} from '../core/json.js'
import { readRefreshState } from '../core/refresh-state.js'
import { Progress } from '../core/progress.js'
import { originSvg, validSvg } from '../core/svg.js'

export class VerifyCrawler extends CrawlerCore {
  verifyDownloads(): string[] {
    const problems: string[] = []
    const marker = path.join(this.output, '.changed_collection_ids.json')
    try {
      const state = readRefreshState(marker)
      if (state.collections.size || state.icons.size) {
        problems.push(
          `Pending icon refreshes: ${state.collections.size} collections, ${state.icons.size} icons; run the icons stage`
        )
      }
    } catch (error) {
      problems.push(`Invalid changed-collection marker ${marker}: ${message(error)}`)
    }
    const first = path.join(this.output, 'pages', 'page_1.json')
    let count: number
    let limit: number
    try {
      const data = dataOf(readJson(first))
      if (!smallInteger(data?.count) || !smallInteger(data?.limit) || data.limit <= 0)
        throw new Error('missing or invalid count/limit')
      count = data.count
      limit = data.limit
    } catch (error) {
      problems.push(`Cannot read listing metadata from ${first}: ${message(error)}`)
      return problems
    }
    const collections = new Map<Id, unknown>()
    const pageCount = Math.max(1, Math.ceil(count / limit))
    const pagesProgress = new Progress('Listing pages', pageCount)
    for (let page = 1; page <= pageCount; page++) {
      const file = path.join(this.output, 'pages', `page_${page}.json`)
      try {
        const data = dataOf(readJson(file))
        if (
          data?.page !== page ||
          data.limit !== limit ||
          data.count !== count ||
          !Array.isArray(data.lists)
        ) {
          throw new Error('page metadata does not match listing')
        }
        for (const item of data.lists) {
          const id = object(item)?.id
          if (!integer(id)) throw new Error('listing item is missing an integer ID')
          collections.set(id, object(item)?.updated_at)
        }
      } catch (error) {
        problems.push(`Invalid or missing listing page ${file}: ${message(error)}`)
      }
      pagesProgress.update()
    }
    pagesProgress.finish()
    if (collections.size !== count)
      problems.push(
        `Listings contain ${collections.size} unique collections; API metadata says ${count}`
      )
    const icons = new Set<Id>()
    const collectionsProgress = new Progress('Collection details', collections.size)
    for (const [id, updatedAt] of collections) {
      const file = path.join(this.output, 'collections', `${id}.json`)
      try {
        const data = dataOf(readJson(file))
        const collection = object(data?.collection)
        if (collection?.id !== id) throw new Error('collection ID does not match listing')
        if (updatedAt && collection.updated_at !== updatedAt)
          throw new Error('collection detail is stale')
        if (!Array.isArray(data?.icons)) throw new Error('missing data.icons list')
        for (const icon of data.icons) {
          const iconId = object(icon)?.id
          if (!integer(iconId)) throw new Error('collection contains an icon without an integer ID')
          icons.add(iconId)
        }
      } catch (error) {
        problems.push(`Invalid or missing collection detail ${file}: ${message(error)}`)
      }
      collectionsProgress.update()
    }
    collectionsProgress.finish()
    const iconsProgress = new Progress('Icon details', icons.size)
    for (const id of sorted(icons)) {
      const file = path.join(this.output, 'icons', `${id}.json`)
      try {
        const data = dataOf(readJson(file))
        if (data?.id !== id || typeof data.show_svg !== 'string' || !data.show_svg.trim()) {
          throw new Error('icon ID or show_svg is invalid')
        }
        if (!originSvg(data.origin_file, data.show_svg, data.width, data.height))
          throw new Error('origin_file is not a valid SVG')
        if (!validSvg(data.show_svg)) throw new Error('show_svg is not a valid SVG')
      } catch (error) {
        problems.push(`Invalid or missing icon JSON ${file}: ${message(error)}`)
      }
      iconsProgress.update()
    }
    iconsProgress.finish()
    return problems
  }
}

export function verifyCommand(options: Options): number {
  const problems = new VerifyCrawler(...crawlerArgs(options)).verifyDownloads()
  if (problems.length) {
    log('ERROR', `Verification failed: ${problems.length} problem(s) found`)
    for (const problem of problems) log('ERROR', problem)
    return 1
  }
  log('INFO', 'Verification passed: all listed collections and visible icons have valid JSON')
  return 0
}
