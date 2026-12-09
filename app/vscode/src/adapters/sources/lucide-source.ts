import * as vscode from 'vscode'
import fs from 'node:fs/promises'
import type { IconSource, IconStyle, PageQuery } from '../../core/types.js'
import styleDefinitions from '../../core/style-definitions.json' with { type: 'json' }

export class LucideSource implements IconSource {
  readonly id = 'lucide'
  readonly displayName = 'Lucide'
  readonly styles: readonly IconStyle[] = styleDefinitions.lucide.styles
  private names?: Promise<string[]>
  private favoritesQueue: Promise<void> = Promise.resolve()

  constructor(private readonly context: vscode.ExtensionContext) {}

  private icons() {
    return (this.names ??= fs
      .readdir(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'lucide', 'icons').fsPath)
      .then(files =>
        files
          .filter(file => /^[a-z0-9]+(?:-[a-z0-9]+)*\.svg$/.test(file))
          .map(file => file.slice(0, -4))
          .sort()
      )
      .catch(error => {
        this.names = undefined
        throw error
      }))
  }

  async listIcons(query: PageQuery) {
    const names = await this.icons()
    await this.favoritesQueue
    const favorites = new Set(this.context.globalState.get<string[]>('lucide.favorites', []))
    const matching = names.filter(
      name =>
        name.includes(query.keyword.toLowerCase()) &&
        (!query.style || this.styles.some(style => style.id === query.style)) &&
        (!query.favoritesOnly || favorites.has(name))
    )
    return {
      items: matching
        .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
        .map(name => ({ id: name, name, favorite: favorites.has(name) })),
      total: matching.length,
    }
  }

  async getPreviewPath(id: string) {
    if (!(await this.icons()).includes(id))
      throw new Error('Icon not found. Please refresh the list.')
    return vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'lucide', 'icons', `${id}.svg`)
      .fsPath
  }

  async getOriginalSvg(id: string) {
    return fs.readFile(await this.getPreviewPath(id), 'utf8')
  }

  async getOriginalReader(id: string) {
    const file = await this.getPreviewPath(id)
    return () => fs.readFile(file, 'utf8')
  }

  async getIconName(id: string) {
    await this.getPreviewPath(id)
    return id
  }

  async setIconFavorite(id: string, favorite: boolean) {
    if (!(await this.icons()).includes(id))
      throw new Error('Icon not found. Please refresh the list.')
    const update = this.favoritesQueue.then(async () => {
      const saved = new Set(this.context.globalState.get<string[]>('lucide.favorites', []))
      if (favorite) saved.add(id)
      else saved.delete(id)
      await this.context.globalState.update('lucide.favorites', [...saved])
    })
    this.favoritesQueue = update.catch(() => {})
    await update
  }
}
