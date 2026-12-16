import { useEffect, useState } from 'react'
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
import { saveAutostart } from '../utils/appSettings'

export default function AutostartToggle({ showText = true }: { showText?: boolean }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void isEnabled()
      .then(async value => {
        if (active) setEnabled(value)
        await saveAutostart(value)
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
      const actual = await isEnabled()
      setEnabled(actual)
      await saveAutostart(actual)
    } catch {
      setError('无法修改开机启动状态')
    } finally {
      setBusy(false)
    }
  }

  return (
    <label className="flex items-center gap-2 text-xs text-ink-muted" title={error || undefined}>
      <input
        type="checkbox"
        checked={enabled}
        disabled={busy}
        onChange={() => void toggle()}
        className="h-4 w-4 accent-accent"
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
