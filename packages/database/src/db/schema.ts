import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const collections = sqliteTable(
  'collection',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sourceId: integer('source_id').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    slug: text('slug'),
    iconsCount: integer('icons_count').default(0),
    visitsCount: integer('visits_count').default(0),
    likesCount: integer('likes_count').default(0),
    favoriteCount: integer('favorite_count').default(0),
    isFavorite: integer('is_favorite').default(0),
    createdAt: text('created_at'),
    updatedAt: text('updated_at'),
  },
  table => [
    index('idx_collection_source_id').on(table.sourceId),
    index('idx_collection_name').on(table.name),
    index('idx_collection_description').on(table.description),
    index('idx_collection_slug').on(table.slug),
    index('idx_collection_is_favorite').on(table.isFavorite),
  ]
)

export const icons = sqliteTable(
  'icon',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sourceId: integer('source_id').notNull(),
    collectionSourceId: integer('collection_source_id').notNull(),
    name: text('name').notNull(),
    originSvgPath: text('origin_svg_path').notNull(),
    showSvgPath: text('show_svg_path').notNull(),
    isFavorite: integer('is_favorite').default(0),
    createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    uniqueIndex('idx_icon_collection_source_unique').on(table.collectionSourceId, table.sourceId),
    index('idx_icon_source_id').on(table.sourceId),
    index('idx_icon_name').on(table.name),
    index('idx_icon_is_favorite').on(table.isFavorite),
  ]
)
