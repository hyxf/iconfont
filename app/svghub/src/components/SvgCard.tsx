import { Check, Copy, Pencil, Save, Star } from 'lucide-react'
import { useState } from 'react'
import type { IconItem } from '../models/IconSource'
import { useIconCardViewModel } from '../viewmodels/useIconCardViewModel'
import HighlightedText from './HighlightedText'
import IconDownloadDialog from './IconDownloadDialog'

interface Props {
  svg: IconItem
  isCopied: boolean
  onToggleFav: (id: string) => void
  onCopy: (id: string) => void
  searchQuery?: string
  favoritePending?: boolean
  showSource?: boolean
  showStyle?: boolean
  list?: boolean
}

export default function SvgCard({
  svg,
  isCopied,
  onToggleFav,
  onCopy,
  searchQuery = '',
  favoritePending,
  showSource,
  showStyle,
  list = false,
}: Props) {
  const [showDownload, setShowDownload] = useState(false)
  const { saving, previewUrl, previewFailed, setPreviewFailed, saveOriginal } =
    useIconCardViewModel(svg)
  const details = [
    (showSource || list) && (svg.sourceName ?? svg.sourceLabel),
    (showStyle || list) && svg.styleLabel,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <article
        className={
          list
            ? 'svg-card-list group/card relative flex min-w-0 items-center gap-3 overflow-hidden rounded-lg border border-line bg-surface px-3 py-3'
            : 'svg-card group/card relative'
        }
      >
        <button
          type="button"
          disabled={favoritePending}
          onClick={() => onToggleFav(svg.id)}
          aria-label={svg.favorited ? '取消收藏' : '收藏图标'}
          aria-pressed={svg.favorited}
          title={svg.favorited ? '取消收藏' : '收藏图标'}
          className={`${list ? 'order-3 shrink-0' : 'absolute right-2 top-2 z-10'} flex h-7 w-7 items-center justify-center rounded-md border border-line-subtle bg-white transition-colors hover:bg-canvas ${
            svg.favorited ? 'text-accent' : 'text-ink-muted hover:text-accent'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${svg.favorited ? 'fill-current' : ''}`} />
        </button>

        <div
          className={
            list
              ? 'svg-artboard relative h-16 w-16 shrink-0 overflow-hidden rounded bg-artboard'
              : 'svg-artboard relative aspect-square overflow-hidden bg-artboard'
          }
          onDoubleClick={() => setShowDownload(true)}
          title="双击编辑 SVG"
        >
          {previewUrl && !previewFailed && (
            <img
              src={previewUrl}
              alt={svg.name}
              loading="lazy"
              onError={() => setPreviewFailed(true)}
              className={
                list
                  ? 'absolute inset-0 h-full w-full object-contain p-2'
                  : 'absolute inset-0 h-full w-full object-contain p-5'
              }
            />
          )}
          {previewFailed && (
            <span className="absolute inset-0 flex items-center justify-center text-xs text-ink-muted">
              预览不可用
            </span>
          )}
        </div>

        <div
          className={
            list
              ? 'flex min-w-0 flex-1 items-center gap-3'
              : 'border-t border-line-subtle px-2 pt-1.5 pb-1.5'
          }
        >
          <div className={list ? 'min-w-0 flex-1 space-y-1' : ''}>
            <span
              className={`block truncate text-sm leading-5 font-medium text-ink-secondary ${list ? 'text-left' : 'text-center'}`}
              title={svg.name}
            >
              <HighlightedText text={svg.name.replace(/\.svg$/i, '')} query={searchQuery} />
            </span>
            {details && (
              <span
                className={`block truncate text-xs text-ink-muted ${list ? 'text-left' : 'text-center'}`}
                title={details}
              >
                {details}
              </span>
            )}
          </div>
          <div
            className={
              list
                ? 'svg-card-list-actions flex h-6 shrink-0 items-center gap-1'
                : 'mt-1 flex h-6 items-center justify-center gap-1'
            }
          >
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveOriginal()}
              aria-label={saving ? '正在保存 SVG' : '保存 SVG'}
              title={saving ? '正在保存' : '保存 SVG'}
              className="flex h-6 w-6 items-center justify-center rounded text-ink-muted transition-colors hover:bg-canvas hover:text-accent disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onCopy(svg.id)}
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
        />
      )}
    </>
  )
}
