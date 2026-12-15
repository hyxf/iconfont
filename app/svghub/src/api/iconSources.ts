import { SvgApi } from './index'
import { getIconLibrary, listLibraryIcons, saveLibraryIconFavorite } from './iconLibraries'
import type { IconLibraryId, LibraryIcon } from './iconLibraries'
import { adaptLibraryIcon, adaptSvgIcon } from '../adapters/iconItems'
import type { IconItem } from '../models/IconSource'
import type { SvgGroup } from '../models/AppModel'
import { LogicProcessor } from '../utils/logicProcessor'

export interface IconSourceQuery {
  query: string
  page: number
  pageSize: number
  style?: string
  favoritesOnly?: boolean
}

export interface IconSource {
  id: string
  name: string
  styles: ReadonlyArray<{ id: string; label: string }>
  defaultStyle?: string
  listIcons(query: IconSourceQuery): Promise<{ items: IconItem[]; total: number }>
  setFavorite(icon: IconItem, favorite: boolean): Promise<void>
  groups?: {
    list(query: string, page: number): Promise<{ items: SvgGroup[]; total: number }>
    toggleFavorite(id: string): Promise<void>
  }
}

function databaseSource(id: 'svghub' | 'favorites'): IconSource {
  const favoritesOnly = id === 'favorites'
  return {
    id,
    name: favoritesOnly ? '收藏' : '图标库',
    styles: [],
    async listIcons({ query, page }) {
      const result = await SvgApi.searchIcons(query, page, favoritesOnly)
      return {
        items: LogicProcessor.enrichSvgs(result.items).map(adaptSvgIcon),
        total: result.total,
      }
    },
    async setFavorite(icon, favorite) {
      if (icon.favorited !== favorite) await SvgApi.toggleIconFav(icon.id)
    },
    groups: {
      async list(query, page) {
        const result = await SvgApi.getCollections(query, page, favoritesOnly)
        return { items: LogicProcessor.enrichGroups(result.items), total: result.total }
      },
      async toggleFavorite(id) {
        await SvgApi.toggleCollectionFav(id)
      },
    },
  }
}

function librarySource(id: IconLibraryId): IconSource {
  const definition = getIconLibrary(id)!
  return {
    id,
    name: definition.name,
    styles: definition.styles,
    defaultStyle: definition.defaultStyle,
    async listIcons(options) {
      const result = await listLibraryIcons(id, {
        ...options,
        style: options.style ?? definition.defaultStyle,
      })
      return { items: result.items.map(adaptLibraryIcon), total: result.total }
    },
    async setFavorite(icon, favorite) {
      const [libraryId, styleId, name] = icon.id.split(':')
      if (libraryId !== id || !styleId || !name) throw new Error('无效的图标标识')
      const item: LibraryIcon = {
        id: icon.id,
        libraryId: id,
        styleId,
        name,
        styleLabel: '',
        favorited: icon.favorited,
      }
      await saveLibraryIconFavorite(item, favorite)
    },
  }
}

export const iconSources = {
  svghub: databaseSource('svghub'),
  favorites: databaseSource('favorites'),
  lucide: librarySource('lucide'),
  tabler: librarySource('tabler'),
  phosphor: librarySource('phosphor'),
} satisfies Record<string, IconSource>
