import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { IconSource } from '../api/iconSources'
import { favoriteIconSource, iconSources, listAllFavoriteIcons } from '../api/iconSources'
import type { IconItem } from '../models/IconSource'
import type { SvgGroup } from '../models/AppModel'
import { copySvgText } from '../api/localFiles'
import { useAppStore } from '../stores/useAppStore'
import { usePageSizes } from '../utils/appSettings'

const FAVORITES = '__favorites'
const favoriteLibraries = [iconSources.lucide, iconSources.tabler, iconSources.phosphor, iconSources.heroicons, iconSources.bootstrap, iconSources.remix, iconSources.fluent, iconSources.carbon, iconSources.iconoir, iconSources.material, iconSources.mdi, iconSources.ionicons, iconSources.octicons, iconSources.solar]

export function useIconSourceViewModel(source: IconSource) {
  const [params, setParams] = useSearchParams()
  const { addToast } = useAppStore()
  const sizes = usePageSizes()
  const query = params.get('q') ?? ''
  const rawPage = Number(params.get('p'))
  const urlPage = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const favoriteLibrary =
    source.id === 'favorites'
      ? favoriteLibraries.find(library => library.id === params.get('tab'))
      : undefined
  const requestedTab = params.get(source.groups ? 'tab' : 'style')
  const initialTab = source.groups
    ? source.id === 'favorites'
      ? requestedTab === 'groups' || requestedTab === 'svgs' || requestedTab === 'all'
        ? requestedTab
        : (favoriteLibrary?.id ?? 'all')
      : requestedTab === 'groups'
        ? 'groups'
        : 'svgs'
    : source.styles.some(style => style.id === requestedTab)
      ? requestedTab!
      : (source.styles.find(style => style.id === source.defaultStyle)?.id ?? source.styles[0]?.id ?? source.defaultStyle!)
  const [favorites, setFavorites] = useState(false)
  const [favoritesPage, setFavoritesPage] = useState(1)
  const tab = favorites ? FAVORITES : initialTab
  const page = favorites ? favoritesPage : urlPage
  const [icons, setIcons] = useState<IconItem[]>([])
  const [iconTotal, setIconTotal] = useState(0)
  const [unavailableSources, setUnavailableSources] = useState<string[]>([])
  const [svgTotal, setSvgTotal] = useState(0)
  const [svgTotalQuery, setSvgTotalQuery] = useState<string>()
  const [allTotal, setAllTotal] = useState<number | undefined>()
  const [favoriteLibraryTotals, setFavoriteLibraryTotals] = useState<Record<string, number>>()
  const [libraryCounts, setLibraryCounts] = useState<{
    styles: Record<string, number>
    favorites: number
  }>()
  const [groups, setGroups] = useState<SvgGroup[]>([])
  const [groupTotal, setGroupTotal] = useState<number>()
  const [groupTotalQuery, setGroupTotalQuery] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null)
  const loadedKeyRef = useRef<string | null>(null)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const requestVersion = useRef(0)
  const excludedCatalogSources = useRef<string[]>([])
  const copyTimeout = useRef<number | undefined>(undefined)
  const [revision, setRevision] = useState(0)
  const currentKey = JSON.stringify([
    source.id,
    query,
    page,
    tab,
    initialTab,
    sizes.icons,
    sizes.groups,
  ])
  const listError = !loading && errorKey === currentKey && loadedKey !== currentKey
  const listLoading = loading || (loadedKey !== currentKey && !listError)
  const canInteract = !loading && loadedKey === currentKey

  useEffect(() => () => window.clearTimeout(copyTimeout.current), [])
  useEffect(() => {
    const version = ++requestVersion.current
    let active = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    const isGroups = tab === 'groups'
    const listOptions = {
      query,
      page: isGroups ? 1 : page,
      pageSize: sizes.icons,
      style: initialTab,
      favoritesOnly: favorites,
      excludedSourceIds: source.id === 'catalog' ? excludedCatalogSources.current : undefined,
    }
    const allResult =
      source.id === 'favorites'
        ? listAllFavoriteIcons({ ...listOptions, page: tab === 'all' ? page : 1 })
        : undefined
    void Promise.all([
      tab === 'all' && allResult
        ? allResult
        : favoriteLibrary
          ? favoriteLibrary.listIcons({ ...listOptions, favoritesOnly: true })
          : source.listIcons(listOptions),
      favoriteLibrary
        ? source.groups?.list(query, 1).catch(() => undefined)
        : source.groups?.list(query, isGroups ? page : 1),
      allResult?.catch(() => undefined),
      source.getTabCounts?.(query),
    ])
      .then(([iconResult, groupResult, allResult, tabCounts]) => {
        if (!active || version !== requestVersion.current) return
        if (source.id === 'catalog' && 'unavailableSourceIds' in iconResult) {
          excludedCatalogSources.current = iconResult.unavailableSourceIds ?? []
        }
        const lastPage = isGroups
          ? Math.max(1, Math.ceil((groupResult?.total ?? 0) / sizes.groups))
          : Math.max(1, Math.ceil(iconResult.total / sizes.icons))
        if (!favorites && page > lastPage) {
          setParams(
            previous => {
              previous.set('p', String(lastPage))
              return previous
            },
            { replace: true }
          )
          return
        }
        setIcons(iconResult.items)
        setUnavailableSources(
          'unavailableSources' in iconResult ? (iconResult.unavailableSources ?? []) : []
        )
        setIconTotal(iconResult.total)
        setAllTotal(allResult?.total)
        setFavoriteLibraryTotals(allResult?.sourceTotals)
        setLibraryCounts(tabCounts)
        if (!favoriteLibrary || allResult) {
          setSvgTotal(
            favoriteLibrary
              ? allResult!.svgTotal
              : 'svgTotal' in iconResult && typeof iconResult.svgTotal === 'number'
                ? iconResult.svgTotal
                : iconResult.total
          )
          setSvgTotalQuery(query)
        }
        if (groupResult) {
          setGroups(groupResult.items)
          setGroupTotal(groupResult.total)
          setGroupTotalQuery(query)
        } else if (!favoriteLibrary) {
          setGroups([])
          setGroupTotal(0)
        }
        loadedKeyRef.current = currentKey
        setLoadedKey(currentKey)
        setLoadedQuery(query)
        setErrorKey(null)
      })
      .catch(() => {
        if (active && version === requestVersion.current) {
          setErrorKey(currentKey)
          if (loadedKeyRef.current === currentKey) addToast('图库刷新失败', 'error')
        }
      })
      .finally(() => {
        if (active && version === requestVersion.current) setLoading(false)
      })
    return () => {
      active = false
      requestVersion.current = version + 1
    }
  }, [
    source,
    favoriteLibrary,
    query,
    page,
    sizes.icons,
    sizes.groups,
    tab,
    initialTab,
    favorites,
    revision,
    addToast,
    currentKey,
    setParams,
  ])

  const updateQuery = useCallback(
    (next: string) => {
      setFavoritesPage(1)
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
    [setFavoritesPage, setParams]
  )
  const updatePage = useCallback(
    (next: number) => {
      if (favorites) {
        setFavoritesPage(next)
        return
      }
      setParams(previous => {
        previous.set('p', String(next))
        return previous
      })
    },
    [favorites, setFavoritesPage, setParams]
  )
  const updateTab = useCallback(
    (next: string) => {
      if (next === FAVORITES) {
        setFavoritesPage(1)
        setFavorites(true)
        return
      }
      setFavorites(false)
      setParams(
        previous => {
          if (source.groups) previous.set('tab', next)
          else if (next === source.defaultStyle) previous.delete('style')
          else previous.set('style', next)
          previous.set('p', '1')
          return previous
        },
        { replace: true }
      )
    },
    [setFavorites, setFavoritesPage, setParams, source]
  )
  const toggleFavorite = useCallback(
    async (id: string) => {
      const icon = icons.find(item => item.id === id)
      if (!icon || pendingRef.current || !canInteract) return
      pendingRef.current = true
      setPending(true)
      const version = requestVersion.current
      try {
        const iconSource = source.id === 'favorites' ? favoriteIconSource(icon) : source
        await iconSource.setFavorite(icon, !icon.favorited)
        // A list request may have captured the old favorite state before this write.
        requestVersion.current++
        setLoading(true)
        if (version + 1 !== requestVersion.current) {
          setRevision(current => current + 1)
          return
        }
        if (!source.groups) {
          setLibraryCounts(current =>
            current
              ? {
                  ...current,
                  favorites: Math.max(0, current.favorites + (icon.favorited ? -1 : 1)),
                }
              : current
          )
        }
        if ((favorites || source.id === 'favorites') && icon.favorited) {
          setIcons(current => current.filter(item => item.id !== id))
          setIconTotal(current => Math.max(0, current - 1))
          if (source.id === 'favorites')
            setAllTotal(current => (current === undefined ? undefined : Math.max(0, current - 1)))
          if (source.id === 'favorites' && favoriteIconSource(icon).id === 'favorites') {
            setSvgTotal(current => Math.max(0, current - 1))
          }
          const last = Math.max(1, Math.ceil((iconTotal - 1) / sizes.icons))
          if (page > last) updatePage(last)
          else setRevision(current => current + 1)
        } else {
          setIcons(current =>
            current.map(item => (item.id === id ? { ...item, favorited: !item.favorited } : item))
          )
          setRevision(current => current + 1)
        }
      } catch (error) {
        addToast(
          typeof error === 'string' && error.includes('收藏文件正被其他进程使用')
            ? error
            : '图标收藏操作失败',
          'error'
        )
      } finally {
        pendingRef.current = false
        setPending(false)
      }
    },
    [
      icons,
      source,
      favorites,
      tab,
      iconTotal,
      sizes.icons,
      page,
      updatePage,
      addToast,
      canInteract,
      setPending,
      setLoading,
      setRevision,
      setIcons,
      setIconTotal,
      setSvgTotal,
      setAllTotal,
      setLibraryCounts,
    ]
  )
  const toggleGroup = useCallback(
    async (id: string) => {
      if (!source.groups || !canInteract) return
      try {
        await source.groups.toggleFavorite(id)
        setRevision(current => current + 1)
      } catch {
        addToast('分组收藏操作失败', 'error')
      }
    },
    [source, addToast, canInteract, setRevision]
  )
  const copy = useCallback(
    async (id: string) => {
      const icon = icons.find(item => item.id === id)
      if (!icon) return
      try {
        await copySvgText(await icon.readPreview())
        setCopiedId(id)
        window.clearTimeout(copyTimeout.current)
        copyTimeout.current = window.setTimeout(() => setCopiedId(null), 2000)
        addToast('SVG 代码已复制', 'success')
      } catch {
        addToast('复制失败', 'error')
      }
    },
    [icons, addToast, setCopiedId]
  )
  const total = tab === 'groups' ? (groupTotal ?? 0) : iconTotal
  const pageSize = tab === 'groups' ? sizes.groups : sizes.icons
  const tabs =
    source.id === 'catalog'
      ? []
      : source.groups
        ? [
            ...(source.id === 'favorites' ? [{ key: 'all', label: 'All', count: allTotal }] : []),
            {
              key: 'svgs',
              label: source.id === 'favorites' ? 'Svghub·图标' : '图标',
              count: svgTotalQuery === query ? svgTotal : undefined,
            },
            {
              key: 'groups',
              label: source.id === 'favorites' ? 'Svghub·分组' : '分组',
              count: groupTotalQuery === query ? groupTotal : undefined,
            },
            ...(source.id === 'favorites'
              ? favoriteLibraries.map(library => ({
                  key: library.id,
                  label: library.name.replace(/ Icons$/, ''),
                  count: favoriteLibraryTotals?.[library.id],
                }))
              : []),
          ]
        : [
            ...source.styles.map(style => ({
              key: style.id,
              label: style.label,
              count: libraryCounts?.styles[style.id],
            })),
          ]
  return {
    state: {
      query,
      page,
      tab,
      tabs,
      icons,
      unavailableSources,
      groups,
      total,
      totalPages: Math.ceil(total / pageSize),
      loading: listLoading,
      searchLoading: listLoading && loadedQuery !== null && loadedQuery !== query,
      error: listError,
      copiedId,
      pending,
    },
    actions: {
      updateQuery,
      updatePage,
      updateTab,
      toggleFavorite,
      toggleGroup,
      copy,
      retry: () => {
        requestVersion.current++
        if (source.id === 'catalog') excludedCatalogSources.current = []
        setLoading(true)
        setRevision(current => current + 1)
      },
    },
  }
}
