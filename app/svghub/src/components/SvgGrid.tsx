import type { SvgItem } from '../models/AppModel'
import IconGrid from './IconGrid'
import { useMemo } from 'react'
import { adaptSvgIcon } from '../adapters/iconItems'

interface Props {
  svgs: SvgItem[]
  query: string
  copiedId: string | null
  onToggleFavorite: (id: string) => void
  onCopy: (id: string, code: string) => void
}

export default function SvgGrid({ svgs, query, copiedId, onToggleFavorite, onCopy }: Props) {
  const icons = useMemo(() => svgs.map(adaptSvgIcon), [svgs])
  return (
    <IconGrid
      icons={icons}
      query={query}
      copiedId={copiedId}
      onToggleFavorite={onToggleFavorite}
      onCopy={id => {
        const svg = svgs.find(item => item.id === id)
        if (svg) onCopy(id, svg.showSvgPath)
      }}
    />
  )
}
