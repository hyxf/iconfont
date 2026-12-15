import { useEffect, useState } from 'react'
import type { IconItem } from '../models/IconSource'
import { useAppStore } from '../stores/useAppStore'
import { prepareSvg } from '../utils/svgExport'
import { saveBlob } from '../api/localFiles'

export function useIconCardViewModel(svg: IconItem) {
  const [downloading, setDownloading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string>()
  const [previewFailed, setPreviewFailed] = useState(false)
  const addToast = useAppStore(state => state.addToast)
  const { readPreview } = svg

  useEffect(() => {
    if (svg.previewUrl) return
    let active = true
    let objectUrl: string | undefined
    // The preview is reset when the source changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviewFailed(false)
    void readPreview()
      .then(content => {
        if (!active) return
        objectUrl = URL.createObjectURL(
          new Blob([prepareSvg(content, 96)], { type: 'image/svg+xml' })
        )
        setPreviewUrl(objectUrl)
      })
      .catch(() => {
        if (active) {
          setPreviewUrl(undefined)
          setPreviewFailed(true)
        }
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [readPreview, svg.previewUrl])

  async function downloadOriginal() {
    setDownloading(true)
    try {
      const content = await svg.readOriginal()
      const filename = svg.name.toLowerCase().endsWith('.svg') ? svg.name : `${svg.name}.svg`
      if (await saveBlob(new Blob([content], { type: 'image/svg+xml' }), filename)) {
        addToast('已保存原始 SVG', 'success')
      }
    } catch {
      addToast('原始 SVG 下载失败', 'error')
    } finally {
      setDownloading(false)
    }
  }

  return {
    downloading,
    previewUrl: svg.previewUrl || previewUrl,
    previewFailed,
    setPreviewFailed,
    downloadOriginal,
  }
}
