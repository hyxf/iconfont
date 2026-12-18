import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { listen } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import { Blocks, ChevronDown, FolderOpen, Heart, Images, Library, Plug, Settings, Sparkles, Star, Box, Shapes, Layers, Hexagon, CircleDot, Diamond, Aperture, Orbit, GitBranch, Sun } from 'lucide-react'
import ToastContainer from '../components/ToastContainer'
import { useMcpTabVisible } from '../utils/appSettings'
import { SearchProvider, SearchToolbar } from '../components/PageHeader'
import ScrollArea from '../components/ScrollArea'
import { useFavoriteCounts } from '../viewmodels/useFavoriteCounts'

const primary = [
  { to: '/catalog', label: '图标库', icon: Images },
  { to: '/groups', label: 'Svghub', icon: FolderOpen },
]
const libraries = [
  { to: '/libraries/lucide', label: 'Lucide', icon: Sparkles },
  { to: '/libraries/tabler', label: 'Tabler', icon: Blocks },
  { to: '/libraries/phosphor', label: 'Phosphor', icon: Library },
  { to: '/libraries/heroicons', label: 'Heroicons', icon: Star },
  { to: '/libraries/bootstrap', label: 'Bootstrap', icon: Box },
  { to: '/libraries/remix', label: 'Remix', icon: Shapes },
  { to: '/libraries/fluent', label: 'Fluent', icon: Layers },
  { to: '/libraries/carbon', label: 'Carbon', icon: Hexagon },
  { to: '/libraries/iconoir', label: 'Iconoir', icon: CircleDot },
  { to: '/libraries/material', label: 'Material', icon: Diamond },
  { to: '/libraries/mdi', label: 'MDI', icon: Aperture },
  { to: '/libraries/ionicons', label: 'Ionicons', icon: Orbit },
  { to: '/libraries/octicons', label: 'Octicons', icon: GitBranch },
  { to: '/libraries/solar', label: 'Solar Icons', icon: Sun },
]
const mcp = { to: '/mcp', label: 'MCP', icon: Plug }
const settings = { to: '/settings', label: '设置', icon: Settings }
const favorites = [
  { key: 'all', label: '全部收藏', icon: Heart },
  { key: 'svgs', label: 'Svghub · 图标', icon: Images },
  { key: 'groups', label: 'Svghub · 分组', icon: FolderOpen },
  ...libraries.map(item => ({ key: item.to.replace('/libraries/', ''), label: item.label, icon: item.icon })),
]

