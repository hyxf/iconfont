// ============================================================
// src/components/HighlightedText.tsx
// ============================================================
interface Props {
  text: string
  query: string
}

export default function HighlightedText({ text, query }: Props) {
  const normalizedQuery = query.trim()
  if (!normalizedQuery) return <>{text}</>

  const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escapedQuery})`, 'gi'))

  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === normalizedQuery.toLowerCase() ? (
          <mark key={i} className="rounded-sm bg-accent-soft px-0.5 text-accent">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  )
}
