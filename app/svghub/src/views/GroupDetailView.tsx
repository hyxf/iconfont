import { Star, ChevronRight, XCircle } from 'lucide-react'
import { useGroupDetailViewModel } from '../viewmodels/useGroupDetailViewModel'
import { Link, useSearchParams } from 'react-router'
import SvgGrid from '../components/SvgGrid'
import Pagination from '../components/Pagination'
import PageHeader from '../components/PageHeader'
import ScrollArea from '../components/ScrollArea'

export default function GroupDetailView() {
  const { state, actions } = useGroupDetailViewModel()
  const [params] = useSearchParams()
  const returnTo = params.get('returnTo')
  const returnPath =
    returnTo && /^\/(?:groups|favorites)(?:\?|$)/.test(returnTo) ? returnTo : '/groups?tab=groups'

  if (state.error)
    return (
      <div
        role="alert"
        className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-ink-muted"
      >
        <span>分组加载失败</span>
        <button type="button" onClick={actions.retry} className="text-accent hover:underline">
          重试
        </button>
      </div>
    )

  if (!state.group && !state.loading)
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">
        分组不存在
      </div>
    )

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        searchQuery={state.searchQuery}
        onSearch={actions.updateQuery}
        loading={state.searchLoading}
      />

      <div className="border-b border-line bg-canvas">
        <div className="flex w-full items-center justify-between gap-4 px-2 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2 truncate text-xs text-ink-muted">
            <Link to={returnPath} className="shrink-0 transition-colors hover:text-accent">
              分组
            </Link>
            <ChevronRight size={12} className="shrink-0" />
            <span className="truncate text-ink-secondary">{state.group?.name}</span>
          </div>
          {state.group && (
            <button
              type="button"
              disabled={state.loading || state.pending}
              onClick={() => void actions.toggleGroupFav(state.group!.id)}
              aria-label={state.group.favorited ? '取消收藏分组' : '收藏分组'}
              className={`shrink-0 rounded-lg border p-1.5 transition-colors sm:p-2 ${
                state.group.favorited
                  ? 'border-line-strong bg-accent-soft text-accent'
                  : 'border-line bg-surface text-ink-muted hover:border-line-strong hover:text-accent'
              }`}
              title={state.group.favorited ? '取消收藏分组' : '收藏分组'}
            >
              <Star
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${state.group.favorited ? 'fill-current' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-0 w-full flex-1 flex-col px-2 py-3 sm:px-4 sm:py-4">
        {state.svgsData.total === 0 && !state.loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-ink-muted">
            <XCircle className="h-8 w-8" strokeWidth={1.5} />
            <p className="text-sm">该分组下暂无图标</p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col opacity-100">
            <ScrollArea
              className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
              indicatorAtWindowEdge
            >
              <SvgGrid
                svgs={state.svgsData.items}
                query={state.searchQuery}
                copiedId={state.copiedId}
                favoritePending={state.loading || state.pending}
                onToggleFavorite={id => void actions.toggleSvgFav(id)}
                onCopy={actions.copySvg}
              />
            </ScrollArea>
            {state.svgsData.totalPages > 1 && (
              <Pagination
                currentPage={state.svgsData.safePage}
                totalPages={state.svgsData.totalPages}
                onPageChange={actions.updatePage}
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
