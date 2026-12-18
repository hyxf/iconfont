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
  'Node',
  'MutationObserver',
  'Event',
]) {
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
}
const React = await import('react')
globalThis.React = React
const { render, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
const { MemoryRouter, Routes, Route } = await import('react-router')
const { default: MainLayout } = await import('../src/views/MainLayout.tsx')
const { default: PageHeader } = await import('../src/components/PageHeader.tsx')
const { useIconView, setIconView } = await import('../src/utils/appSettings.ts')
afterEach(cleanup)

test('toolbar switches the shared icon view setting', async () => {
  const values = new Map()
  function Page() {
    const mode = useIconView()
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(PageHeader, { searchQuery: '', onSearch() {} }),
      React.createElement('p', null, `mode:${mode}`)
    )
  }
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/catalog'] },
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { element: React.createElement(MainLayout) },
          React.createElement(Route, { path: '/catalog', element: React.createElement(Page) })
        )
      )
    )
  )
  window.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      if (command === 'plugin:store|load') return 1
      if (command === 'plugin:store|get') return [values.get(args.key), values.has(args.key)]
      if (command === 'plugin:store|set') return void values.set(args.key, args.value)
      if (command === 'plugin:store|save') return
      throw new Error(`unexpected command: ${command}`)
    },
  }
  try {
    fireEvent.click(view.getByRole('button', { name: '切换到列表视图' }))
    await waitFor(() => assert.ok(view.getByText('mode:list')))
    assert.equal(values.get('iconView'), 'list')
    await React.act(async () => setIconView('grid'))
    assert.ok(view.getByRole('button', { name: '切换到列表视图' }))
  } finally {
    delete window.__TAURI_INTERNALS__
  }
})

test('group tabs reserve the view toggle space so the search field does not shift', async () => {
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/groups?tab=groups'] },
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { element: React.createElement(MainLayout) },
          React.createElement(Route, {
            path: '/groups',
            element: React.createElement(PageHeader, { searchQuery: '', onSearch() {} }),
          })
        )
      )
    )
  )

  const searchSlot = view.container.querySelector('#search-slot')
  assert.ok(searchSlot.querySelector('[aria-hidden="true"].h-9.w-9.shrink-0'))
  assert.ok(view.getByRole('textbox', { name: '搜索名称' }))
  assert.equal(view.queryByRole('button', { name: '切换到列表视图' }), null)
})

test('sidebar navigation preserves the page search and settings routes', async () => {
  let searched = ''
  const page = React.createElement(PageHeader, {
    searchQuery: '',
    onSearch: value => {
      searched = value
    },
  })
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/catalog'] },
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { element: React.createElement(MainLayout) },
          React.createElement(Route, { path: '/catalog', element: page }),
          React.createElement(Route, {
            path: '/libraries/lucide',
            element: React.createElement(PageHeader, {
              searchQuery: '',
              onSearch: value => {
                searched = `lucide:${value}`
              },
            }),
          }),
          React.createElement(Route, {
            path: '/settings',
            element: React.createElement('p', null, 'settings content'),
          })
        )
      )
    )
  )
  assert.equal(
    view.getByRole('navigation', { name: '主导航' }).getAttribute('aria-label'),
    '主导航'
  )
  const input = await view.findByRole('textbox', { name: '搜索名称' })
  const searchIcon = input.parentElement.querySelector('svg')
  fireEvent.change(input, { target: { value: 'heart' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  assert.equal(searched, 'heart')
  fireEvent.click(view.getByRole('link', { name: 'Lucide' }))
  const nextInput = await view.findByRole('textbox', { name: '搜索名称' })
  assert.equal(nextInput, input)
  assert.equal(nextInput.parentElement.querySelector('svg'), searchIcon)
  assert.equal(nextInput.value, '')
  fireEvent.change(nextInput, { target: { value: 'star' } })
  fireEvent.keyDown(nextInput, { key: 'Enter' })
  assert.equal(searched, 'lucide:star')
  fireEvent.click(view.getByRole('link', { name: '设置' }))
  await waitFor(() => assert.ok(view.getByText('settings content')))
  assert.equal(view.queryByRole('textbox', { name: '搜索名称' }), null)
  assert.equal(view.getByRole('link', { name: '设置' }).getAttribute('aria-current'), 'page')
})

test('group details reached from favorites highlight favorites', () => {
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/groups/1?returnTo=%2Ffavorites%3Ftab%3Dgroups'] },
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { element: React.createElement(MainLayout) },
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement('p', null, 'detail'),
          })
        )
      )
    )
  )
  fireEvent.click(view.getByRole('button', { name: '展开收藏来源' }))
  assert.equal(view.getByRole('link', { name: '收藏 Svghub · 分组' }).getAttribute('aria-current'), 'page')
  assert.equal(view.getByRole('heading', { level: 1 }).textContent, '分组详情')
})

