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
const { render, fireEvent, waitFor, cleanup } = await import('@testing-library/react')
const { MemoryRouter, Routes, Route } = await import('react-router')
const { default: MainLayout } = await import('../src/views/MainLayout.tsx')
const { default: PageHeader } = await import('../src/components/PageHeader.tsx')
afterEach(cleanup)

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
  fireEvent.change(input, { target: { value: 'heart' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  assert.equal(searched, 'heart')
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
  assert.equal(view.getByRole('link', { name: '收藏' }).getAttribute('aria-current'), 'page')
  assert.equal(view.getByRole('heading', { level: 1 }).textContent, '分组详情')
})
