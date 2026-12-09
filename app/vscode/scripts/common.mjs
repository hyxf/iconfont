import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'

export const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const runtimeFiles = ['extension.cjs', 'view.js', 'preview.js', 'search.js']
export const styleDefinitions = JSON.parse(
  fs.readFileSync(path.join(extensionRoot, 'src/core/style-definitions.json'), 'utf8')
)

export function withStyleMenus(manifest) {
  for (const [sourceId, definition] of Object.entries(styleDefinitions)) {
    const submenuId = `svghub.${sourceId}StyleFilter`
    const contextKey = `svghub.${sourceId}Style`
    const styles = [{ id: '', label: 'All styles', commandSuffix: 'All' }, ...definition.styles]
    const commands = styles.map((style, index) => {
      const command = `svghub.${sourceId}Style${style.commandSuffix}`
      const selectedCommand = `${command}Selected`
      manifest.contributes.commands.push(
        { command, title: style.label },
        { command: selectedCommand, title: `✓ ${style.label}` }
      )
      manifest.contributes.menus.commandPalette ??= []
      manifest.contributes.menus.commandPalette.push(
        { command, when: 'false' },
        { command: selectedCommand, when: 'false' }
      )
      const group = `1@${index + 1}`
      const selected = `${contextKey} == '${style.id}'`
      return [
        { command, group, when: `!(${selected})` },
        { command: selectedCommand, group, when: selected },
      ]
    })

    manifest.contributes.submenus.push({ id: submenuId, label: 'Icon style' })
    manifest.contributes.menus['view/title'].push({
      submenu: submenuId,
      when: `view == svghub.${sourceId}`,
      group: '1_filter@2',
    })
    manifest.contributes.menus[submenuId] = commands.flat()
  }
  return manifest
}

export function trimManifest(manifest) {
  delete manifest.dependencies
  delete manifest.devDependencies
  delete manifest.scripts
  return manifest
}
