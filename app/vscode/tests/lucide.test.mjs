import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'

let hasSqlite = true
try {
  await import('node:sqlite')
} catch (error) {
  if (error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error
  hasSqlite = false
}

test(
  'shared controller serves Lucide without a database and saves favorites and clipboard content',
  { skip: !hasSqlite && 'node:sqlite is unavailable' },
  async () => {
    const result = await build({
      entryPoints: ['src/adapters/extension.ts'],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
      external: ['vscode'],
    })
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lucide-controller-'))
    try {
      await fs.mkdir(path.join(directory, 'dist/lucide/icons'), { recursive: true })
      await fs.copyFile(
        'node_modules/lucide-static/icons/house.svg',
        path.join(directory, 'dist/lucide/icons/house.svg')
      )
      await fs.copyFile(
        'node_modules/lucide-static/icons/activity.svg',
        path.join(directory, 'dist/lucide/icons/activity.svg')
      )
      const uri = value => ({ fsPath: value, toString: () => value })
      const stored = new Map(),
        providers = new Map(),
        messages = [],
        copied = []
      const disposable = () => ({ dispose() {} })
      const vscode = {
        Uri: { file: uri, joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) },
        window: {
          createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
          registerWebviewViewProvider: (id, provider) => {
            providers.set(id, provider)
            return disposable()
          },
        },
        commands: { registerCommand: disposable, executeCommand: async () => {} },
        workspace: {
          onDidChangeConfiguration: disposable,
          getConfiguration: section => ({
            get: (_key, fallback) => (section === 'svghub.update' ? false : fallback),
          }),
        },
        env: { clipboard: { writeText: async value => copied.push(value) } },
      }
      const module = { exports: {} },
        require = createRequire(import.meta.url)
      vm.runInNewContext(result.outputFiles[0].text, {
        module,
        exports: module.exports,
        require: id => (id === 'vscode' ? vscode : require(id)),
        console,
        process,
        URL,
        setTimeout,
        clearTimeout,
      })
      let pauseWrite = false,
        releaseWrite,
        notifyWrite
      const writeStarted = new Promise(resolve => {
        notifyWrite = resolve
      })
      const writeGate = new Promise(resolve => {
        releaseWrite = resolve
      })
      module.exports.activate({
        extensionUri: uri(directory),
        subscriptions: [],
        globalState: {
          get: (key, fallback) => stored.get(key) ?? fallback,
          update: async (key, value) => {
            if (pauseWrite && key === 'lucide.favorites') {
              pauseWrite = false
              notifyWrite()
              await writeGate
            }
            stored.set(key, value)
          },
        },
      })
      let onMessage
      const webview = {
        cspSource: 'test',
        asWebviewUri: value => value,
        onDidReceiveMessage: callback => {
          onMessage = callback
        },
        postMessage: async value => {
          messages.push(value)
          return true
        },
      }
      providers.get('svghub.lucide').resolveWebviewView({
        webview,
        visible: true,
        onDidChangeVisibility: disposable,
        onDidDispose: disposable,
      })
      for (let i = 0; i < 100 && !webview.html; i++) await delay(10)
      assert.ok(webview.html)
      const session = webview.html.match(/data-session="([^"]+)"/)[1]
      const request = async message => {
        const count = messages.length
        onMessage({ ...message, session })
        for (let i = 0; i < 100 && messages.length === count; i++) await delay(10)
        assert.ok(messages.length > count)
        return messages.at(-1)
      }
      const list = await request({ type: 'list', mode: 'icons', q: 'house', page: 1, request: 1 })
      assert.equal(list.items[0].id, 'house')
      await request({ type: 'favorite', kind: 'icon', id: 'house', favorite: true })
      assert.deepEqual(Array.from(stored.get('lucide.favorites')), ['house'])
      await request({ type: 'copyName', id: 'house' })
      assert.equal(copied.at(-1), 'house')
      await request({ type: 'copy', id: 'house' })
      assert.match(copied.at(-1), /<svg/)
      pauseWrite = true
      onMessage({ type: 'favorite', kind: 'icon', id: 'house', favorite: false, session })
      await writeStarted
      providers.get('svghub.lucide').resolveWebviewView({
        webview,
        visible: true,
        onDidChangeVisibility: disposable,
        onDidDispose: disposable,
      })
      for (let i = 0; i < 100 && webview.html.includes(session); i++) await delay(10)
      const newSession = webview.html.match(/data-session="([^"]+)"/)[1]
      assert.notEqual(newSession, session)
      onMessage({
        type: 'favorite',
        kind: 'icon',
        id: 'activity',
        favorite: true,
        session: newSession,
      })
      releaseWrite()
      for (let i = 0; i < 100 && !stored.get('lucide.favorites')?.includes('activity'); i++)
        await delay(10)
      assert.deepEqual(Array.from(stored.get('lucide.favorites')), ['activity'])
    } finally {
      await fs.rm(directory, { recursive: true, force: true })
    }
  }
)

test('favorite-filtered list waits for an in-flight favorite write', async t => {
  const result = await build({
    entryPoints: ['src/adapters/sources/lucide-source.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['vscode'],
  })
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lucide-pending-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const uri = value => ({ fsPath: value })
  const vscode = { Uri: { joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) } }
  const module = { exports: {} },
    require = createRequire(import.meta.url)
  vm.runInNewContext(result.outputFiles[0].text, {
    module,
    exports: module.exports,
    require: id => (id === 'vscode' ? vscode : require(id)),
    console,
    process,
  })
  let stored = [],
    release,
    started
  const writeStarted = new Promise(resolve => {
    started = resolve
  })
  const writeGate = new Promise(resolve => {
    release = resolve
  })
  const source = new module.exports.LucideSource({
    extensionUri: uri(directory),
    globalState: {
      get: () => stored,
      update: async (_key, value) => {
        started()
        await writeGate
        stored = value
      },
    },
  })
  const query = { keyword: '', page: 1, pageSize: 50, favoritesOnly: true }
  await assert.rejects(source.listIcons(query), { code: 'ENOENT' })
  await fs.mkdir(path.join(directory, 'dist/lucide/icons'), { recursive: true })
  await fs.copyFile(
    'node_modules/lucide-static/icons/house.svg',
    path.join(directory, 'dist/lucide/icons/house.svg')
  )
  const favorite = source.setIconFavorite('house', true)
  await writeStarted
  let settled = false
  const list = source.listIcons(query).then(value => {
    settled = true
    return value
  })
  await delay(10)
  assert.equal(settled, false)
  release()
  await favorite
  assert.deepEqual(
    Array.from((await list).items, item => item.id),
    ['house']
  )
})
