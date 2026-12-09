import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'

test('rejects stale data requests after switching directories and switching back', async () => {
  const result = await build({
    entryPoints: ['src/adapters/extension.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['vscode'],
    plugins: [
      {
        name: 'fake-data',
        setup(builder) {
          builder.onResolve({ filter: /^\.{1,2}\/data\.js$/ }, () => ({
            path: 'data',
            namespace: 'test',
          }))
          builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
            contents: `export const resolveDirectory = value => { if (value === 'invalid') throw new Error('invalid directory'); return value }
          export const datasetIdentity = value => value + globalThis.dataVersion
          export const svgPath = (directory, file) => directory + '/' + file
          export const openData = directory => ({ sqlite: { close() { globalThis.closed.push(directory) } }, icons: {
            setFavorite: async (id, favorite) => { globalThis.writes.push({ directory, id, favorite }); return favorite },
            findById: async id => { globalThis.reads.push({ directory, id }); return undefined }
          } })`,
            loader: 'js',
          }))
        },
      },
    ],
  })
  let provider, onConfiguration, onMessage
  let directory = 'A'
  const disposable = () => ({ dispose() {} })
  const vscode = {
    window: {
      createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      registerWebviewViewProvider: (_id, value) => {
        provider = value
        return disposable()
      },
    },
    commands: { registerCommand: () => disposable(), executeCommand: async () => {} },
    workspace: {
      onDidChangeConfiguration: callback => {
        onConfiguration = callback
        return disposable()
      },
      getConfiguration: section => ({
        get: (key, fallback) =>
          section === 'svghub.update' ? false : key === 'dataDirectory' ? directory : fallback,
      }),
    },
    Uri: { file: value => value, joinPath: (...parts) => parts.join('/') },
  }
  const writes = [],
    reads = []
  const require = createRequire(import.meta.url)
  const module = { exports: {} }
  const sandbox = {
    module,
    exports: module.exports,
    require: id => (id === 'vscode' ? vscode : require(id)),
    console,
    process,
    URL,
    setTimeout,
    clearTimeout,
    writes,
    reads,
    closed: [],
    dataVersion: 1,
  }
  vm.runInNewContext(result.outputFiles[0].text, sandbox)
  module.exports.activate({
    subscriptions: [],
    extensionUri: '/extension',
    globalState: { get: (_key, fallback) => fallback },
  })
  const webview = {
    onDidReceiveMessage: callback => {
      onMessage = callback
    },
    asWebviewUri: uri => uri,
    postMessage: async () => true,
    cspSource: 'test',
  }
  provider.resolveWebviewView({
    webview,
    visible: true,
    onDidChangeVisibility: disposable,
    onDidDispose: disposable,
  })
  const session = () => webview.html.match(/data-session="([^"]+)"/)[1]
  const firstSession = session()
  directory = 'B'
  onConfiguration({ affectsConfiguration: () => true })
  const secondSession = session()
  assert.notEqual(firstSession, secondSession)
  onMessage({ type: 'favorite', session: firstSession, kind: 'icon', id: 1, favorite: true })
  onMessage({ type: 'copy', session: firstSession, id: 1 })
  onMessage({ type: 'open', session: firstSession, id: 1 })
  await setImmediate()
  assert.equal(writes.length, 0)
  assert.equal(reads.length, 0)
  onMessage({ type: 'favorite', session: secondSession, kind: 'icon', id: 1, favorite: true })
  await setImmediate()
  assert.equal(writes[0].directory, 'B')
  directory = 'A'
  onConfiguration({ affectsConfiguration: () => true })
  assert.notEqual(session(), firstSession)
  onMessage({ type: 'favorite', session: firstSession, kind: 'icon', id: 1, favorite: false })
  await setImmediate()
  assert.equal(writes.length, 1)
  const datasetKey = () => webview.html.match(/data-directory="([^"]+)"/)[1]
  const previousKey = datasetKey()
  sandbox.dataVersion = 2
  await provider.refresh()
  assert.notEqual(datasetKey(), previousKey)
  const closedCount = sandbox.closed.length
  directory = 'invalid'
  onConfiguration({ affectsConfiguration: () => true })
  assert.equal(sandbox.closed.length, closedCount + 1)
  assert.equal(sandbox.closed.at(-1), 'A')
  assert.match(webview.html, /invalid directory/)
})

