import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { listen } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { useEffect } from 'react'
import ToastContainer from '../components/ToastContainer'
import { useMcpTabVisible } from '../utils/appSettings'

const navItems = [
  { to: '/catalog', label: '图标库' },
  { to: '/groups', label: 'Svghub' },
  { to: '/libraries/lucide', label: 'Lucide' },
  { to: '/libraries/tabler', label: 'Tabler' },
  { to: '/libraries/phosphor', label: 'Phosphor' },
  { to: '/mcp', label: 'MCP' },
  { to: '/favorites', label: '收藏' },
  { to: '/settings', label: '设置' },
]

function HubMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="none">
      <path d="M7 2.75H3v4m10-4h4v4m0 6.5v4h-4m-6 0H3v-4" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="10" cy="10" r="2.25" fill="currentColor" />
    </svg>
  )
}

export default function MainLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const mcpTabVisible = useMcpTabVisible()
  const visibleNavItems = mcpTabVisible ? navItems : navItems.filter(({ to }) => to !== '/mcp')

  useEffect(() => {
    if (!isTauri()) return

    let unlisten: (() => void) | undefined
    let active = true
    void listen('navigate-settings', () => navigate('/settings')).then(dispose => {
      if (active) unlisten = dispose
      else dispose()
    })
    return () => {
      active = false
      unlisten?.()
    }
  }, [navigate])

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <header className="z-40 h-14 shrink-0 border-b border-line bg-surface">
        <div className="flex h-full w-full items-center px-4 sm:px-8">
          <Link to="/catalog" className="mr-8 flex shrink-0 items-center gap-2 text-ink">
            <span className="text-accent">
              <HubMark />
            </span>
            <span className="text-base font-semibold">SVG Hub</span>
          </Link>

          <nav aria-label="主导航" className="no-scrollbar flex h-full min-w-0 flex-1 items-center gap-6 overflow-x-auto">
            {visibleNavItems.map(({ to, label }) => {
              const active = location.pathname.startsWith(to)
              return (
                <NavLink
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex h-full shrink-0 items-center whitespace-nowrap text-sm transition-colors ${
                    active ? 'font-medium text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                  {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                </NavLink>
              )
            })}
          </nav>
          <div
            id="search-slot"
            className="ml-4 flex h-full w-[min(280px,30vw)] shrink-0 items-center justify-end"
          />
        </div>
      </header>

      <main
        id="scroll-root"
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto scroll-smooth"
      >
        <div className="flex min-h-full flex-1 flex-col">
          <Outlet />
        </div>
      </main>
      <ToastContainer />
    </div>
  )
}
