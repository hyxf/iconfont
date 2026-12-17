import { LoaderCircle, Search, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useLocation, useSearchParams } from 'react-router'

interface Props {
  searchQuery: string
  onSearch: (query: string) => void
  loading?: boolean
}

type Registration = Props & { path: string }
type SearchStore = {
  get: () => Registration | null
  register: (value: Registration | null) => void
  subscribe: (listener: () => void) => () => void
}
const SearchContext = createContext<SearchStore | null>(null)

function SearchField({
  searchQuery,
  onSearch,
  loading = false,
  pageKey = '',
}: Props & { pageKey?: string }) {
  const [localValue, setLocalValue] = useState(searchQuery)
  const [previous, setPrevious] = useState({ searchQuery, pageKey })
  if (previous.searchQuery !== searchQuery || previous.pageKey !== pageKey) {
    setPrevious({ searchQuery, pageKey })
    setLocalValue(searchQuery)
  }
  return (
    <label className="flex h-9 w-full max-w-75 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
      {loading ? (
        <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden="true" />
      ) : (
        <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      )}
      <input
        type="text"
        value={localValue}
        aria-busy={loading}
        onChange={event => setLocalValue(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') onSearch(localValue.trim())
        }}
        placeholder="搜索名称"
        aria-label="搜索名称"
        className="h-full w-full min-w-0 border-none bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
      />
      {localValue && (
        <button
          type="button"
          onClick={() => {
            setLocalValue('')
            onSearch('')
          }}
          aria-label="清除搜索"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </label>
  )
}

function createSearchStore(): SearchStore {
  let registration: Registration | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => registration,
    register: (value: Registration | null) => {
      registration = value
      listeners.forEach(listener => listener())
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => createSearchStore(), [])
  return <SearchContext.Provider value={store}>{children}</SearchContext.Provider>
}

export function SearchToolbar() {
  const context = useContext(SearchContext)
  if (!context) throw new Error('SearchToolbar requires SearchProvider')
  const registration = useSyncExternalStore(context.subscribe, context.get, context.get)
  const location = useLocation()
  const [params] = useSearchParams()
  const searchable =
    location.pathname === '/catalog' ||
    location.pathname === '/groups' ||
    location.pathname.startsWith('/groups/') ||
    location.pathname === '/favorites' ||
    location.pathname.startsWith('/libraries/')
  const active = registration?.path === location.pathname ? registration : null
  return (
    <div
      id="search-slot"
      className="flex h-full w-[min(280px,45%)] shrink-0 items-center justify-end"
    >
      <div className="w-full" hidden={!searchable || !active}>
        <SearchField
          pageKey={location.pathname}
          searchQuery={params.get('q') ?? ''}
          loading={active?.loading}
          onSearch={value => active?.onSearch(value)}
        />
      </div>
    </div>
  )
}

export default function PageHeader(props: Props) {
  const context = useContext(SearchContext)
  return context ? (
    <SearchRegistration {...props} register={context.register} />
  ) : (
    <StandaloneSearch {...props} />
  )
}

function SearchRegistration({
  register,
  searchQuery,
  onSearch,
  loading,
}: Props & { register: (value: Registration | null) => void }) {
  const location = useLocation()
  useLayoutEffect(() => {
    register({ searchQuery, onSearch, loading, path: location.pathname })
    return () => register(null)
  }, [register, location.pathname, searchQuery, onSearch, loading])
  return null
}

function StandaloneSearch(props: Props) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    setSlot(document.getElementById('search-slot'))
  }, [])
  return slot ? createPortal(<SearchField {...props} />, slot) : null
}
