import Database from '@tauri-apps/plugin-sql'
import { invoke } from '@tauri-apps/api/core'
import type { RawDbCollection, RawDbIcon } from '../models/AppModel'
import { getPageSizes, getConfiguredDataDirectory } from '../utils/appSettings'
import { notifyFavoriteChanged } from './favoriteEvents'
let databasePromise: Promise<Database> | undefined
let dataDirectoryPromise: Promise<string> | undefined

export function getDataDirectory(): Promise<string> {
  dataDirectoryPromise ??= invoke<string>('data_directory', {
    configured: getConfiguredDataDirectory(),
  }).catch(error => {
    dataDirectoryPromise = undefined
    throw error
  })
  return dataDirectoryPromise
}

export function getDatabase(): Promise<Database> {
  databasePromise ??= getDataDirectory()
    .then(directory =>
      Database.load(
        `sqlite:${directory
          .replace(/\\/g, '/')
          .split('/')
          .map(part => encodeURIComponent(part).replace(/%3A/gi, ':'))
          .join('/')}/icon.db`
      )
    )
    .catch(error => {
      databasePromise = undefined
      throw error
    })
  return databasePromise
}

export async function closeDatabase(): Promise<void> {
  if (!databasePromise) return
  const database = await databasePromise
  await database.close()
}

function pageNumber(page?: number): number {
  return page && Number.isSafeInteger(page) && page > 0 ? page : 1
}

function identifier(value: string | number): number {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('无效的图标或分组 ID')
  return number
}

function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`
}

function searchCondition(query: string, column: string, useFts: boolean) {
  if (!query || (useFts && !query.trim())) return { clause: '', values: [] as string[] }
  const pattern = likePattern(query)
  if (useFts && !/[\\%_]/.test(query) && Array.from(query).length >= 3) {
    return {
      clause: ` AND icon.id IN (SELECT rowid FROM icon_name_fts WHERE name LIKE ?)`,
      values: [pattern],
    }
  }
  return { clause: ` AND ${column} LIKE ? ESCAPE '\\'`, values: [pattern] }
}

export function createSvgApi(connect: () => Promise<Database> = getDatabase) {
  async function getCollections(q = '', p = 1, fav = false) {
    const db = await connect()
    const pageSize = getPageSizes().groups
    const search = searchCondition(q, 'collection.name', false)
    const where = `WHERE 1=1${search.clause}${fav ? ' AND collection.is_favorite = 1' : ''}`
    const values = search.values
    const items = await db.select<RawDbCollection[]>(
      `SELECT collection.id, collection.source_id AS sourceId, collection.name,
            collection.description, collection.is_favorite AS isFavorite,
            (SELECT COUNT(*) FROM icon WHERE icon.collection_source_id = collection.source_id) AS iconsCount
     FROM collection ${where} ORDER BY collection.id DESC LIMIT ? OFFSET ?`,
      [...values, pageSize, (pageNumber(p) - 1) * pageSize]
    )
    const counts = await db.select<Array<{ total: number }>>(
      `SELECT COUNT(*) AS total FROM collection ${where}`,
      values
    )
    return { items, total: counts[0]?.total ?? 0 }
  }

  async function searchIcons(q = '', p = 1, fav = false) {
    const db = await connect()
    const pageSize = getPageSizes().icons
    const search = searchCondition(q, 'icon.name', true)
    const where = `WHERE 1=1${search.clause}${fav ? ' AND icon.is_favorite = 1' : ''}`
    const values = search.values
    const items = await db.select<RawDbIcon[]>(
      `SELECT id, source_id AS sourceId, collection_source_id AS collectionSourceId,
            name, show_svg_path AS showSvgPath, origin_svg_path AS originSvgPath,
              is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt
     FROM icon ${where} ORDER BY id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (pageNumber(p) - 1) * pageSize]
    )
    const counts = await db.select<Array<{ total: number }>>(
      `SELECT COUNT(*) AS total FROM icon ${where}`,
      values
    )
    return { items, total: counts[0]?.total ?? 0 }
  }

  async function getCollectionDetail(sourceId: string | number, page = 1, query = '') {
    const db = await connect()
    const pageSize = getPageSizes().icons
    const id = identifier(sourceId)
    const collections = await db.select<RawDbCollection[]>(
      `SELECT id, source_id AS sourceId, name, description, slug,
              icons_count AS iconsCount, visits_count AS visitsCount,
              likes_count AS likesCount, favorite_count AS favoriteCount,
              is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt
     FROM collection WHERE source_id = ?`,
      [id]
    )
    const collection = collections[0]
    if (!collection) throw new Error('Not Found')
    const search = searchCondition(query.trim(), 'icon.name', false)
    const where = `WHERE icon.collection_source_id = ?${search.clause}`
    const values = [id, ...search.values]
    const icons = await db.select<RawDbIcon[]>(
      `SELECT id, source_id AS sourceId, collection_source_id AS collectionSourceId,
            name, show_svg_path AS showSvgPath, origin_svg_path AS originSvgPath,
              is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt
     FROM icon ${where} ORDER BY id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (pageNumber(page) - 1) * pageSize]
    )
    const counts = await db.select<Array<{ total: number }>>(
      `SELECT COUNT(*) AS total FROM icon ${where}`,
      values
    )
    return { ...collection, icons, iconsTotal: counts[0]?.total ?? 0 }
  }

  async function toggleFavorite(
    table: 'collection' | 'icon',
    column: 'source_id' | 'id',
    id: number
  ) {
    const db = await connect()
    const rows = await db.select<Array<{ isFavorite: number }>>(
      `UPDATE ${table} SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END
     WHERE ${column} = ? RETURNING is_favorite AS isFavorite`,
      [id]
    )
    if (!rows.length) throw new Error('Not Found')
    notifyFavoriteChanged()
    return { isFavorite: rows[0].isFavorite === 1 }
  }

  return {
    getCollections,
    searchIcons,
    getCollectionDetail,
    toggleCollectionFav: (sourceId: string | number) =>
      toggleFavorite('collection', 'source_id', identifier(sourceId)),
    toggleIconFav: (id: string | number) => toggleFavorite('icon', 'id', identifier(id)),
  }
}

export const SvgApi = createSvgApi()
