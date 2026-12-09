// ============================================================
// src/components/Pagination.tsx
// ============================================================
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface Props {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
}

export default function Pagination({ currentPage, totalPages, onPageChange }: Props) {
  return (
    <div className="mt-auto flex shrink-0 items-center justify-center gap-4 border-t border-line pt-5 sm:gap-6 sm:pt-6">
      <button
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 1}
        aria-label="上一页"
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-canvas disabled:opacity-30"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted sm:gap-2 sm:text-sm">
        <span>第</span>
        <span aria-label={`第 ${currentPage} 页`} className="min-w-5 text-center text-ink-secondary">
          {currentPage}
        </span>
        <span className="whitespace-nowrap">/ 共 {totalPages} 页</span>
      </div>

      <button
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage === totalPages}
        aria-label="下一页"
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:bg-canvas disabled:opacity-30"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  )
}
