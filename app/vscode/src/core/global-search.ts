import type { IconItem, IconSource, Page } from './types.js'

export interface SearchSource {
  id: string
  name: string
  getSource(): Promise<IconSource>
}

export interface SearchItem extends IconItem {
  sourceId: string
  sourceName: string
}

export async function searchAll(
  sources: SearchSource[],
  keyword: string,
  page: number,
  pageSize: number
) {
  const failures: string[] = []
  const query = { keyword, page: 1, pageSize, favoritesOnly: false, style: '' }
  const initial = await Promise.allSettled(
    sources.map(async registration => {
      const source = await registration.getSource()
      return { registration, source, first: await source.listIcons(query) }
    })
  )
  let available = initial.flatMap((result, index) => {
    if (result.status === 'fulfilled') return [result.value]
    failures.push(sources[index]!.name)
    return []
  })
  if (available.length === 0) {
    return { items: [], total: 0, page: 1, pageSize, failures }
  }
  while (true) {
    const total = available.reduce((sum, item) => sum + item.first.total, 0)
    const actualPage = Math.max(1, Math.min(page, Math.max(1, Math.ceil(total / pageSize))))
    const start = (actualPage - 1) * pageSize
    const end = start + pageSize
    let cursor = 0
    const tasks = available.map(async entry => {
      const localStart = Math.max(0, start - cursor)
      const localEnd = Math.min(entry.first.total, end - cursor)
      cursor += entry.first.total
      if (localEnd <= localStart) return []
      const firstPage = Math.floor(localStart / pageSize) + 1
      const lastPage = Math.ceil(localEnd / pageSize)
      const pages: Page<IconItem>[] = await Promise.all(
        Array.from({ length: lastPage - firstPage + 1 }, (_, index) => {
          const sourcePage = firstPage + index
          return sourcePage === 1
            ? entry.first
            : entry.source.listIcons({ ...query, page: sourcePage })
        })
      )
      return pages
        .flatMap(result => result.items)
        .slice(localStart - (firstPage - 1) * pageSize, localEnd - (firstPage - 1) * pageSize)
        .map(item => ({
          ...item,
          sourceId: entry.registration.id,
          sourceName: entry.registration.name,
        }))
    })
    const results = await Promise.allSettled(tasks)
    const failed = new Set<number>()
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        failed.add(index)
        failures.push(available[index]!.registration.name)
      }
    })
    if (failed.size) {
      available = available.filter((_, index) => !failed.has(index))
      if (available.length === 0) {
        return { items: [], total: 0, page: 1, pageSize, failures }
      }
      continue
    }
    return {
      items: results.flatMap(result => (result.status === 'fulfilled' ? result.value : [])),
      total,
      page: actualPage,
      pageSize,
      failures,
    }
  }
}
