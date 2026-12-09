import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { RunCrawler } from '../src/commands/run.js'
import { RetryCrawler } from '../src/commands/retry-errors.js'
import { VerifyCrawler } from '../src/commands/verify.js'
import { readRefreshState } from '../src/core/refresh-state.js'

const icon = (id: number) => ({
  code: 200,
  data: { id, origin_file: '<svg xmlns="http://www.w3.org/2000/svg"/>', show_svg: '<svg/>' },
})

async function fixture(root: string) {
  for (const directory of ['pages', 'collections', 'icons'])
    await fs.mkdir(path.join(root, directory))
  const put = (name: string, value: unknown) =>
    fs.writeFile(path.join(root, name), JSON.stringify(value))
  await put('pages/page_1.json', {
    code: 200,
    data: { count: 1, limit: 15, page: 1, lists: [{ id: 1 }] },
  })
  await put('collections/1.json', {
    code: 200,
    data: { collection: { id: 1 }, icons: [{ id: 11 }] },
  })
  await put('icons/11.json', icon(11))
  return put
}

test('refreshes icons in a changed collection even when listing has no update time', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-flow-refresh-'))
  try {
    const put = await fixture(root)
    await put('.changed_collection_ids.json', { collections: [1], icons: [] })
    const crawler = new RunCrawler(root, 0, 1, 0, '', false)
    const fetched: number[] = []
    Object.defineProperty(crawler, 'fetch', {
      value: async (
        _worker: unknown,
        _endpoint: string,
        params: { id: number },
        destination: string
      ) => {
        fetched.push(params.id)
        const payload = icon(params.id)
        await fs.writeFile(destination, JSON.stringify(payload))
        return payload
      },
    })
    await crawler.runIcons(1)
    assert.deepEqual(fetched, [11])
    assert.equal(readRefreshState(path.join(root, '.changed_collection_ids.json')).icons.size, 0)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('successful retry clears pending refresh while failed retries remain pending', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'svghub-flow-retry-'))
  try {
    const put = await fixture(root)
    await put('.changed_collection_ids.json', { collections: [], icons: [11, 12] })
    await put('errors.json', {
      errors: [
        { stage: 'Icon details', id: 11, error: 'failed' },
        { stage: 'Icon details', id: 12, error: 'failed' },
      ],
    })
    const crawler = new RetryCrawler(root, 0, 1, 0, '', false)
    Object.defineProperty(crawler, 'fetch', {
      value: async (
        _worker: unknown,
        _endpoint: string,
        params: { id: number },
        destination: string
      ) => {
        if (params.id === 12) throw new Error('still unavailable')
        const payload = icon(params.id)
        await fs.writeFile(destination, JSON.stringify(payload))
        return payload
      },
    })
    await crawler.retryErrors(1)
    assert.deepEqual(
      [...readRefreshState(path.join(root, '.changed_collection_ids.json')).icons],
      [12]
    )
    const saved = JSON.parse(await fs.readFile(path.join(root, 'errors.json'), 'utf8')) as {
      errors: { id: number }[]
    }
    assert.deepEqual(
      saved.errors.map(item => item.id),
      [12]
    )
    const retry = new RetryCrawler(root, 0, 1, 0, '', false)
    Object.defineProperty(retry, 'fetch', { value: async () => icon(12) })
    await retry.retryErrors(1)
    assert.equal(readRefreshState(path.join(root, '.changed_collection_ids.json')).icons.size, 0)
    assert.deepEqual(new VerifyCrawler(root, 0, 1, 0, '', false).verifyDownloads(), [])
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})
