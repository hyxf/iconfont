import { useFavoritesViewModel } from '../viewmodels/useFavoritesViewModel'
import PageHeader from '../components/PageHeader'
import Tabs from '../components/Tabs'
import GroupGrid, { EmptyState } from '../components/GroupGrid'
import SvgGrid from '../components/SvgGrid'
import Pagination from '../components/Pagination'
import { useEffect } from 'react'

export default function FavoritesView() {
  const { state, actions } = useFavoritesViewModel()

  const tabs = [
    { key: 'svgs' as const, label: '图标', count: state.filteredSvgsCount },
    { key: 'groups' as const, label: '分组', count: state.filteredGroupsCount },
  ]
  const pageData = state.activeTab === 'groups' ? state.groupsData : state.svgsData
  const groupsTab = state.activeTab === 'groups'
  const totalFavorites = groupsTab ? state.totalGroupsCount : state.totalSvgsCount
  const matchingFavorites = groupsTab ? state.groupsData.total : state.svgsData.total
  const tabLabel = groupsTab ? '分组' : '图标'
  const emptyMessage =
    totalFavorites === 0 ? (
      <EmptyState>{`暂无收藏的${tabLabel}`}</EmptyState>
    ) : matchingFavorites === 0 ? (
      <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">
        未找到匹配的{tabLabel}
      </div>
    ) : null

  useEffect(() => {
    document.getElementById('scroll-root')?.scrollTo(0, 0)
  }, [state.groupsData.safePage, state.svgsData.safePage])

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        searchQuery={state.searchQuery}
        onSearch={actions.updateQuery}
      />

      <div className="relative flex min-h-0 w-full flex-1 flex-col px-4 py-3 sm:px-8 sm:py-4">
        <Tabs activeTab={state.activeTab} tabs={tabs} onChange={actions.updateTab} />

        <div className="list-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
          {emptyMessage ??
            (groupsTab ? (
              <GroupGrid
                groups={state.groupsData.items}
                onToggleFavorite={id => void actions.toggleGroupFav(id)}
                query={state.searchQuery}
              />
            ) : (
              <SvgGrid
                svgs={state.svgsData.items}
                copiedId={state.copiedId}
                onToggleFavorite={id => void actions.toggleSvgFav(id)}
                onCopy={actions.copySvg}
                query={state.searchQuery}
              />
            ))}
        </div>

        {pageData.totalPages > 1 && (
          <Pagination
            currentPage={pageData.safePage}
            totalPages={pageData.totalPages}
            onPageChange={actions.updatePage}
          />
        )}
      </div>
    </div>
  )
}
