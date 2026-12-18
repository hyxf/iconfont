import AutostartToggle from '../components/AutostartToggle'
import { useSearchParams } from 'react-router'
import { useEffect, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import { homeDir, join } from '@tauri-apps/api/path'
import { closeDatabase, getDataDirectory } from '../api'
import { getIconLibraryCatalog } from '../api/iconLibraries'
import type { IconLibraryCatalogItem } from '../api/iconLibraries'
import {
  GROUP_PAGE_SIZE_OPTIONS,
  ICON_PAGE_SIZE_OPTIONS,
  setPageSizes,
  usePageSizes,
  setDataDirectory,
  getConfiguredDataDirectory,
  setMcpTabVisible,
  useMcpTabVisible,
  setIconView,
  useIconView,
  setDevtoolsEnabled,
  useDevtoolsEnabled,
} from '../utils/appSettings'

export default function SettingsView() {
  const pageSizes = usePageSizes()
  const mcpTabVisible = useMcpTabVisible()
  const iconView = useIconView()
  const devtoolsEnabled = useDevtoolsEnabled()
  const [, setSearchParams] = useSearchParams()
  const [saving, setSaving] = useState(false)
  const [savingMcpVisibility, setSavingMcpVisibility] = useState(false)
  const [savingDevtools, setSavingDevtools] = useState(false)
  const [error, setError] = useState('')
  const [directoryBusy, setDirectoryBusy] = useState(false)
  const [directory, setDirectory] = useState(() => getConfiguredDataDirectory())
  const [paths, setPaths] = useState<{ active: string; default: string }>()
  const [version, setVersion] = useState('加载中…')
  const [libraries, setLibraries] = useState<IconLibraryCatalogItem[] | null>(null)
  const [librariesError, setLibrariesError] = useState(false)

  useEffect(() => {
    let active = true
    void getIconLibraryCatalog().then(
      value => {
        if (active) setLibraries(value)
      },
      () => {
        if (active) setLibrariesError(true)
      }
    )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    void getVersion().then(
      value => {
        if (active) setVersion(value)
      },
      () => {
        if (active) setVersion('获取失败')
      }
    )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([getDataDirectory(), homeDir().then(home => join(home, '.svghub'))])
      .then(([current, fallback]) => {
        if (active) setPaths({ active: current, default: fallback })
      })
      .catch(reason => {
        if (active) setError(`无法读取数据目录：${String(reason)}`)
      })
    return () => {
      active = false
    }
  }, [])

  const comparable = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '')
  const needsReload = paths && comparable(directory ?? paths.default) !== comparable(paths.active)

  async function chooseDirectory() {
    return (
      (await open({
        directory: true,
        multiple: false,
        defaultPath: await getDataDirectory(),
      })) ?? undefined
    )
  }

  async function updateDirectory(select: () => Promise<string | null | undefined>) {
    setDirectoryBusy(true)
    setError('')
    try {
      const selected = await select()
      if (selected === undefined) return
      if (selected) await invoke('validate_data_directory', { directory: selected })
      await setDataDirectory(selected)
      setDirectory(selected)
    } catch (reason) {
      setError(`保存数据目录失败：${String(reason)}`)
    } finally {
      setDirectoryBusy(false)
    }
  }

  async function reloadApp() {
    setDirectoryBusy(true)
    setError('')
    let stoppedPort: number | null = null
    try {
      const status = await invoke<{ running: boolean; port: number | null }>('mcp_status')
      await invoke('mcp_stop')
      if (status.running) stoppedPort = status.port
      await closeDatabase()
      window.location.reload()
    } catch (reason) {
      let message = `无法重新加载应用：${String(reason)}`
      if (stoppedPort !== null) {
        try {
          await invoke('mcp_start', { port: stoppedPort })
        } catch (restore) {
          message += `；恢复 MCP 服务失败：${String(restore)}`
        }
      }
      setError(message)
      setDirectoryBusy(false)
    }
  }

  async function updatePageSize(key: 'groups' | 'icons', value: number) {
    setSaving(true)
    setError('')
    try {
      await setPageSizes({ ...pageSizes, [key]: value })
      setSearchParams(
        previous => {
          previous.set('p', '1')
          return previous
        },
        { replace: true }
      )
    } catch {
      setError('保存分页设置失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  async function updateMcpTabVisibility(visible: boolean) {
    setSavingMcpVisibility(true)
    setError('')
    try {
      await setMcpTabVisible(visible)
    } catch {
      setError('保存 MCP 选项卡设置失败，请重试')
    } finally {
      setSavingMcpVisibility(false)
    }
  }

  async function updateDevtools(enabled: boolean) {
    setSavingDevtools(true)
    setError('')
    try {
      await invoke('set_devtools_enabled', { enabled })
      await setDevtoolsEnabled(enabled)
    } catch (reason) {
      try {
        await invoke('set_devtools_enabled', { enabled: !enabled })
      } catch {
        // Keep the original failure message; the setting can be retried here.
      }
      setError(`无法${enabled ? '打开' : '关闭'}开发者工具：${String(reason)}`)
    } finally {
      setSavingDevtools(false)
    }
  }

  return (
    <section className="flex w-full flex-col items-center px-4 py-8">
      <div className="w-full max-w-2xl">
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex flex-col gap-3 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">数据目录</h2>
              <p className="mt-1 text-xs text-ink-muted">数据库和 SVG 文件的存储位置</p>
            </div>
            <div className="flex items-center gap-3">
              <div
                className="min-w-0 flex-1 truncate rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink-secondary"
                title={directory ?? paths?.default ?? '~/.svghub'}
              >
                {directory ?? '~/.svghub'}
              </div>
              <button
                type="button"
                disabled={directoryBusy}
                onClick={() => void updateDirectory(chooseDirectory)}
                className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm text-ink-secondary hover:bg-canvas disabled:opacity-50"
              >
                更改
              </button>
              {directory && (
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={() => void updateDirectory(async () => null)}
                  className="shrink-0 text-sm text-ink-muted hover:text-accent disabled:opacity-50"
                >
                  重置
                </button>
              )}
            </div>
            {needsReload && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-accent-soft px-3 py-2"
              >
                <p className="text-xs text-ink-secondary">
                  重新加载后使用新目录，现有数据不会自动移动。
                </p>
                <button
                  type="button"
                  disabled={directoryBusy}
                  onClick={() => void reloadApp()}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  立即重新加载
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">图标展示方式</h2>
              <p className="mt-1 text-xs text-ink-muted">选择图标的展示布局</p>
            </div>
            <select
              aria-label="图标展示方式"
              value={iconView}
              disabled={saving}
              onChange={event => {
                const value = event.target.value === 'list' ? 'list' : 'grid'
                setSaving(true)
                setError('')
                void setIconView(value)
                  .catch(() => setError('保存图标展示方式失败，请重试'))
                  .finally(() => setSaving(false))
              }}
              className="rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            >
              <option value="grid">九宫格</option>
              <option value="list">列表</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">分组分页大小</h2>
              <p className="mt-1 text-xs text-ink-muted">每页显示的分组数量</p>
            </div>
            <select
              value={pageSizes.groups}
              onChange={event => void updatePageSize('groups', Number(event.target.value))}
              disabled={saving}
              aria-label="分组分页大小"
              className="rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
            >
              {GROUP_PAGE_SIZE_OPTIONS.map(size => (
                <option key={size} value={size}>
                  {size} 项
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">图标分页大小</h2>
              <p className="mt-1 text-xs text-ink-muted">每页显示的图标数量</p>
            </div>
            <select
              value={pageSizes.icons}
              onChange={event => void updatePageSize('icons', Number(event.target.value))}
              disabled={saving}
              aria-label="图标分页大小"
              className="rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
            >
              {ICON_PAGE_SIZE_OPTIONS.map(size => (
                <option key={size} value={size}>
                  {size} 项
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">显示 MCP 选项卡</h2>
              <p className="mt-1 text-xs text-ink-muted">控制主导航中的 MCP 入口是否显示</p>
            </div>
            <input
              type="checkbox"
              checked={mcpTabVisible}
              onChange={event => void updateMcpTabVisibility(event.target.checked)}
              disabled={savingMcpVisibility}
              aria-label="显示 MCP 选项卡"
              className="h-4 w-4 accent-accent"
            />
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">开机启动</h2>
              <p className="mt-1 text-xs text-ink-muted">登录系统后自动启动 SVG Hub</p>
            </div>
            <AutostartToggle showText={false} />
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">开发者工具</h2>
              <p className="mt-1 text-xs text-ink-muted">打开或关闭当前窗口的页面检查器</p>
            </div>
            <input
              type="checkbox"
              checked={devtoolsEnabled}
              onChange={event => void updateDevtools(event.target.checked)}
              disabled={savingDevtools}
              aria-label="开发者工具"
              className="h-4 w-4 accent-accent"
            />
          </div>
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <h2 className="text-sm font-medium text-ink">应用版本</h2>
            <span className="text-sm text-ink-muted">{version}</span>
          </div>
        </div>
        <section
          aria-labelledby="icon-libraries-heading"
          className="mt-6 overflow-hidden rounded-xl border border-line bg-surface"
        >
          <h2
            id="icon-libraries-heading"
            className="border-b border-line px-5 py-4 text-sm font-medium text-ink"
          >
            第三方图库
          </h2>
          {libraries ? (
            <dl className="divide-y divide-line">
              {libraries.map(library => (
                <div key={library.id} className="flex items-center justify-between gap-6 px-5 py-4">
                  <dt>
                    <button
                      type="button"
                      onClick={() => void openUrl(library.repository)}
                      className="text-left text-sm text-ink underline-offset-4 hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      aria-label={`在浏览器中打开 ${library.name} 开源项目`}
                    >
                      {library.name}
                    </button>
                    {library.attribution && (
                      <p className="mt-1 text-xs text-ink-muted">{library.attribution}</p>
                    )}
                  </dt>
                  <dd className="text-sm text-ink-muted">{library.version || '未知版本'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="px-5 py-4 text-sm text-ink-muted">
              {librariesError ? '图库信息加载失败' : '加载中…'}
            </p>
          )}
        </section>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}
