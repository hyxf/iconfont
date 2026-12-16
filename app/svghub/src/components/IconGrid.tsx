import type { IconItem } from '../models/IconSource'
import SvgCard from './SvgCard'
import { useIconView } from '../utils/appSettings'

interface Props {
  icons: IconItem[]
  query: string
  copiedId: string | null
  favoritePending?: boolean
  showSource?: boolean
  showStyle?: boolean
  onToggleFavorite: (id: string) => void
  onCopy: (id: string) => void
}

export default function IconGrid({
  icons,
  query,
  copiedId,
  favoritePending,
  showSource,
  showStyle,
  onToggleFavorite,
  onCopy,
}: Props) {
  const view = useIconView()
  if (!icons.length) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">
        未找到匹配的图标
      </div>
    )
  }
  return (
    <div
      className={
        view === 'grid'
          ? 'svg-grid mb-8'
          : 'mx-1 mb-8 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'
      }
    >
      {icons.map(icon => (
        <SvgCard
          key={icon.id}
          svg={icon}
          isCopied={copiedId === icon.id}
          searchQuery={query}
          favoritePending={favoritePending}
          showSource={showSource}
          showStyle={showStyle}
          list={view === 'list'}
          onToggleFav={onToggleFavorite}
          onCopy={onCopy}
        />
      ))}
    </div>
  )
}
