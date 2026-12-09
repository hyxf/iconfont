import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { styleDefinitions, withStyleMenus } from '../scripts/common.mjs'

test('style menus expose every defined style with matching commands', () => {
  const manifest = withStyleMenus(JSON.parse(fs.readFileSync('package.json', 'utf8')))
  const commands = new Set(manifest.contributes.commands.map(item => item.command))
  for (const [source, definition] of Object.entries(styleDefinitions)) {
    const menu = manifest.contributes.menus[`svghub.${source}StyleFilter`]
    for (const style of [{ id: '', commandSuffix: 'All' }, ...definition.styles]) {
      const command = `svghub.${source}Style${style.commandSuffix}`
      assert.ok(commands.has(command))
      assert.ok(commands.has(`${command}Selected`))
      assert.ok(menu.some(item => item.command === command))
      assert.ok(menu.some(item => item.command === `${command}Selected`))
    }
  }
})

test('favorite filter buttons switch with the active filter and precede settings', () => {
  const { contributes } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const commands = new Map(contributes.commands.map(command => [command.command, command]))
  const titleItems = contributes.menus['view/title']
  const all = titleItems.find(item => item.command === 'svghub.toggleFavoritesFromFavorites')
  const favorites = titleItems.find(item => item.command === 'svghub.toggleFavoritesFromAll')
  const settings = titleItems.find(item => item.command === 'svghub.settings')
  assert.equal(all.when, 'view == svghub.icons && svghub.onlyFavorites')
  assert.equal(favorites.when, 'view == svghub.icons && !svghub.onlyFavorites')
  assert.equal(all.group, favorites.group)
  assert.ok(all.group < settings.group)
  assert.equal(commands.get(all.command).icon, '$(star-full)')
  assert.equal(commands.get(favorites.command).icon, '$(list-unordered)')
})
