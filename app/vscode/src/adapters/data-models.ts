export type IconRecord = {
  id: number
  sourceId: number
  collectionSourceId: number
  name: string
  originSvgPath: string
  showSvgPath: string
  isFavorite: number
  createdAt: string | null
  updatedAt: string | null
}

export type CollectionRecord = {
  id: number
  sourceId: number
  name: string
  description: string | null
  isFavorite: number
  iconsCount: number
}

export interface ListQuery {
  q: string
  p: number
  fav: string
  pageSize: number
}
