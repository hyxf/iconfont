import type { SvgGroup, SvgItem, RawDbCollection, RawDbIcon } from '../models/AppModel'

export interface PaginatedResult<T> {
  items: T[]
  total: number
  totalPages: number
  safePage: number
}

export const LogicProcessor = {
  enrichGroups: (dbGroups: RawDbCollection[], dbIcons: RawDbIcon[] = []): SvgGroup[] =>
    dbGroups.map(g => ({
      ...g,
      id: String(g.sourceId),
      favorited: Boolean(g.isFavorite),
      count: g.iconsCount ?? dbIcons.filter(i => i.collectionSourceId === g.sourceId).length,
    })),

  enrichSvgs: (dbSvgs: RawDbIcon[]): SvgItem[] =>
    dbSvgs.map(s => ({
      ...s,
      id: String(s.id),
      groupId: String(s.collectionSourceId),
      favorited: Boolean(s.isFavorite),
    })),
}
