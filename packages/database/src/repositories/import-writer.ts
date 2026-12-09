import type { DbInstance } from '../db/index.js'

export interface ImportedCollectionRecord {
  sourceId: number
  name: string
  description: string | null
  slug: string | null
  visitsCount: number
  likesCount: number
  favoriteCount: number
  createdAt: string | null
  updatedAt: string | null
}

export interface ImportedIconRecord {
  sourceId: number
  name: string
  originSvgPath: string
  showSvgPath: string
}

export interface ImportWriter {
  insertCollection(collection: ImportedCollectionRecord): void
  writeIcons(collectionId: number, icons: ImportedIconRecord[]): void
  updateIconCount(collectionId: number, count: number): void
}

export function createImportWriter(db: DbInstance): ImportWriter {
  const sqlite = db.$client
  const insertCollection = sqlite.prepare(`
    INSERT INTO collection
      (source_id, name, description, slug, icons_count, visits_count, likes_count,
       favorite_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
  `)
  const insertIcon = sqlite.prepare(`
    INSERT INTO icon (source_id, collection_source_id, name, origin_svg_path, show_svg_path)
    VALUES (?, ?, ?, ?, ?)
  `)
  const updateCount = sqlite.prepare('UPDATE collection SET icons_count = ? WHERE source_id = ?')
  const writeIcons = sqlite.transaction((collectionId: number, icons: ImportedIconRecord[]) => {
    for (const icon of icons) {
      insertIcon.run(icon.sourceId, collectionId, icon.name, icon.originSvgPath, icon.showSvgPath)
    }
  })

  return {
    insertCollection: (collection: ImportedCollectionRecord): void => {
      insertCollection.run(
        collection.sourceId,
        collection.name,
        collection.description,
        collection.slug,
        collection.visitsCount,
        collection.likesCount,
        collection.favoriteCount,
        collection.createdAt,
        collection.updatedAt
      )
    },
    writeIcons: (collectionId: number, icons: ImportedIconRecord[]): void => {
      writeIcons(collectionId, icons)
    },
    updateIconCount: (collectionId: number, count: number): void => {
      updateCount.run(count, collectionId)
    },
  }
}
