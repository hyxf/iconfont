import fs from 'node:fs/promises'
import { openData, svgPath } from '../data.js'
import type { IconRecord } from '../data-models.js'
import type { IconSource, PageQuery } from '../../core/types.js'

function numericId(id: string) {
  const value = Number(id)
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(value)) throw new Error('Invalid ID')
  return value
}

function mapIcon(icon: IconRecord) {
  return { id: String(icon.id), name: icon.name, favorite: !!icon.isFavorite }
}

export class SvgHubSource implements IconSource {
  readonly id = 'svghub'
  readonly displayName = 'SVG Hub'
  readonly collections
  private readonly data: ReturnType<typeof openData>

  constructor(private readonly directory: string) {
    this.data = openData(directory)
    this.collections = {
      listCollections: async (query: PageQuery) => {
        const result = await this.data.collections.findMany(this.query(query))
        return {
          ...result,
          items: result.items.map(item => ({
            id: String(item.sourceId),
            name: item.name,
            favorite: !!item.isFavorite,
            iconsCount: item.iconsCount,
          })),
        }
      },
      listIcons: async (id: string, query: PageQuery) => {
        const result = await this.data.collections.getDetail(
          numericId(id),
          query.page,
          query.pageSize,
          query.keyword,
          query.favoritesOnly
        )
        return { items: result?.icons.map(mapIcon) ?? [], total: result?.iconsTotal ?? 0 }
      },
      setCollectionFavorite: async (id: string, favorite: boolean) => {
        const result = await this.data.collections.setFavorite(numericId(id), favorite)
        if (result === null) throw new Error('Record not found. Please refresh the list.')
      },
    }
  }

  private query(query: PageQuery) {
    return {
      q: query.keyword,
      p: query.page,
      pageSize: query.pageSize,
      fav: query.favoritesOnly ? '1' : '0',
    }
  }

  async listIcons(query: PageQuery) {
    const result = await this.data.icons.findMany(this.query(query))
    return { ...result, items: result.items.map(mapIcon) }
  }

  private async icon(id: string) {
    const icon = await this.data.icons.findById(numericId(id))
    if (!icon) throw new Error('Icon not found. Please refresh the list.')
    return icon
  }

  async setIconFavorite(id: string, favorite: boolean) {
    const result = await this.data.icons.setFavorite(numericId(id), favorite)
    if (result === null) throw new Error('Record not found. Please refresh the list.')
  }

  async getIconName(id: string) {
    return (await this.icon(id)).name
  }

  async getOriginalSvg(id: string) {
    return fs.readFile(svgPath(this.directory, (await this.icon(id)).originSvgPath), 'utf8')
  }

  async getOriginalReader(id: string) {
    const relative = (await this.icon(id)).originSvgPath
    return () => fs.readFile(svgPath(this.directory, relative), 'utf8')
  }

  async getPreviewPath(id: string) {
    return svgPath(this.directory, (await this.icon(id)).showSvgPath)
  }

  dispose() {
    this.data.sqlite.close()
  }
}
