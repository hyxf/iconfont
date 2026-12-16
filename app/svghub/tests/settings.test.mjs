import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('', { url: 'http://localhost' })
globalThis.window = dom.window
globalThis.Event = dom.window.Event
const values = new Map()
let disk = new Map()
let failSave = false
window.__TAURI_INTERNALS__ = {
  async invoke(command, args) {
    if (command === 'plugin:store|load') return 1
    if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
    if (command === 'plugin:store|set') return void values.set(args.key, args.value)
    if (command === 'plugin:store|delete') return values.delete(args.key)
    if (command === 'plugin:store|save') {
      if (failSave) throw new Error('disk error')
      disk = new Map(values)
      return
    }
    throw new Error(`Unexpected command: ${command}`)
  },
}
const {
  initializeSettings,
  getPageSizes,
  setPageSizes,
  saveAutostart,
  getConfiguredDataDirectory,
  setDataDirectory,
  setIconView,
} = await import('../src/utils/appSettings.ts')

test('initializes defaults and serializes changes while recovering from save errors', async () => {
  failSave = true
  await assert.rejects(initializeSettings(), /disk error/)
  failSave = false
  await Promise.all([initializeSettings(), initializeSettings()])
  assert.deepEqual(getPageSizes(), { groups: 16, icons: 36 })
  assert.deepEqual(disk.get('pageSizes'), { groups: 16, icons: 36 })
  await Promise.all([setPageSizes({ groups: 8, icons: 72 }), saveAutostart(true)])
  assert.deepEqual(disk.get('pageSizes'), { groups: 8, icons: 72 })
  assert.equal(getConfiguredDataDirectory(), null)
  await setDataDirectory('/tmp/icon library')
  assert.equal(disk.get('dataDirectory'), '/tmp/icon library')
  failSave = true
  await assert.rejects(setDataDirectory('/tmp/other'), /disk error/)
  assert.equal(getConfiguredDataDirectory(), '/tmp/icon library')
  failSave = false
  await setDataDirectory(null)
  assert.equal(disk.get('dataDirectory'), null)
  assert.equal(disk.get('autostart'), true)
  await setIconView('list')
  assert.equal(disk.get('iconView'), 'list')
  failSave = true
  await assert.rejects(setIconView('grid'), /disk error/)
  assert.equal(values.get('iconView'), 'list')
  failSave = false
  failSave = true
  await assert.rejects(setPageSizes({ groups: 16, icons: 36 }), /disk error/)
  assert.deepEqual(getPageSizes(), { groups: 8, icons: 72 })
  failSave = false
  await saveAutostart(false)
  assert.deepEqual(disk.get('pageSizes'), { groups: 8, icons: 72 })
})
