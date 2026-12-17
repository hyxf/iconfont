import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'SVGElement',
  'Element',
  'DOMParser',
  'XMLSerializer',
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
const { render, renderHook, act, fireEvent, cleanup, waitFor } =
  await import('@testing-library/react')
const { MemoryRouter, Route, Routes } = await import('react-router')
const { default: PageHeader } = await import('../src/components/PageHeader.tsx')
const { listSvgColors, prepareSvg } = await import('../src/utils/svgExport.ts')
const { SvgApi, getDatabase } = await import('../src/api/index.ts')
const { useGroupsViewModel } = await import('../src/viewmodels/useGroupsViewModel.ts')
const { useFavoritesViewModel } = await import('../src/viewmodels/useFavoritesViewModel.ts')
const { useGroupDetailViewModel } = await import('../src/viewmodels/useGroupDetailViewModel.ts')
const { default: SettingsView } = await import('../src/views/SettingsView.tsx')
const { default: McpView } = await import('../src/views/McpView.tsx')
const { default: GroupCard } = await import('../src/components/GroupCard.tsx')
const { default: GroupDetailView } = await import('../src/views/GroupDetailView.tsx')

test('group detail returns to its originating group list with search and page', async () => {
  const original = SvgApi.getCollectionDetail
  SvgApi.getCollectionDetail = async () => ({
    id: 1,
    sourceId: 1,
    name: 'Sample',
    isFavorite: 1,
    icons: [],
    iconsTotal: 0,
  })
  try {
    for (const path of ['/favorites?tab=groups&q=cat&p=2', '/groups?tab=groups&q=cat&p=2']) {
      const group = { id: '1', name: 'Sample', count: 0, favorited: true }
      const view = render(
        React.createElement(
          MemoryRouter,
          { initialEntries: [path] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: path.startsWith('/favorites') ? '/favorites' : '/groups',
              element: React.createElement(GroupCard, { group, onToggleFav() {} }),
            }),
            React.createElement(Route, {
              path: '/groups/:groupId',
              element: React.createElement(GroupDetailView),
            })
          )
        )
      )
      await act(async () => fireEvent.click(view.getByRole('link', { name: /Sample/ })))
      await waitFor(() => assert.ok(view.getByRole('link', { name: '分组' })))
      assert.equal(view.getByRole('link', { name: '分组' }).getAttribute('href'), path)
      await act(async () => fireEvent.click(view.getByRole('link', { name: '分组' })))
      assert.ok(view.getByRole('link', { name: /Sample/ }))
      view.unmount()
    }
  } finally {
    SvgApi.getCollectionDetail = original
  }
})

test('MCP page starts and stops the local service and displays its address', async () => {
  let running = false
  let activePort = null
  let clipboard = ''
  const values = new Map()
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'plugin:store|load') return 1
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') return
      if (command === 'plugin:clipboard-manager|write_text') {
        clipboard = args.text
        return
      }
      if (command === 'data_directory') return '/home/user/.svghub'
      if (command === 'mcp_status')
        return { running, port: running ? activePort : null, error: null }
      if (command === 'mcp_start') {
        running = true
        activePort = args.port
        return
      }
      if (command === 'mcp_stop') {
        running = false
        return
      }
      throw new Error(`unexpected command: ${command}`)
    },
  }
  const view = render(React.createElement(McpView))
  await waitFor(() => assert.equal(view.getByText('启动服务').disabled, false))
  await act(async () =>
    fireEvent.change(view.getByLabelText('端口'), { target: { value: '4567' } })
  )
  assert.ok(view.getByText('尚未保存 · 启动服务时也会使用此端口'))
  await act(async () => fireEvent.click(view.getByText('启动服务')))
  assert.equal(running, true)
  assert.equal(values.get('mcp').port, 4567)
  assert.ok(view.getByText('http://127.0.0.1:4567/mcp'))
  await act(async () => fireEvent.click(view.getByText('复制地址')))
  assert.equal(clipboard, 'http://127.0.0.1:4567/mcp')
  assert.ok(view.getByText('连接地址已复制'))
  await act(async () => fireEvent.click(view.getByText('复制命令')))
  assert.equal(clipboard, 'codex mcp add svghub --url http://127.0.0.1:4567/mcp')
  assert.ok(view.getByText('Codex 命令已复制'))
  await act(async () => fireEvent.click(view.getByText('停止服务')))
  assert.equal(running, false)
  view.unmount()
})

