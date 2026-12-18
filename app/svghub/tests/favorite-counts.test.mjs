import assert from 'node:assert/strict'
import { test } from 'node:test'
import { iconFavoriteTotal } from '../src/viewmodels/useFavoriteCounts.ts'

test('total counts icons across sources without counting groups', () => {
  assert.equal(iconFavoriteTotal({ svgs: 2, groups: 5, lucide: 3 }, ['lucide']), 5)
  assert.equal(iconFavoriteTotal({ svgs: 0, groups: 1, lucide: 0 }, ['lucide']), 0)
  assert.equal(iconFavoriteTotal({ svgs: 2, groups: 5 }, ['lucide']), undefined)
  assert.equal(iconFavoriteTotal({ svgs: 2, lucide: 3 }, ['lucide']), 5)
})
