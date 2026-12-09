import { and, count, eq, like, sql } from 'drizzle-orm'
import type { DbInstance } from '../db/index.js'
import { icons } from '../db/schema.js'
import { containsLikePattern } from './search.js'

interface FindManyParams {
  q: string
  p: number
  fav: string
  pageSize: number
}

export function createIconService(db: DbInstance) {
  return {
    async findMany({ q, p, fav, pageSize }: FindManyParams) {
      const offset = (p - 1) * pageSize
      const conditions = []
      if (q && q.trim() !== '') {
        const pattern = containsLikePattern(q)
        // FTS5 trigram LIKE needs at least three characters to use its index.
        conditions.push(
          /[\\%_]/.test(q)
            ? sql`${icons.name} LIKE ${pattern} ESCAPE ${'\\'}`
            : Array.from(q).length >= 3
              ? sql`${icons.id} IN (SELECT rowid FROM icon_name_fts WHERE name LIKE ${pattern})`
              : like(icons.name, pattern)
        )
      }
      if (fav === '1') conditions.push(eq(icons.isFavorite, 1))

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined

      const items = await db.query.icons.findMany({
        where: whereClause,
        limit: pageSize,
        offset,
        orderBy: icons.id,
      })
      const totalRes = await db.select({ count: count() }).from(icons).where(whereClause)
      return { items, total: totalRes[0].count }
    },

    async findById(id: number) {
      return db.query.icons.findFirst({ where: eq(icons.id, id) })
    },

    async toggleFavorite(id: number) {
      const [updated] = await db
        .update(icons)
        .set({ isFavorite: sql`CASE WHEN ${icons.isFavorite} = 1 THEN 0 ELSE 1 END` })
        .where(eq(icons.id, id))
        .returning({ isFavorite: icons.isFavorite })
      return updated ? !!updated.isFavorite : null
    },

    async setFavorite(id: number, favorite: boolean) {
      const [updated] = await db
        .update(icons)
        .set({ isFavorite: favorite ? 1 : 0 })
        .where(eq(icons.id, id))
        .returning({ isFavorite: icons.isFavorite })
      return updated ? !!updated.isFavorite : null
    },
  }
}
