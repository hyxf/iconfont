import { useGroupsViewModel } from '../viewmodels/useGroupsViewModel'
import PageHeader from '../components/PageHeader'
import Tabs from '../components/Tabs'
import GroupGrid from '../components/GroupGrid'
import SvgGrid from '../components/SvgGrid'
import Pagination from '../components/Pagination'
import { useEffect } from 'react'

export default function GroupsView() {
  const { state, actions } = useGroupsViewModel()
  const tabs = [
    { key: 'svgs' as const, label: '图标', count: state.filteredSvgsCount },
    { key: 'groups' as const, label: '分组', count: state.filteredGroupsCount },
  ]
  const pageData = state.activeTab === 'groups' ? state.groupsData : state.svgsData

  useEffect(() => {
    document.getElementById('scroll-root')?.scrollTo(0, 0)
  }, [state.groupsData.safePage, state.svgsData.safePage])

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        searchQuery={state.searchQuery}
        onSearch={actions.updateQuery}
        loading={state.loading}
      />
      <div className="relative flex min-h-0 w-full flex-1 flex-col px-4 py-3 sm:px-8 sm:py-4">
        <Tabs activeTab={state.activeTab} tabs={tabs} onChange={actions.updateTab} />
        <div className="list-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
          {state.activeTab === 'groups' ? (
            <GroupGrid
              groups={state.groupsData.items}
              onToggleFavorite={id => void actions.toggleGroupFav(id)}
              query={state.searchQuery}
            />
          ) : (
            <SvgGrid
              svgs={state.svgsData.items}
              onToggleFavorite={id => void actions.toggleSvgFav(id)}
              onCopy={actions.copySvg}
              query={state.searchQuery}
              copiedId={state.copiedId}
            />
          )}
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
