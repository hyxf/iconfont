import type { SvgGroup } from '../models/AppModel'
import GroupCard from './GroupCard'

interface Props {
  groups: SvgGroup[]
  query: string
  onToggleFavorite: (id: string) => void
}

export default function GroupGrid({ groups, query, onToggleFavorite }: Props) {
  if (groups.length === 0) return <EmptyState>未找到匹配的分组</EmptyState>

  return (
    <div className="mb-8 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {groups.map(group => (
        <GroupCard
          key={group.id}
          group={group}
          onToggleFav={onToggleFavorite}
          searchQuery={query}
        />
      ))}
    </div>
  )
}

export function EmptyState({ children }: { children: string }) {
  return (
    <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">{children}</div>
  )
}
