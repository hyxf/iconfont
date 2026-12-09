import axios, { type AxiosInstance } from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { stringify } from 'lossless-json'
import path from 'node:path'
import { CookieJar } from 'tough-cookie'
import type { ErrorRecord, Id, JsonObject, Options } from './types.js'
import {
  exists,
  integer,
  log,
  message,
  object,
  parseJson,
  parseJsonText,
  readJson,
  saveJson,
} from './json.js'
import { errorKey, sleep } from './utils.js'
import { Progress } from './progress.js'

export const BASE_URL = 'https://www.iconfont.cn'

export function crawlerArgs(options: Options) {
  return [
    options.output,
    options.delay,
    options.timeout,
    options.retries,
    process.env.ICONFONT_COOKIE ?? '',
    options.refresh,
    process.env.ICONFONT_BASE_URL ?? BASE_URL,
  ] as const
}

interface FetchOptions {
  validator?: (payload: JsonObject) => boolean
  responseValidator?: (payload: JsonObject) => boolean
}
interface ParallelFetchOptions {
  responseValidator?: (payload: JsonObject, id: Id) => boolean
  onBatchSuccess?: (ids: Id[]) => void
  forceRefresh?: boolean
}
interface Worker {
  client: AxiosInstance
  lastRequestAt: number
}

export class CrawlerCore {
  readonly errors: ErrorRecord[] = []
  readonly ignoredErrors = new Map<string, Set<Id>>()
  readonly preservedErrorRecords: unknown[] = []
  readonly resolvedErrorKeys = new Set<string>()
  private readonly baseUrl: string
  private readonly headers: Record<string, string>
  protected mainWorker: Worker

