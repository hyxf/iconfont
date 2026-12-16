import type { SvgItem } from '../models/AppModel'
import type { IconItem } from '../models/IconSource'
import type { LibraryIcon } from '../api/iconLibraries'
import { getIconLibrary, iconAssetUrl, readLibraryIcon } from '../api/iconLibraries'
import { readSvg } from '../api/localFiles'

export function adaptSvgIcon(svg: SvgItem): IconItem {
  return {
    id: svg.id,
    name: svg.name,
    favorited: svg.favorited,
    sourceLabel: svg.groupName || `分组 ${svg.collectionSourceId}`,
    sourceName: 'SVG Hub',
    groupId: String(svg.collectionSourceId),
    readPreview: () => readSvg(svg.showSvgPath),
    readOriginal: () => readSvg(svg.originSvgPath),
  }
}

export function adaptLibraryIcon(icon: LibraryIcon): IconItem {
  return {
    id: icon.id,
    name: icon.name,
    favorited: icon.favorited,
    sourceLabel: `${getIconLibrary(icon.libraryId)?.name ?? icon.libraryId} · ${icon.styleLabel}`,
    sourceName: getIconLibrary(icon.libraryId)?.name ?? icon.libraryId,
    styleLabel: icon.styleLabel,
    previewUrl: iconAssetUrl(icon),
    readPreview: () => readLibraryIcon(icon),
    readOriginal: () => readLibraryIcon(icon),
  }
}
