import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'

const compiled = await build({
  entryPoints: ['src/core/global-search.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
})
const module = { exports: {} }
vm.runInNewContext(compiled.outputFiles[0].text, { module, exports: module.exports })
const { searchAll } = module.exports
function source(id, size, failPage = 0) {
  const calls = []
  return {
    id,
    name: id,
    calls,
    async getSource() {
      return {
        async listIcons(query) {
          calls.push(query.page)
          if (query.page === failPage) throw new Error('unavailable')
          return {
            total: size,
            items: Array.from(
              {
                length: Math.max(
                  0,
                  Math.min(query.pageSize, size - (query.page - 1) * query.pageSize)
                ),
              },
              (_, i) => ({
                id: `${id}${(query.page - 1) * query.pageSize + i}`,
                name: id,
                favorite: false,
              })
            ),
          }
        },
      }
    },
  }
}

test('global pagination joins sources and retrieves only needed source pages', async () => {
  const a = source('a', 3),
    b = source('b', 9)
  const result = await searchAll([a, b], 'home', 2, 4)
  assert.equal(result.total, 12)
  assert.equal(result.page, 2)
  assert.deepEqual(
    Array.from(result.items, item => item.id),
    ['b1', 'b2', 'b3', 'b4']
  )
  assert.deepEqual(b.calls, [1, 2])
})

test('unavailable sources are identified and remaining results are repaginated', async () => {
  const a = source('a', 2),
    b = source('b', 10, 2),
    c = source('c', 4)
  const result = await searchAll([a, b, c], '', 2, 4)
  assert.equal(result.total, 6)
  assert.deepEqual(Array.from(result.failures), ['b'])
  assert.deepEqual(
    Array.from(result.items, item => item.id),
    ['c2', 'c3']
  )
})

test('returns an empty partial result when every source fails on the requested page', async () => {
  const a = source('a', 10, 2)
  const b = source('b', 8, 2)
  const result = await searchAll([a, b], '', 2, 4)
  assert.equal(result.total, 0)
  assert.equal(result.page, 1)
  assert.deepEqual(Array.from(result.failures), ['a', 'b'])
  assert.deepEqual(Array.from(result.items), [])
})
