import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import { transform } from 'esbuild'

test('restores each preview zoom after its webview is recreated', async () => {
  const source = await transform(fs.readFileSync('src/pages/preview.ts', 'utf8'), {
    loader: 'ts',
    format: 'cjs',
  })
  let saved
  function openPreview() {
    const elements = Object.fromEntries(
      ['image', 'zoom-out', 'zoom-in', 'zoom-reset', 'reset-view', 'save', 'copy'].map(id => [
        id,
        {
          style: {},
          innerHTML: '',
          classList: { add() {}, remove() {} },
          setAttribute() {},
          addEventListener(_event, handler) {
            this.click = handler
          },
        },
      ])
    )
    const viewport = { clientWidth: 900, clientHeight: 600, addEventListener() {} }
    vm.runInNewContext(source.code, {
      document: { getElementById: id => elements[id], querySelector: () => viewport },
      module: { exports: {} },
      acquireVsCodeApi: () => ({
        postMessage() {},
        getState: () => saved,
        setState: state => {
          saved = state
        },
      }),
      window: { addEventListener() {} },
      ResizeObserver: class {
        observe() {}
      },
    })
    return elements
  }
  const first = openPreview()
  first['zoom-in'].click()
  assert.equal(saved.zoom, 125)
  const reopened = openPreview()
  assert.equal(reopened['zoom-reset'].textContent, '125%')
  assert.equal(reopened.image.style.transform, 'scale(1.25)')
  saved = { zoom: 999 }
  assert.equal(openPreview()['zoom-reset'].textContent, '280%')
  saved = { zoom: 'invalid' }
  assert.equal(openPreview()['zoom-reset'].textContent, '100%')
})

test('preview zoom changes only the displayed size and can be reset', async () => {
  const source = await transform(fs.readFileSync('src/pages/preview.ts', 'utf8'), {
    loader: 'ts',
    format: 'cjs',
  })
  const elements = Object.fromEntries(
    ['image', 'zoom-out', 'zoom-in', 'zoom-reset', 'reset-view', 'save', 'copy'].map(id => [
      id,
      {
        style: {},
        innerHTML: '<svg></svg>',
        classList: { add() {}, remove() {} },
        setAttribute(name, value) {
          this[name] = value
        },
        addEventListener(_event, handler) {
          this.click = handler
        },
      },
    ])
  )
  const viewport = {
    clientWidth: 900,
    clientHeight: 600,
    addEventListener(_event, handler) {
      this.wheel = handler
    },
  }
  elements.image.naturalWidth = 200
  elements.image.naturalHeight = 100
  let resize
  let frame
  let onMessage
  let copyTimer
  let saveTimer
  const messages = []
  vm.runInNewContext(source.code, {
    document: { getElementById: id => elements[id], querySelector: () => viewport },
    module: { exports: {} },
    acquireVsCodeApi: () => ({
      postMessage: message => messages.push(message),
      getState: () => undefined,
      setState() {},
    }),
    window: {
      addEventListener(_event, handler) {
        onMessage = handler
      },
    },
    setTimeout(callback, delay) {
      assert.equal(delay, 800)
      if (elements.save.title === 'Saved') saveTimer = callback
      else copyTimer = callback
      return 1
    },
    clearTimeout() {},
    requestAnimationFrame(callback) {
      frame = callback
    },
    ResizeObserver: class {
      constructor(callback) {
        resize = callback
      }
      observe() {}
    },
  })
  assert.equal(elements.image.width, 300)
  assert.equal(elements.image.height, 150)
  elements['zoom-in'].click()
  assert.equal(elements.image.width, 300)
  assert.equal(elements.image.style.transform, 'scale(1.25)')
  assert.equal(elements['zoom-reset'].textContent, '125%')
  elements['zoom-reset'].click()
  assert.equal(elements.image.width, 300)
  viewport.clientWidth = 600
  resize()
  assert.equal(elements.image.width, 200)
  assert.equal(elements.image.height, 100)
  const wheel = deltaY => viewport.wheel({ deltaY, deltaMode: 0, preventDefault() {} })
  wheel(-40)
  const pendingFrame = frame
  wheel(-10)
  assert.equal(frame, pendingFrame)
  frame()
  assert.equal(elements['zoom-reset'].textContent, '106%')
  wheel(50)
  frame()
  assert.equal(elements['zoom-reset'].textContent, '100%')
  for (let i = 0; i < 20; i++) elements['zoom-out'].click()
  assert.equal(elements['zoom-reset'].textContent, '60%')
  assert.equal(elements['zoom-out'].disabled, true)
  wheel(1000)
  frame()
  assert.equal(elements['zoom-reset'].textContent, '60%')
  for (let i = 0; i < 20; i++) elements['zoom-in'].click()
  assert.equal(elements['zoom-reset'].textContent, '280%')
  assert.equal(elements['zoom-in'].disabled, true)
  wheel(-1000)
  frame()
  assert.equal(elements['zoom-reset'].textContent, '280%')
  elements['reset-view'].click()
  assert.equal(elements['zoom-reset'].textContent, '100%')
  elements.save.click()
  assert.equal(messages.at(-1).type, 'save')
  assert.equal(elements.save.disabled, true)
  onMessage({ data: { type: 'saved' } })
  assert.equal(elements.save.title, 'Saved')
  assert.equal(elements.save.disabled, false)
  saveTimer()
  assert.equal(elements.save.title, 'Save SVG')
  elements.save.click()
  onMessage({ data: { type: 'saveCancelled' } })
  assert.equal(elements.save.disabled, false)
  elements.copy.click()
  assert.equal(messages.at(-1).type, 'copy')
  assert.equal(elements.copy.disabled, true)
  onMessage({ data: { type: 'copied' } })
  assert.equal(elements.copy.title, 'Copied')
  assert.match(elements.copy.innerHTML, /M19|19 6/)
  copyTimer()
  assert.equal(elements.copy.title, 'Copy SVG')
  elements.copy.click()
  onMessage({ data: { type: 'copyError' } })
  assert.equal(elements.copy.disabled, false)
})
