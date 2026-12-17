import type { ReactNode } from 'react'
import PageHeader from './PageHeader'
import Pagination from './Pagination'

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
      <div className="relative flex min-h-0 w-full flex-1 flex-col px-2 py-2 sm:px-4 sm:py-4">
        {tabs}
        <div className="list-scrollbar flex flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain">
          {children}
        </div>
        {totalPages > 1 && (
          <Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} />
        )}
      </div>
    </div>
  )
}
