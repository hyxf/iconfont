import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import type { IconItem } from '../models/IconSource'
import { useAppStore } from '../stores/useAppStore'
import { listSvgColors, prepareSvg, svgToPng } from '../utils/svgExport'
import { copySvgText, saveBlob } from '../api/localFiles'

const defaultExportSize = 256

export function useIconDownloadViewModel(svg: IconItem, onClose: () => void) {
  const navigate = useNavigate()
  const addToast = useAppStore(state => state.addToast)
  const [source, setSource] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const { readOriginal } = svg
  useEffect(() => {
    let active = true
    setSource(null)
    setLoadError(false)
    void readOriginal()
      .then(content => {
        if (active) setSource(content)
      })
      .catch(() => {
        if (active) setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [readOriginal])
  const originalColors = useMemo(() => {
    try {
      return source ? listSvgColors(source) : ['currentColor']
    } catch {
      return ['currentColor']
    }
  }, [source])
  const [selectedColor, setSelectedColor] = useState<string | null>(null)
  useEffect(() => setSelectedColor(null), [originalColors])
  const [colors, setColors] = useState<Record<string, string>>({})
  const [size, setSize] = useState(defaultExportSize)
  const [copied, setCopied] = useState(false)
  const filename = svg.name.replace(/\.svg$/i, '') || `icon-${svg.id}`
  const previewColor = (color: string) =>
    colors[color] ?? (color === 'currentColor' ? '#454743' : color)
  const selectedColorDisplay = selectedColor ? previewColor(selectedColor) : '未选择'
  const selectedColorInput = selectedColor
    ? (colors[selectedColor] ?? (/^#[\da-f]{6}$/i.test(selectedColor) ? selectedColor : '#454743'))
    : '#454743'
  const hasEdits = Object.keys(colors).length > 0 || size !== defaultExportSize

  const resetEdits = () => {
    setColors({})
    setSelectedColor(null)
    setSize(defaultExportSize)
  }

  const updateSelectedColor = (replacement: string) => {
    if (!selectedColor) return
    setColors(current => ({ ...current, [selectedColor]: replacement }))
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  let editedSvg = ''
  let previewError = false
  if (source) {
    try {
      editedSvg = prepareSvg(source, size, colors, true, selectedColor ?? undefined)
    } catch {
      previewError = true
    }
  }

  const saveSvg = async (original = false) => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      const content = original ? source : prepareSvg(source, size, colors)
      const saved = await saveBlob(
        new Blob([content], { type: 'image/svg+xml' }),
        `${filename}-${size}x${size}${original ? '-source' : ''}.svg`
      )
      if (saved) addToast('已保存 SVG', 'success')
    } catch {
      addToast('SVG 导出失败', 'error')
    }
  }

  const savePng = async () => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      const png = await svgToPng(prepareSvg(source, size, colors), size)
      if (await saveBlob(png, `${filename}-${size}x${size}.png`)) {
        addToast('已保存 PNG', 'success')
      }
    } catch {
      addToast('PNG 导出失败', 'error')
    }
  }

  const copyCode = async () => {
    try {
      if (!source) throw new Error('原始 SVG 尚未加载')
      await copySvgText(prepareSvg(source, size, colors))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      addToast('已复制 SVG 代码', 'success')
    } catch {
      addToast('复制失败', 'error')
    }
  }

  const openGroup = () => {
    if (svg.groupId) {
      onClose()
      void navigate(`/groups/${svg.groupId}`)
    }
  }
  return {
    source,
    loadError,
    originalColors,
    selectedColor,
    setSelectedColor,
    colors,
    setColors,
    size,
    setSize,
    copied,
    filename,
    previewColor,
    selectedColorDisplay,
    selectedColorInput,
    hasEdits,
    resetEdits,
    updateSelectedColor,
    editedSvg,
    previewError,
    saveSvg,
    savePng,
    copyCode,
    openGroup,
  }
}
