import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('', { url: 'http://localhost' })
globalThis.window = dom.window
globalThis.Event = dom.window.Event
const values = new Map([['pageSizes', { groups: 16, icons: 36 }]])
let releaseSave
const favorites = new Map()
window.__TAURI_INTERNALS__ = {
  async invoke(command, args) {
    if (command === 'data_directory') return '/tmp/svghub-test'
    if (command === 'get_library_favorites') return favorites.get(args.libraryId) ?? []
    if (command === 'set_library_favorite') {
      if (releaseSave)
        await new Promise(resolve => {
          releaseSave(resolve)
        })
      const ids = new Set(favorites.get(args.libraryId) ?? [])
      if (args.favorite) ids.add(args.iconId)
      else ids.delete(args.iconId)
      favorites.set(args.libraryId, [...ids])
      return
    }
    if (command === 'plugin:store|load') return 1
    if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
    if (command === 'plugin:store|set') return void values.set(args.key, args.value)
    if (command === 'plugin:store|delete') return values.delete(args.key)
    if (command === 'plugin:store|save') {
      if (releaseSave)
        await new Promise(resolve => {
          releaseSave(resolve)
        })
      return
    }
    throw new Error(`Unexpected command: ${command}`)
  },
}
globalThis.fetch = async () => ({
  ok: true,
  json: async () => [
    {
      id: 'tabler',
      name: 'Tabler',
      styles: [
        { id: 'outline', label: 'Outline', icons: ['arrow'] },
        { id: 'filled', label: 'Filled', icons: ['heart'] },
      ],
    },
  ],
})
const { listLibraryIcons, saveLibraryIconFavorite, getLibraryTabCounts } =
  await import('../src/api/iconLibraries.ts')

test('favorite listing waits for saving and includes every style', async () => {
  const heart = {
    id: 'tabler:filled:heart',
    name: 'heart',
    libraryId: 'tabler',
    styleId: 'filled',
    styleLabel: 'Filled',
    favorited: false,
  }
  let resume
  releaseSave = resolve => {
    resume = resolve
  }
  const saving = saveLibraryIconFavorite(heart, true)
  const listing = listLibraryIcons('tabler', {
    query: '',
    style: 'outline',
    page: 1,
    pageSize: 36,
    favoritesOnly: true,
  })
  while (!resume) await new Promise(resolve => setTimeout(resolve, 0))
  let settled = false
  void listing.then(() => {
    settled = true
  })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(settled, false)
  resume()
  await saving
  const result = await listing
  assert.equal(result.total, 1)
  assert.equal(result.items[0].id, heart.id)
  assert.equal(result.items[0].favorited, true)
  assert.deepEqual(await getLibraryTabCounts('tabler', ''), {
    styles: { outline: 1, filled: 1 },
    favorites: 1,
  })
  assert.deepEqual(await getLibraryTabCounts('tabler', 'heart'), {
    styles: { outline: 0, filled: 1 },
    favorites: 1,
  })
})
