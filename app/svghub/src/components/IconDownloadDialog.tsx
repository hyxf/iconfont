import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import {
  Check,
  Copy,
  Download,
  FileDown,
  FileImage,
  Folder,
  RotateCcw,
  Star,
  X,
} from 'lucide-react'
import type { SvgItem } from '../models/AppModel'
import { useAppStore } from '../stores/useAppStore'
import { listSvgColors, prepareSvg, svgToPng } from '../utils/svgExport'
import { copySvgText, readSvg, saveBlob } from '../api/localFiles'

interface Props {
  svg: SvgItem
  onClose: () => void
  onToggleFavorite: (id: string) => void
  assetUrl?: string
  sourceLabel?: string
}

const palette = [
  '#e42313',
  '#facc15',
  '#1dd743',
  '#1498dc',
  '#1c328b',
  '#d31e7d',
  '#334155',
  '#64748b',
  '#ffffff',
]
const sizes = [64, 128, 256, 512, 1024]
const defaultExportSize = 256

export default function IconDownloadDialog({
  svg,
  onClose,
  onToggleFavorite,
  assetUrl,
  sourceLabel,
}: Props) {
  const navigate = useNavigate()
  const addToast = useAppStore(state => state.addToast)
  const [source, setSource] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    let active = true
    setSource(null)
    setLoadError(false)
    void (
      assetUrl
        ? fetch(assetUrl).then(response => {
            if (!response.ok) throw new Error('无法读取 SVG')
            return response.text()
          })
        : readSvg(svg.originSvgPath)
    )
      .then(content => {
        if (active) setSource(content)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [assetUrl, svg.originSvgPath])
  const originalColors = useMemo(() => {
    try {
      return source ? listSvgColors(source) : ['currentColor']
    } catch {
      return ['currentColor']
    }
  }, [source])
  const [selectedColor, setSelectedColor] = useState<string | null>(null)
  useEffect(() => setSelectedColor(null), [originalColors])
  const [colors, setColors] = useState<Record<string, string>>({})
  const [size, setSize] = useState(defaultExportSize)
  const [copied, setCopied] = useState(false)
  const filename = svg.name.replace(/\.svg$/i, '') || `icon-${svg.sourceId}`
  const previewColor = (color: string) =>
    colors[color] ?? (color === 'currentColor' ? '#454743' : color)
  const selectedColorDisplay = selectedColor ? previewColor(selectedColor) : '未选择'
  const selectedColorInput = selectedColor
    ? (colors[selectedColor] ?? (/^#[\da-f]{6}$/i.test(selectedColor) ? selectedColor : '#454743'))
    : '#454743'
  const hasEdits = Object.keys(colors).length > 0 || size !== defaultExportSize

  const resetEdits = () => {
    setColors({})
    setSelectedColor(null)
    setSize(defaultExportSize)
  }

  const updateSelectedColor = (replacement: string) => {
    if (!selectedColor) return
    setColors(current => ({ ...current, [selectedColor]: replacement }))
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  let editedSvg = ''
  let previewError = false
  if (source) {
    try {
      editedSvg = prepareSvg(source, size, colors, true, selectedColor ?? undefined)
    } catch {
      previewError = true
    }
  }

  const saveSvg = async (original = false) => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      const content = original ? source : prepareSvg(source, size, colors)
      const saved = await saveBlob(
        new Blob([content], { type: 'image/svg+xml' }),
        `${filename}-${size}x${size}${original ? '-source' : ''}.svg`
      )
      if (saved) addToast('已保存 SVG', 'success')
    } catch {
      addToast('SVG 导出失败', 'error')
    }
  }

  const savePng = async () => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      const png = await svgToPng(prepareSvg(source, size, colors), size)
      if (await saveBlob(png, `${filename}-${size}x${size}.png`)) {
        addToast('已保存 PNG', 'success')
      }
    } catch {
      addToast('PNG 导出失败', 'error')
    }
  }

  const copyCode = async () => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      await copySvgText(prepareSvg(source, size, colors))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      addToast('已复制 SVG 代码', 'success')
    } catch {
      addToast('复制失败', 'error')
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/55 p-3"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="icon-download-title"
        className="w-[min(960px,100%)] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-line bg-surface text-ink shadow-[0_8px_24px_rgba(0,0,0,.12)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 id="icon-download-title" className="truncate text-lg font-semibold">
              {filename}
            </h2>
            {assetUrl ? (
              <span className="mt-0.5 block text-xs text-ink-muted">{sourceLabel}</span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  void navigate(`/groups/${svg.collectionSourceId}`)
                }}
                className="mt-0.5 flex max-w-full items-center gap-1.5 truncate text-xs text-ink-muted transition-colors hover:text-accent"
                title="打开分组图标列表"
              >
                <Folder className="h-3.5 w-3.5 shrink-0" />
                {svg.groupName || `分组 ${svg.collectionSourceId}`}
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(svg.id)}
              aria-label={svg.favorited ? '取消收藏' : '收藏图标'}
              title={svg.favorited ? '取消收藏' : '收藏图标'}
              className="rounded-lg p-2 text-ink-muted hover:bg-canvas"
            >
              <Star className={`h-5 w-5 ${svg.favorited ? 'fill-amber-400 text-amber-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="rounded-lg p-2 text-ink-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="grid gap-5 p-5 sm:p-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)]">
          <div
            className="svg-preview-checkerboard mx-auto flex aspect-square w-full max-w-105 cursor-crosshair items-center justify-center rounded-xl border border-line p-10 text-ink-secondary sm:p-12"
            onClick={event => {
              const target = event.target
              if (!(target instanceof Element)) return
              const painted = target.closest('[data-icon-color]')
              const original = painted?.getAttribute('data-icon-color')
              if (original && originalColors.includes(original)) setSelectedColor(original)
            }}
          >
            <div
              className="aspect-square w-full shrink-0 border border-dashed border-[#85898d] [&>svg]:block! [&>svg]:h-full! [&>svg]:w-full!"
              dangerouslySetInnerHTML={{ __html: editedSvg }}
            />
          </div>

          <div className="flex flex-col gap-5">
            {loadError && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                原始 SVG 加载失败，请重试。
              </p>
            )}
            {previewError && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                此图标的 SVG 无法解析，颜色编辑暂不可用。
              </p>
            )}
            <div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">图标颜色</p>
                <button
                  type="button"
                  onClick={resetEdits}
                  disabled={!hasEdits}
                  aria-label="重置颜色和导出尺寸"
                  title="恢复原始颜色和默认导出尺寸"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-ink-muted transition-colors hover:bg-canvas hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  重置修改
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-muted">点击预览中的图形，或选择下方色块</p>
              <div className="mt-3 flex flex-wrap gap-2" aria-label="图标颜色">
                {originalColors.map(original => (
                  <button
                    key={original}
                    type="button"
                    onClick={() => setSelectedColor(original)}
                    title={original}
                    aria-label={`编辑颜色 ${original}`}
                    aria-pressed={selectedColor === original}
                    className={`h-8 w-8 rounded-md border ${selectedColor === original ? 'ring-2 ring-accent ring-offset-2' : 'border-line'}`}
                    style={{ backgroundColor: previewColor(original) }}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-accent">
                当前选中：
                {selectedColorDisplay}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium">替换为</p>
              <div className="mt-3 flex flex-wrap gap-2" aria-label="预设颜色">
                {palette.map(swatch => (
                  <button
                    key={swatch}
                    type="button"
                    disabled={!selectedColor}
                    onClick={() => updateSelectedColor(swatch)}
                    title={swatch}
                    aria-label={`选择颜色 ${swatch}`}
                    className={`h-8 w-8 rounded-md border disabled:cursor-not-allowed disabled:opacity-40 ${selectedColor && colors[selectedColor] === swatch ? 'ring-2 ring-accent ring-offset-2' : 'border-line'}`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-ink-secondary">
                  自定义
                  <input
                    type="color"
                    value={selectedColorInput}
                    disabled={!selectedColor}
                    onChange={event => updateSelectedColor(event.target.value)}
                    aria-label="自定义颜色"
                    className="h-8 w-10 cursor-pointer rounded border border-line bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  <span className="font-mono text-xs">
                    {selectedColor ? (colors[selectedColor] ?? '原始颜色') : '未选择'}
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!selectedColor}
                  onClick={() =>
                    selectedColor &&
                    setColors(current => {
                      const next = { ...current }
                      delete next[selectedColor]
                      return next
                    })
                  }
                  className="text-xs text-accent hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                >
                  恢复原色
                </button>
              </div>
            </div>
            <label className="block text-sm font-medium">
              <span className="mb-2 block">导出尺寸</span>
              <select
                value={size}
                onChange={event => setSize(Number(event.target.value))}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 outline-none focus:border-accent"
              >
                {sizes.map(value => (
                  <option key={value} value={value}>
                    {value} × {value} px
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs leading-5 text-ink-muted">
              编辑会应用到下载和复制的文件；源文件保留原样。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-line bg-canvas px-5 py-4 sm:grid-cols-4 sm:px-6">
          <button
            type="button"
            onClick={() => void saveSvg()}
            disabled={!source}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2.5 text-sm font-medium text-white transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Download className="h-4 w-4 shrink-0" />
            下载 SVG
          </button>
          <button
            type="button"
            onClick={() => void savePng()}
            disabled={!source}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <FileImage className="h-4 w-4 shrink-0 text-ink-muted" />
            下载 PNG
          </button>
          <button
            type="button"
            onClick={() => void copyCode()}
            disabled={!source}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {copied ? (
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Copy className="h-4 w-4 shrink-0 text-ink-muted" />
            )}
            {copied ? '已复制' : '复制 SVG 代码'}
          </button>
          <button
            type="button"
            onClick={() => void saveSvg(true)}
            disabled={!source}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <FileDown className="h-4 w-4 shrink-0 text-ink-muted" />
            下载源文件
          </button>
        </div>
      </section>
    </div>,
    document.body
  )
}
