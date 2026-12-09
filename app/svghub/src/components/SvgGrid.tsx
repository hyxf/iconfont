import type { SvgItem } from '../models/AppModel'
import SvgCard from './SvgCard'

interface Props {
  svgs: SvgItem[]
  query: string
  copiedId: string | null
  onToggleFavorite: (id: string) => void
  onCopy: (id: string, code: string) => void
}

export default function SvgGrid({ svgs, query, copiedId, onToggleFavorite, onCopy }: Props) {
  if (svgs.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">
        未找到匹配的图标
      </div>
    )
  }

  return (
    <div className="svg-grid mb-8">
      {svgs.map(svg => (
        <SvgCard
          key={svg.id}
          svg={svg}
          isCopied={copiedId === svg.id}
          onToggleFav={onToggleFavorite}
          onCopy={onCopy}
          searchQuery={query}
        />
      ))}
    </div>
  )
}
