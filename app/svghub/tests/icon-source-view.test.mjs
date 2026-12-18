import assert from 'node:assert/strict'
import { test, afterEach } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'SVGElement',
  'Element',
  'Node',
  'MutationObserver',
]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = await import('react')
globalThis.React = React
const { render, renderHook, act, waitFor, cleanup } = await import('@testing-library/react')
const { MemoryRouter } = await import('react-router')
const { useIconSourceViewModel } = await import('../src/viewmodels/useIconSourceViewModel.ts')
const { default: IconSourceView } = await import('../src/views/IconSourceView.tsx')
const { adaptLibraryIcon } = await import('../src/adapters/iconItems.ts')
afterEach(cleanup)

test('selecting a default style that is not first returns to that style', async () => {
  const source = {
    id: 'sample',
    name: 'Sample',
    defaultStyle: '32',
    styles: [{ id: '16', label: '16 px' }, { id: '32', label: '32 px' }],
    listIcons: async ({ style }) => ({ items: [], total: style === '32' ? 32 : 16 }),
    setFavorite: async () => {},
  }
  const wrapper = ({ children }) =>
    React.createElement(MemoryRouter, { initialEntries: ['/?style=16'] }, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.total, 16))
  await act(async () => view.result.current.actions.updateTab('32'))
  await waitFor(() => assert.equal(view.result.current.state.tab, '32'))
  await waitFor(() => assert.equal(view.result.current.state.total, 32))
  await act(async () => view.result.current.actions.updateTab('16'))
  await waitFor(() => assert.equal(view.result.current.state.tab, '16'))
})

test('out of range library page returns to the last available page', async () => {
  const pages = []
  const source = {
    id: 'sample',
    name: 'Sample',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    listIcons: async ({ page }) => {
      pages.push(page)
      return { items: [], total: 3 }
    },
    setFavorite: async () => {},
  }
  const wrapper = ({ children }) =>
    React.createElement(MemoryRouter, { initialEntries: ['/?p=4'] }, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.page, 1))
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  assert.deepEqual(pages, [4, 1])
})

test('third-party pages do not show a separate favorites tab', async () => {
  const icon = adaptLibraryIcon({
    id: 'phosphor:fill:heart',
    name: 'heart',
    libraryId: 'phosphor',
    styleId: 'fill',
    styleLabel: 'Fill',
    favorited: true,
  })
  const source = {
    id: 'phosphor',
    name: 'Phosphor',
    defaultStyle: 'fill',
    styles: [{ id: 'fill', label: 'Fill' }],
    async listIcons() {
      return { items: [icon], total: 1 }
    },
    async setFavorite() {},
  }
  const view = render(
    React.createElement(MemoryRouter, null, React.createElement(IconSourceView, { source }))
  )
  await waitFor(() => assert.ok(view.getByText('heart')))
  assert.equal(view.queryByTitle('Fill'), null)
  assert.equal(view.queryByRole('button', { name: '收藏' }), null)
})

test('shared controller uses the source for tabs, favorites and search', async () => {
  const calls = []
  const icon = {
    id: 'i1',
    name: 'heart',
    favorited: false,
    sourceLabel: 'sample',
    readPreview: async () => '<svg/>',
    readOriginal: async () => '<svg/>',
  }
  const source = {
    id: 'sample',
    name: 'Sample',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons(options) {
      calls.push(options)
      return {
        items: options.favoritesOnly && !icon.favorited ? [] : [{ ...icon }],
        total: options.favoritesOnly && !icon.favorited ? 0 : 1,
      }
    },
    async setFavorite(_icon, favorite) {
      icon.favorited = favorite
    },
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.icons.length, 1))
  assert.ok(!view.result.current.state.tabs.some(tab => tab.key === '__favorites'))
  await act(async () => view.result.current.actions.toggleFavorite('i1'))
  assert.equal(view.result.current.state.icons[0].favorited, true)
  await act(async () => view.result.current.actions.updateQuery('heart'))
  await waitFor(() => assert.equal(calls.at(-1).query, 'heart'))
  assert.equal(view.result.current.state.page, 1)
})

test('group extension supplies group listing and favorite action', async () => {
  let toggled = ''
  const pages = []
  const source = {
    id: 'svghub',
    name: '图标库',
    styles: [],
    async listIcons() {
      return { items: [], total: 0 }
    },
    async setFavorite() {},
    groups: {
      async list(query, page) {
        pages.push([query, page])
        return { items: [{ id: 'g1', name: 'Group', count: 1, favorited: false }], total: 1 }
      },
      async toggleFavorite(id) {
        toggled = id
      },
    },
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.groups.length, 1))
  await act(async () => view.result.current.actions.updateTab('groups'))
  assert.equal(view.result.current.state.tab, 'groups')
  await act(async () => view.result.current.actions.toggleGroup('g1'))
  assert.equal(toggled, 'g1')
  assert.ok(pages.length >= 1)
})

