import { Check, Copy, Download, Pencil, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SvgItem } from '../models/AppModel'
import { useAppStore } from '../stores/useAppStore'
import { prepareSvg } from '../utils/svgExport'
import { readSvg, saveBlob } from '../api/localFiles'
import HighlightedText from './HighlightedText'
import IconDownloadDialog from './IconDownloadDialog'

interface Props {
  svg: SvgItem
  isCopied: boolean
  onToggleFav: (id: string) => void
  onCopy: (id: string, code: string) => void
  searchQuery?: string
  assetUrl?: string
  sourceLabel?: string
  favoritePending?: boolean
}

export default function SvgCard({
  svg,
  isCopied,
  onToggleFav,
  onCopy,
  searchQuery = '',
  assetUrl,
  sourceLabel,
  favoritePending,
}: Props) {
  const [showDownload, setShowDownload] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [previewFailed, setPreviewFailed] = useState(false)
  const addToast = useAppStore(state => state.addToast)

  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    setPreviewFailed(false)
    void (
      assetUrl
        ? fetch(assetUrl).then(response => {
            if (!response.ok) throw new Error('无法读取 SVG')
            return response.text()
          })
        : readSvg(svg.showSvgPath)
    )
      .then(content => {
        if (!active) return
        objectUrl = URL.createObjectURL(
          new Blob([prepareSvg(content, 96)], { type: 'image/svg+xml' })
        )
        setPreviewUrl(objectUrl)
      })
      .catch(() => {
        if (active) {
          setPreviewUrl(undefined)
          setPreviewFailed(true)
        }
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [assetUrl, svg.showSvgPath])

  const downloadOriginal = async () => {
    setDownloading(true)
    try {
      const content = assetUrl
        ? await fetch(assetUrl).then(response => {
            if (!response.ok) throw new Error('无法读取 SVG')
            return response.text()
          })
        : await readSvg(svg.originSvgPath)
      const filename = svg.name.toLowerCase().endsWith('.svg') ? svg.name : `${svg.name}.svg`
      if (await saveBlob(new Blob([content], { type: 'image/svg+xml' }), filename)) {
        addToast('已保存原始 SVG', 'success')
      }
    } catch {
      addToast('原始 SVG 下载失败', 'error')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <>
      <article className="svg-card group/card relative">
        <button
          type="button"
          disabled={favoritePending}
          onClick={() => onToggleFav(svg.id)}
          aria-label={svg.favorited ? '取消收藏' : '收藏图标'}
          aria-pressed={svg.favorited}
          title={svg.favorited ? '取消收藏' : '收藏图标'}
          className={`absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-line-subtle bg-white transition-colors hover:bg-canvas ${
            svg.favorited ? 'text-accent' : 'text-ink-muted hover:text-accent'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${svg.favorited ? 'fill-current' : ''}`} />
        </button>

        <div
          className="svg-artboard relative aspect-square overflow-hidden bg-artboard"
          onDoubleClick={() => setShowDownload(true)}
          title="双击编辑 SVG"
        >
          {previewUrl && (
            <img
              src={previewUrl}
              alt={svg.name}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-contain p-5"
            />
          )}
          {previewFailed && (
            <span className="absolute inset-0 flex items-center justify-center text-xs text-ink-muted">
              预览不可用
            </span>
          )}
        </div>

        <div className="border-t border-line-subtle px-2 pt-1.5 pb-1.5">
          <span
            className="block truncate text-center text-xs font-medium leading-4 text-ink-secondary"
            title={svg.name}
          >
            <HighlightedText text={svg.name.replace(/\.svg$/i, '')} query={searchQuery} />
          </span>
          <div className="mt-1 flex h-6 items-center justify-center gap-1">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void downloadOriginal()}
              aria-label={downloading ? '正在下载 SVG' : '下载 SVG'}
              title={downloading ? '正在下载' : '下载 SVG'}
              className="flex h-6 w-6 items-center justify-center rounded text-ink-muted transition-colors hover:bg-canvas hover:text-accent disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onCopy(svg.id, svg.showSvgPath)}
              aria-label={isCopied ? '已复制 SVG 代码' : '复制 SVG 代码'}
              title={isCopied ? '已复制' : '复制 SVG 代码'}
              className={`flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-canvas ${isCopied ? 'text-accent' : 'text-ink-muted hover:text-accent'}`}
            >
              {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowDownload(true)}
              aria-label="编辑 SVG"
              title="编辑 SVG"
              className="flex h-6 w-6 items-center justify-center rounded text-ink-muted transition-colors hover:bg-canvas hover:text-accent"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </article>

      {showDownload && (
        <IconDownloadDialog
          svg={svg}
          onClose={() => setShowDownload(false)}
          onToggleFavorite={onToggleFav}
          assetUrl={assetUrl}
          sourceLabel={sourceLabel}
        />
      )}
    </>
  )
}
