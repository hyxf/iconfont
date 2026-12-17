import { useSyncExternalStore } from 'react'
import { load } from '@tauri-apps/plugin-store'

export const DEFAULT_PAGE_SIZES = { groups: 16, icons: 36 }
export const GROUP_PAGE_SIZE_OPTIONS = [8, 16, 24, 32]
export const ICON_PAGE_SIZE_OPTIONS = [24, 36, 48, 72]

export type PageSizes = typeof DEFAULT_PAGE_SIZES

const STORE_KEY = 'pageSizes'
const CHANGE_EVENT = 'svghub:page-sizes-changed'
const MCP_TAB_VISIBLE_KEY = 'mcpTabVisible'
const DEVTOOLS_ENABLED_KEY = 'devtoolsEnabled'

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
let iconView: 'grid' | 'list' = 'grid'
let devtoolsEnabled = false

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
  const savedIconView = await store.get<unknown>('iconView')
  const savedDevtoolsEnabled = await store.get<unknown>(DEVTOOLS_ENABLED_KEY)
  iconView = savedIconView === 'list' ? 'list' : 'grid'
  devtoolsEnabled = savedDevtoolsEnabled === true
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

export function getDevtoolsEnabled(): boolean {
  return devtoolsEnabled
}

export function setDevtoolsEnabled(enabled: boolean): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>(DEVTOOLS_ENABLED_KEY)
    await store.set(DEVTOOLS_ENABLED_KEY, enabled)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete(DEVTOOLS_ENABLED_KEY)
      else await store.set(DEVTOOLS_ENABLED_KEY, previous)
      throw error
    }
    devtoolsEnabled = enabled
    window.dispatchEvent(new Event(CHANGE_EVENT))
  })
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

export function useDevtoolsEnabled(): boolean {
  return useSyncExternalStore(subscribe, getDevtoolsEnabled, () => false)
}

export function setIconView(next: 'grid' | 'list'): Promise<void> {
  return enqueueWrite(async () => {
    const store = await getSettingsStore()
    const previous = await store.get<unknown>('iconView')
    await store.set('iconView', next)
    try {
      await store.save()
    } catch (error) {
      if (previous === undefined) await store.delete('iconView')
      else await store.set('iconView', previous)
      throw error
    }
    iconView = next
    window.dispatchEvent(new Event(CHANGE_EVENT))
  })
}

export function useIconView(): 'grid' | 'list' {
  return useSyncExternalStore(
    subscribe,
    () => iconView,
    () => 'grid'
  )
}
