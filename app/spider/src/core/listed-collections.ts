import path from 'node:path'
import type { Id } from './types.js'
import { dataOf, exists, integer, object, readJson, smallInteger } from './json.js'

export function listedCollections(output: string): Map<Id, unknown> {
  const first = path.join(output, 'pages', 'page_1.json')
  if (!exists(first)) throw new Error('No collection pages found; run the full crawl first')
  const firstData = dataOf(readJson(first))
  const count = firstData?.count
  const limit = firstData?.limit
  if (!smallInteger(count) || !smallInteger(limit) || limit <= 0)
    throw new Error(`Invalid count/limit in ${first}`)
  const collections = new Map<Id, unknown>()
  for (let page = 1; page <= Math.max(1, Math.ceil(count / limit)); page++) {
    const file = path.join(output, 'pages', `page_${page}.json`)
    if (!exists(file)) throw new Error(`Missing ${file}; run the full crawl first`)
    const data = dataOf(readJson(file))
    if (
      data?.page !== page ||
      data.limit !== limit ||
      data.count !== count ||
      !Array.isArray(data.lists)
    ) {
      throw new Error(`Inconsistent list page: ${file}`)
    }
    for (const item of data.lists) {
      const id = object(item)?.id
      if (!integer(id)) throw new Error(`Missing collection ID in ${file}`)
      collections.set(id, object(item)?.updated_at)
    }
  }
  if (collections.size !== count) {
    throw new Error(
      `List pages contain ${collections.size} unique groups, but API reported ${count}; refresh listings and retry`
    )
  }
  return collections
}
