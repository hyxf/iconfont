import AutostartToggle from '../components/AutostartToggle'
import { useSearchParams } from 'react-router'
import { useState } from 'react'
import {
  GROUP_PAGE_SIZE_OPTIONS,
  ICON_PAGE_SIZE_OPTIONS,
  setPageSizes,
  usePageSizes,
} from '../utils/pageSizes'

export default function SettingsView() {
  const pageSizes = usePageSizes()
  const [, setSearchParams] = useSearchParams()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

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

  return (
    <section className="flex w-full flex-col items-center px-4 py-8">
      <div className="w-full max-w-xl">
        <h1 className="mb-5 text-xl font-medium text-ink">设置</h1>
        <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center justify-between gap-6 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium text-ink">开机启动</h2>
              <p className="mt-1 text-xs text-ink-muted">登录系统后自动启动 SVG Hub</p>
            </div>
            <AutostartToggle showText={false} />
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
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
    </section>
  )
}
