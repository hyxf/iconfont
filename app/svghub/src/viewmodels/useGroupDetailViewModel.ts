import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams } from 'react-router'
import { useAppStore } from '../stores/useAppStore'
import { LogicProcessor } from '../utils/logicProcessor'
import { SvgApi } from '../api'
import { useBaseList } from './useBaseList'
import { useSvgClipboard } from './useSvgClipboard'
import type { RawDbCollection, RawDbIcon } from '../models/AppModel'
import { usePageSizes } from '../utils/appSettings'

export const useGroupDetailViewModel = () => {
  const { groupId } = useParams()
  const { query, page, updateQuery, updatePage } = useBaseList()
  const pageSizes = usePageSizes()
  const { addToast } = useAppStore()
  const { copiedId, copySvg } = useSvgClipboard()
  const [group, setGroup] = useState<
    (RawDbCollection & { icons: RawDbIcon[]; iconsTotal: number }) | null
  >(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const [revision, setRevision] = useState(0)
  const [loadedKey, setLoadedKey] = useState('')
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null)
  const key = JSON.stringify([groupId, page, query, pageSizes.icons])
  const currentKey = useRef(key)
  const requestVersion = useRef(0)

  const fetchData = async () => {
    if (!groupId) return
    const version = ++requestVersion.current
    setLoading(true)
    setError(false)
    try {
      const data = await SvgApi.getCollectionDetail(groupId, page, query)
      if (version !== requestVersion.current) return
      const last = Math.max(1, Math.ceil(data.iconsTotal / pageSizes.icons))
      if (page > last) {
        updatePage(last)
        return
      }
      setGroup(data)
      setLoadedKey(key)
      setLoadedQuery(query)
    } catch {
      if (version === requestVersion.current) setError(true)
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  useEffect(() => {
    currentKey.current = key
    // Loading follows the active request, including during its first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData()
    return () => {
      // Invalidate every request started for the previous parameters.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      requestVersion.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, page, query, pageSizes.icons, revision])

  const activeGroup = loadedKey === key && !error ? group : null

  const svgsData = useMemo(
    () => ({
      items: LogicProcessor.enrichSvgs(activeGroup?.icons || []).map(svg => ({
        ...svg,
        groupName: activeGroup?.name,
      })),
      total: activeGroup?.iconsTotal ?? 0,
      totalPages: Math.ceil((activeGroup?.iconsTotal ?? 0) / pageSizes.icons),
      safePage: page,
    }),
    [activeGroup, page, pageSizes.icons]
  )

  const toggleGroupFav = async (id: string) => {
    if (!activeGroup || loading || pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    requestVersion.current++
    const original = activeGroup.isFavorite
    setGroup(current =>
      current ? { ...current, isFavorite: current.isFavorite ? 0 : 1 } : current
    )
    try {
      await SvgApi.toggleCollectionFav(id)
    } catch {
      if (currentKey.current === key)
        setGroup(current => (current ? { ...current, isFavorite: original } : current))
      addToast('操作失败', 'error')
    } finally {
      pendingRef.current = false
      setPending(false)
      setRevision(current => current + 1)
    }
  }

  const toggleSvgFav = async (id: string) => {
    if (!activeGroup || loading || pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    requestVersion.current++
    const original = activeGroup.icons.find(icon => icon.id.toString() === id)?.isFavorite
    setGroup(
      current =>
        current && {
          ...current,
          icons: current.icons.map((i: RawDbIcon) =>
            i.id.toString() === id ? { ...i, isFavorite: i.isFavorite ? 0 : 1 } : i
          ),
        }
    )
    try {
      await SvgApi.toggleIconFav(id)
    } catch {
      if (currentKey.current === key)
        setGroup(
          current =>
            current && {
              ...current,
              icons: current.icons.map(icon =>
                icon.id.toString() === id ? { ...icon, isFavorite: original ?? 0 } : icon
              ),
            }
        )
      addToast('网络错误', 'error')
    } finally {
      pendingRef.current = false
      setPending(false)
      setRevision(current => current + 1)
    }
  }

  return {
    state: {
      group: activeGroup
        ? {
            ...activeGroup,
            id: activeGroup.sourceId.toString(),
            count: activeGroup.iconsTotal,
            favorited: !!activeGroup.isFavorite,
          }
        : null,
      svgsData,
      searchQuery: query,
      loading: loading || (!error && loadedKey !== key),
      searchLoading: !error && loadedQuery !== null && loadedQuery !== query,
      error,
      pending,
      copiedId,
    },
    actions: {
      updateQuery,
      updatePage,
      toggleSvgFav,
      toggleGroupFav,
      copySvg,
      retry: () => setRevision(current => current + 1),
    },
  }
}
