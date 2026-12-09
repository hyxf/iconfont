export type BrowseMode = 'icons' | 'collections'
export type FavoriteKind = 'icon' | 'collection'
export type FilterAction = BrowseMode | 'all' | 'only' | 'toggleFavorites'
export type ViewId = string | number
export type ViewIcon = { id: ViewId; name: string; isFavorite: boolean; image: string | null }
export type ViewCollection = {
  id: ViewId
  sourceId: ViewId
  name: string
  isFavorite: boolean
  iconsCount: number
}

export interface BrowseState {
  mode: BrowseMode
  collection: ViewId | null
  q: string
  style: string
  favorites: boolean
  page: number
  request: number
}

export type ViewMessage =
  | ({ type: 'list' } & BrowseState)
  | { type: 'ready' }
  | { type: 'filterAck'; id: string }
  | { type: 'favorite'; kind: FavoriteKind; id: ViewId; favorite: boolean }
  | { type: 'saveFavoritesFilter'; favorites: boolean }
  | { type: 'saveStyle'; style: string }
  | { type: 'saveBrowseMode'; mode: BrowseMode }
  | { type: 'copy' | 'copyName' | 'open'; id: ViewId }
  | { type: 'settings' | 'refresh' }

export type ViewRequest = ViewMessage & { session: string }

export type ViewResponse =
  | { type: 'reloadIcons'; favoriteId?: string; favorite?: boolean }
  | { type: 'filter'; action: FilterAction; id: string }
  | { type: 'setStyle'; style: string }
  | {
      type: 'list'
      request: number
      items: (ViewCollection | ViewIcon)[]
      total: number
      pageSize: number
    }
  | { type: 'favoriteChanged'; kind: FavoriteKind; id: ViewId; favorite: boolean }
  | { type: 'copied'; id: ViewId }
  | { type: 'copiedName'; id: ViewId }
  | {
      type: 'error'
      message: string
      request?: number
      kind?: FavoriteKind | 'copy' | 'copyName'
      id?: ViewId
    }
