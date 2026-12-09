import fs from 'node:fs'
import path from 'node:path'
import type { Id, RefreshState } from './types.js'
import { exists, integer, object, parseJson, saveJson, sorted } from './json.js'

function markerLog(file: string): string {
  return path.join(path.dirname(file), '.completed_icon_ids.log')
}

function isIdArray(value: unknown): value is Id[] {
  return Array.isArray(value) && value.every(integer)
}

export function readRefreshState(file: string): RefreshState {
  if (!exists(file)) return { collections: new Set(), icons: new Set() }
  const payload = object(parseJson(file))
  if (!payload) throw new Error(`Invalid refresh marker: ${file}`)
  const collections = Object.hasOwn(payload, 'collections')
    ? payload.collections
    : Object.hasOwn(payload, 'ids')
      ? payload.ids
      : []
  const icons = Object.hasOwn(payload, 'icons') ? payload.icons : []
  if (!isIdArray(collections) || !isIdArray(icons)) {
    throw new Error(`Invalid refresh marker IDs: ${file}`)
  }
  const pending = new Set(icons)
  const progress = markerLog(file)
  if (exists(progress)) {
    const lines = fs.readFileSync(progress, 'utf8').split('\n')
    for (const line of lines.slice(0, -1)) {
      if (!/^[+-]?\d(?:_?\d)*$/.test(line.trim())) {
        throw new Error(`Invalid refresh progress log: ${progress}`)
      }
      const completed = BigInt(line.trim().replaceAll('_', ''))
      pending.delete(
        completed >= BigInt(Number.MIN_SAFE_INTEGER) && completed <= BigInt(Number.MAX_SAFE_INTEGER)
          ? Number(completed)
          : completed
      )
    }
  }
  return { collections: new Set(collections), icons: pending }
}
export function saveRefreshState(file: string, state: RefreshState): void {
  const progress = markerLog(file)
  if (state.collections.size || state.icons.size) {
    if (exists(progress)) fs.unlinkSync(progress)
    saveJson(file, { collections: sorted(state.collections), icons: sorted(state.icons) })
  } else {
    if (exists(file)) fs.unlinkSync(file)
    if (exists(progress)) fs.unlinkSync(progress)
  }
}
export function recordCompletedIcons(file: string, ids: Set<Id>): void {
  if (ids.size) fs.appendFileSync(markerLog(file), `${sorted(ids).join('\n')}\n`, 'utf8')
}
