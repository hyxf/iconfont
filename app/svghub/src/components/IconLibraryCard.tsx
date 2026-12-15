import { Check, Copy, Download, Star } from 'lucide-react'
import type { LibraryIcon } from '../api/iconLibraries'
import { iconAssetUrl } from '../api/iconLibraries'
import HighlightedText from './HighlightedText'

interface Props {
  icon: LibraryIcon
  query: string
  copied: boolean
  favoritePending: boolean
  onToggleFavorite: (icon: LibraryIcon) => void
  onCopy: (icon: LibraryIcon) => void
  onDownload: (icon: LibraryIcon) => void
}

export default function IconLibraryCard({
  icon,
  query,
  copied,
  favoritePending,
  onToggleFavorite,
  onCopy,
  onDownload,
}: Props) {
  return (
    <article className="svg-card group/card relative">
      <button
        type="button"
        disabled={favoritePending}
        onClick={() => onToggleFavorite(icon)}
        aria-label={icon.favorited ? '取消收藏' : '收藏图标'}
        aria-pressed={icon.favorited}
        title={icon.favorited ? '取消收藏' : '收藏图标'}
        className={`absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-line-subtle bg-white transition-colors hover:bg-canvas ${
          icon.favorited ? 'text-accent' : 'text-ink-muted hover:text-accent'
        } disabled:cursor-wait disabled:opacity-60`}
      >
        <Star className={`h-3.5 w-3.5 ${icon.favorited ? 'fill-current' : ''}`} />
      </button>

      <div className="svg-artboard relative aspect-square overflow-hidden bg-artboard">
        <img
          src={iconAssetUrl(icon)}
          alt={icon.name}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-contain p-5"
        />
      </div>

      <div className="border-t border-line-subtle px-2 pt-1.5 pb-1.5">
        <span
          className="block truncate text-center text-xs font-medium leading-4 text-ink-secondary"
          title={`${icon.name} · ${icon.styleLabel}`}
        >
          <HighlightedText text={icon.name} query={query} />
        </span>
        <div className="mt-1 flex h-6 items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => onDownload(icon)}
            aria-label="下载 SVG"
            title="下载 SVG"
            className="flex h-6 w-6 items-center justify-center rounded text-ink-muted transition-colors hover:bg-canvas hover:text-accent"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onCopy(icon)}
            aria-label={copied ? '已复制 SVG 代码' : '复制 SVG 代码'}
            title={copied ? '已复制' : '复制 SVG 代码'}
            className={`flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-canvas ${copied ? 'text-accent' : 'text-ink-muted hover:text-accent'}`}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </article>
  )
}
