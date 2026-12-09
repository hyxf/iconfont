export const PAGE_SIZES = { groups: 16, icons: 36 } as const

export type TabType = 'groups' | 'svgs'

export interface ApiResponse<T> {
  code: number
  success: boolean
  data: T
  msg: string
}

export interface SvgGroup {
  id: string
  sourceId: number
  name: string
  description?: string
  count: number
  favorited: boolean
}

export interface SvgItem {
  id: string
  sourceId: number
  collectionSourceId: number
  name: string
  showUrl: string
  originUrl: string
  favorited: boolean
  groupName?: string
  groupId?: string
}

export interface RawDbCollection {
  id: number
  sourceId: number
  name: string
  description?: string
  isFavorite: number
  iconsCount?: number
}

export interface RawDbIcon {
  id: number
  sourceId: number
  collectionSourceId: number
  name: string
  showSvgPath: string
  originSvgPath: string
  isFavorite: number
}
