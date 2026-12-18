import { invoke } from '@tauri-apps/api/core'
import { getDataDirectory } from './index'
import { notifyFavoriteChanged } from './favoriteEvents'

let writes: Promise<void> = Promise.resolve()

export async function getIconLibraryFavorites(libraryId: string): Promise<string[]> {
  await getDataDirectory()
  await writes
  return invoke<string[]>('get_library_favorites', { libraryId })
}

export function setIconLibraryFavorite(
  libraryId: string,
  iconId: string,
  favorite: boolean
): Promise<void> {
  const result = writes.then(async () => {
    await getDataDirectory()
    await invoke('set_library_favorite', { libraryId, iconId, favorite })
    notifyFavoriteChanged()
  })
  writes = result.catch(() => {})
  return result
}