test('MCP keeps the page and current status stable while the service starts and stops', async () => {
  const start = deferred()
  const stop = deferred()
  const values = new Map([['mcp', { port: 3456, autoStart: false }]])
  let running = false
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') return
      if (command === 'mcp_status') return { running, port: running ? 3456 : null, error: null }
      if (command === 'mcp_start') {
        await start.promise
        running = true
        return
      }
      if (command === 'mcp_stop') {
        await stop.promise
        running = false
        return
      }
      throw new Error(`unexpected command: ${command}`)
    },
  }
  const view = render(React.createElement(McpView))
  await waitFor(() => assert.equal(view.getByText('启动服务').disabled, false))
  const heading = view.getByText('本地 MCP 服务')
  await act(async () => fireEvent.click(view.getByText('启动服务')))
  assert.ok(view.getByText('正在启动…').disabled)
  assert.ok(view.getByText('已停止 · 启动后可连接 AI 工具'))
  assert.equal(view.getByText('本地 MCP 服务'), heading)
  await act(async () => start.resolve())
  assert.ok(view.getByText('运行中 · 仅本机可访问'))
  const address = view.getByText('http://127.0.0.1:3456/mcp')
  await act(async () => fireEvent.click(view.getByText('停止服务')))
  assert.ok(view.getByText('正在停止…').disabled)
  assert.ok(view.getByText('运行中 · 仅本机可访问'))
  assert.equal(view.getByText('http://127.0.0.1:3456/mcp'), address)
  await act(async () => stop.resolve())
  assert.ok(view.getByText('已停止 · 启动后可连接 AI 工具'))
  view.unmount()
})

test('MCP start preserves saved settings when binding or saving fails', async () => {
  const values = new Map([['mcp', { port: 3456, autoStart: true }]])
  let activePort = null
  let failStart = true
  let failSave = false
  let failStop = false
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') {
        if (failSave) throw new Error('save failed')
        return
      }
      if (command === 'mcp_status')
        return { running: activePort !== null, port: activePort, error: null }
      if (command === 'mcp_start') {
        if (failStart) throw new Error('port occupied')
        activePort = args.port
        return
      }
      if (command === 'mcp_stop') {
        if (failStop) throw new Error('stop failed')
        activePort = null
        return
      }
      throw new Error(`unexpected command: ${command}`)
    },
  }
  const view = render(React.createElement(McpView))
  await waitFor(() => assert.equal(view.getByText('启动服务').disabled, false))
  await act(async () =>
    fireEvent.change(view.getByLabelText('端口'), { target: { value: '4567' } })
  )
  await act(async () => fireEvent.click(view.getByText('启动服务')))
  assert.deepEqual(values.get('mcp'), { port: 3456, autoStart: true })
  assert.equal(activePort, null)
  assert.match(view.getByRole('alert').textContent, /port occupied/)
  failStart = false
  failSave = true
  await act(async () => fireEvent.click(view.getByText('启动服务')))
  assert.equal(activePort, null)
  assert.deepEqual(values.get('mcp'), { port: 3456, autoStart: true })
  assert.match(view.getByRole('alert').textContent, /save failed/)
  failStop = true
  await act(async () => fireEvent.click(view.getByText('启动服务')))
  assert.equal(activePort, 4567)
  assert.deepEqual(values.get('mcp'), { port: 3456, autoStart: true })
  assert.match(view.getByRole('alert').textContent, /save failed.*stop failed/)
  assert.ok(view.getByText('http://127.0.0.1:4567/mcp'))
  view.unmount()
})

test('MCP retains the original saved port when a new port cannot start', async () => {
  const values = new Map([['mcp', { port: 3456, autoStart: true }]])
  let activePort = 3456
  let failNewPort = true
  let failSave = false
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') {
        if (failSave) throw new Error('save failed')
        return
      }
      if (command === 'mcp_status')
        return { running: activePort !== null, port: activePort, error: null }
      if (command === 'mcp_stop') {
        activePort = null
        return
      }
      if (command === 'mcp_start') {
        if (args.port === 4567 && failNewPort) throw new Error('port occupied')
        activePort = args.port
        return
      }
      throw new Error(`unexpected command: ${command}`)
    },
  }
  const view = render(React.createElement(McpView))
  await waitFor(() => assert.equal(view.getByText('停止服务').disabled, false))
  await act(async () =>
    fireEvent.change(view.getByLabelText('端口'), { target: { value: '4567' } })
  )
  await act(async () => fireEvent.click(view.getByText('应用并重启服务')))
  assert.equal(activePort, 3456)
  assert.deepEqual(values.get('mcp'), { port: 3456, autoStart: true })
  assert.equal(view.getByLabelText('端口').value, '3456')
  assert.match(view.getByRole('alert').textContent, /已恢复原端口/)
  failNewPort = false
  failSave = true
  await act(async () =>
    fireEvent.change(view.getByLabelText('端口'), { target: { value: '4567' } })
  )
  await act(async () => fireEvent.click(view.getByText('应用并重启服务')))
  assert.equal(activePort, 3456)
  assert.deepEqual(values.get('mcp'), { port: 3456, autoStart: true })
  assert.match(view.getByRole('alert').textContent, /已恢复原端口.*save failed/)
  view.unmount()
})

