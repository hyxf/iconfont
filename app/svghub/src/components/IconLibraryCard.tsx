import type { LibraryIcon } from '../api/iconLibraries'
import { getIconLibrary, iconAssetUrl } from '../api/iconLibraries'
import SvgCard from './SvgCard'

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
}: Props) {
  return (
    <SvgCard
      svg={{
        id: icon.id,
        sourceId: 0,
        collectionSourceId: 0,
        groupId: '',
        name: icon.name,
        showSvgPath: '',
        originSvgPath: '',
        isFavorite: Number(icon.favorited),
        favorited: icon.favorited,
      }}
      assetUrl={iconAssetUrl(icon)}
      sourceLabel={`${getIconLibrary(icon.libraryId)?.name ?? icon.libraryId} · ${icon.styleLabel}`}
      isCopied={copied}
      searchQuery={query}
      favoritePending={favoritePending}
      onToggleFav={() => onToggleFavorite(icon)}
      onCopy={() => onCopy(icon)}
    />
  )
}
