import { SvgApi } from './index'
import {
  getIconLibrary,
  getLibraryTabCounts,
  listLibraryIcons,
  saveLibraryIconFavorite,
} from './iconLibraries'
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
  allStyles?: boolean
  excludedSourceIds?: readonly string[]
}

export interface IconSource {
  id: string
  name: string
  styles: ReadonlyArray<{ id: string; label: string }>
  defaultStyle?: string
  getTabCounts?(query: string): Promise<{ styles: Record<string, number>; favorites: number }>
  listIcons(query: IconSourceQuery): Promise<{
    items: IconItem[]
    total: number
    unavailableSources?: string[]
    unavailableSourceIds?: string[]
  }>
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
    getTabCounts: query => getLibraryTabCounts(id, query),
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
  heroicons: librarySource('heroicons'),
  bootstrap: librarySource('bootstrap'),
  remix: librarySource('remix'),
  fluent: librarySource('fluent'),
  carbon: librarySource('carbon'),
  iconoir: librarySource('iconoir'),
  material: librarySource('material'),
  mdi: librarySource('mdi'),
  ionicons: librarySource('ionicons'),
  octicons: librarySource('octicons'),
  solar: librarySource('solar'),
} satisfies Record<string, IconSource>

/** Lists icons from multiple sources using one shared page boundary. */
async function listCombinedIcons(options: IconSourceQuery, sources: readonly IconSource[]) {
  const firstPages = await Promise.all(
    sources.map(source => source.listIcons({ ...options, page: 1 }))
  )
  const offset = (options.page - 1) * options.pageSize
  const end = offset + options.pageSize
  let sourceStart = 0
  const items: IconItem[] = []
  for (let index = 0; index < sources.length; index++) {
    const first = firstPages[index]
    const start = Math.max(0, offset - sourceStart)
    const stop = Math.min(first.total, end - sourceStart)
    sourceStart += first.total
    if (stop <= start) continue
    const firstPage = Math.floor(start / options.pageSize) + 1
    const lastPage = Math.floor((stop - 1) / options.pageSize) + 1
    for (let page = firstPage; page <= lastPage; page++) {
      const result = page === 1 ? first : await sources[index].listIcons({ ...options, page })
      const pageOffset = (page - 1) * options.pageSize
      items.push(...result.items.slice(Math.max(0, start - pageOffset), stop - pageOffset))
    }
  }
  return {
    items,
    total: firstPages.reduce((sum, result) => sum + result.total, 0),
    svgTotal: firstPages[0].total,
    sourceTotals: Object.fromEntries(
      sources.map((source, index) => [source.id, firstPages[index].total])
    ),
  }
}

export function listAllFavoriteIcons(
  options: IconSourceQuery,
  sources: readonly IconSource[] = [
    iconSources.favorites,
    iconSources.lucide,
    iconSources.tabler,
    iconSources.phosphor,
    iconSources.heroicons,
    iconSources.bootstrap,
    iconSources.remix,
    iconSources.fluent,
    iconSources.carbon,
    iconSources.iconoir,
    iconSources.material,
    iconSources.mdi,
    iconSources.ionicons,
    iconSources.octicons,
    iconSources.solar,
  ]
) {
  return listCombinedIcons({ ...options, favoritesOnly: true }, sources)
}

