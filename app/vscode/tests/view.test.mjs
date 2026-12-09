import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import { transform } from 'esbuild'

const source = await transform(fs.readFileSync('src/pages/view.ts', 'utf8'), { loader: 'ts' })

test('restores style and resets the page when the style changes', () => {
  const elements = new Map(),
    messages = []
  let onMessage, saved
  class Element {
    constructor() {
      this.dataset = {}
    }
    addEventListener() {}
    replaceChildren() {}
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  const app = new Element()
  app.dataset.directory = 'tabler'
  app.dataset.styles = JSON.stringify([
    { id: 'outline', label: 'Outline' },
    { id: 'filled', label: 'Filled' },
  ])
  app.dataset.style = 'outline'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id) },
    window: {
      addEventListener: (_event, handler) => {
        onMessage = handler
      },
    },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => ({
        directoryKey: 'tabler',
        style: 'filled',
        page: 3,
        q: 'arrow',
        favorites: true,
      }),
      setState: state => {
        saved = state
      },
    }),
  })
  assert.equal(messages.at(-1).style, 'filled')
  assert.equal(messages.at(-1).page, 3)
  onMessage({ data: { type: 'setStyle', style: 'outline' } })
  assert.equal(messages.at(-1).style, 'outline')
  assert.equal(messages.at(-1).page, 1)
  assert.equal(messages.at(-1).q, 'arrow')
  assert.equal(messages.at(-1).favorites, true)
  assert.equal(saved.style, 'outline')
})

test('restores saved browse mode and favorite filter before the first list request', () => {
  const elements = new Map()
  const messages = []
  class Element {
    constructor() {
      this.dataset = {}
      this.handlers = {}
    }
    addEventListener(name, handler) {
      this.handlers[name] = handler
    }
    replaceChildren() {}
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  const app = new Element()
  app.dataset.favorites = 'true'
  app.dataset.mode = 'collections'
  app.dataset.session = 'current-session'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id) },
    window: { addEventListener() {} },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => undefined,
      setState() {},
    }),
  })
  assert.equal(messages[0].type, 'ready')
  assert.equal(messages[0].session, 'current-session')
  assert.equal(messages[1].type, 'list')
  assert.equal(messages[1].session, 'current-session')
  assert.equal(messages[1].favorites, true)
  assert.equal(messages[1].mode, 'collections')
})

test('shared favorites page fills the gap without replacing cards and isolates pending page changes', () => {
  const elements = new Map(),
    messages = []
  let onMessage
  class Element {
    constructor() {
      this.children = []
      this.dataset = {}
      this.value = ''
      this.handlers = {}
    }
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
    addEventListener(name, handler) {
      this.handlers[name] = handler
    }
    setAttribute() {}
    append(...children) {
      for (const child of children) {
        child.parent = this
        this.children.push(child)
      }
    }
    insertBefore(child, before) {
      if (child.parent === this) this.children = this.children.filter(item => item !== child)
      child.parent = this
      const index = before ? this.children.indexOf(before) : this.children.length
      this.children.splice(index, 0, child)
    }
    replaceChildren() {
      this.children = []
      this.replaced = (this.replaced || 0) + 1
    }
    remove() {
      this.parent.children = this.parent.children.filter(child => child !== this)
    }
  }
  const app = new Element()
  app.dataset.directory = 'lucide'
  app.dataset.session = 'session'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id), createElement: () => new Element() },
    window: {
      addEventListener: (_event, handler) => {
        onMessage = handler
      },
    },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => ({ directoryKey: 'lucide', favorites: true }),
      setState() {},
    }),
    setTimeout: () => 1,
    clearTimeout() {},
  })
  const items = Array.from({ length: 101 }, (_, index) => ({
    id: `icon-${index}`,
    name: `icon-${index}`,
    image: 'image',
    isFavorite: true,
  }))
  onMessage({
    data: { type: 'list', request: 1, total: 101, pageSize: 50, items: items.slice(0, 50) },
  })
  const list = elements.get('list'),
    retained = list.children[1],
    replacements = list.replaced
  onMessage({ data: { type: 'favoriteChanged', kind: 'icon', id: 'icon-0', favorite: false } })
  onMessage({
    data: { type: 'list', request: 2, total: 100, pageSize: 50, items: items.slice(1, 51) },
  })
  assert.equal(list.children.length, 50)
  assert.equal(list.children[0], retained)
  assert.equal(list.replaced, replacements)
  elements.get('next').handlers.click()
  onMessage({ data: { type: 'favoriteChanged', kind: 'icon', id: 'icon-1', favorite: false } })
  onMessage({
    data: { type: 'list', request: 3, total: 100, pageSize: 50, items: items.slice(51) },
  })
  assert.equal(list.children.length, 50)
  assert.equal(list.children[0].children[1].children[0].textContent, 'icon-51')
  const preserved = list.children[2]
  onMessage({ data: { type: 'favoriteChanged', kind: 'icon', id: 'icon-51', favorite: false } })
  onMessage({
    data: {
      type: 'list',
      request: 4,
      total: 100,
      pageSize: 50,
      items: [items[53], items[52], { id: 'new', name: 'new', image: 'image', isFavorite: true }],
    },
  })
  assert.equal(list.children.length, 3)
  assert.equal(list.children[0], preserved)
  assert.deepEqual(
    list.children.map(card => card.children[1].children[0].textContent),
    ['icon-53', 'icon-52', 'new']
  )
})

