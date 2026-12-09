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

  getFilteredAll: <T extends { name: string }>(items: T[], query: string): T[] => {
    const q = query.toLowerCase().trim()
    return q ? items.filter(i => i.name.toLowerCase().includes(q)) : items
  },

  paginate: <T>(items: T[], page: number, perPage: number): PaginatedResult<T> => {
    const total = items.length
    const totalPages = Math.max(1, Math.ceil(total / perPage))
    const safePage = Math.max(1, Math.min(page, totalPages))
    return {
      items: items.slice((safePage - 1) * perPage, safePage * perPage),
      total,
      totalPages,
      safePage,
    }
  },

  processList: <T extends { name: string }>(
    items: T[],
    query: string,
    page: number,
    perPage: number
  ): PaginatedResult<T> => {
    const filtered = LogicProcessor.getFilteredAll(items, query)
    return LogicProcessor.paginate(filtered, page, perPage)
  },
}
