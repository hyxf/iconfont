import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import { transform } from 'esbuild'

const source = await transform(fs.readFileSync('src/pages/search.ts', 'utf8'), {
  loader: 'ts',
  format: 'iife',
})

test('a favorite completed during a refresh starts a new search and rejects stale results', () => {
  const elements = new Map(),
    messages = []
  let onMessage
  class Element {
    constructor() {
      this.children = []
      this.handlers = {}
      this.value = ''
    }
    set innerHTML(value) {
      for (const match of value.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element())
    }
    addEventListener(name, handler) {
      this.handlers[name] = handler
    }
    setAttribute() {}
    append(...children) {
      this.children.push(...children)
    }
    replaceChildren() {
      this.children = []
    }
  }
  elements.set('app', new Element())
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements.get(id), createElement: () => new Element() },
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
    setTimeout: () => 1,
    clearTimeout() {},
  })
  const results = (request, favorite) => ({
    type: 'results',
    request,
    page: 1,
    pageSize: 50,
    total: 1,
    failures: [],
    items: [
      { id: 'one', name: 'one', sourceId: 'lucide', sourceName: 'Lucide', favorite, image: null },
    ],
  })
  onMessage({ data: results(1, false) })
  const card = elements.get('list').children[0]
  card.children.at(-1).onclick()
  assert.equal(messages.at(-1).type, 'favorite')
  onMessage({ data: { type: 'sourceChanged' } })
  assert.equal(messages.at(-1).request, 2)
  onMessage({
    data: {
      type: 'action',
      action: 'favorite',
      sourceId: 'lucide',
      id: 'one',
      favorite: true,
      ok: true,
    },
  })
  assert.equal(messages.at(-1).request, 3)
  onMessage({ data: results(2, false) })
  assert.equal(elements.get('list').children.length, 0)
  onMessage({ data: results(3, true) })
  assert.match(elements.get('list').children[0].children.at(-1).className, /is-favorite/)
})
