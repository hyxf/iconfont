import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useAppStore } from '../stores/useAppStore'
import { LogicProcessor } from '../utils/logicProcessor'
import { SvgApi } from '../api'
import { useBaseList } from './useBaseList'
import { createFavoriteActions } from './useFavoriteActions'
import { useSvgClipboard } from './useSvgClipboard'
import type { RawDbCollection, RawDbIcon } from '../models/AppModel'
import { usePageSizes } from '../utils/appSettings'

export const useFavoritesViewModel = () => {
  const { query, page, tab, updateQuery, updatePage, updateTab } = useBaseList()
  const pageSizes = usePageSizes()
  const { addToast } = useAppStore()
  const { copiedId, copySvg } = useSvgClipboard()

  const [groupsRes, setGroupsRes] = useState<{ items: RawDbCollection[]; total: number }>({
    items: [],
    total: 0,
  })
  const [iconsRes, setIconsRes] = useState<{ items: RawDbIcon[]; total: number }>({
    items: [],
    total: 0,
  })
  const [loading, setLoading] = useState(false)
  const requestVersion = useRef(0)

  const fetchData = async () => {
    const version = ++requestVersion.current
    setLoading(true)
    try {
      const [gData, iData] = await Promise.all([
        SvgApi.getCollections(query, tab === 'groups' ? page : 1, true),
        SvgApi.searchIcons(query, tab === 'svgs' ? page : 1, true),
      ])
      if (version !== requestVersion.current) return
      setGroupsRes(gData)
      setIconsRes(iData)
    } catch {
      if (version === requestVersion.current) addToast('加载收藏夹失败', 'error')
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  useEffect(() => {
    // Loading follows the active request, including during its first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchData()
    return () => {
      // Invalidate every request started for the previous parameters.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      requestVersion.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, page, tab, pageSizes])

  const groupsData = useMemo(() => {
    const enriched = LogicProcessor.enrichGroups(groupsRes.items)
    return {
      ...groupsRes,
      items: enriched,
      totalPages: Math.ceil(groupsRes.total / pageSizes.groups),
      safePage: page,
    }
  }, [groupsRes, page, pageSizes.groups])

  const svgsData = useMemo(() => {
    const enriched = LogicProcessor.enrichSvgs(iconsRes.items)
    return {
      ...iconsRes,
      items: enriched,
      totalPages: Math.ceil(iconsRes.total / pageSizes.icons),
      safePage: page,
    }
  }, [iconsRes, page, pageSizes.icons])
  const latestFetch = useRef(fetchData)
  useEffect(() => {
    latestFetch.current = fetchData
  })
  const refreshLatest = useCallback(() => latestFetch.current(), [])

  return {
    state: {
      activeTab: tab,
      searchQuery: query,
      groupsData,
      svgsData,
      loading,
      totalGroupsCount: groupsData.total,
      totalSvgsCount: svgsData.total,
      filteredGroupsCount: groupsData.total,
      filteredSvgsCount: svgsData.total,
      copiedId,
    },
    actions: {
      updateQuery,
      updatePage,
      updateTab,
      toggleGroupFav: (id: string) =>
        createFavoriteActions(refreshLatest, addToast).toggleGroupFav(id),
      toggleSvgFav: (id: string) => createFavoriteActions(refreshLatest, addToast).toggleSvgFav(id),
      copySvg,
    },
  }
}