test('restores collection search and page, and acknowledges a repeated filter only once', () => {
  const elements = new Map()
  const messages = []
  let onMessage
  let persisted = {
    mode: 'icons',
    collection: 42,
    q: 'arrow',
    favorites: true,
    page: 3,
    collectionQuery: 'shapes',
    lastActionId: 'done',
    directoryKey: 'old-data',
  }
  class Element {
    constructor() {
      this.dataset = {}
      this.value = ''
    }
    addEventListener() {}
    replaceChildren() {}
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  const app = new Element()
  app.dataset.directory = 'old-data'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id) },
    window: {
      addEventListener(_event, handler) {
        onMessage = handler
      },
    },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => persisted,
      setState: state => {
        persisted = state
      },
    }),
  })
  assert.equal(messages[1].collection, 42)
  assert.equal(messages[1].q, 'arrow')
  assert.equal(messages[1].page, 3)
  assert.equal(elements.get('search').value, 'arrow')
  onMessage({ data: { type: 'filter', action: 'toggleFavorites', id: 'done' } })
  assert.equal(messages.at(-1).type, 'filterAck')
  assert.equal(messages.filter(message => message.type === 'list').length, 1)
  onMessage({ data: { type: 'filter', action: 'toggleFavorites', id: 'new' } })
  assert.equal(messages.at(-1).type, 'filterAck')
  assert.equal(persisted.favorites, false)
  assert.equal(persisted.lastActionId, 'new')
  onMessage({ data: { type: 'filter', action: 'toggleFavorites', id: 'new' } })
  assert.equal(persisted.favorites, false)
})

test('clears dataset-specific location when the data directory changes', () => {
  const elements = new Map()
  const messages = []
  let persisted = {
    directoryKey: 'old',
    mode: 'icons',
    collection: 42,
    q: 'arrow',
    page: 3,
    favorites: true,
    collectionQuery: 'shapes',
    lastActionId: 'done',
  }
  class Element {
    constructor() {
      this.dataset = {}
      this.value = ''
    }
    addEventListener() {}
    replaceChildren() {}
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  const app = new Element()
  app.dataset.directory = 'new'
  app.dataset.mode = 'collections'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id) },
    window: { addEventListener() {} },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => persisted,
      setState: state => {
        persisted = state
      },
    }),
  })
  assert.equal(messages[1].mode, 'collections')
  assert.equal(messages[1].collection, null)
  assert.equal(messages[1].q, '')
  assert.equal(messages[1].page, 1)
  assert.equal(messages[1].favorites, true)
  assert.equal(persisted.directoryKey, 'new')
  assert.equal(persisted.lastActionId, 'done')
})