test('favorite save invalidates an older list request and reloads the current query', async () => {
  let favorite = false
  let finishSave
  let finishOldList
  let reads = 0
  const icon = () => ({
    id: 'race',
    name: 'race',
    favorited: favorite,
    sourceLabel: 'test',
    readPreview: async () => '<svg/>',
    readOriginal: async () => '<svg/>',
  })
  const source = {
    id: 'race',
    name: 'Race',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons() {
      reads++
      if (reads === 2)
        return new Promise(resolve => {
          finishOldList = () => resolve({ items: [{ ...icon(), favorited: false }], total: 1 })
        })
      return { items: [icon()], total: 1 }
    },
    async setFavorite(_icon, value) {
      await new Promise(resolve => {
        finishSave = resolve
      })
      favorite = value
    },
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.icons.length, 1))
  let save
  act(() => {
    save = view.result.current.actions.toggleFavorite('race')
  })
  await act(async () => view.result.current.actions.updateQuery('race'))
  await waitFor(() => assert.ok(finishOldList))
  await act(async () => {
    finishSave()
    await save
  })
  await waitFor(() => assert.ok(reads >= 3))
  await act(async () => finishOldList())
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  assert.equal(view.result.current.state.icons[0].favorited, true)
})

test('cannot toggle stale icons while a different query is loading', async () => {
  let finishList
  let writes = 0
  const icon = {
    id: 'old',
    name: 'old',
    favorited: false,
    sourceLabel: 'test',
    readPreview: async () => '<svg/>',
    readOriginal: async () => '<svg/>',
  }
  const source = {
    id: 'stale',
    name: 'Stale',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons({ query }) {
      return query
        ? new Promise(resolve => {
            finishList = resolve
          })
        : { items: [icon], total: 1 }
    },
    async setFavorite() {
      writes++
    },
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.icons.length, 1))
  await act(async () => view.result.current.actions.updateQuery('new'))
  await waitFor(() => assert.ok(finishList))
  await act(async () => view.result.current.actions.toggleFavorite('old'))
  assert.equal(writes, 0)
  await act(async () => finishList({ items: [], total: 0 }))
})

test('failed refresh after favorite save preserves the confirmed state', async () => {
  let calls = 0
  const icon = {
    id: 'saved',
    name: 'saved',
    favorited: false,
    sourceLabel: 'test',
    readPreview: async () => '<svg/>',
    readOriginal: async () => '<svg/>',
  }
  const source = {
    id: 'refresh',
    name: 'Refresh',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons() {
      if (++calls > 1) throw new Error('offline')
      return { items: [icon], total: 1 }
    },
    async getTabCounts() {
      return { styles: { outline: 1 }, favorites: 0 }
    },
    async setFavorite() {},
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  await act(async () => view.result.current.actions.toggleFavorite('saved'))
  await waitFor(() => assert.ok(calls > 1 && !view.result.current.state.loading))
  assert.equal(view.result.current.state.icons[0].favorited, true)
  assert.ok(!view.result.current.state.tabs.some(tab => tab.key === '__favorites'))
  assert.equal(view.result.current.state.total, 1)
  assert.equal(view.result.current.state.error, false)
})

test('failed new query exposes an error and retry loads its results', async () => {
  let fail = true
  const source = {
    id: 'retry',
    name: 'Retry',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons({ query }) {
      if (query && fail) throw new Error('offline')
      return { items: [], total: 0 }
    },
    async setFavorite() {},
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  await act(async () => view.result.current.actions.updateQuery('new'))
  await waitFor(() => assert.equal(view.result.current.state.error, true))
  assert.equal(view.result.current.state.loading, false)
  fail = false
  await act(async () => view.result.current.actions.retry())
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  assert.equal(view.result.current.state.error, false)
})

test('All count stays visible on icon and group tabs', async () => {
  const { iconSources } = await import('../src/api/iconSources.ts')
  const sources = [
    iconSources.favorites,
    iconSources.lucide,
    iconSources.tabler,
    iconSources.phosphor,
    iconSources.heroicons,
    iconSources.bootstrap,
    iconSources.remix,
    iconSources.fluent,
    iconSources.carbon,
    iconSources.iconoir,
    iconSources.material,
    iconSources.mdi,
    iconSources.ionicons,
    iconSources.octicons,
    iconSources.solar,
  ]
  const originals = sources.map(source => source.listIcons)
  try {
    for (const [index, source] of sources.entries()) {
      source.listIcons = async () => ({ items: [], total: index + 1 })
    }
    const source = {
      ...iconSources.favorites,
      groups: {
        async list() {
          return { items: [], total: 5 }
        },
        async toggleFavorite() {},
      },
    }
    const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
    const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
    await waitFor(() =>
      assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'all')?.count, 120)
    )
    assert.deepEqual(
      view.result.current.state.tabs.map(tab => tab.key),
      ['all', 'svgs', 'groups', 'lucide', 'tabler', 'phosphor', 'heroicons', 'bootstrap', 'remix', 'fluent', 'carbon', 'iconoir', 'material', 'mdi', 'ionicons', 'octicons', 'solar']
    )
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'lucide')?.count, 2)
    await act(async () => view.result.current.actions.updateTab('tabler'))
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    assert.equal(view.result.current.state.tab, 'tabler')
    assert.equal(view.result.current.state.total, 3)
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'svgs')?.count, 1)
    await act(async () => view.result.current.actions.updateTab('groups'))
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'all')?.count, 120)
  } finally {
    sources.forEach((source, index) => {
      source.listIcons = originals[index]
    })
  }
})

