import * as vscode from 'vscode'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { IconSource, IconStyle, PageQuery } from '../../core/types.js'

export interface SvgVariant {
  id: string
  label: string
  directory: string
}

export class BundledSvgSource implements IconSource {
  private names?: Promise<string[]>
  private favoritesQueue: Promise<void> = Promise.resolve()
  private readonly variants = new Map<string, SvgVariant>()

  constructor(
    private readonly context: vscode.ExtensionContext,
    readonly id: string,
    readonly displayName: string,
    variants: SvgVariant[]
  ) {
    for (const variant of variants) this.variants.set(variant.id, variant)
  }

  get styles(): readonly IconStyle[] {
    return [...this.variants.values()].map(({ id, label }) => ({ id, label }))
  }

  private root() {
    return vscode.Uri.joinPath(this.context.extensionUri, 'dist', this.id).fsPath
  }

  private icons() {
    return (this.names ??= Promise.all(
      [...this.variants.values()].map(async variant => {
        const files = await fs.readdir(path.join(this.root(), variant.directory))
        return files
          .filter(file => /^[a-z0-9]+(?:-[a-z0-9]+)*\.svg$/.test(file))
          .map(file => `${variant.id}--${file.slice(0, -4)}`)
      })
    )
      .then(groups => groups.flat().sort())
      .catch(error => {
        this.names = undefined
        throw error
      }))
  }

  private file(id: string) {
    const separator = id.indexOf('--')
    const variant = this.variants.get(id.slice(0, separator))
    const name = id.slice(separator + 2)
    if (separator < 1 || !variant || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))
      throw new Error('Icon not found. Please refresh the list.')
    return path.join(this.root(), variant.directory, `${name}.svg`)
  }

  private iconName(id: string) {
    const separator = id.indexOf('--')
    const variant = this.variants.get(id.slice(0, separator))
    return `${id.slice(separator + 2)} (${variant?.label ?? id.slice(0, separator)})`
  }

  async listIcons(query: PageQuery) {
    const names = await this.icons()
    await this.favoritesQueue
    const favorites = new Set(this.context.globalState.get<string[]>(`${this.id}.favorites`, []))
    const matching = names.filter(
      name =>
        name.toLowerCase().includes(query.keyword.toLowerCase()) &&
        (!query.style || name.startsWith(`${query.style}--`)) &&
        (!query.favoritesOnly || favorites.has(name))
    )
    return {
      items: matching
        .slice((query.page - 1) * query.pageSize, query.page * query.pageSize)
        .map(id => ({ id, name: this.iconName(id), favorite: favorites.has(id) })),
      total: matching.length,
    }
  }

  async getPreviewPath(id: string) {
    if (!(await this.icons()).includes(id))
      throw new Error('Icon not found. Please refresh the list.')
    return this.file(id)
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
    return this.iconName(id)
  }

  async setIconFavorite(id: string, favorite: boolean) {
    if (!(await this.icons()).includes(id))
      throw new Error('Icon not found. Please refresh the list.')
    const update = this.favoritesQueue.then(async () => {
      const saved = new Set(this.context.globalState.get<string[]>(`${this.id}.favorites`, []))
      if (favorite) saved.add(id)
      else saved.delete(id)
      await this.context.globalState.update(`${this.id}.favorites`, [...saved])
    })
    this.favoritesQueue = update.catch(() => {})
    await update
  }
}
