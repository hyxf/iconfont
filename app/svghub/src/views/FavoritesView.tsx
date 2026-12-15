import { useFavoritesViewModel } from '../viewmodels/useFavoritesViewModel'
import IconPageLayout from '../components/IconPageLayout'
import Tabs from '../components/Tabs'
import GroupGrid, { EmptyState } from '../components/GroupGrid'
import SvgGrid from '../components/SvgGrid'
import { useEffect } from 'react'

export default function FavoritesView() {
  return <SvgHubFavoritesView />
}

function SvgHubFavoritesView() {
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
    <IconPageLayout
      query={state.searchQuery}
      onSearch={actions.updateQuery}
      loading={state.loading}
      tabs={<Tabs activeTab={state.activeTab} tabs={tabs} onChange={actions.updateTab} />}
      page={pageData.safePage}
      totalPages={pageData.totalPages}
      onPageChange={actions.updatePage}
    >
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
    </IconPageLayout>
  )
}