test('switching lists clears stale cards and collection search does not filter icons', () => {
  const messages = []
  const elements = new Map()
  let onMessage
  let pendingTimer
  class Element {
    constructor() {
      this.children = []
      this.handlers = {}
      this.value = ''
      this.checked = false
      this.style = {}
      this.dataset = {}
    }
    addEventListener(name, handler) {
      this.handlers[name] = handler
    }
    replaceChildren() {
      this.children = []
    }
    append(...children) {
      this.children.push(...children)
    }
    setAttribute(name, value) {
      this[name] = value
    }
    showModal() {
      this.open = true
    }
    close() {
      this.open = false
    }
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  elements.set('app', new Element())
  const document = { getElementById: id => elements.get(id), createElement: () => new Element() }
  vm.runInNewContext(source.code, {
    document,
    window: {
      addEventListener: (_, handler) => {
        onMessage = handler
      },
    },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => undefined,
      setState() {},
    }),
    setTimeout: fn => {
      pendingTimer = fn
      return 1
    },
    clearTimeout: () => {
      pendingTimer = undefined
    },
  })
  const element = id => elements.get(id)
  onMessage({ data: { type: 'filter', action: 'collections' } })
  assert.equal(messages.at(-2).type, 'saveBrowseMode')
  assert.equal(messages.at(-2).mode, 'collections')
  const search = element('search')
  search.value = 'arrows'
  search.handlers.input({ target: search })
  pendingTimer()
  onMessage({ data: { type: 'filter', action: 'only' } })
  onMessage({
    data: {
      type: 'list',
      request: messages.at(-1).request,
      items: [{ id: 7, sourceId: 42, name: 'arrows', iconsCount: 1 }],
      total: 1,
      pageSize: 50,
    },
  })
  const card = element('list').children[0]
  card.children[0].onclick()
  assert.equal(element('search').value, '')
  assert.equal(messages.at(-1).q, '')
  assert.equal(messages.at(-1).collection, 42)
  assert.equal(messages.at(-1).favorites, true)
  onMessage({ data: { type: 'filter', action: 'all' } })
  assert.equal(messages.at(-1).favorites, false)
  assert.equal(element('list').children.length, 0)
  card.children[1].onclick()
  assert.equal(messages.at(-1).kind, 'collection')
  assert.equal(messages.at(-1).id, 42)

  const request = messages.findLast(message => message.type === 'list').request
  onMessage({ data: { type: 'list', request, items: [], total: 100, pageSize: 50 } })
  assert.equal(element('page').textContent, 'Page 1 of 2')
  element('next').handlers.click()
  const failedRequest = messages.at(-1).request
  onMessage({ data: { type: 'error', request: failedRequest, message: 'database locked' } })
  assert.equal(element('retry').hidden, false)
  assert.equal(element('prev').disabled, false)
  element('retry').handlers.click()
  assert.equal(messages.at(-1).page, 2)
  assert.equal(element('retry').hidden, true)
  onMessage({
    data: { type: 'error', request: messages.at(-1).request, message: 'database locked' },
  })
  element('prev').handlers.click()
  assert.equal(messages.at(-1).page, 1)

  onMessage({
    data: { type: 'list', request: messages.at(-1).request, items: [], total: 0, pageSize: 50 },
  })
  assert.equal(element('page').textContent, 'Page 1 of 1')
  search.value = 'left'
  search.handlers.input({ target: search })
  pendingTimer()
  element('breadcrumb').children[0].onclick()
  assert.equal(messages.at(-1).mode, 'collections')
  assert.equal(messages.at(-1).q, 'arrows')
  assert.equal(search.value, 'arrows')
  assert.equal(messages.at(-1).favorites, false)

  onMessage({
    data: {
      type: 'list',
      request: messages.at(-1).request,
      items: [{ id: 7, sourceId: 42, name: 'arrows', iconsCount: 1 }],
      total: 1,
      pageSize: 50,
    },
  })
  element('list').children[0].children[0].onclick()
  search.value = 'pending icon search'
  search.handlers.input({ target: search })
  assert.ok(pendingTimer)
  onMessage({ data: { type: 'filter', action: 'collections' } })
  assert.equal(pendingTimer, undefined)
  assert.equal(messages.at(-1).mode, 'collections')
  assert.equal(messages.at(-1).q, 'arrows')
  assert.equal(search.value, 'arrows')
  assert.equal(messages.at(-1).favorites, false)

  onMessage({
    data: { type: 'list', request: messages.at(-1).request, items: [], total: 51, pageSize: 50 },
  })
  element('next').handlers.click()
  onMessage({
    data: { type: 'list', request: messages.at(-1).request, items: [], total: 50, pageSize: 50 },
  })
  assert.equal(messages.at(-1).page, 1)

  onMessage({ data: { type: 'filter', action: 'icons' } })
  onMessage({
    data: {
      type: 'list',
      request: messages.at(-1).request,
      items: [{ id: 8, name: 'example', image: 'icon.svg' }],
      total: 1,
      pageSize: 50,
    },
  })
  element('list').children[0].children[0].onclick()
  assert.equal(messages.at(-1).type, 'open')
  assert.equal(messages.at(-1).id, 8)
  const iconCard = element('list').children[0]
  const copyName = iconCard.children[1].children[1]
  copyName.onclick()
  assert.equal(messages.at(-1).type, 'copyName')
  assert.equal(messages.at(-1).id, 8)
  assert.equal(copyName.disabled, true)
  onMessage({ data: { type: 'copiedName', id: 8 } })
  assert.equal(copyName.disabled, false)
  assert.equal(copyName.title, 'Copied')
  pendingTimer()
  assert.equal(copyName.title, 'Copy name')
  copyName.onclick()
  onMessage({ data: { type: 'error', kind: 'copyName', id: 8, message: 'failed' } })
  assert.equal(copyName.disabled, false)
  const copy = iconCard.children[2]
  copy.onclick()
  assert.equal(copy.disabled, true)
  onMessage({ data: { type: 'copied', id: 8 } })
  assert.equal(copy.disabled, false)
  assert.equal(copy.title, 'Copied')
  pendingTimer()
  assert.equal(copy.title, 'Copy SVG')
  copy.onclick()
  onMessage({ data: { type: 'error', kind: 'copy', id: 8, message: 'failed' } })
  assert.equal(copy.disabled, false)
  const favorite = iconCard.children[3]
  favorite.onclick()
  assert.equal(favorite.disabled, true)
  onMessage({ data: { type: 'favoriteChanged', kind: 'icon', id: 8, favorite: true } })
  assert.equal(element('list').children[0], iconCard)
  assert.equal(favorite.disabled, false)
  assert.equal(favorite['aria-pressed'], 'true')
  favorite.onclick()
  assert.equal(messages.at(-1).favorite, false)
  onMessage({ data: { type: 'error', kind: 'icon', id: 8, message: 'failed' } })
  assert.equal(favorite.disabled, false)
  assert.equal(favorite['aria-pressed'], 'true')
  const wasFavorites = messages.findLast(message => message.type === 'list').favorites
  onMessage({ data: { type: 'filter', action: 'toggleFavorites' } })
  assert.equal(messages.at(-1).favorites, !wasFavorites)
  assert.equal(messages.at(-2).type, 'saveFavoritesFilter')
  assert.equal(messages.at(-2).favorites, !wasFavorites)
  onMessage({ data: { type: 'filter', action: 'toggleFavorites' } })
  assert.equal(messages.at(-1).favorites, wasFavorites)
})

