import { LoaderCircle, Search, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'

interface Props {
  searchQuery: string
  onSearch: (query: string) => void
  loading?: boolean
}

export default function PageHeader({ searchQuery, onSearch, loading = false }: Props) {
  const [localValue, setLocalValue] = useState(searchQuery)
  const [previousQuery, setPreviousQuery] = useState(searchQuery)
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setSearchSlot(document.getElementById('search-slot'))
  }, [])

  if (previousQuery !== searchQuery) {
    setPreviousQuery(searchQuery)
    setLocalValue(searchQuery)
  }

  const submitSearch = () => onSearch(localValue.trim())

  return (
    <>
      {searchSlot &&
        createPortal(
          <label className="flex h-9 w-full max-w-75 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
            {loading ? (
              <LoaderCircle
                className="h-4 w-4 shrink-0 animate-spin text-accent"
                aria-hidden="true"
              />
            ) : (
              <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            )}
            <input
              type="text"
              value={localValue}
              aria-busy={loading}
              onChange={event => setLocalValue(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') submitSearch()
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
          </label>,
          searchSlot
        )}
    </>
  )
}
