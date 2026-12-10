import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { getDataDirectory } from '../api'
import { getMcpSettings, saveMcpSettings } from '../utils/pageSizes'

type Status = { running: boolean; port: number | null; error: string | null }

export default function McpView() {
  const [port, setPort] = useState('3456')
  const [savedPort, setSavedPort] = useState(3456)
  const [autoStart, setAutoStart] = useState(false)
  const [status, setStatus] = useState<Status>({ running: false, port: null, error: null })
  const [directory, setDirectory] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const refresh = async () => setStatus(await invoke<Status>('mcp_status'))

  useEffect(() => {
    let active = true
    void Promise.all([getMcpSettings(), invoke<Status>('mcp_status'), getDataDirectory()]).then(
      ([settings, current, path]) => {
        if (!active) return
        setPort(String(settings.port))
        setSavedPort(settings.port)
        setAutoStart(settings.autoStart)
        setStatus(current)
        setDirectory(path)
        setBusy(false)
      },
      reason => {
        if (active) {
          setError(String(reason))
          setBusy(false)
        }
      }
    )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (busy) return
    const timer = window.setInterval(() => {
      void invoke<Status>('mcp_status')
        .then(setStatus)
        .catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [busy])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (reason) {
      setError(String(reason))
    }
    try {
      await refresh()
    } catch (reason) {
      setError(String(reason))
    }
    setBusy(false)
  }
  function validPort() {
    const value = Number(port)
    if (!/^\d+$/.test(port) || !Number.isInteger(value) || value < 1 || value > 65535)
      throw new Error('端口必须为 1–65535 的整数')
    return value
  }
  async function savePort() {
    const value = validPort()
    await saveMcpSettings({ port: value, autoStart })
    setSavedPort(value)
    setNotice('端口设置已保存')
    return value
  }
  async function startService() {
    const value = validPort()
    await invoke('mcp_start', { port: value })
    let failure = ''
    try {
      await savePort()
    } catch (reason) {
      failure = `保存端口设置失败：${String(reason)}`
      try {
        await invoke('mcp_stop')
      } catch (stopError) {
        failure += `；停止新服务失败：${String(stopError)}`
      }
    }
    if (failure) throw new Error(failure)
  }
  async function applyPort() {
    const previous = status.port
    const value = validPort()
    if (!status.running || previous === null || previous === value) {
      await savePort()
      return
    }
    await invoke('mcp_stop')
    let restartError = ''
    let newServiceStarted = false
    try {
      await invoke('mcp_start', { port: value })
      newServiceStarted = true
      await savePort()
    } catch (reason) {
      try {
        if (newServiceStarted) await invoke('mcp_stop')
        await invoke('mcp_start', { port: previous })
        setPort(String(previous))
        restartError = `应用新端口失败，已恢复原端口：${String(reason)}`
        if (savedPort !== previous) {
          try {
            await saveMcpSettings({ port: previous, autoStart })
            setSavedPort(previous)
          } catch (restoreSettings) {
            restartError += `；恢复端口设置失败：${String(restoreSettings)}`
          }
        }
      } catch (restore) {
        restartError = `应用新端口失败：${String(reason)}；恢复原端口失败：${String(restore)}`
      }
    }
    if (restartError) throw new Error(restartError)
  }
  const address = status.running ? `http://127.0.0.1:${status.port}/mcp` : ''
  return (
    <section className="flex w-full flex-col items-center px-4 py-8">
      <div className="w-full max-w-xl">
        <h1 className="mb-5 text-xl font-medium text-ink">MCP</h1>
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium">本地 MCP 服务</h2>
              <p role="status" className="mt-1 text-xs text-ink-muted">
                {busy ? '处理中…' : status.running ? '运行中' : '已停止'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              className="rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-50"
              onClick={() =>
                void run(async () => {
                  if (status.running) await invoke('mcp_stop')
                  else await startService()
                })
              }
            >
              {status.running ? '停止服务' : '启动服务'}
            </button>
          </div>
          <div className="flex items-end gap-3 px-5 py-4">
            <label className="flex-1 text-sm font-medium">
              端口
              <input
                type="number"
                min="1"
                max="65535"
                value={port}
                onChange={event => setPort(event.target.value)}
                disabled={busy}
                className="mt-2 block w-full rounded-lg border border-line bg-canvas px-3 py-2"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(applyPort)}
              className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-50"
            >
              {status.running ? '应用并重启服务' : '保存端口'}
            </button>
          </div>
          <label className="flex items-center justify-between gap-4 px-5 py-4 text-sm">
            <span>应用打开后自动启动 MCP</span>
            <input
              type="checkbox"
              checked={autoStart}
              disabled={busy}
              onChange={event => {
                const next = event.target.checked
                void run(async () => {
                  await saveMcpSettings({ port: savedPort, autoStart: next })
                  setAutoStart(next)
                })
              }}
            />
          </label>
          <div className="px-5 py-4">
            <h2 className="text-sm font-medium">连接地址</h2>
            <p className="mt-2 break-all text-sm text-ink-secondary">
              {address || '启动服务后显示'}
            </p>
            {address && (
              <button
                type="button"
                className="mt-2 text-sm text-accent"
                onClick={() =>
                  void run(async () => {
                    await writeText(address)
                    setNotice('连接地址已复制')
                  })
                }
              >
                复制地址
              </button>
            )}
          </div>
          <div className="px-5 py-4">
            <h2 className="text-sm font-medium">当前数据目录</h2>
            <p className="mt-2 break-all text-sm text-ink-muted">{directory}</p>
            <p className="mt-2 text-xs text-ink-muted">
              更改数据目录后需重新加载应用。导入数据前请退出 SVG Hub。
            </p>
          </div>
          <div className="px-5 py-4">
            <h2 className="text-sm font-medium">连接 Codex</h2>
            <p className="mt-2 text-xs text-ink-muted">
              启动服务后，在终端运行以下命令，然后重启 Codex 会话：
            </p>
            <code className="mt-2 block break-all rounded bg-canvas p-3 text-xs">
              codex mcp add svghub --url {address || `http://127.0.0.1:${savedPort}/mcp`}
            </code>
            <p className="mt-2 text-xs text-ink-muted">服务仅供本机访问，退出 SVG Hub 后停止。</p>
          </div>
        </div>
        {(error || status.error) && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error || status.error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-3 text-sm text-ink-muted">
            {notice}
          </p>
        )}
      </div>
    </section>
  )
}