test('favorite navigation selects a source and returns to all favorites', async () => {
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/favorites?q=heart&p=3'] },
      React.createElement(Routes, null,
        React.createElement(Route, { element: React.createElement(MainLayout) },
          React.createElement(Route, { path: '/favorites', element: React.createElement('p', null, 'favorites content') })
        )
      )
    )
  )
  assert.equal(view.getByRole('link', { name: '收藏' }).getAttribute('aria-current'), 'page')
  assert.equal(view.queryByRole('link', { name: '收藏 Lucide' }), null)
  fireEvent.click(view.getByRole('button', { name: '展开收藏来源' }))
  assert.equal(view.getByRole('link', { name: '收藏 Lucide' }).getAttribute('href'), '/favorites?q=heart&tab=lucide')
  fireEvent.click(view.getByRole('link', { name: '收藏 Lucide' }))
  await waitFor(() => assert.equal(view.getByRole('link', { name: '收藏 Lucide' }).getAttribute('aria-current'), 'page'))
  assert.equal(view.getByRole('heading', { level: 1 }).textContent, '收藏')
  assert.equal(view.getByRole('link', { name: '收藏' }).getAttribute('href'), '/favorites?q=heart')
  fireEvent.click(view.getByRole('button', { name: '收起收藏来源' }))
  assert.equal(view.getByRole('link', { name: '收藏' }).getAttribute('aria-current'), 'page')
  fireEvent.click(view.getByRole('button', { name: '展开收藏来源' }))
  fireEvent.click(view.getByRole('link', { name: '收藏' }))
  await waitFor(() => assert.equal(view.getByRole('link', { name: '收藏' }).getAttribute('aria-current'), 'page'))
  fireEvent.click(view.getByRole('button', { name: '收起收藏来源' }))
  fireEvent.click(view.getByRole('link', { name: '收藏' }))
  assert.equal(view.queryByRole('link', { name: '收藏 Lucide' }), null)
})

test('search is hidden when a page no longer registers a search handler', async () => {
  function Detail() {
    const [failed, setFailed] = React.useState(false)
    return failed
      ? React.createElement('p', { role: 'alert' }, '加载失败')
      : React.createElement(
          React.Fragment,
          null,
          React.createElement(PageHeader, { searchQuery: '', onSearch() {} }),
          React.createElement('button', { onClick: () => setFailed(true) }, '模拟失败')
        )
  }
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/groups/1'] },
      React.createElement(
        Routes,
        null,
        React.createElement(
          Route,
          { element: React.createElement(MainLayout) },
          React.createElement(Route, {
            path: '/groups/:groupId',
            element: React.createElement(Detail),
          })
        )
      )
    )
  )
  assert.ok(await view.findByRole('textbox', { name: '搜索名称' }))
  fireEvent.click(view.getByRole('button', { name: '模拟失败' }))
  assert.ok(view.getByRole('alert'))
  assert.equal(view.queryByRole('textbox', { name: '搜索名称' }), null)
})
