import { useEffect, useState } from 'react'
import { SvgApi } from '../api'
import { getLibraryTabCounts, type IconLibraryId } from '../api/iconLibraries'
import { subscribeFavoriteChanges } from '../api/favoriteEvents'
import definitions from '../data/iconLibraries.json'

export function iconFavoriteTotal(counts: Record<string, number>, libraries: readonly string[]) {
  const sources = ['svgs', ...libraries]
  return sources.every(id => counts[id] !== undefined)
    ? sources.reduce((total, id) => total + counts[id], 0)
    : undefined
}

export function useFavoriteCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    let version = 0
    let active = true
    const refresh = () => {
      const current = ++version
      const libraries = Object.keys(definitions) as IconLibraryId[]
      const requests: Array<Promise<[string, number]>> = [
        SvgApi.searchIcons('', 1, true).then(result => ['svgs', result.total]),
        SvgApi.getCollections('', 1, true).then(result => ['groups', result.total]),
        ...libraries.map(id =>
          getLibraryTabCounts(id, '').then(result => [id, result.favorites] as [string, number])
        ),
      ]
      void Promise.allSettled(requests).then(results => {
        if (!active || current !== version) return
        const entries = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
        const next = Object.fromEntries(entries)
        const total = iconFavoriteTotal(next, libraries)
        if (total !== undefined) next.all = total
        setCounts(next)
      })
    }
    const unsubscribe = subscribeFavoriteChanges(refresh)
    refresh()
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return counts
}
