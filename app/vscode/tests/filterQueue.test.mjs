import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { transform } from 'esbuild'

const source = await transform(fs.readFileSync('src/core/filterQueue.ts', 'utf8'), {
  loader: 'ts',
  format: 'cjs',
})
const module = { exports: {} }
vm.runInNewContext(source.code, {
  module,
  exports: module.exports,
  require: createRequire(import.meta.url),
  setTimeout,
  clearTimeout,
})
const { FilterQueue } = module.exports

test('waits for acknowledgement and retries with the same id after reconnect', async () => {
  const delivered = []
  const queue = new FilterQueue(async (action, id) => {
    delivered.push({ action, id })
    return true
  })
  queue.push('toggleFavorites')
  queue.push('icons')
  queue.resume()
  await setImmediate()
  assert.equal(delivered.length, 1)
  queue.suspend()
  queue.resume()
  await setImmediate()
  assert.equal(delivered.length, 2)
  assert.equal(delivered[0].id, delivered[1].id)
  queue.acknowledge(delivered[0].id)
  await setImmediate()
  assert.equal(delivered[2].action, 'icons')
  queue.acknowledge(delivered[2].id)
})

test('retries when readiness changes during a failed delivery', async () => {
  let finishFirst
  const delivered = []
  let attempt = 0
  const queue = new FilterQueue((action, id) => {
    if (++attempt === 1)
      return new Promise(resolve => {
        finishFirst = resolve
      })
    delivered.push({ action, id })
    return Promise.resolve(true)
  })
  queue.resume()
  queue.push('toggleFavorites')
  queue.suspend()
  queue.resume()
  finishFirst(false)
  await setImmediate()
  assert.equal(delivered[0].action, 'toggleFavorites')
  queue.acknowledge(delivered[0].id)
})