test('directory changes show reload and report database close failures', async () => {
  const values = new Map()
  let selected = '/icons'
  let closeCalls = 0
  let activePort = 3456
  let failRestore = false
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'data_directory') return '/home/user/.svghub'
      if (command === 'plugin:path|resolve_directory') return '/home/user'
      if (command === 'plugin:path|join') return args.paths.join('/')
      if (command === 'plugin:dialog|open') return selected
      if (command === 'validate_data_directory') return
      if (command === 'mcp_status') return { running: activePort !== null, port: activePort }
      if (command === 'mcp_stop') {
        activePort = null
        return
      }
      if (command === 'mcp_start') {
        if (failRestore) throw new Error('restore failed')
        activePort = args.port
        return
      }
      if (command === 'plugin:autostart|is_enabled') return false
      if (command === 'plugin:app|version') return '0.1.2'
      if (command === 'plugin:store|load') return 1
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') return
      if (command === 'plugin:sql|load') return args.db
      if (command === 'plugin:sql|close') {
        closeCalls++
        throw new Error('database close failed')
      }
      throw new Error(`unexpected command: ${command}`)
    },
  }
  await getDatabase()
  const view = render(React.createElement(MemoryRouter, null, React.createElement(SettingsView)))
  await act(async () => {})
  assert.ok(view.getByText('0.1.2'))
  assert.equal(view.queryByText('立即重新加载'), null)
  await act(async () => fireEvent.click(view.getByText('更改')))
  assert.ok(view.getByText('立即重新加载'))
  selected = '/home/user/.svghub'
  await act(async () => fireEvent.click(view.getByText('更改')))
  assert.equal(view.queryByText('立即重新加载'), null)
  selected = '/icons'
  await act(async () => fireEvent.click(view.getByText('更改')))
  assert.ok(view.getByText('立即重新加载'))
  await act(async () => fireEvent.click(view.getByText('立即重新加载')))
  assert.equal(closeCalls, 1)
  assert.equal(activePort, 3456)
  assert.match(view.getByRole('alert').textContent, /无法重新加载应用/)
  failRestore = true
  await act(async () => fireEvent.click(view.getByText('立即重新加载')))
  assert.equal(activePort, null)
  assert.match(view.getByRole('alert').textContent, /恢复 MCP 服务失败.*restore failed/)
  view.unmount()
})

afterEach(() => {
  cleanup()
  document.getElementById('search-slot')?.remove()
})

test('SVG preview removes global CSS, script and external references while preserving safe inline colors', () => {
  const result = prepareSvg(
    '<svg xmlns="http://www.w3.org/2000/svg"><style>body{display:none!important}</style><script>alert(1)</script><animate attributeName="href" values="javascript:alert(1)"/><path style="fill: red; stroke: #123456; stroke-width: 2px; opacity: .5" onload="alert(1)" d="M0 0"/><image href="https://example.invalid/a.svg"/></svg>',
    64,
    {},
    true
  )
  const svg = new DOMParser().parseFromString(result, 'image/svg+xml')
  assert.equal(svg.querySelector('style,script,animate'), null)
  const shape = svg.querySelector('path')
  assert.equal(shape.getAttribute('fill'), 'red')
  assert.ok(['#123456', 'rgb(18, 52, 86)'].includes(shape.getAttribute('stroke')))
  assert.equal(shape.getAttribute('stroke-width'), '2px')
  assert.equal(Number(shape.getAttribute('opacity')), 0.5)
  assert.equal(shape.hasAttribute('onload'), false)
  assert.equal(svg.querySelector('image')?.hasAttribute('href') ?? false, false)
})

