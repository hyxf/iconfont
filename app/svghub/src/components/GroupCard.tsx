import { Folder, Star, ArrowUpRight } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import type { SvgGroup } from '../models/AppModel'
import HighlightedText from './HighlightedText'

interface Props {
  group: SvgGroup
  onToggleFav: (id: string) => void
  searchQuery?: string
}

export default function GroupCard({ group, onToggleFav, searchQuery = '' }: Props) {
  const location = useLocation()
  const returnTo = `${location.pathname}${location.search}`
  return (
    <article className="group/card relative flex min-h-[90px] min-w-0 items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:border-line-strong">
      <Link
        to={{ pathname: `/groups/${group.id}`, search: `?${new URLSearchParams({ returnTo })}` }}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Folder
          className="h-[18px] w-[18px] shrink-0 text-ink-muted transition-colors group-hover/card:text-accent"
          strokeWidth={1.5}
        />
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 truncate text-sm font-medium text-ink-secondary">
            <HighlightedText text={group.name} query={searchQuery} />
          </h3>
          <p className="whitespace-nowrap text-xs tabular-nums text-ink-muted">
            {group.count.toLocaleString()} 个图标
          </p>
        </div>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover/card:text-accent" />
      </Link>
      <div className="shrink-0">
        <button
          type="button"
          onClick={() => onToggleFav(group.id)}
          aria-label={group.favorited ? '取消收藏分组' : '收藏分组'}
          aria-pressed={group.favorited}
          className={`flex h-7 w-7 items-center justify-center rounded-md border border-line-subtle bg-white transition-colors hover:bg-canvas ${group.favorited ? 'text-accent' : 'text-ink-muted hover:text-accent'}`}
          title={group.favorited ? '取消收藏' : '收藏分组'}
        >
          <Star className={`h-3.5 w-3.5 ${group.favorited ? 'fill-current' : ''}`} />
        </button>
      </div>
    </article>
  )
}
