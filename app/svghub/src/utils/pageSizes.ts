import { useSyncExternalStore } from 'react'

export const DEFAULT_PAGE_SIZES = { groups: 16, icons: 36 }
export const GROUP_PAGE_SIZE_OPTIONS = [8, 16, 24, 32]
export const ICON_PAGE_SIZE_OPTIONS = [24, 36, 48, 72]

export type PageSizes = typeof DEFAULT_PAGE_SIZES

const STORAGE_KEY = 'svghub.page-sizes'
const CHANGE_EVENT = 'svghub:page-sizes-changed'

function isOption(value: unknown, options: number[]): value is number {
  return typeof value === 'number' && options.includes(value)
}

function readPageSizes(): PageSizes {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PAGE_SIZES
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PAGE_SIZES

    const values = parsed as Record<string, unknown>
    return {
      groups: isOption(values.groups, GROUP_PAGE_SIZE_OPTIONS)
        ? values.groups
        : DEFAULT_PAGE_SIZES.groups,
      icons: isOption(values.icons, ICON_PAGE_SIZE_OPTIONS)
        ? values.icons
        : DEFAULT_PAGE_SIZES.icons,
    }
  } catch {
    return DEFAULT_PAGE_SIZES
  }
}

let pageSizes = readPageSizes()

export function getPageSizes(): PageSizes {
  return pageSizes
}

export function setPageSizes(next: PageSizes): void {
  pageSizes = next
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback)
  return () => window.removeEventListener(CHANGE_EVENT, callback)
}

export function usePageSizes(): PageSizes {
  return useSyncExternalStore(subscribe, getPageSizes, () => DEFAULT_PAGE_SIZES)
}
