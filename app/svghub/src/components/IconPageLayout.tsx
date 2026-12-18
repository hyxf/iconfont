import type { ReactNode } from 'react'
import PageHeader from './PageHeader'
import Pagination from './Pagination'
import ScrollArea from './ScrollArea'

interface Props {
  query: string
  onSearch: (query: string) => void
  loading: boolean
  searchLoading?: boolean
  tabs: ReactNode
  children: ReactNode
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}

export default function IconPageLayout({
  query,
  onSearch,
  loading,
  searchLoading = loading,
  tabs,
  children,
  page,
  totalPages,
  onPageChange,
}: Props) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader searchQuery={query} onSearch={onSearch} loading={searchLoading} />
      <div className="relative flex min-h-0 w-full flex-1 flex-col px-3 py-3 sm:px-3 sm:py-3">
        {tabs}
        <ScrollArea
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain"
          indicatorAtWindowEdge
        >
          {children}
        </ScrollArea>
        {totalPages > 1 && (
          <Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} />
        )}
      </div>
    </div>
  )
}
