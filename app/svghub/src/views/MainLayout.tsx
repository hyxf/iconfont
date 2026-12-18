import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { listen } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { useEffect } from 'react'
import { Blocks, FolderOpen, Heart, Images, Library, Plug, Settings, Sparkles, Star, Box, Shapes, Layers, Hexagon, CircleDot } from 'lucide-react'
import ToastContainer from '../components/ToastContainer'
import { useMcpTabVisible } from '../utils/appSettings'
import { SearchProvider, SearchToolbar } from '../components/PageHeader'
import ScrollArea from '../components/ScrollArea'

const primary = [
  { to: '/catalog', label: '图标库', icon: Images },
  { to: '/groups', label: 'Svghub', icon: FolderOpen },
  { to: '/favorites', label: '收藏', icon: Heart },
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
]
const mcp = { to: '/mcp', label: 'MCP', icon: Plug }
const settings = { to: '/settings', label: '设置', icon: Settings }

export default function MainLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const mcpTabVisible = useMcpTabVisible()
  const returnTo = new URLSearchParams(location.search).get('returnTo')
  const activePath =
    location.pathname.startsWith('/groups/') && /^\/favorites(?:\?|$)/.test(returnTo ?? '')
      ? '/favorites'
      : [...primary, ...libraries, mcp, settings].find(
        item => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
      )?.to
  const title = location.pathname.startsWith('/groups/')
    ? '分组详情'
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
            className="content-container relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto scroll-smooth"
          >
            <div className="flex min-h-full min-w-0 flex-1 flex-col">
              <Outlet />
            </div>
          </main>
        </div>
        <ToastContainer />
      </div>
    </SearchProvider>
  )
}