test('preserves safe SVG class styles and local gradients without injecting CSS', () => {
  const source = `<svg xmlns="http://www.w3.org/2000/svg">
    <style>@import url(https://example.invalid/evil.css); body { display: none }
      .shape { fill: red; stroke: url(#gradient); stroke-width: 2px }
      .shape.special { fill: #123456 }
      .unsafe { fill: url(https://example.invalid/evil.svg) }
    </style>
    <defs><linearGradient id="gradient"><stop offset="0" stop-color="red"/></linearGradient></defs>
    <path class="shape special" d="M0 0"/>
    <path class="unsafe" style="fill:url('#gradient')" d="M1 1"/>
  </svg>`
  const colors = listSvgColors(source)
  assert.ok(colors.includes('#123456'))
  const preview = prepareSvg(source, 64, { '#123456': '#abcdef' }, true, '#123456')
  const doc = new DOMParser().parseFromString(preview, 'image/svg+xml')
  assert.equal(doc.querySelector('style'), null)
  assert.equal(doc.querySelectorAll('path')[0].getAttribute('fill'), '#abcdef')
  assert.equal(doc.querySelectorAll('path')[0].getAttribute('stroke'), 'url(#gradient)')
  assert.equal(doc.querySelectorAll('path')[0].getAttribute('stroke-width'), '2px')
  assert.equal(doc.querySelectorAll('path')[1].getAttribute('fill'), 'url(#gradient)')
  assert.equal(preview.includes('example.invalid'), false)
  const exported = new DOMParser().parseFromString(prepareSvg(source, 128), 'image/svg+xml')
  assert.equal(exported.querySelectorAll('path')[0].getAttribute('fill'), '#123456')
  assert.equal(exported.querySelectorAll('path')[1].getAttribute('fill'), 'url(#gradient)')
})

test('honors safe SVG stylesheet priority and retains gradient fallbacks', () => {
  const source = `<svg xmlns="http://www.w3.org/2000/svg">
    <style>path { fill: green } .shape { fill: red !important } #other { fill: blue }</style>
    <defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>
    <path class="shape" style="fill:blue" d="M0 0"/>
    <path id="other" style="fill:url(#g) #fff !important" d="M1 1"/>
  </svg>`
  const svg = new DOMParser().parseFromString(prepareSvg(source, 64), 'image/svg+xml')
  const shapes = svg.querySelectorAll('path')
  assert.equal(shapes[0].getAttribute('fill'), 'red')
  assert.equal(shapes[1].getAttribute('fill'), 'url(#g) #fff')
})

test('search input tracks navigation but preserves unsubmitted input across unrelated renders', () => {
  const searchSlot = document.createElement('div')
  searchSlot.id = 'search-slot'
  document.body.append(searchSlot)
  const props = { title: 'Icons', searchQuery: 'old', onSearch() {} }
  const view = render(React.createElement(PageHeader, props))
  const input = document.querySelector('[aria-label="搜索名称"]')
  assert.ok(input)
  fireEvent.change(input, { target: { value: 'draft' } })
  view.rerender(React.createElement(PageHeader, { ...props, loading: true }))
  assert.equal(input.value, 'draft')
  view.rerender(React.createElement(PageHeader, { ...props, searchQuery: 'new' }))
  assert.equal(input.value, 'new')
  view.rerender(React.createElement(PageHeader, props))
  assert.equal(input.value, 'old')
})

function deferred() {
  let resolve
  const promise = new Promise(done => {
    resolve = done
  })
  return { promise, resolve }
}

test('group detail ignores an older search response', async () => {
  const original = SvgApi.getCollectionDetail
  const requests = []
  SvgApi.getCollectionDetail = (_id, _page, query) => {
    const request = deferred()
    requests.push({ query, request })
    return request.promise
  }
  let current
  function Probe() {
    current = useGroupDetailViewModel()
    return null
  }
  try {
    const view = render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/groups/1'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement(Probe),
          })
        )
      )
    )
    await waitFor(() => assert.equal(requests.length, 1))
    assert.equal(current.state.searchLoading, false)
    act(() => current.actions.updateQuery('new'))
    await waitFor(() => assert.equal(requests.length, 2))
    await act(async () =>
      requests[1].request.resolve({
        id: 1,
        sourceId: 1,
        name: 'new',
        isFavorite: 0,
        icons: [],
        iconsTotal: 0,
      })
    )
    await act(async () =>
      requests[0].request.resolve({
        id: 1,
        sourceId: 1,
        name: 'old',
        isFavorite: 0,
        icons: [],
        iconsTotal: 0,
      })
    )
    assert.equal(current.state.group.name, 'new')
    view.unmount()
  } finally {
    SvgApi.getCollectionDetail = original
  }
})

