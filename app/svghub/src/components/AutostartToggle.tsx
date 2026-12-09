import { useEffect, useState } from 'react'
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'

export default function AutostartToggle({ showText = true }: { showText?: boolean }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void isEnabled()
      .then(value => {
        if (active) setEnabled(value)
      })
      .catch(() => {
        if (active) setError('无法读取开机启动状态')
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (enabled) await disable()
      else await enable()
      setEnabled(await isEnabled())
    } catch {
      setError('无法修改开机启动状态')
    } finally {
      setBusy(false)
    }
  }

  return (
    <label
      className="flex items-center gap-2 text-xs text-ink-muted"
      title={error || undefined}
    >
      <input
        type="checkbox"
        checked={enabled}
        disabled={busy}
        onChange={() => void toggle()}
        className="accent-accent"
        aria-label="开机启动"
      />
      <span className={showText ? undefined : 'sr-only'}>开机启动</span>
      {error && (
        <span role="alert" className="text-red-600">
          {error}
        </span>
      )}
    </label>
  )
}
