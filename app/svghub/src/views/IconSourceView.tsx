import type { IconSource } from '../api/iconSources'
import IconPageLayout from '../components/IconPageLayout'
import IconGrid from '../components/IconGrid'
import GroupGrid, { EmptyState } from '../components/GroupGrid'
import Tabs from '../components/Tabs'
import { useIconSourceViewModel } from '../viewmodels/useIconSourceViewModel'

export default function IconSourceView({ source }: { source: IconSource }) {
  const { state, actions } = useIconSourceViewModel(source)
  const groupTab = state.tab === 'groups'
  const isFavorites = source.id === 'favorites' || state.tab === '__favorites'
  return (
    <IconPageLayout
      query={state.query}
      onSearch={actions.updateQuery}
      loading={state.loading}
      page={state.page}
      totalPages={state.totalPages}
      onPageChange={actions.updatePage}
      tabs={<Tabs activeTab={state.tab} tabs={state.tabs} onChange={actions.updateTab} />}
    >
      {state.total === 0 && !state.loading && isFavorites ? (
        <EmptyState>
          {state.query
            ? `未找到匹配的${groupTab ? '分组' : '图标'}`
            : `暂无收藏的${groupTab ? '分组' : '图标'}`}
        </EmptyState>
      ) : groupTab ? (
        <GroupGrid
          groups={state.groups}
          query={state.query}
          onToggleFavorite={id => void actions.toggleGroup(id)}
        />
      ) : (
        <IconGrid
          icons={state.icons}
          query={state.query}
          copiedId={state.copiedId}
          favoritePending={state.pending || state.loading}
          onToggleFavorite={id => void actions.toggleFavorite(id)}
          onCopy={id => void actions.copy(id)}
        />
      )}
    </IconPageLayout>
  )
}
