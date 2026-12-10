import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useAppStore } from '../stores/useAppStore'
import { LogicProcessor, type PaginatedResult } from '../utils/logicProcessor'
import { SvgApi } from '../api'
import { useBaseList } from './useBaseList'
import { createFavoriteActions } from './useFavoriteActions'
import { useSvgClipboard } from './useSvgClipboard'
import type { SvgGroup, SvgItem, RawDbCollection, RawDbIcon } from '../models/AppModel'
import { usePageSizes } from '../utils/appSettings'

export const useGroupsViewModel = () => {
  const { query, page, tab, updateQuery, updatePage, updateTab } = useBaseList()
  const pageSizes = usePageSizes()
  const { addToast } = useAppStore()
  const { copiedId, copySvg } = useSvgClipboard()

  const [dbGroups, setDbGroups] = useState<RawDbCollection[]>([])
  const [dbIcons, setDbIcons] = useState<RawDbIcon[]>([])
  const [loading, setLoading] = useState(false)
  const requestVersion = useRef(0)
  const [totalGroups, setTotalGroups] = useState(0)
  const [totalIcons, setTotalIcons] = useState(0)

  const fetchData = async () => {
    const version = ++requestVersion.current
    setLoading(true)
    try {
      const [gRes, iRes] = await Promise.all([
        SvgApi.getCollections(query, tab === 'groups' ? page : 1),
        SvgApi.searchIcons(query, tab === 'svgs' ? page : 1),
      ])
      if (version !== requestVersion.current) return
      setDbGroups(gRes.items)
      setTotalGroups(gRes.total)
      setDbIcons(iRes.items)
      setTotalIcons(iRes.total)
    } catch {
      if (version === requestVersion.current) addToast('数据同步失败', 'error')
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

  const groupsData = useMemo(
    (): PaginatedResult<SvgGroup> => ({
      items: LogicProcessor.enrichGroups(dbGroups, dbIcons),
      total: totalGroups,
      totalPages: Math.ceil(totalGroups / pageSizes.groups),
      safePage: page,
    }),
    [dbGroups, dbIcons, totalGroups, page, pageSizes.groups]
  )

  const svgsData = useMemo(
    (): PaginatedResult<SvgItem> => ({
      items: LogicProcessor.enrichSvgs(dbIcons),
      total: totalIcons,
      totalPages: Math.ceil(totalIcons / pageSizes.icons),
      safePage: page,
    }),
    [dbIcons, totalIcons, page, pageSizes.icons]
  )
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
      filteredGroupsCount: totalGroups,
      filteredSvgsCount: totalIcons,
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