test('library favorite tabs search and remove favorites in the selected library', async () => {
  const { iconSources } = await import('../src/api/iconSources.ts')
  const sources = [
    iconSources.favorites,
    iconSources.lucide,
    iconSources.tabler,
    iconSources.phosphor,
    iconSources.heroicons,
    iconSources.bootstrap,
    iconSources.remix,
    iconSources.fluent,
    iconSources.carbon,
    iconSources.iconoir,
    iconSources.material,
    iconSources.mdi,
    iconSources.ionicons,
    iconSources.octicons,
    iconSources.solar,
  ]
  const originals = sources.map(source => ({
    listIcons: source.listIcons,
    setFavorite: source.setFavorite,
  }))
  let saved = true
  const queries = []
  const icon = {
    id: 'octicons:16:heart',
    name: 'heart',
    favorited: true,
    sourceLabel: 'Octicons',
    readPreview: async () => '',
    readOriginal: async () => '',
  }
  try {
    for (const source of sources) source.listIcons = async () => ({ items: [], total: 0 })
    iconSources.octicons.listIcons = async options => {
      queries.push(options)
      return {
        items: saved && 'heart'.includes(options.query) ? [icon] : [],
        total: saved && 'heart'.includes(options.query) ? 1 : 0,
      }
    }
    iconSources.octicons.setFavorite = async (_icon, favorite) => {
      saved = favorite
    }
    const source = {
      ...iconSources.favorites,
      groups: { list: async () => ({ items: [], total: 0 }), toggleFavorite: async () => {} },
    }
    const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
    const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    await act(async () => view.result.current.actions.updateTab('octicons'))
    await waitFor(() => assert.equal(view.result.current.state.icons[0]?.id, icon.id))
    await act(async () => view.result.current.actions.updateQuery('heart'))
    await waitFor(() =>
      assert.ok(queries.some(query => query.query === 'heart' && query.favoritesOnly))
    )
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    await act(async () => view.result.current.actions.toggleFavorite(icon.id))
    await waitFor(() => assert.equal(view.result.current.state.total, 0))
    assert.equal(saved, false)
  } finally {
    sources.forEach((source, index) => Object.assign(source, originals[index]))
  }
})

test('a group query failure does not hide third-party favorites', async () => {
  const { iconSources } = await import('../src/api/iconSources.ts')
  const sources = [
    iconSources.favorites,
    iconSources.lucide,
    iconSources.tabler,
    iconSources.phosphor,
    iconSources.heroicons,
    iconSources.bootstrap,
    iconSources.remix,
    iconSources.fluent,
    iconSources.carbon,
    iconSources.iconoir,
    iconSources.material,
    iconSources.mdi,
    iconSources.ionicons,
    iconSources.octicons,
    iconSources.solar,
  ]
  const originals = sources.map(source => source.listIcons)
  let groupFails = false
  const icon = {
    id: 'tabler:filled:heart',
    name: 'heart',
    favorited: true,
    sourceLabel: 'Tabler',
    readPreview: async () => '',
    readOriginal: async () => '',
  }
  try {
    for (const source of sources) source.listIcons = async () => ({ items: [], total: 0 })
    iconSources.favorites.listIcons = async () => ({ items: [], total: 3 })
    iconSources.lucide.listIcons = async ({ query }) => {
      if (query === 'heart') throw new Error('library unavailable')
      return { items: [], total: 0 }
    }
    iconSources.tabler.listIcons = async () => ({ items: [icon], total: 1 })
    const source = {
      ...iconSources.favorites,
      groups: {
        list: async () => {
          if (groupFails) throw new Error('database error')
          return { items: [], total: 5 }
        },
        toggleFavorite: async () => {},
      },
    }
    const wrapper = ({ children }) =>
      React.createElement(MemoryRouter, { initialEntries: ['/?tab=tabler'] }, children)
    const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    assert.equal(view.result.current.state.error, false)
    assert.equal(view.result.current.state.icons[0]?.id, icon.id)
    assert.equal(view.result.current.state.total, 1)
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'groups')?.count, 5)
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'svgs')?.count, 3)
    groupFails = true
    await act(async () => view.result.current.actions.retry())
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'groups')?.count, 5)
    await act(async () => view.result.current.actions.updateQuery('heart'))
    await waitFor(() => assert.equal(view.result.current.state.loading, false))
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'groups')?.count, undefined)
    assert.equal(view.result.current.state.tabs.find(tab => tab.key === 'svgs')?.count, undefined)
    assert.equal(view.result.current.state.icons[0]?.id, icon.id)
  } finally {
    sources.forEach((source, index) => {
      source.listIcons = originals[index]
    })
  }
})

