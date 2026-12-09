import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useNavigate } from 'react-router'
import { useAppStore } from '../stores/useAppStore'
import { LogicProcessor } from '../utils/logicProcessor'
import { SvgApi } from '../api'
import { useBaseList } from './useBaseList'
import { useSvgClipboard } from './useSvgClipboard'
import type { RawDbCollection, RawDbIcon } from '../models/AppModel'
import { usePageSizes } from '../utils/pageSizes'

export const useGroupDetailViewModel = () => {
  const { groupId } = useParams()
  const navigate = useNavigate()
  const { query, page, updateQuery, updatePage } = useBaseList()
  const pageSizes = usePageSizes()
  const { addToast } = useAppStore()
  const { copiedId, copySvg } = useSvgClipboard()
  const [group, setGroup] = useState<
    (RawDbCollection & { icons: RawDbIcon[]; iconsTotal: number }) | null
  >(null)
  const [loading, setLoading] = useState(false)
  const requestVersion = useRef(0)

  const fetchData = async () => {
    if (!groupId) return
    const version = ++requestVersion.current
    setLoading(true)
    try {
      const data = await SvgApi.getCollectionDetail(groupId, page, query)
      if (version !== requestVersion.current) return
      setGroup(data)
    } catch {
      if (version === requestVersion.current) addToast('加载失败', 'error')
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
  }, [groupId, page, query, pageSizes.icons])

  const svgsData = useMemo(
    () => ({
      items: LogicProcessor.enrichSvgs(group?.icons || []).map(svg => ({
        ...svg,
        groupName: group?.name,
      })),
      total: group?.iconsTotal ?? 0,
      totalPages: Math.ceil((group?.iconsTotal ?? 0) / pageSizes.icons),
      safePage: page,
    }),
    [group, page, pageSizes.icons]
  )

  const toggleGroupFav = async (id: string) => {
    if (!group) return
    const original = { ...group }
    setGroup({ ...group, isFavorite: group.isFavorite ? 0 : 1 })
    try {
      await SvgApi.toggleCollectionFav(id)
    } catch {
      setGroup(original)
      addToast('操作失败', 'error')
    }
  }

  const toggleSvgFav = async (id: string) => {
    if (!group) return
    const originalIcons = [...group.icons]
    setGroup({
      ...group,
      icons: group.icons.map((i: RawDbIcon) =>
        i.id.toString() === id ? { ...i, isFavorite: i.isFavorite ? 0 : 1 } : i
      ),
    })
    try {
      await SvgApi.toggleIconFav(id)
    } catch {
      setGroup({ ...group, icons: originalIcons })
      addToast('网络错误', 'error')
    }
  }

  return {
    state: {
      group: group
        ? {
            ...group,
            id: group.sourceId.toString(),
            count: group.iconsTotal,
            favorited: !!group.isFavorite,
          }
        : null,
      svgsData,
      searchQuery: query,
      loading,
      copiedId,
    },
    actions: {
      back: () => navigate(-1),
      updateQuery,
      updatePage,
      toggleSvgFav,
      toggleGroupFav,
      copySvg,
    },
  }
}
