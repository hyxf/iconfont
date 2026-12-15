import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAppStore } from '../stores/useAppStore'
import {
  getIconLibrary,
  listLibraryIcons,
  readLibraryIcon,
  saveLibraryIconFavorite,
} from '../api/iconLibraries'
import { copySvgText, saveBlob } from '../api/localFiles'
import type { LibraryIcon, IconLibraryId } from '../api/iconLibraries'
import { usePageSizes } from '../utils/appSettings'

function parsePage(value: string | null) {
  const page = Number(value)
  return Number.isSafeInteger(page) && page > 0 ? page : 1
}

export function useIconLibraryViewModel(libraryId: IconLibraryId, favoritesOnly = false) {
  const [params, setParams] = useSearchParams()
  const definition = getIconLibrary(libraryId)!
  const pageSizes = usePageSizes()
  const [favoritesPage, setFavoritesPage] = useState(1)
  const page = favoritesOnly ? favoritesPage : parsePage(params.get('p'))
  const query = params.get('q') ?? ''
  const requestedStyle = params.get('style')
  const style = definition.styles.some(item => item.id === requestedStyle)
    ? requestedStyle!
    : definition.defaultStyle
  const { addToast } = useAppStore()
  const [items, setItems] = useState<LibraryIcon[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [favoritePending, setFavoritePending] = useState(false)
  const requestVersion = useRef(0)
  const copiedTimeout = useRef<number | undefined>(undefined)
  const favoritePendingRef = useRef(false)

  useEffect(() => () => window.clearTimeout(copiedTimeout.current), [])

  useEffect(() => {
    const version = ++requestVersion.current
    let active = true
    // Loading follows the current query, including its first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    void listLibraryIcons(libraryId, {
      query,
      style,
      page,
      pageSize: pageSizes.icons,
      favoritesOnly,
    })
      .then(result => {
        if (!active || version !== requestVersion.current) return
        setItems(result.items)
        setTotal(result.total)
      })
      .catch(() => {
        if (active && version === requestVersion.current) addToast('图库加载失败', 'error')
      })
      .finally(() => {
        if (active && version === requestVersion.current) setLoading(false)
      })
    return () => {
      active = false
      requestVersion.current = version + 1
    }
  }, [addToast, favoritesOnly, libraryId, page, pageSizes.icons, query, style])

  const updateQuery = useCallback(
    (next: string) => {
      setParams(
        previous => {
          if (next) previous.set('q', next)
          else previous.delete('q')
          previous.set('p', '1')
          return previous
        },
        { replace: true }
      )
    },
    [setParams]
  )

  const updatePage = useCallback(
    (next: number) => {
      if (favoritesOnly) {
        setFavoritesPage(next)
        return
      }
      setParams(previous => {
        previous.set('p', String(next))
        return previous
      })
    },
    [favoritesOnly, setFavoritesPage, setParams]
  )

  const updateStyle = useCallback(
    (next: string) => {
      setParams(
        previous => {
          if (next === definition.defaultStyle) previous.delete('style')
          else previous.set('style', next)
          previous.delete('favorites')
          previous.set('p', '1')
          return previous
        },
        { replace: true }
      )
    },
    [definition.defaultStyle, setParams]
  )

  const toggleFavorite = useCallback(
    async (icon: LibraryIcon) => {
      if (favoritePendingRef.current) return
      favoritePendingRef.current = true
      setFavoritePending(true)
      const version = requestVersion.current
      try {
        await saveLibraryIconFavorite(icon, !icon.favorited)
        if (version !== requestVersion.current) return
        if (favoritesOnly && icon.favorited) {
          setItems(current => current.filter(item => item.id !== icon.id))
          setTotal(current => Math.max(0, current - 1))
          const lastPage = Math.max(1, Math.ceil(Math.max(0, total - 1) / pageSizes.icons))
          if (page > lastPage) {
            if (favoritesOnly) setFavoritesPage(lastPage)
            else {
              setParams(
                previous => {
                  previous.set('p', String(lastPage))
                  return previous
                },
                { replace: true }
              )
            }
          }
        } else {
          setItems(current =>
            current.map(item =>
              item.id === icon.id ? { ...item, favorited: !item.favorited } : item
            )
          )
        }
      } catch {
        addToast('图标收藏操作失败', 'error')
      } finally {
        favoritePendingRef.current = false
        setFavoritePending(false)
      }
    },
    [addToast, favoritesOnly, page, pageSizes.icons, setFavoritesPage, setParams, total]
  )

  const copyIcon = useCallback(
    async (icon: LibraryIcon) => {
      try {
        await copySvgText(await readLibraryIcon(icon))
        setCopiedId(icon.id)
        window.clearTimeout(copiedTimeout.current)
        copiedTimeout.current = window.setTimeout(() => setCopiedId(null), 2000)
        addToast('SVG 代码已复制', 'success')
      } catch {
        addToast('复制 SVG 失败', 'error')
      }
    },
    [addToast]
  )

  const downloadIcon = useCallback(
    async (icon: LibraryIcon) => {
      try {
        const content = await readLibraryIcon(icon)
        await saveBlob(new Blob([content], { type: 'image/svg+xml' }), `${icon.name}.svg`)
      } catch {
        addToast('SVG 下载失败', 'error')
      }
    },
    [addToast]
  )

  const totalPages = Math.ceil(total / pageSizes.icons)
  const pageData = useMemo(
    () => ({ items, total, totalPages, safePage: page }),
    [items, page, total, totalPages]
  )

  return {
    state: { query, page, style, loading, pageData, copiedId, favoritePending },
    actions: { updateQuery, updatePage, updateStyle, toggleFavorite, copyIcon, downloadIcon },
  }
}