test('group detail hides stale results on failure and retries', async () => {
  const original = SvgApi.getCollectionDetail
  let fail = false
  SvgApi.getCollectionDetail = async (_id, _page, query) => {
    if (fail) throw new Error('database error')
    return {
      id: 1,
      sourceId: 1,
      name: query || 'original',
      isFavorite: 0,
      icons: [],
      iconsTotal: 0,
    }
  }
  let current
  function Probe() {
    current = useGroupDetailViewModel()
    return null
  }
  try {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/groups/1'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement(Probe),
          })
        )
      )
    )
    await waitFor(() => assert.equal(current.state.group?.name, 'original'))
    fail = true
    act(() => current.actions.updateQuery('new'))
    await waitFor(() => assert.equal(current.state.error, true))
    assert.equal(current.state.group, null)
    fail = false
    act(() => current.actions.retry())
    await waitFor(() => assert.equal(current.state.group?.name, 'new'))
  } finally {
    SvgApi.getCollectionDetail = original
  }
})

test('group detail serializes favorite writes and refreshes after completion', async () => {
  const originalRead = SvgApi.getCollectionDetail
  const originalWrite = SvgApi.toggleCollectionFav
  const write = deferred()
  let calls = 0
  let favorite = 0
  SvgApi.getCollectionDetail = async () => ({
    id: 1,
    sourceId: 1,
    name: 'group',
    isFavorite: favorite,
    icons: [],
    iconsTotal: 0,
  })
  SvgApi.toggleCollectionFav = async () => {
    calls++
    await write.promise
    favorite = 1
  }
  let current
  function Probe() {
    current = useGroupDetailViewModel()
    return null
  }
  try {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/groups/1'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement(Probe),
          })
        )
      )
    )
    await waitFor(() => assert.ok(current.state.group))
    act(() => {
      void current.actions.toggleGroupFav('1')
      void current.actions.toggleGroupFav('1')
    })
    assert.equal(calls, 1)
    await act(async () => write.resolve())
    await waitFor(() => assert.equal(current.state.group?.favorited, true))
  } finally {
    SvgApi.getCollectionDetail = originalRead
    SvgApi.toggleCollectionFav = originalWrite
  }
})

test('group detail returns to a valid page when the page size changes', async () => {
  const original = SvgApi.getCollectionDetail
  const pages = []
  SvgApi.getCollectionDetail = async (_id, page) => {
    pages.push(page)
    return { id: 1, sourceId: 1, name: 'group', isFavorite: 0, icons: [], iconsTotal: 1 }
  }
  let current
  function Probe() {
    current = useGroupDetailViewModel()
    return null
  }
  try {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/groups/1?p=4'] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement(Probe),
          })
        )
      )
    )
    await waitFor(() => assert.equal(current.state.group?.name, 'group'))
    assert.deepEqual(pages, [4, 1])
    assert.equal(current.state.svgsData.safePage, 1)
  } finally {
    SvgApi.getCollectionDetail = original
  }
})

for (const [name, hook] of [
  ['groups', useGroupsViewModel],
  ['favorites', useFavoritesViewModel],
]) {
  test(`${name} ignores out-of-order searches and uses API page sizes`, async () => {
    const originalGroups = SvgApi.getCollections,
      originalIcons = SvgApi.searchIcons
    const requests = []
    SvgApi.getCollections = query => {
      const request = deferred()
      requests.push({ query, request })
      return request.promise
    }
    SvgApi.searchIcons = async () => ({ items: [], total: 36 })
    try {
      const wrapper = ({ children }) =>
        React.createElement(MemoryRouter, { initialEntries: ['/groups'] }, children)
      const view = renderHook(() => hook(), { wrapper })
      await waitFor(() => assert.equal(requests.length, 1))
      act(() => view.result.current.actions.updateQuery('new'))
      await waitFor(() => assert.equal(requests.length, 2))
      await act(async () =>
        requests[1].request.resolve({
          items: [{ id: 2, sourceId: 2, name: 'new', isFavorite: 0 }],
          total: 16,
        })
      )
      assert.equal(view.result.current.state.groupsData.items[0].name, 'new')
      assert.equal(view.result.current.state.groupsData.totalPages, 1)
      assert.equal(view.result.current.state.svgsData.totalPages, 1)
      await act(async () =>
        requests[0].request.resolve({
          items: [{ id: 1, sourceId: 1, name: 'old', isFavorite: 0 }],
          total: 100,
        })
      )
      assert.equal(view.result.current.state.groupsData.items[0].name, 'new')
      assert.equal(view.result.current.state.groupsData.totalPages, 1)
      view.unmount()
    } finally {
      SvgApi.getCollections = originalGroups
      SvgApi.searchIcons = originalIcons
    }
  })
}