  constructor(
    readonly output: string,
    readonly delay: number,
    readonly timeout: number,
    readonly retries: number,
    cookie: string,
    readonly refresh: boolean,
    baseUrl = BASE_URL
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '')
    this.headers = {
      Accept: 'application/json, text/plain, */*',
      Referer: `${this.baseUrl}/`,
      'User-Agent': 'Mozilla/5.0 (compatible; IconfontCollectionCrawler/1.0)',
    }
    if (cookie) this.headers.Cookie = cookie
    this.mainWorker = this.newWorker()
  }

  private newWorker(): Worker {
    const client = axios.create({ timeout: this.timeout * 1000, headers: this.headers })
    Object.assign(client.defaults, { jar: new CookieJar() })
    return {
      // v5 resolves Axios's CommonJS declaration while this project uses its ESM declaration.
      client: wrapper(
        client as unknown as Parameters<typeof wrapper>[0]
      ) as unknown as AxiosInstance,
      lastRequestAt: 0,
    }
  }

  loadPreviousErrors(ignore = false): void {
    const file = path.join(this.output, 'errors.json')
    if (!exists(file)) return
    let payload: JsonObject | null
    try {
      payload = object(parseJson(file))
    } catch (error) {
      throw new Error(`Cannot read ${file}: ${message(error)}`, { cause: error })
    }
    if (!Array.isArray(payload?.errors))
      throw new Error(`Invalid errors file: expected an errors array in ${file}`)
    const records = payload.errors as unknown[]
    this.preservedErrorRecords.push(...records)
    if (ignore) {
      for (const item of records) {
        const record = object(item)
        if (record && typeof record.stage === 'string' && integer(record.id)) {
          const skipped = this.ignoredErrors.get(record.stage) ?? new Set<Id>()
          skipped.add(record.id)
          this.ignoredErrors.set(record.stage, skipped)
        }
      }
      log('INFO', `Loaded ${payload.errors.length} error records to skip`)
    }
  }

  protected async fetch(
    worker: Worker,
    endpoint: string,
    params: Record<string, string | Id>,
    destination: string,
    options: FetchOptions = {},
    forceRefresh = false
  ): Promise<JsonObject> {
    if (!this.refresh && !forceRefresh && exists(destination)) {
      try {
        const cached = readJson(destination)
        if (!options.validator || options.validator(cached)) return cached
      } catch {
        log('WARNING', `Invalid cached JSON; refetching ${destination}`)
      }
    }
    const url = `${this.baseUrl}${endpoint}`
    const query = { ...params, t: Date.now(), ctoken: 'null' }
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      const wait = this.delay * 1000 - (performance.now() - worker.lastRequestAt)
      if (wait > 0) await sleep(wait)
      worker.lastRequestAt = performance.now()
      try {
        const response = await worker.client.get<string>(url, {
          params: query,
          responseType: 'text',
          transformResponse: [(value: unknown) => value],
          validateStatus: () => true,
        })
        if (response.status >= 400 && response.status < 600) {
          if (![429, 500, 502, 503, 504].includes(response.status)) {
            throw new FatalFetchError(`HTTP ${response.status} for ${url}`)
          }
          throw new RetryableError(`HTTP ${response.status} for ${url}`)
        }
        const payload = object(parseJsonText(response.data))
        if (payload?.code !== 200) {
          throw new RetryableError(
            `Iconfont API error for ${endpoint}: ${String(response.data).slice(0, 300)}`
          )
        }
        if (options.responseValidator && !options.responseValidator(payload)) {
          throw new RetryableError(
            `Unexpected response data for ${endpoint}: ${stringify(payload)?.slice(0, 300)}`
          )
        }
        try {
          saveJson(destination, payload)
        } catch (error) {
          throw new FatalFetchError(message(error), { cause: error })
        }
        return payload
      } catch (error) {
        if (error instanceof FatalFetchError) throw error
        if (attempt === this.retries)
          throw new Error(`Failed to fetch ${url}: ${message(error)}`, { cause: error })
        await sleep(Math.min(30, 2 ** attempt + Math.random()) * 1000)
      }
    }
    throw new Error('unreachable')
  }

  protected async parallelFetch(
    ids: Id[],
    workers: number,
    endpoint: string,
    paramsFor: (id: Id) => Record<string, string | Id>,
    pathFor: (id: Id) => string,
    label: string,
    validator: (payload: JsonObject, id: Id) => boolean,
    options: ParallelFetchOptions = {}
  ): Promise<void> {
    const ignored = this.ignoredErrors.get(label) ?? new Set<Id>()
    const skipped = ids.filter(id => ignored.has(id)).length
    if (skipped) log('INFO', `${label}: skipping ${skipped} IDs listed in errors.json`)
    const remaining = ids.filter(id => !ignored.has(id))
    if (!remaining.length) {
      log('INFO', `${label}: no network requests needed`)
      return
    }
    const workerPool = Array.from({ length: workers }, () => this.newWorker())
    const progress = new Progress(label, remaining.length)
    const batchSize = workers * 4
    for (let start = 0; start < remaining.length; start += batchSize) {
      const batch = remaining.slice(start, start + batchSize)
      const results = new Map<Id, string | null>()
      let cursor = 0
      await Promise.all(
        workerPool.map(async worker => {
          while (cursor < batch.length) {
            const id = batch[cursor++]
            try {
              await this.fetch(
                worker,
                endpoint,
                paramsFor(id),
                pathFor(id),
                {
                  validator: payload => validator(payload, id),
                  responseValidator: payload =>
                    (options.responseValidator ?? validator)(payload, id),
                },
                options.forceRefresh ?? false
              )
              results.set(id, null)
            } catch (error) {
              results.set(id, message(error))
            }
            progress.update()
          }
        })
      )
      const successful: Id[] = []
      for (const id of batch) {
        const error = results.get(id)
        if (error) {
          this.errors.push({ stage: label, id, error })
        } else {
          successful.push(id)
          this.resolvedErrorKeys.add(errorKey(label, id))
        }
      }
      options.onBatchSuccess?.(successful)
    }
    progress.finish()
    const failed = this.errors.filter(error => error.stage === label)
    if (failed.length)
      log(
        'WARNING',
        `${label}: ${failed.length}/${remaining.length} requests failed; details saved to errors.json`
      )
  }
}

class RetryableError extends Error {}
class FatalFetchError extends Error {}
