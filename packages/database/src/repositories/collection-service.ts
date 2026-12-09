import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import type { DbInstance } from '../db/index.js'
import { collections, icons } from '../db/schema.js'
import { containsLikePattern } from './search.js'

interface FindManyParams {
  q: string
  p: number
  fav: string
  pageSize: number
}

export function createCollectionService(db: DbInstance) {
  return {
    async findMany({ q, p, fav, pageSize }: FindManyParams) {
      const offset = (p - 1) * pageSize
      const conditions = []
      if (q) conditions.push(sql`${collections.name} LIKE ${containsLikePattern(q)} ESCAPE ${'\\'}`)
      if (fav === '1') conditions.push(eq(collections.isFavorite, 1))
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined

      const items = await db
        .select({
          id: collections.id,
          sourceId: collections.sourceId,
          name: collections.name,
          description: collections.description,
          isFavorite: collections.isFavorite,
          iconsCount: collections.iconsCount,
        })
        .from(collections)
        .where(whereClause)
        .limit(pageSize)
        .offset(offset)
        .orderBy(desc(collections.id))

      const iconCounts = items.length
        ? await db
            .select({ sourceId: icons.collectionSourceId, count: count() })
            .from(icons)
            .where(
              inArray(
                icons.collectionSourceId,
                items.map(item => item.sourceId)
              )
            )
            .groupBy(icons.collectionSourceId)
        : []
      const countByCollection = new Map(iconCounts.map(item => [item.sourceId, item.count]))
      const itemsWithActualCounts = items.map(item => ({
        ...item,
        iconsCount: countByCollection.get(item.sourceId) ?? 0,
      }))

      const totalRes = await db.select({ count: count() }).from(collections).where(whereClause)
      return { items: itemsWithActualCounts, total: totalRes[0].count }
    },

    async getDetail(sourceId: number, page = 1, pageSize = 50, query = '', favorite = false) {
      const collection = await db.query.collections.findFirst({
        where: eq(collections.sourceId, sourceId),
      })
      if (!collection) return null
      const offset = (page - 1) * pageSize
      const whereClause = and(
        eq(icons.collectionSourceId, sourceId),
        query.trim()
          ? sql`${icons.name} LIKE ${containsLikePattern(query.trim())} ESCAPE ${'\\'}`
          : undefined,
        favorite ? eq(icons.isFavorite, 1) : undefined
      )
      const iconList = await db.query.icons.findMany({
        where: whereClause,
        limit: pageSize,
        offset,
        orderBy: icons.id,
      })
      const totalRes = await db.select({ count: count() }).from(icons).where(whereClause)
      return { ...collection, icons: iconList, iconsTotal: totalRes[0].count }
    },

    async toggleFavorite(sourceId: number) {
      const [updated] = await db
        .update(collections)
        .set({ isFavorite: sql`CASE WHEN ${collections.isFavorite} = 1 THEN 0 ELSE 1 END` })
        .where(eq(collections.sourceId, sourceId))
        .returning({ isFavorite: collections.isFavorite })
      return updated ? !!updated.isFavorite : null
    },

    async setFavorite(sourceId: number, favorite: boolean) {
      const [updated] = await db
        .update(collections)
        .set({ isFavorite: favorite ? 1 : 0 })
        .where(eq(collections.sourceId, sourceId))
        .returning({ isFavorite: collections.isFavorite })
      return updated ? !!updated.isFavorite : null
    },
  }
}