test('reuses a preview with the latest image and copy source after refresh', async () => {
  const result = await build({
    entryPoints: ['src/adapters/extension.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['vscode'],
    plugins: [
      {
        name: 'fake-data',
        setup(builder) {
          builder.onResolve({ filter: /^\.{1,2}\/data\.js$/ }, () => ({
            path: 'data',
            namespace: 'test',
          }))
          builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
            contents: `export const resolveDirectory = value => value
            export const datasetIdentity = value => value
            export const svgPath = (directory, file) => directory + '/' + file
            export const openData = () => ({ sqlite: { close() {} }, icons: {
              findById: async () => globalThis.icon
            } })`,
            loader: 'js',
          }))
        },
      },
    ],
  })
  let provider, onMessage, onPreviewMessage
  const panels = []
  const copied = []
  const disposable = () => ({ dispose() {} })
  const vscode = {
    window: {
      createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      registerWebviewViewProvider: (_id, value) => {
        provider = value
        return disposable()
      },
      createWebviewPanel: (_type, title) => {
        const panel = {
          title,
          reveals: 0,
          reveal() {
            this.reveals++
          },
          onDidDispose: disposable,
          webview: {
            asWebviewUri: uri => uri,
            onDidReceiveMessage: callback => {
              onPreviewMessage = callback
            },
            postMessage: async () => true,
            cspSource: 'test',
          },
        }
        panels.push(panel)
        return panel
      },
    },
    commands: { registerCommand: disposable, executeCommand: async () => {} },
    workspace: {
      onDidChangeConfiguration: disposable,
      getConfiguration: section => ({
        get: (_key, fallback) => (section === 'svghub.update' ? false : fallback),
      }),
    },
    env: { clipboard: { writeText: async text => copied.push(text) } },
    Uri: { file: value => value, joinPath: (...parts) => parts.join('/') },
    ViewColumn: { Active: 1 },
  }
  const require = createRequire(import.meta.url)
  const module = { exports: {} }
  const sandbox = {
    module,
    exports: module.exports,
    require: id =>
      id === 'vscode'
        ? vscode
        : id === 'node:fs/promises'
          ? { readFile: async file => file }
          : require(id),
    URL,
    setTimeout,
    clearTimeout,
    icon: { name: 'old', showSvgPath: 'svg/old.svg', originSvgPath: 'svg/old-source.svg' },
  }
  vm.runInNewContext(result.outputFiles[0].text, sandbox)
  module.exports.activate({
    subscriptions: [],
    extensionUri: '/extension',
    globalState: { get: (_key, fallback) => fallback },
  })
  const webview = {
    onDidReceiveMessage: callback => {
      onMessage = callback
    },
    asWebviewUri: uri => uri,
    postMessage: async () => true,
    cspSource: 'test',
  }
  provider.resolveWebviewView({
    webview,
    visible: true,
    onDidChangeVisibility: disposable,
    onDidDispose: disposable,
  })
  const open = async () => {
    const session = webview.html.match(/data-session="([^"]+)"/)[1]
    onMessage({ type: 'open', id: 1, session })
    await setImmediate()
  }
  await open()
  const initialHtml = panels[0].webview.html
  await open()
  assert.equal(panels[0].webview.html, initialHtml)
  sandbox.icon = { name: 'new', showSvgPath: 'svg/new.svg', originSvgPath: 'svg/new-source.svg' }
  await provider.refresh()
  await open()
  assert.equal(panels.length, 1)
  assert.equal(panels[0].title, 'new')
  assert.match(panels[0].webview.html, /svg\/new\.svg/)
  assert.equal(panels[0].reveals, 2)
  await onPreviewMessage({ type: 'copy' })
  assert.deepEqual(copied, ['~/.svghub/svg/new-source.svg'])
  onMessage({ type: 'copyName', id: 1, session: webview.html.match(/data-session="([^"]+)"/)[1] })
  await setImmediate()
  assert.deepEqual(copied, ['~/.svghub/svg/new-source.svg', 'new'])

  const updatedHtml = panels[0].webview.html
  await provider.refresh()
  await open()
  const imageVersion = html => html.match(/id="image" src="[^"]+\?v=(\d+)"/)[1]
  assert.notEqual(imageVersion(panels[0].webview.html), imageVersion(updatedHtml))
})
