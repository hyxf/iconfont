import { useSyncExternalStore } from 'react'
import { load } from '@tauri-apps/plugin-store'

export const DEFAULT_PAGE_SIZES = { groups: 16, icons: 36 }
export const GROUP_PAGE_SIZE_OPTIONS = [8, 16, 24, 32]
export const ICON_PAGE_SIZE_OPTIONS = [24, 36, 48, 72]

export type PageSizes = typeof DEFAULT_PAGE_SIZES

const STORE_KEY = 'pageSizes'
const CHANGE_EVENT = 'svghub:page-sizes-changed'
const MCP_TAB_VISIBLE_KEY = 'mcpTabVisible'

function isOption(value: unknown, options: number[]): value is number {
  return typeof value === 'number' && options.includes(value)
}

function normalizePageSizes(parsed: unknown): PageSizes {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_PAGE_SIZES
  const values = parsed as Record<string, unknown>
  return {
    groups: isOption(values.groups, GROUP_PAGE_SIZE_OPTIONS)
      ? values.groups
      : DEFAULT_PAGE_SIZES.groups,
    icons: isOption(values.icons, ICON_PAGE_SIZE_OPTIONS) ? values.icons : DEFAULT_PAGE_SIZES.icons,
  }
}

let pageSizes = DEFAULT_PAGE_SIZES
let storePromise: ReturnType<typeof load> | undefined
let initialization: Promise<void> | undefined
let writes: Promise<void> = Promise.resolve()
let dataDirectory: string | null = null
let mcpTabVisible = true

function getSettingsStore() {
  return (storePromise ??= load('settings.json', { autoSave: false }).catch(error => {
    storePromise = undefined
    throw error
  }))
}

async function loadSettings(): Promise<void> {
  const store = await getSettingsStore()
  const saved = await store.get<unknown>(STORE_KEY)
  const savedDirectory = await store.get<unknown>('dataDirectory')
  const savedMcpTabVisible = await store.get<unknown>(MCP_TAB_VISIBLE_KEY)
  dataDirectory = typeof savedDirectory === 'string' && savedDirectory ? savedDirectory : null
  mcpTabVisible = savedMcpTabVisible !== false
  const initial = normalizePageSizes(saved)
  if (saved === undefined) {
    await store.set(STORE_KEY, initial)
    try {
      await store.save()
    } catch (error) {
      await store.delete(STORE_KEY)
      throw error
    }
  }
  pageSizes = initial
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function getConfiguredDataDirectory(): string | null {
  return dataDirectory
}

export function setDataDirectory(directory: string | null): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>('dataDirectory')
    await store.set('dataDirectory', directory)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete('dataDirectory')
      else await store.set('dataDirectory', previous)
      throw error
    }
    dataDirectory = directory
  })
}

export function initializeSettings(): Promise<void> {
  return (initialization ??= loadSettings().catch(error => {
    initialization = undefined
    throw error
  }))
}

export function saveAutostart(enabled: boolean): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>('autostart')
    await store.set('autostart', enabled)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete('autostart')
      else await store.set('autostart', previous)
      throw error
    }
  })
}

export type McpSettings = { port: number; autoStart: boolean }

export async function getMcpSettings(): Promise<McpSettings> {
  const store = await getSettingsStore()
  const value = await store.get<Partial<McpSettings>>('mcp')
  return {
    port:
      Number.isInteger(value?.port) && value!.port! >= 1 && value!.port! <= 65535
        ? value!.port!
        : 3456,
    autoStart: value?.autoStart === true,
  }
}

export function saveMcpSettings(settings: McpSettings): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>('mcp')
    await store.set('mcp', settings)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete('mcp')
      else await store.set('mcp', previous)
      throw error
    }
  })
}

export async function getIconLibraryFavorites(libraryId: string): Promise<string[]> {
  await initializeSettings()
  await writes
  const store = await getSettingsStore()
  const saved = await store.get<unknown>(`iconLibraryFavorites.${libraryId}`)
  return Array.isArray(saved)
    ? [...new Set(saved.filter((value): value is string => typeof value === 'string'))]
    : []
}

export function setIconLibraryFavorite(
  libraryId: string,
  iconId: string,
  favorite: boolean
): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const key = `iconLibraryFavorites.${libraryId}`
    const previous = await store.get<unknown>(key)
    const saved = new Set(
      Array.isArray(previous)
        ? previous.filter((value): value is string => typeof value === 'string')
        : []
    )
    if (favorite) saved.add(iconId)
    else saved.delete(iconId)
    await store.set(key, [...saved])
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete(key)
      else await store.set(key, previous)
      throw error
    }
  })
}

function enqueueWrite(write: () => Promise<void>): Promise<void> {
  const result = writes.then(write)
  writes = result.catch(() => {})
  return result
}

export function getPageSizes(): PageSizes {
  return pageSizes
}

export function setPageSizes(next: PageSizes): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    await store.set(STORE_KEY, next)
    try {
      await store.save()
    } catch (error) {
      await store.set(STORE_KEY, pageSizes)
      throw error
    }
    pageSizes = next
    window.dispatchEvent(new Event(CHANGE_EVENT))
  })
}

export function getMcpTabVisible(): boolean {
  return mcpTabVisible
}

export function setMcpTabVisible(visible: boolean): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>(MCP_TAB_VISIBLE_KEY)
    await store.set(MCP_TAB_VISIBLE_KEY, visible)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete(MCP_TAB_VISIBLE_KEY)
      else await store.set(MCP_TAB_VISIBLE_KEY, previous)
      throw error
    }
    mcpTabVisible = visible
    window.dispatchEvent(new Event(CHANGE_EVENT))
  })
}

function subscribe(callback: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, callback)
  return () => window.removeEventListener(CHANGE_EVENT, callback)
}

export function usePageSizes(): PageSizes {
  return useSyncExternalStore(subscribe, getPageSizes, () => DEFAULT_PAGE_SIZES)
}

export function useMcpTabVisible(): boolean {
  return useSyncExternalStore(subscribe, getMcpTabVisible, () => true)
}
