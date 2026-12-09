import assert from 'node:assert/strict'
import { test } from 'node:test'
import { originSvg } from '../src/core/svg.js'

test('uses a matching single-path preview for legacy path-only originals', () => {
  const path = 'M0 0L10 10'
  const preview = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="${path}"/></svg>`
  assert.equal(originSvg(path, preview), preview)
  assert.equal(originSvg('M1 1', preview), null)
  assert.equal(originSvg(path, preview.replace('</svg>', '<path d="M1 1"/></svg>')), null)
  assert.equal(originSvg(path, '<svg><path d="M0 0L10 10"/></svg>'), null)
})

test('wraps legacy path data using its original dimensions', () => {
  const result = originSvg('M0 0L10 10', '<svg/>', 1024, 512)
  assert.equal(
    result,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 512"><path d="M0 0L10 10"/></svg>'
  )
  assert.equal(originSvg('M0 0" onload="alert(1)', '<svg/>', 1024, 512), null)
  assert.equal(originSvg('M0 0L10 10', '<svg/>', 0, 512), null)
})

test('repairs SVG files missing the Sketch namespace', () => {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg"><path sketch:type="shape" d="M0 0"/></svg>'
  assert.match(
    originSvg(source, null)!,
    /xmlns:sketch="http:\/\/www\.bohemiancoding\.com\/sketch\/ns"/
  )
})

test('adds a missing SVG namespace and resolves Adobe namespace entities', () => {
  const plain = '<svg viewBox="0 0 10 10"><path d="M0 0"/></svg>'
  assert.equal(
    originSvg(plain, null),
    plain.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  )
  const adobe =
    '<!DOCTYPE svg [<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">]><svg xmlns="http://www.w3.org/2000/svg" xmlns:i="&ns_ai;"><path i:extraneous="self" d="M0 0"/></svg>'
  assert.match(
    originSvg(adobe, null)!,
    /xmlns:i="http:\/\/ns\.adobe\.com\/AdobeIllustrator\/10\.0\/"/
  )
  const external =
    '<!DOCTYPE svg [<!ENTITY ns_ai SYSTEM "file:///secret">]><svg xmlns="http://www.w3.org/2000/svg" xmlns:i="&ns_ai;"/>'
  assert.equal(originSvg(external, null), null)
})
