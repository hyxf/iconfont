import path from 'node:path'
import { CrawlerCore, crawlerArgs } from '../core/crawler.js'
import type { Id, JsonObject, Options } from '../core/types.js'
import { dataOf, integer, log, message, object, parseJson, saveJson, sorted } from '../core/json.js'
import { readRefreshState, recordCompletedIcons } from '../core/refresh-state.js'

export class RetryCrawler extends CrawlerCore {
  async retryErrors(workers: number): Promise<void> {
    const file = path.join(this.output, 'errors.json')
    let payload: JsonObject | null
    try {
      payload = object(parseJson(file))
    } catch (error) {
      throw new Error(`Cannot read ${file}: ${message(error)}`, { cause: error })
    }
    if (!Array.isArray(payload?.errors))
      throw new Error(`Invalid errors file: expected an errors array in ${file}`)
    const records = payload.errors
    const ids = new Set<Id>()
    for (const item of records) {
      const record = object(item)
      if (!record) throw new Error(`Invalid error record in ${file}`)
      if (record.stage !== 'Icon details')
        throw new Error('--retry-errors currently supports Icon details errors only')
      if (!integer(record.id)) throw new Error(`Invalid icon ID in ${file}: ${String(record.id)}`)
      ids.add(record.id)
    }
    if (!ids.size) {
      log('INFO', 'No failed icon details to retry')
      return
    }
    const marker = path.join(this.output, '.changed_collection_ids.json')
    const pending = readRefreshState(marker).icons
    log('INFO', `Retrying ${ids.size} failed icon details`)
    await this.parallelFetch(
      sorted(ids),
      workers,
      '/api/icon/iconInfo.json',
      id => ({ id, pid: '', cid: '' }),
      id => path.join(this.output, 'icons', `${id}.json`),
      'Icon details',
      (response, id) => dataOf(response)?.id === id,
      {
        responseValidator: (response, id) => {
          const data = dataOf(response)
          return data?.id === id && typeof data.show_svg === 'string' && !!data.show_svg.trim()
        },
        forceRefresh: true,
        onBatchSuccess: successful => {
          const completed = new Set(successful.filter(id => pending.has(id)))
          if (completed.size) {
            recordCompletedIcons(marker, completed)
            for (const id of completed) pending.delete(id)
          }
        },
      }
    )
    const failed = new Set(this.errors.map(error => error.id))
    const remaining = records.filter(item => {
      const id = object(item)?.id
      return !integer(id) || !ids.has(id) || failed.has(id)
    })
    saveJson(file, { ...payload, errors: remaining })
    log(
      'INFO',
      `Retry complete: ${ids.size - this.errors.length} succeeded, ${this.errors.length} still failed`
    )
  }
}

export async function retryErrorsCommand(options: Options): Promise<number> {
  const crawler = new RetryCrawler(...crawlerArgs(options))
  await crawler.retryErrors(options.workers)
  if (crawler.errors.length) return 1
  const errors = object(parseJson(path.join(options.output, 'errors.json')))?.errors
  return Array.isArray(errors) && errors.length ? 1 : 0
}