export default function MainLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const isSettingsPage = location.pathname === '/settings'
  const mcpTabVisible = useMcpTabVisible()
  const favoriteCounts = useFavoriteCounts()
  const returnTo = new URLSearchParams(location.search).get('returnTo')
  const favoriteLocation = location.pathname === '/favorites'
    ? `${location.pathname}${location.search}`
    : location.pathname.startsWith('/groups/') && /^\/favorites(?:\?|$)/.test(returnTo ?? '')
      ? returnTo
      : null
  const favoriteTab = favoriteLocation
    ? new URLSearchParams(favoriteLocation.split('?')[1] ?? '').get('tab') ?? 'all'
    : null
  function favoriteLink(tab: string) {
    const params = new URLSearchParams()
    const query = location.pathname === '/favorites'
      ? new URLSearchParams(location.search).get('q')
      : null
    if (query) params.set('q', query)
    if (tab !== 'all') params.set('tab', tab)
    const search = params.toString()
    return search ? `/favorites?${search}` : '/favorites'
  }
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  const activePath =
    location.pathname.startsWith('/groups/') && /^\/favorites(?:\?|$)/.test(returnTo ?? '')
      ? '/favorites'
      : [...primary, ...libraries, mcp, settings].find(
        item => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
      )?.to
  const title = location.pathname.startsWith('/groups/')
    ? '分组详情'
    : location.pathname === '/favorites'
      ? '收藏'
    : ([...primary, ...libraries, mcp, settings].find(item => item.to === activePath)?.label ??
      'SVG Hub')

  useEffect(() => {
    if (!isTauri()) return
    let unlisten: (() => void) | undefined
    let active = true
    void listen('navigate-settings', () => {
      void navigate('/settings')
    }).then(dispose => {
      if (active) unlisten = dispose
      else dispose()
    })
    return () => {
      active = false
      unlisten?.()
    }
  }, [navigate])

  function navItem(item: (typeof primary)[number]) {
    const selected = activePath === item.to
    const Icon = item.icon
    return (
      <Link
        key={item.to}
        to={item.to}
        aria-current={selected ? 'page' : undefined}
        className={`flex min-h-9 items-center gap-3 rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${selected
          ? 'bg-accent-soft font-medium text-accent'
          : 'text-ink-secondary hover:bg-black/5'
          }`}
      >
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.7} />
        <span className="truncate">{item.label}</span>
      </Link>
    )
  }

  function countBadge(count: number | undefined) {
    return count === undefined ? null : (
      <span className="ml-auto rounded-full bg-black/5 px-2 py-0.5 text-xs tabular-nums text-ink-muted">
        {count.toLocaleString('en-US')}
      </span>
    )
  }

  return (
    <SearchProvider>
      <div className="flex h-full overflow-hidden bg-canvas text-ink">
        <aside className="flex w-52 shrink-0 flex-col border-r border-line bg-[#f2f2ef] max-sm:w-40">
          <Link
            to="/catalog"
            className="flex h-14 shrink-0 items-center gap-2 px-5 text-base font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white">
              <Images aria-hidden="true" className="h-4 w-4" />
            </span>
            <span>SVG Hub</span>
          </Link>
          <ScrollArea
            ariaLabel="主导航"
            className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pt-4 pb-3"
          >
            <div className="space-y-0.5">{primary.map(navItem)}</div>
            <p className="px-3 pb-1 pt-6 text-xs font-medium text-ink-muted">第三方图库</p>
            <div className="space-y-0.5">{libraries.map(navItem)}</div>
            <div className="flex items-center pt-6">
              <Link
                to={favoriteLink('all')}
                aria-current={favoriteTab === 'all' || (favoriteTab !== null && !favoritesOpen) ? 'page' : undefined}
                className={`flex min-h-9 min-w-0 flex-1 items-center gap-3 rounded-md px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent ${favoriteTab !== null ? 'bg-accent-soft font-medium text-accent' : 'text-ink-secondary hover:bg-black/5'}`}
              >
                <Heart aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                <span>收藏</span>
                {countBadge(favoriteCounts.all)}
              </Link>
              <button
                type="button"
                aria-label={favoritesOpen ? '收起收藏来源' : '展开收藏来源'}
                aria-expanded={favoritesOpen}
                aria-controls="favorite-sources"
                onClick={() => setFavoritesOpen(open => !open)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${favoritesOpen ? '' : '-rotate-90'}`} />
              </button>
            </div>
            <div id="favorite-sources" className="space-y-0.5 pl-3" hidden={!favoritesOpen}>
              {favorites.filter(item => item.key !== 'all').map(item => {
                const Icon = item.icon
                const selected = favoriteTab === item.key
                return (
                  <Link
                    key={item.key}
                    to={favoriteLink(item.key)}
                    aria-label={`收藏 ${item.label}`}
                    aria-current={selected ? 'page' : undefined}
                    className={`flex min-h-9 items-center gap-3 rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent ${selected ? 'bg-accent-soft font-medium text-accent' : 'text-ink-secondary hover:bg-black/5'}`}
                  >
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                    <span className="truncate">{item.label}</span>
                    {countBadge(favoriteCounts[item.key])}
                  </Link>
                )
              })}
            </div>
            {mcpTabVisible && <div className="mt-4">{navItem(mcp)}</div>}
            <div className="mt-auto pt-6">{navItem(settings)}</div>
          </ScrollArea>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-4 sm:px-6">
            <h1 className="truncate text-sm font-semibold text-ink">{title}</h1>
            <SearchToolbar />
          </header>
          <main
            id="scroll-root"
            className={`content-container relative flex min-h-0 min-w-0 flex-1 flex-col scroll-smooth ${isSettingsPage ? 'overflow-hidden' : 'overflow-y-auto'}`}
          >
            {isSettingsPage ? (
              <ScrollArea
                className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain"
                indicatorAtWindowEdge
              >
                <div className="flex min-h-full min-w-0 flex-1 flex-col">
                  <Outlet />
                </div>
              </ScrollArea>
            ) : (
              <div className="flex min-h-full min-w-0 flex-1 flex-col">
                <Outlet />
              </div>
            )}
          </main>
        </div>
        <ToastContainer />
      </div>
    </SearchProvider>
  )
}
