import { useMemo, useState } from 'react'
import IconPageLayout from '../components/IconPageLayout'
import Tabs from '../components/Tabs'
import IconGrid from '../components/IconGrid'
import { adaptLibraryIcon } from '../models/IconSource'
import { getIconLibrary } from '../api/iconLibraries'
import type { IconLibraryId } from '../api/iconLibraries'
import { useIconLibraryViewModel } from '../viewmodels/useIconLibraryViewModel'

interface Props {
  libraryId: IconLibraryId
}

export default function IconLibraryView({ libraryId }: Props) {
  const [favoritesOnly, setFavoritesOnly] = useState(false)

  return (
    <IconLibraryContents
      libraryId={libraryId}
      favoritesOnly={favoritesOnly}
      onSelectFavorites={setFavoritesOnly}
    />
  )
}

function IconLibraryContents({
  libraryId,
  favoritesOnly,
  onSelectFavorites,
}: Props & {
  favoritesOnly: boolean
  onSelectFavorites: (selected: boolean) => void
}) {
  const definition = getIconLibrary(libraryId)!
  const { state, actions } = useIconLibraryViewModel(libraryId, favoritesOnly)
  const icons = useMemo(() => state.pageData.items.map(adaptLibraryIcon), [state.pageData.items])

  return (
    <IconPageLayout
      query={state.query}
      onSearch={actions.updateQuery}
      loading={state.loading}
      page={state.pageData.safePage}
      totalPages={state.pageData.totalPages}
      onPageChange={actions.updatePage}
      tabs={
        <Tabs
          activeTab={favoritesOnly ? '__favorites' : state.style}
          tabs={[
            ...definition.styles.map(style => ({ key: style.id, label: style.label })),
            { key: '__favorites', label: '收藏' },
          ]}
          onChange={tab => {
            if (tab === '__favorites') {
              if (!favoritesOnly) actions.resetFavoritesPage()
              onSelectFavorites(true)
            } else {
              onSelectFavorites(false)
              actions.updateStyle(tab)
            }
          }}
        />
      }
    >
      {state.pageData.items.length === 0 ? (
        <div className="flex h-full items-center justify-center text-sm text-ink-muted">
          {state.loading
            ? '正在加载图库…'
            : favoritesOnly && !state.query
              ? `暂无收藏的 ${definition.name} 图标`
              : '未找到匹配的图标'}
        </div>
      ) : (
        <IconGrid
          icons={icons}
          query={state.query}
          copiedId={state.copiedId}
          favoritePending={state.favoritePending}
          onToggleFavorite={id => {
            const icon = state.pageData.items.find(item => item.id === id)
            if (icon) void actions.toggleFavorite(icon)
          }}
          onCopy={id => {
            const icon = state.pageData.items.find(item => item.id === id)
            if (icon) void actions.copyIcon(icon)
          }}
        />
      )}
    </IconPageLayout>
  )
}
