import definitions from '../data/iconLibraries.json'
import { getIconLibraryFavorites, setIconLibraryFavorite } from './libraryFavorites'

export type IconLibraryId = keyof typeof definitions

interface IconLibraryStyle {
  id: string
  label: string
  icons: string[]
}

export interface IconLibraryCatalogItem {
  id: IconLibraryId
  name: string
  repository: string
  attribution?: string
  version: string
  defaultStyle: string
  license: string
  styles: IconLibraryStyle[]
}

export interface LibraryIcon {
  id: string
  name: string
  libraryId: IconLibraryId
  styleId: string
  styleLabel: string
  favorited: boolean
}

let catalogPromise: Promise<IconLibraryCatalogItem[]> | undefined

export function getIconLibrary(id: string): (typeof definitions)[IconLibraryId] | undefined {
  return Object.prototype.hasOwnProperty.call(definitions, id)
    ? definitions[id as IconLibraryId]
    : undefined
}

export async function getIconLibraryCatalog(): Promise<IconLibraryCatalogItem[]> {
  catalogPromise ??= fetch('/icon-libraries/catalog.json')
    .then(async response => {
      if (!response.ok) throw new Error('无法加载内置图库')
      return (await response.json()) as IconLibraryCatalogItem[]
    })
    .catch(error => {
      catalogPromise = undefined
      throw error
    })
  return catalogPromise
}

export async function getLibraryTabCounts(libraryId: IconLibraryId, search: string) {
  const catalog = await getIconLibraryCatalog()
  const library = catalog.find(item => item.id === libraryId)
  if (!library) throw new Error('图库不存在')
  const favorites = new Set(await getIconLibraryFavorites(libraryId))
  const query = search.trim().toLowerCase()
  const styles: Record<string, number> = {}
  let favoriteCount = 0
  for (const style of library.styles) {
    let count = 0
    for (const name of style.icons) {
      if (!name.toLowerCase().includes(query)) continue
      count++
      if (favorites.has(`${libraryId}:${style.id}:${name}`)) favoriteCount++
    }
    styles[style.id] = count
  }
  return { styles, favorites: favoriteCount }
}

export async function listLibraryIcons(
  libraryId: IconLibraryId,
  options: {
    query: string
    style: string
    page: number
    pageSize: number
    favoritesOnly?: boolean
    allStyles?: boolean
  }
): Promise<{ items: LibraryIcon[]; total: number }> {
  const catalog = await getIconLibraryCatalog()
  const library = catalog.find(item => item.id === libraryId)
  if (!library) throw new Error('图库不存在')
  const styles =
    options.favoritesOnly || options.allStyles
      ? library.styles
      : library.styles.filter(item => item.id === options.style)
  if (!styles.length) throw new Error('图标样式不存在')

  const favorites = new Set(await getIconLibraryFavorites(libraryId))
  const query = options.query.trim().toLowerCase()
  const matching = styles.flatMap(style =>
    style.icons
      .filter(name => {
        const id = `${libraryId}:${style.id}:${name}`
        return name.toLowerCase().includes(query) && (!options.favoritesOnly || favorites.has(id))
      })
      .map(name => ({ style, name }))
  )
  const page = Number.isSafeInteger(options.page) && options.page > 0 ? options.page : 1
  const items = matching
    .slice((page - 1) * options.pageSize, page * options.pageSize)
    .map(({ style, name }) => {
      const id = `${libraryId}:${style.id}:${name}`
      return {
        id,
        name,
        libraryId,
        styleId: style.id,
        styleLabel: style.label,
        favorited: favorites.has(id),
      }
    })
  return { items, total: matching.length }
}

export async function readLibraryIcon(icon: LibraryIcon): Promise<string> {
  const response = await fetch(iconAssetUrl(icon))
  if (!response.ok) throw new Error('无法读取 SVG 图标')
  return response.text()
}

export function iconAssetUrl(icon: Pick<LibraryIcon, 'libraryId' | 'styleId' | 'name'>): string {
  return `/icon-libraries/${icon.libraryId}/${icon.styleId}/${encodeURIComponent(icon.name)}.svg`
}

export function saveLibraryIconFavorite(icon: LibraryIcon, favorite: boolean): Promise<void> {
  return setIconLibraryFavorite(icon.libraryId, icon.id, favorite)
}
