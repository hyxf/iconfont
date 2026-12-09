export interface IconItem {
  id: string
  name: string
  favorite: boolean
}

export interface PageQuery {
  keyword: string
  page: number
  pageSize: number
  favoritesOnly: boolean
  style?: string
}

export interface IconStyle {
  id: string
  label: string
}

export interface Page<T> {
  items: T[]
  total: number
}

export interface CollectionItem {
  id: string
  name: string
  favorite: boolean
  iconsCount: number
}

export interface CollectionSource {
  listCollections(query: PageQuery): Promise<Page<CollectionItem>>
  listIcons(collectionId: string, query: PageQuery): Promise<Page<IconItem>>
  setCollectionFavorite(id: string, favorite: boolean): Promise<void>
}

export interface IconSource {
  readonly id: string
  readonly displayName: string
  readonly styles?: readonly IconStyle[]
  readonly collections?: CollectionSource
  listIcons(query: PageQuery): Promise<Page<IconItem>>
  setIconFavorite(id: string, favorite: boolean): Promise<void>
  getIconName(id: string): Promise<string>
  getOriginalSvg(id: string): Promise<string>
  getOriginalReader(id: string): Promise<() => Promise<string>>
  getPreviewPath(id: string): Promise<string>
  dispose?(): void
}
