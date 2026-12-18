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
      searchLoading={state.searchLoading}
      page={state.page}
      totalPages={state.totalPages}
      onPageChange={actions.updatePage}
      tabs={
        source.id !== 'favorites' && state.tabs.length > 0 ? (
          <Tabs activeTab={state.tab} tabs={state.tabs} onChange={actions.updateTab} />
        ) : null
      }
    >
      {state.unavailableSources.length > 0 && !state.error && (
        <div
          role="status"
          className="mb-4 flex items-center gap-3 rounded-lg bg-canvas px-3 py-2 text-sm text-ink-muted"
        >
          <span>{state.unavailableSources.join('、')} 加载失败，当前仅显示可用图库。</span>
          <button
            type="button"
            onClick={actions.retry}
            className="shrink-0 text-accent hover:underline"
          >
            重试
          </button>
        </div>
      )}
      {state.error ? (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-ink-muted"
        >
          <span>图库加载失败</span>
          <button type="button" onClick={actions.retry} className="text-accent hover:underline">
            重试
          </button>
        </div>
      ) : state.total === 0 && !state.loading && isFavorites ? (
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
          showSource={source.id === 'catalog' || (source.id === 'favorites' && state.tab === 'all')}
          showStyle={isFavorites}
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
