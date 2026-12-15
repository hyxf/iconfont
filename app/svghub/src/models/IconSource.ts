import type { SvgItem } from './AppModel'
import type { LibraryIcon } from '../api/iconLibraries'
import { getIconLibrary, iconAssetUrl, readLibraryIcon } from '../api/iconLibraries'
import { readSvg } from '../api/localFiles'

/** The display and file operations required by the shared icon UI. */
export interface IconItem {
  id: string
  name: string
  favorited: boolean
  sourceLabel: string
  groupId?: string
  previewUrl?: string
  readPreview: () => Promise<string>
  readOriginal: () => Promise<string>
}

export function adaptSvgIcon(svg: SvgItem): IconItem {
  return {
    id: svg.id,
    name: svg.name,
    favorited: svg.favorited,
    sourceLabel: svg.groupName || `分组 ${svg.collectionSourceId}`,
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
    previewUrl: iconAssetUrl(icon),
    readPreview: () => readLibraryIcon(icon),
    readOriginal: () => readLibraryIcon(icon),
  }
}
