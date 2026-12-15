import { useSearchParams } from 'react-router'
import PageHeader from '../components/PageHeader'
import Pagination from '../components/Pagination'
import IconLibraryCard from '../components/IconLibraryCard'
import FavoriteSources from '../components/FavoriteSources'
import { getIconLibrary } from '../api/iconLibraries'
import type { IconLibraryId } from '../api/iconLibraries'
import { useIconLibraryViewModel } from '../viewmodels/useIconLibraryViewModel'

interface Props {
  libraryId: IconLibraryId
  favoritesOnly?: boolean
}

export default function IconLibraryView({ libraryId, favoritesOnly = false }: Props) {
  const [params] = useSearchParams()
  const viewKey = JSON.stringify([
    libraryId,
    favoritesOnly,
    params.get('q'),
    params.get('p'),
    params.get('style'),
  ])

  return <IconLibraryContents key={viewKey} libraryId={libraryId} favoritesOnly={favoritesOnly} />
}

function IconLibraryContents({ libraryId, favoritesOnly = false }: Props) {
  const definition = getIconLibrary(libraryId)!
  const { state, actions } = useIconLibraryViewModel(libraryId, favoritesOnly)
  const [, setParams] = useSearchParams()

  const selectFavoriteSource = (source: 'svghub' | IconLibraryId) => {
    setParams(
      previous => {
        if (source === 'svghub') previous.delete('source')
        else previous.set('source', source)
        previous.set('p', '1')
        previous.delete('style')
        return previous
      },
      { replace: true }
    )
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        searchQuery={state.query}
        onSearch={actions.updateQuery}
        loading={state.loading}
      />

      <div className="relative flex min-h-0 w-full flex-1 flex-col px-4 py-3 sm:px-8 sm:py-4">
        {favoritesOnly && <FavoriteSources active={libraryId} onChange={selectFavoriteSource} />}

        <div className="no-scrollbar mb-5 flex w-fit max-w-full gap-6 overflow-x-auto overflow-y-hidden border-b border-line sm:mb-7 sm:gap-8">
          {definition.styles.map(style => (
            <button
              key={style.id}
              type="button"
              onClick={() => actions.updateStyle(style.id)}
              aria-current={state.style === style.id ? 'page' : undefined}
              className={`relative flex shrink-0 items-center whitespace-nowrap py-3 text-sm transition-colors ${
                state.style === style.id
                  ? 'font-medium text-ink'
                  : 'text-ink-muted hover:text-ink-secondary'
              }`}
            >
              {style.label}
              {state.style === style.id && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />
              )}
            </button>
          ))}
          <span className="ml-auto flex shrink-0 items-center text-xs text-ink-muted">
            {definition.name} · {definition.license}
          </span>
        </div>

        <div className="list-scrollbar flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {state.pageData.items.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-ink-muted">
              {state.loading
                ? '正在加载图库…'
                : favoritesOnly && !state.query
                  ? `暂无收藏的 ${definition.name} 图标`
                  : '未找到匹配的图标'}
            </div>
          ) : (
            <div className="svg-grid mb-8">
              {state.pageData.items.map(icon => (
                <IconLibraryCard
                  key={icon.id}
                  icon={icon}
                  query={state.query}
                  copied={state.copiedId === icon.id}
                  favoritePending={state.favoritePending}
                  onToggleFavorite={icon => void actions.toggleFavorite(icon)}
                  onCopy={icon => void actions.copyIcon(icon)}
                  onDownload={icon => void actions.downloadIcon(icon)}
                />
              ))}
            </div>
          )}
        </div>

        {state.pageData.totalPages > 1 && (
          <Pagination
            currentPage={state.pageData.safePage}
            totalPages={state.pageData.totalPages}
            onPageChange={actions.updatePage}
          />
        )}
      </div>
    </div>
  )
}
