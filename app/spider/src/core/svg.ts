import { SaxesParser } from 'saxes'

export function validSvg(source: unknown, requireNamespace = false): source is string {
  if (typeof source !== 'string' || !source.trim()) return false

  let rootSeen = false
  try {
    const parser = new SaxesParser({ xmlns: true })
    parser.on('opentag', tag => {
      if (rootSeen) return
      rootSeen = true
      if (tag.local !== 'svg' || (requireNamespace && tag.uri !== 'http://www.w3.org/2000/svg')) {
        throw new Error('root is not SVG')
      }
    })
    parser.write(source).close()
    return rootSeen
  } catch {
    return false
  }
}

// Older records may contain path data or SVG exported without the Sketch namespace.
export function originSvg(
  source: unknown,
  preview: unknown,
  width?: unknown,
  height?: unknown
): string | null {
  if (validSvg(source, true)) return source
  if (typeof source === 'string' && validSvg(source)) {
    const repaired = source.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"')
    if (validSvg(repaired, true)) return repaired
  }
  if (typeof source === 'string' && source.includes('<!ENTITY')) {
    const entities = new Map<string, string>()
    for (const match of source.matchAll(
      /<!ENTITY\s+(ns_[\w.-]+)\s+["'](https?:\/\/[^\s"'&<>]+)["']\s*>/g
    )) {
      entities.set(match[1], match[2])
    }
    const repaired = source.replace(
      /(["'])&(ns_[\w.-]+);\1/g,
      (original, quote: string, name: string) => {
        const value = entities.get(name)
        return value ? `${quote}${value}${quote}` : original
      }
    )
    if (validSvg(repaired, true)) return repaired
  }
  if (
    typeof source === 'string' &&
    /\bsketch:/.test(source) &&
    !/\bxmlns:sketch\s*=/.test(source)
  ) {
    const repaired = source.replace(
      /<svg\b/,
      '<svg xmlns:sketch="http://www.bohemiancoding.com/sketch/ns"'
    )
    if (validSvg(repaired, true)) return repaired
  }
  if (
    typeof source === 'string' &&
    /^[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9+.,\-\s]+$/.test(source.trim()) &&
    typeof width === 'number' &&
    Number.isFinite(width) &&
    width > 0 &&
    typeof height === 'number' &&
    Number.isFinite(height) &&
    height > 0
  ) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><path d="${source.trim()}"/></svg>`
  }
  if (typeof source !== 'string' || !source.trim() || !validSvg(preview, true)) return null

  let elements = 0
  let matches = false
  const parser = new SaxesParser({ xmlns: true })
  parser.on('opentag', tag => {
    elements++
    if (elements === 2 && tag.local === 'path' && tag.uri === 'http://www.w3.org/2000/svg') {
      matches = Object.values(tag.attributes).some(
        attribute => attribute.name === 'd' && attribute.value === source
      )
    }
  })
  try {
    parser.write(preview).close()
    return elements === 2 && matches ? preview : null
  } catch {
    return null
  }
}
