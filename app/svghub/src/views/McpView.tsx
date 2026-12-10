import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { Check, Copy, Power } from 'lucide-react'
import { getDataDirectory } from '../api'
import { getMcpSettings, saveMcpSettings } from '../utils/pageSizes'

type Status = { running: boolean; port: number | null; error: string | null }
type PendingAction = 'start' | 'stop' | 'port' | 'autostart' | null

export default function McpView() {
  const [port, setPort] = useState('3456')
  const [savedPort, setSavedPort] = useState(3456)
  const [autoStart, setAutoStart] = useState(false)
  const [status, setStatus] = useState<Status>({ running: false, port: null, error: null })
  const [statusReady, setStatusReady] = useState(false)
  const [directory, setDirectory] = useState('')
  const [busy, setBusy] = useState(true)
  const [pendingAction, setPendingAction] = useState<PendingAction>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState<'address' | 'command' | null>(null)
  const refresh = async () => {
    setStatus(await invoke<Status>('mcp_status'))
    setStatusReady(true)
  }

  useEffect(() => {
    let active = true
    void Promise.all([getMcpSettings(), invoke<Status>('mcp_status'), getDataDirectory()]).then(
      ([settings, current, path]) => {
        if (!active) return
        setPort(String(settings.port))
        setSavedPort(settings.port)
        setAutoStart(settings.autoStart)
        setStatus(current)
        setStatusReady(true)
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
        .then(current => {
          setStatus(current)
          setStatusReady(true)
        })
        .catch(() => {})
    }, 3000)
    return () => window.clearInterval(timer)
  }, [busy])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(null), 500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function run(action: () => Promise<void>, pending: PendingAction) {
    setBusy(true)
    setPendingAction(pending)
    setError('')
    setNotice('')
    setCopied(null)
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
    setPendingAction(null)
  }
  async function copy(value: string, kind: 'address' | 'command') {
    setError('')
    setNotice('')
    try {
      await writeText(value)
      setCopied(kind)
    } catch (reason) {
      setCopied(null)
      setError(`复制失败：${String(reason)}`)
    }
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
  const command = `codex mcp add svghub --url ${address || `http://127.0.0.1:${savedPort}/mcp`}`
  const portChanged = port !== String(savedPort) || (status.running && port !== String(status.port))
  return (
    <section className="flex w-full flex-col items-center px-4 py-8 sm:px-8">
      <div className="w-full max-w-2xl">
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${status.running ? 'bg-emerald-600' : 'bg-line-strong'}`}
              />
              <div>
                <h2 className="text-sm font-medium text-ink">本地 MCP 服务</h2>
                <p role="status" aria-live="polite" className="mt-1 text-sm text-ink-muted">
                  {!statusReady
                    ? '正在读取服务状态…'
                    : status.running
                      ? '运行中 · 仅本机可访问'
                      : '已停止 · 启动后可连接 AI 工具'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy || !statusReady}
              className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait ${!statusReady ? 'border border-line text-ink-muted' : status.running ? 'border border-line text-ink-secondary hover:bg-canvas' : 'bg-accent text-white hover:bg-[#284b70]'}`}
              onClick={() =>
                void run(
                  async () => {
                    if (status.running) await invoke('mcp_stop')
                    else await startService()
                  },
                  status.running ? 'stop' : 'start'
                )
              }
            >
              <Power size={16} strokeWidth={1.5} aria-hidden="true" />
              {!statusReady
                ? '正在读取…'
                : pendingAction === 'start'
                ? '正在启动…'
                : pendingAction === 'stop'
                  ? '正在停止…'
                  : status.running
                    ? '停止服务'
                    : '启动服务'}
            </button>
          </div>

          <div className="border-t border-line px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-end gap-3">
              <label htmlFor="mcp-port" className="min-w-0 flex-1 text-sm font-medium text-ink">
                端口
                <input
                  id="mcp-port"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="65535"
                  value={port}
                  onChange={event => {
                    setPort(event.target.value)
                    setCopied(null)
                  }}
                  disabled={busy}
                  aria-describedby="mcp-port-help"
                  className="mt-2 block h-10 w-full max-w-48 rounded-lg border border-line bg-canvas px-3 font-mono text-sm tabular-nums text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/15"
                />
              </label>
              <button
                type="button"
                disabled={busy || !portChanged}
                onClick={() => void run(applyPort, 'port')}
                className={`min-h-10 rounded-lg border border-line px-4 text-sm text-ink-secondary transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed ${!portChanged ? 'opacity-50' : ''}`}
              >
                {status.running ? '应用并重启服务' : '保存端口'}
              </button>
            </div>
            <p id="mcp-port-help" className="mt-2 text-xs leading-5 text-ink-muted">
              {portChanged
                ? status.running
                  ? `尚未应用 · 当前服务使用端口 ${status.port}，应用后需更新 Codex 配置`
                  : '尚未保存 · 启动服务时也会使用此端口'
                : status.running
                  ? '修改端口后需重启服务，并更新 Codex 配置'
                  : '可设置 1–65535 之间的端口'}
            </p>
          </div>

          <div className="flex items-center justify-between gap-6 border-t border-line px-5 py-5 sm:px-6">
            <div>
              <label htmlFor="mcp-autostart" className="text-sm font-medium text-ink">
                自动启动 MCP
              </label>
              <p id="mcp-autostart-help" className="mt-1 text-xs leading-5 text-ink-muted">
                打开 SVG Hub 后自动启动服务
              </p>
            </div>
            <input
              id="mcp-autostart"
              type="checkbox"
              checked={autoStart}
              disabled={busy}
              aria-describedby="mcp-autostart-help"
              className="h-4 w-4 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              onChange={event => {
                const next = event.target.checked
                void run(async () => {
                  await saveMcpSettings({ port: savedPort, autoStart: next })
                  setAutoStart(next)
                }, 'autostart')
              }}
            />
          </div>

          <div className="border-t border-line px-5 py-5 sm:px-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-sm font-medium text-ink">连接地址</h2>
              {address && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void copy(address, 'address')}
                  className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {copied === 'address' ? (
                    <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
                  )}
                  {copied === 'address' ? '已复制' : '复制地址'}
                </button>
              )}
            </div>
            {address ? (
              <p className="mt-3 break-all rounded-lg border border-line-subtle bg-canvas px-3 py-3 font-mono text-sm text-ink-secondary">
                {address}
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">启动服务后显示连接地址</p>
            )}
          </div>

          <div className="border-t border-line px-5 py-5 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-medium text-ink">连接 Codex</h2>
                <p className="mt-1 text-xs leading-5 text-ink-muted">
                  在终端运行命令，然后开始新的 Codex 会话
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void copy(command, 'command')}
                className="inline-flex shrink-0 items-center gap-1.5 text-sm text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {copied === 'command' ? (
                  <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
                )}
                {copied === 'command' ? '已复制' : '复制命令'}
              </button>
            </div>
            <code className="mt-3 block overflow-x-auto rounded-lg border border-line-subtle bg-canvas px-3 py-3 font-mono text-xs leading-5 text-ink-secondary">
              {command}
            </code>
            <p className="mt-3 text-xs leading-5 text-ink-muted">
              {status.running
                ? '已配置过？更换端口后，请更新 Codex 中的服务地址'
                : '启动服务后，Codex 才能连接。服务随 SVG Hub 退出而停止'}
            </p>
          </div>

          <div className="border-t border-line px-5 py-5 sm:px-6">
            <h2 className="text-sm font-medium text-ink">当前数据目录</h2>
            <p className="mt-2 break-all text-sm text-ink-secondary">{directory}</p>
            <p className="mt-1 text-xs leading-5 text-ink-muted">
              更改目录后需重新加载应用；导入数据前请退出 SVG Hub
            </p>
          </div>
        </div>
        {(error || status.error) && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error || status.error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 text-sm text-ink-muted">
            {notice}
          </p>
        )}
      </div>
    </section>
  )
}
