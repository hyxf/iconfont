import { SvgApi } from '../api'
import type { ToastMessage } from '../stores/useAppStore'

export const createFavoriteActions = (
  refreshData: () => Promise<void>,
  addToast: (message: string, type?: ToastMessage['type']) => void
) => {
  const toggleFavorite = async (
    id: string,
    toggle: (id: string) => Promise<unknown>,
    errorMessage: string
  ) => {
    try {
      await toggle(id)
      await refreshData()
    } catch {
      addToast(errorMessage, 'error')
    }
  }

  return {
    toggleGroupFav: (id: string) =>
      toggleFavorite(id, SvgApi.toggleCollectionFav, '分组收藏操作失败'),
    toggleSvgFav: (id: string) => toggleFavorite(id, SvgApi.toggleIconFav, '图标收藏操作失败'),
  }
}
