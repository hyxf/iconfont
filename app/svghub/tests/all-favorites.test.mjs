import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listAllFavoriteIcons } from '../src/api/iconSources.ts'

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
