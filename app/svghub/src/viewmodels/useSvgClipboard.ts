import { useCallback, useState } from 'react'
import { useAppStore } from '../stores/useAppStore'
import { copySvgText, readSvg } from '../api/localFiles'

export const useSvgClipboard = () => {
  const addToast = useAppStore(state => state.addToast)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const copySvg = useCallback(
    (id: string, path: string) => {
      void readSvg(path)
        .then(copySvgText)
        .then(() => {
          setCopiedId(id)
          window.setTimeout(() => setCopiedId(null), 2000)
        })
        .catch(() => addToast('复制失败', 'error'))
    },
    [addToast]
  )

  return { copiedId, copySvg }
}
