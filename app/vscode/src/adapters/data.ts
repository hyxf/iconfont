import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import type { CollectionRecord, IconRecord, ListQuery } from './data-models.js'

export function resolveDirectory(value: string) {
  const input = value.trim()
  const expanded =
    input === '~'
      ? os.homedir()
      : input.startsWith('~/') || input.startsWith('~\\')
        ? path.join(os.homedir(), input.slice(2))
        : input
  if (!expanded || !path.isAbsolute(expanded))
    throw new Error('The data directory must be an absolute path or start with ~/')
  return path.resolve(expanded)
}

export function datasetIdentity(directory: string) {
  const stat = fs.statSync(path.join(directory, 'icon.db'), { bigint: true })
  return JSON.stringify([directory, String(stat.dev), String(stat.ino), String(stat.birthtimeNs)])
}

export function openData(directory: string) {
  const dbPath = path.join(directory, 'icon.db')
  if (!fs.existsSync(dbPath)) throw new Error(`Database not found：${dbPath}`)
  const sqlite = new DatabaseSync(dbPath, { open: true })
  sqlite.exec('PRAGMA busy_timeout = 3000')
  try {
    for (const [table, fields] of Object.entries({
      icon: [
        'id',
        'name',
        'collection_source_id',
        'origin_svg_path',
        'show_svg_path',
        'is_favorite',
      ],
      collection: ['id', 'source_id', 'name', 'description', 'icons_count', 'is_favorite'],
      icon_name_fts: ['name'],
    })) {
      const columns = (
        sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
      ).map(column => column.name)
      if (fields.some(field => !columns.includes(field)))
        throw new Error(
          `Incompatible database schema：${table}; update the data using SVG Hub first`
        )
    }
    return { sqlite, ...createServices(sqlite) }
  } catch (error) {
    sqlite.close()
    throw error
  }
}

export function svgPath(directory: string, relative: string) {
  if (typeof relative !== 'string' || path.isAbsolute(relative)) throw new Error('Invalid SVG path')
  const root = fs.realpathSync(path.join(directory, 'svg'))
  const candidate = fs.realpathSync(path.resolve(directory, relative))
  const within = path.relative(root, candidate)
  if (!within || within.startsWith(`..${path.sep}`) || within === '..' || path.isAbsolute(within))
    throw new Error('SVG path is outside the data directory')
  return candidate
}

const iconColumns = `id, source_id AS sourceId, collection_source_id AS collectionSourceId,
  name, origin_svg_path AS originSvgPath, show_svg_path AS showSvgPath,
  is_favorite AS isFavorite, created_at AS createdAt, updated_at AS updatedAt`
const collectionColumns = `id, source_id AS sourceId, name, description,
  is_favorite AS isFavorite`

function createServices(db: DatabaseSync) {
  function searchPattern(keyword: string) {
    return `%${keyword.replace(/[\\%_]/g, '\\$&')}%`
  }
  function addIconSearch(
    conditions: string[],
    args: (string | number)[],
    query: string,
    scope: 'all' | 'collection'
  ) {
    const keyword = query.trim()
    if (!keyword) return
    const pattern = searchPattern(keyword)
    if (scope === 'collection' || /[\\%_]/.test(keyword)) {
      conditions.push("name LIKE ? ESCAPE '\\'")
    } else if (Array.from(keyword).length >= 3) {
      const indexLimit = 2048
      const sample = db
        .prepare('SELECT rowid FROM icon_name_fts WHERE name LIKE ? LIMIT ?')
        .all(pattern, indexLimit + 1)
      conditions.push(
        sample.length > indexLimit
          ? 'name LIKE ?'
          : 'id IN (SELECT rowid FROM icon_name_fts WHERE name LIKE ?)'
      )
    } else {
      conditions.push('name LIKE ?')
    }
    args.push(pattern)
  }
  function listIcons(
    conditions: string[],
    args: (string | number)[],
    page: number,
    pageSize: number
  ) {
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    const items = db
      .prepare(`SELECT ${iconColumns} FROM icon${where} ORDER BY id LIMIT ? OFFSET ?`)
      .all(...args, pageSize, (page - 1) * pageSize) as IconRecord[]
    const total = (
      db.prepare(`SELECT count(*) AS count FROM icon${where}`).get(...args) as { count: number }
    ).count
    return { items, total }
  }
  function setFavorite(
    table: 'icon' | 'collection',
    column: 'id' | 'source_id',
    id: number,
    favorite: boolean
  ) {
    const row = db
      .prepare(`UPDATE ${table} SET is_favorite = ? WHERE ${column} = ? RETURNING is_favorite`)
      .get(favorite ? 1 : 0, id) as { is_favorite: number } | undefined
    return row ? !!row.is_favorite : null
  }
  return {
    icons: {
      async findMany({ q, p, fav, pageSize }: ListQuery) {
        const conditions: string[] = []
        const args: (string | number)[] = []
        addIconSearch(conditions, args, q, 'all')
        if (fav === '1') conditions.push('is_favorite = 1')
        return listIcons(conditions, args, p, pageSize)
      },
      async findById(id: number) {
        return db.prepare(`SELECT ${iconColumns} FROM icon WHERE id = ?`).get(id) as
          IconRecord | undefined
      },
      async setFavorite(id: number, favorite: boolean) {
        return setFavorite('icon', 'id', id, favorite)
      },
    },
    collections: {
      async findMany({ q, p, fav, pageSize }: ListQuery) {
        const conditions: string[] = []
        const args: (string | number)[] = []
        const keyword = q.trim()
        if (keyword) {
          conditions.push("c.name LIKE ? ESCAPE '\\'")
          args.push(searchPattern(keyword))
        }
        if (fav === '1') conditions.push('c.is_favorite = 1')
        const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
        const items = db
          .prepare(
            `SELECT c.id, c.source_id AS sourceId, c.name, c.description,
          c.is_favorite AS isFavorite, (SELECT count(*) FROM icon i WHERE i.collection_source_id = c.source_id) AS iconsCount
          FROM collection c${where} ORDER BY c.id DESC LIMIT ? OFFSET ?`
          )
          .all(...args, pageSize, (p - 1) * pageSize) as CollectionRecord[]
        const total = (
          db.prepare(`SELECT count(*) AS count FROM collection c${where}`).get(...args) as {
            count: number
          }
        ).count
        return { items, total }
      },
      async getDetail(sourceId: number, page = 1, pageSize = 50, query = '', favorite = false) {
        const collection = db
          .prepare(`SELECT ${collectionColumns} FROM collection WHERE source_id = ?`)
          .get(sourceId)
        if (!collection) return null
        const conditions = ['collection_source_id = ?']
        const args: (string | number)[] = [sourceId]
        addIconSearch(conditions, args, query, 'collection')
        if (favorite) conditions.push('is_favorite = 1')
        const result = listIcons(conditions, args, page, pageSize)
        return { ...collection, icons: result.items, iconsTotal: result.total }
      },
      async setFavorite(id: number, favorite: boolean) {
        return setFavorite('collection', 'source_id', id, favorite)
      },
    },
  }
}