test('favorites open with all styles and external favorites reveal a different style', () => {
  const elements = new Map(),
    messages = []
  let onMessage
  class Element {
    constructor() {
      this.dataset = {}
      this.value = ''
    }
    addEventListener() {}
    replaceChildren() {}
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
  }
  const app = new Element()
  app.dataset.directory = 'phosphor'
  app.dataset.session = 'session'
  app.dataset.styles = JSON.stringify([
    { id: 'regular', label: 'Regular' },
    { id: 'fill', label: 'Fill' },
  ])
  app.dataset.style = 'regular'
  elements.set('app', app)
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id) },
    window: {
      addEventListener: (_, handler) => {
        onMessage = handler
      },
    },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => undefined,
      setState() {},
    }),
  })
  onMessage({ data: { type: 'filter', action: 'only', id: '1' } })
  assert.equal(messages.findLast(message => message.type === 'list').style, '')
  assert.equal(messages.findLast(message => message.type === 'list').favorites, true)
  assert.ok(messages.some(message => message.type === 'saveStyle' && message.style === ''))
  onMessage({ data: { type: 'setStyle', style: 'regular' } })
  assert.equal(messages.findLast(message => message.type === 'list').style, 'regular')
  onMessage({ data: { type: 'reloadIcons', favoriteId: 'fill--number-seven', favorite: true } })
  assert.equal(messages.findLast(message => message.type === 'list').style, '')
  onMessage({ data: { type: 'setStyle', style: 'fill' } })
  onMessage({
    data: { type: 'reloadIcons', favoriteId: 'fill--number-circle-seven', favorite: true },
  })
  assert.equal(messages.findLast(message => message.type === 'list').style, 'fill')
})