test('initial page loading keeps the search indicator stable', async () => {
  let finish
  const source = {
    id: 'indicator',
    name: 'Indicator',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    listIcons: () =>
      new Promise(resolve => {
        finish = resolve
      }),
    setFavorite: async () => {},
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.ok(finish))
  assert.equal(view.result.current.state.loading, true)
  assert.equal(view.result.current.state.searchLoading, false)
  await act(async () => finish({ items: [], total: 0 }))
})

test('favorite refresh keeps the search indicator stable while a new search shows loading', async () => {
  let finishRefresh
  let saved = false
  const icon = {
    id: 'one',
    name: 'one',
    favorited: false,
    sourceLabel: 'test',
    readPreview: async () => '<svg/>',
    readOriginal: async () => '<svg/>',
  }
  const source = {
    id: 'indicator',
    name: 'Indicator',
    defaultStyle: 'outline',
    styles: [{ id: 'outline', label: 'Outline' }],
    async listIcons({ query }) {
      if (saved || query)
        return new Promise(resolve => {
          finishRefresh = () => resolve({ items: [{ ...icon, favorited: saved }], total: 1 })
        })
      return { items: [icon], total: 1 }
    },
    async setFavorite() {
      saved = true
    },
  }
  const wrapper = ({ children }) => React.createElement(MemoryRouter, null, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  await act(async () => view.result.current.actions.toggleFavorite('one'))
  await waitFor(() => assert.ok(finishRefresh))
  assert.equal(view.result.current.state.loading, true)
  assert.equal(view.result.current.state.searchLoading, false)
  await act(async () => finishRefresh())
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  finishRefresh = undefined
  await act(async () => view.result.current.actions.updateQuery('new'))
  await waitFor(() => assert.ok(finishRefresh))
  assert.equal(view.result.current.state.searchLoading, true)
  await act(async () => finishRefresh())
})

test('catalog keeps a failed source excluded after page fallback until retry', async () => {
  const { listCatalogIcons } = await import('../src/api/iconSources.ts')
  let broken = true
  const makeSource = (id, count) => ({
    id,
    name: id,
    styles: [],
    async setFavorite() {},
    async listIcons({ page, pageSize }) {
      if (id === 'fragile' && page > 1 && broken) throw new Error('page failed')
      const start = (page - 1) * pageSize
      return {
        total: count,
        items: Array.from(
          { length: Math.max(0, Math.min(pageSize, count - start)) },
          (_, index) => ({
            id: `${id}:${start + index}`,
            name: 'icon',
            favorited: false,
            sourceLabel: id,
            readPreview: async () => '',
            readOriginal: async () => '',
          })
        ),
      }
    },
  })
  const sources = [makeSource('fragile', 80), makeSource('safe', 1)]
  const source = {
    id: 'catalog',
    name: 'Catalog',
    styles: [],
    defaultStyle: 'all',
    listIcons: options => listCatalogIcons(options, sources),
    async setFavorite() {},
  }
  const wrapper = ({ children }) =>
    React.createElement(MemoryRouter, { initialEntries: ['/?p=3'] }, children)
  const view = renderHook(() => useIconSourceViewModel(source), { wrapper })
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  assert.equal(view.result.current.state.page, 1)
  assert.equal(view.result.current.state.total, 1)
  assert.deepEqual(view.result.current.state.unavailableSources, ['fragile'])
  broken = false
  await act(async () => view.result.current.actions.retry())
  await waitFor(() => assert.equal(view.result.current.state.loading, false))
  assert.equal(view.result.current.state.total, 81)
  assert.deepEqual(view.result.current.state.unavailableSources, [])
})
