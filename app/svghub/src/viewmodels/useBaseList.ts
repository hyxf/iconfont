// ============================================================
// src/viewmodels/useBaseList.ts (高度抽象的通用列表逻辑)
// ============================================================
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import type { TabType } from '../models/AppModel'

const parsePage = (value: string | null) => {
  const page = Number(value)
  return Number.isInteger(page) && page > 0 ? page : 1
}

const parseTab = (value: string | null): TabType => (value === 'groups' ? 'groups' : 'svgs')

export const useBaseList = () => {
  const [params, setParams] = useSearchParams()

  const query = params.get('q') || ''
  const page = parsePage(params.get('p'))
  const tab = parseTab(params.get('tab'))

  const updateQuery = useCallback(
    (val: string) => {
      setParams(
        prev => {
          if (val) prev.set('q', val)
          else prev.delete('q')
          prev.set('p', '1')
          return prev
        },
        { replace: true }
      )
    },
    [setParams]
  )

  const updatePage = useCallback(
    (val: number) => {
      setParams(prev => {
        prev.set('p', val.toString())
        return prev
      })
    },
    [setParams]
  )

  const updateTab = useCallback(
    (val: TabType) => {
      setParams(
        prev => {
          prev.set('tab', val)
          prev.set('p', '1')
          return prev
        },
        { replace: true }
      )
    },
    [setParams]
  )

  return { query, page, tab, updateQuery, updatePage, updateTab }
}