export async function listCatalogIcons(
  options: IconSourceQuery,
  sources: readonly IconSource[] = [
    iconSources.svghub,
    iconSources.lucide,
    iconSources.tabler,
    iconSources.phosphor,
    iconSources.heroicons,
    iconSources.bootstrap,
    iconSources.remix,
    iconSources.fluent,
    iconSources.carbon,
    iconSources.iconoir,
    iconSources.material,
    iconSources.mdi,
    iconSources.ionicons,
    iconSources.octicons,
    iconSources.solar,
  ]
): Promise<{
  items: IconItem[]
  total: number
  unavailableSources: string[]
  unavailableSourceIds: string[]
}> {
  const query = { ...options, favoritesOnly: false, allStyles: true }
  const excluded = sources.filter(source => options.excludedSourceIds?.includes(source.id))
  sources = sources.filter(source => !options.excludedSourceIds?.includes(source.id))
  const attempts = await Promise.allSettled(
    sources.map(source => source.listIcons({ ...query, page: 1 }))
  )
  const failedSources = sources.filter((_, index) => attempts[index].status === 'rejected')
  const unavailable = [...excluded, ...failedSources]
  const unavailableSources = unavailable.map(source => source.name)
  const unavailableSourceIds = unavailable.map(source => source.id)
  sources = sources.filter((_, index) => attempts[index].status === 'fulfilled')
  const first = attempts.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []))
  if (!sources.length) throw new Error('所有图库加载失败')
  const total = first.reduce((sum, result) => sum + result.total, 0)
  const offset = Math.max(0, (options.page - 1) * options.pageSize)
  const beforeRound = (round: number) =>
    first.reduce((sum, result) => sum + Math.min(round, result.total), 0)
  let low = 0
  let high = Math.max(0, ...first.map(result => result.total))
  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2)
    if (beforeRound(middle) <= offset) low = middle
    else high = middle - 1
  }
  const selected: Array<{ source: number; index: number }> = []
  let skipped = beforeRound(low)
  for (let round = low; selected.length < options.pageSize && skipped < total; round++) {
    for (let index = 0; index < sources.length && selected.length < options.pageSize; index++) {
      if (round >= first[index].total) continue
      if (skipped++ >= offset) selected.push({ source: index, index: round })
    }
  }
  const pages = new Map<string, Promise<{ items: IconItem[]; total: number }>>()
  for (const item of selected) {
    const page = Math.floor(item.index / options.pageSize) + 1
    const key = `${item.source}:${page}`
    if (!pages.has(key)) {
      pages.set(
        key,
        page === 1
          ? Promise.resolve(first[item.source])
          : sources[item.source].listIcons({ ...query, page })
      )
    }
  }
  const pageEntries = [...pages]
  const results = await Promise.allSettled(pageEntries.map(([, value]) => value))
  const failed = new Set(
    results.flatMap((result, index) =>
      result.status === 'rejected' ? [Number(pageEntries[index][0].split(':')[0])] : []
    )
  )
  if (failed.size) {
    const retrySources = sources.filter((_, index) => !failed.has(index))
    if (!retrySources.length) throw new Error('所有图库加载失败')
    const retry = await listCatalogIcons(options, retrySources)
    return {
      ...retry,
      unavailableSources: [
        ...unavailableSources,
        ...sources.filter((_, index) => failed.has(index)).map(source => source.name),
        ...retry.unavailableSources,
      ],
      unavailableSourceIds: [
        ...unavailableSourceIds,
        ...sources.filter((_, index) => failed.has(index)).map(source => source.id),
        ...retry.unavailableSourceIds,
      ],
    }
  }
  const resolved = new Map(
    pageEntries.map(([key], index) => [
      key,
      (results[index] as PromiseFulfilledResult<{ items: IconItem[]; total: number }>).value,
    ])
  )
  const items = selected.flatMap(item => {
    const page = Math.floor(item.index / options.pageSize) + 1
    const icon = resolved.get(`${item.source}:${page}`)?.items[item.index % options.pageSize]
    return icon ? [icon] : []
  })
  return { items, total, unavailableSources, unavailableSourceIds }
}

export const catalogSource: IconSource = {
  id: 'catalog',
  name: '图标库',
  styles: [],
  defaultStyle: 'all',
  listIcons: options => listCatalogIcons(options),
  setFavorite: (icon, favorite) => favoriteIconSource(icon).setFavorite(icon, favorite),
}

export function favoriteIconSource(icon: IconItem): IconSource {
  const prefix = icon.id.split(':', 1)[0]
  return prefix === 'lucide' || prefix === 'tabler' || prefix === 'phosphor' || prefix === 'heroicons' || prefix === 'bootstrap' || prefix === 'remix' || prefix === 'fluent' || prefix === 'carbon' || prefix === 'iconoir' || prefix === 'material' || prefix === 'mdi' || prefix === 'ionicons' || prefix === 'octicons' || prefix === 'solar'
    ? iconSources[prefix]
    : iconSources.favorites
}
