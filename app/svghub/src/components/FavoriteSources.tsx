import type { IconLibraryId } from '../api/iconLibraries'

const sources: Array<{ id: 'svghub' | IconLibraryId; label: string }> = [
  { id: 'svghub', label: 'SVG Hub' },
  { id: 'lucide', label: 'Lucide' },
  { id: 'tabler', label: 'Tabler' },
  { id: 'phosphor', label: 'Phosphor' },
]

interface Props {
  active: 'svghub' | IconLibraryId
  onChange: (source: Props['active']) => void
}

export default function FavoriteSources({ active, onChange }: Props) {
  return (
    <div className="no-scrollbar mb-5 flex w-fit max-w-full gap-6 overflow-x-auto overflow-y-hidden border-b border-line sm:mb-7 sm:gap-8">
      {sources.map(source => (
        <button
          key={source.id}
          type="button"
          onClick={() => onChange(source.id)}
          aria-current={active === source.id ? 'page' : undefined}
          className={`relative flex shrink-0 items-center whitespace-nowrap py-3 text-sm transition-colors ${
            active === source.id
              ? 'font-medium text-ink'
              : 'text-ink-muted hover:text-ink-secondary'
          }`}
        >
          {source.label}
          {active === source.id && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
        </button>
      ))}
    </div>
  )
}
