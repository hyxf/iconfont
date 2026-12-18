import { HashRouter, Routes, Route, Navigate } from 'react-router'
import MainLayout from './views/MainLayout'
import IconSourceView from './views/IconSourceView'
import { catalogSource, iconSources } from './api/iconSources'
import GroupDetailView from './views/GroupDetailView'
import SettingsView from './views/SettingsView'
import McpView from './views/McpView'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useState } from 'react'
import { getDatabase } from './api'
import { isEnabled } from '@tauri-apps/plugin-autostart'
import {
  getMcpSettings,
  getDevtoolsEnabled,
  initializeSettings,
  saveAutostart,
  setDataDirectory,
} from './utils/appSettings'

let mcpInitialization: Promise<void> | undefined

function initializeMcp() {
  return (mcpInitialization ??= getMcpSettings()
    .then(async settings => {
      if (settings.autoStart) await invoke('mcp_start', { port: settings.port })
    })
    .catch(error => {
      console.error('MCP 自动启动失败', error)
    }))
}

export default function App() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!isTauri()) return

    void getCurrentWindow()
      .show()
      .catch((error: unknown) => console.error('显示主窗口失败', error))
  }, [])

  useEffect(() => {
    let active = true
    const settings = initializeSettings().then(async () => {
      if (getDevtoolsEnabled()) {
        try {
          await invoke('set_devtools_enabled', { enabled: true })
        } catch (error) {
          console.error('打开开发者工具失败', error)
        }
      }
      // A system permission failure should not prevent the icon library from opening.
      try {
        await saveAutostart(await isEnabled())
      } catch {
        // The settings screen reports an error and retries when it is opened.
      }
    })
    void settings
      .then(() => getDatabase())
      .then(async () => {
        await initializeMcp()
      })
      .then(
        () => active && setStatus('ready'),
        reason => {
          if (!active) return
          setError(String(reason))
          setStatus('error')
        }
      )
    return () => {
      active = false
    }
  }, [attempt])

  if (status === 'loading') {
    return <main className="flex h-full items-center justify-center">正在准备本地图标库…</main>
  }
  if (status === 'error') {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-medium">无法加载本地图标库或设置</h1>
        <p role="alert" className="max-w-xl text-sm text-ink-muted">
          {error}
        </p>
        <button
          type="button"
          onClick={() => {
            setStatus('loading')
            setAttempt(value => value + 1)
          }}
          className="rounded-lg bg-accent px-4 py-2 text-sm text-white"
        >
          重试
        </button>
        <button
          type="button"
          onClick={() =>
            void setDataDirectory(null)
              .then(() => window.location.reload())
              .catch(reason => setError(String(reason)))
          }
          className="text-sm text-accent hover:underline"
        >
          恢复默认数据目录并重试
        </button>
      </main>
    )
  }

  return (
    <HashRouter>
      <Routes>
        <Route element={<MainLayout />}>
          {/* 默认显示所有图库图标 */}
          <Route index element={<Navigate to="/catalog" replace />} />
          <Route path="catalog" element={<IconSourceView key="catalog" source={catalogSource} />} />

          {/* 我的分组相关路径 */}
          <Route
            path="groups"
            element={<IconSourceView key="svghub" source={iconSources.svghub} />}
          />
          <Route path="groups/:groupId" element={<GroupDetailView />} />

          {/* 收藏夹路径 - 独立区分 */}
          <Route
            path="favorites"
            element={<IconSourceView key="favorites" source={iconSources.favorites} />}
          />

          <Route path="settings" element={<SettingsView />} />
          <Route path="mcp" element={<McpView />} />
          <Route
            path="libraries/lucide"
            element={<IconSourceView key="lucide" source={iconSources.lucide} />}
          />
          <Route
            path="libraries/tabler"
            element={<IconSourceView key="tabler" source={iconSources.tabler} />}
          />
          <Route
            path="libraries/phosphor"
            element={<IconSourceView key="phosphor" source={iconSources.phosphor} />}
          />

          <Route
            path="libraries/heroicons"
            element={<IconSourceView key="heroicons" source={iconSources.heroicons} />}
          />

          <Route
            path="libraries/bootstrap"
            element={<IconSourceView key="bootstrap" source={iconSources.bootstrap} />}
          />

          <Route
            path="libraries/remix"
            element={<IconSourceView key="remix" source={iconSources.remix} />}
          />

          <Route
            path="libraries/fluent"
            element={<IconSourceView key="fluent" source={iconSources.fluent} />}
          />

          <Route
            path="libraries/carbon"
            element={<IconSourceView key="carbon" source={iconSources.carbon} />}
          />

          <Route
            path="libraries/iconoir"
            element={<IconSourceView key="iconoir" source={iconSources.iconoir} />}
          />

          <Route
            path="libraries/material"
            element={<IconSourceView key="material" source={iconSources.material} />}
          />

          <Route
            path="libraries/mdi"
            element={<IconSourceView key="mdi" source={iconSources.mdi} />}
          />

          <Route
            path="libraries/ionicons"
            element={<IconSourceView key="ionicons" source={iconSources.ionicons} />}
          />

          <Route
            path="libraries/octicons"
            element={<IconSourceView key="octicons" source={iconSources.octicons} />}
          />

          <Route
            path="libraries/solar"
            element={<IconSourceView key="solar" source={iconSources.solar} />}
          />

          {/* 兜底跳转 */}
          <Route path="*" element={<Navigate to="/catalog" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
