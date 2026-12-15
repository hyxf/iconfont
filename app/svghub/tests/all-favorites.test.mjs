import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listAllFavoriteIcons, listCatalogIcons } from '../src/api/iconSources.ts'

function source(id, names) {
  return {
    id,
    name: id,
    styles: [],
    async listIcons({ query, page, pageSize }) {
      const matched = names.filter(name => name.includes(query))
      return {
        total: matched.length,
        items: matched
          .slice((page - 1) * pageSize, page * pageSize)
          .map(name => ({ id: `${id}:${name}` })),
      }
    },
    async setFavorite() {},
  }
}

test('all favorites paginate across source boundaries and respect search', async () => {
  const sources = [
    source('svg', ['a', 'b', 'c']),
    source('lucide', ['d', 'e', 'f']),
    source('tabler', ['g']),
  ]
  const options = { query: '', page: 2, pageSize: 4 }
  const result = await listAllFavoriteIcons(options, sources)
  assert.equal(result.total, 7)
  assert.equal(result.svgTotal, 3)
  assert.deepEqual(
    result.items.map(item => item.id),
    ['lucide:e', 'lucide:f', 'tabler:g']
  )
  const filtered = await listAllFavoriteIcons({ ...options, query: 'f', page: 1 }, sources)
  assert.equal(filtered.total, 1)
  assert.deepEqual(
    filtered.items.map(item => item.id),
    ['lucide:f']
  )
})

test('home interleaves all sources across pages and search', async () => {
  const sources = [
    source('svg', ['a', 'b', 'c', 'd', 'e']),
    source('lucide', ['a', 'b']),
    source('tabler', ['a']),
  ]
  const first = await listCatalogIcons({ query: '', page: 1, pageSize: 4 }, sources)
  assert.equal(first.total, 8)
  assert.deepEqual(
    first.items.map(item => item.id),
    ['svg:a', 'lucide:a', 'tabler:a', 'svg:b']
  )
  const second = await listCatalogIcons({ query: '', page: 2, pageSize: 4 }, sources)
  assert.deepEqual(
    second.items.map(item => item.id),
    ['lucide:b', 'svg:c', 'svg:d', 'svg:e']
  )
  const search = await listCatalogIcons({ query: 'a', page: 1, pageSize: 4 }, sources)
  assert.equal(search.total, 3)
  assert.deepEqual(
    search.items.map(item => item.id),
    ['svg:a', 'lucide:a', 'tabler:a']
  )
})

test('home retains available sources and reports failed ones', async () => {
  const broken = {
    ...source('broken', []),
    async listIcons() {
      throw new Error('unavailable')
    },
  }
  const result = await listCatalogIcons({ query: '', page: 1, pageSize: 4 }, [
    source('svg', ['a', 'b']),
    broken,
    source('lucide', ['x']),
  ])
  assert.deepEqual(
    result.items.map(item => item.id),
    ['svg:a', 'lucide:x', 'svg:b']
  )
  assert.deepEqual(result.unavailableSources, ['broken'])
  assert.equal(result.total, 3)
})

test('home recomputes pagination if a later source page fails', async () => {
  const fragile = {
    ...source('fragile', ['a', 'b', 'c', 'd', 'e', 'f']),
    async listIcons({ page, pageSize }) {
      if (page > 1) throw new Error('unavailable')
      return {
        items: ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, pageSize).map(id => ({ id })),
        total: 6,
      }
    },
  }
  const result = await listCatalogIcons({ query: '', page: 3, pageSize: 2 }, [
    fragile,
    source('safe', ['a', 'b', 'c', 'd', 'e', 'f']),
  ])
  assert.deepEqual(result.unavailableSources, ['fragile'])
  assert.equal(result.total, 6)
  assert.deepEqual(
    result.items.map(item => item.id),
    ['safe:e', 'safe:f']
  )
})

test('home reports an error when every source fails', async () => {
  const broken = {
    ...source('broken', []),
    async listIcons() {
      throw new Error('unavailable')
    },
  }
  await assert.rejects(
    listCatalogIcons({ query: '', page: 1, pageSize: 4 }, [broken]),
    /所有图库加载失败/
  )
})
