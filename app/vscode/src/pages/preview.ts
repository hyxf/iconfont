export {}

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void
  getState(): unknown
  setState(state: unknown): void
}
const vscode = acquireVsCodeApi()
const image = document.getElementById('image') as HTMLImageElement
const viewport = document.querySelector('.viewport') as HTMLElement
const zoomOut = document.getElementById('zoom-out') as HTMLButtonElement
const zoomIn = document.getElementById('zoom-in') as HTMLButtonElement
const zoomReset = document.getElementById('zoom-reset') as HTMLButtonElement
const resetView = document.getElementById('reset-view') as HTMLButtonElement
const save = document.getElementById('save') as HTMLButtonElement
const copy = document.getElementById('copy') as HTMLButtonElement
const saveIcon = save.innerHTML
const copyIcon = copy.innerHTML
let copyTimer: ReturnType<typeof setTimeout> | undefined
let saveTimer: ReturnType<typeof setTimeout> | undefined
const minZoom = 60
const maxZoom = 280
const saved = vscode.getState() as { zoom?: unknown } | undefined
let zoom =
  typeof saved?.zoom === 'number' && Number.isFinite(saved.zoom)
    ? Math.max(minZoom, Math.min(maxZoom, saved.zoom))
    : 100
let framePending = false

function resetCopy() {
  copy.innerHTML = copyIcon
  copy.classList.remove('is-copied')
  copy.title = 'Copy SVG'
  copy.setAttribute('aria-label', 'Copy SVG')
}
function resetSave() {
  save.innerHTML = saveIcon
  save.classList.remove('is-copied')
  save.title = 'Save SVG'
  save.setAttribute('aria-label', 'Save SVG')
}
save.addEventListener('click', () => {
  clearTimeout(saveTimer)
  resetSave()
  save.disabled = true
  vscode.postMessage({ type: 'save' })
})
copy.addEventListener('click', () => {
  clearTimeout(copyTimer)
  resetCopy()
  copy.disabled = true
  vscode.postMessage({ type: 'copy' })
})
window.addEventListener('message', event => {
  if (event.data?.type === 'saved' || event.data?.type === 'saveCancelled' || event.data?.type === 'saveError') {
    save.disabled = false
    if (event.data.type !== 'saved') return
    save.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>'
    save.classList.add('is-copied')
    save.title = 'Saved'
    save.setAttribute('aria-label', 'SVG saved')
    saveTimer = setTimeout(resetSave, 800)
    return
  }
  if (event.data?.type !== 'copied' && event.data?.type !== 'copyError') return
  copy.disabled = false
  if (event.data.type === 'copyError') return
  copy.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>'
  copy.classList.add('is-copied')
  copy.title = 'Copied'
  copy.setAttribute('aria-label', 'SVG copied')
  copyTimer = setTimeout(resetCopy, 800)
})

function updateZoom() {
  vscode.setState({ zoom })
  const ratio =
    image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 1
  const height = Math.min(viewport.clientHeight / 3, viewport.clientWidth / 3 / ratio)
  image.width = Math.max(1, Math.round(height * ratio))
  image.height = Math.max(1, Math.round(height))
  image.style.transform = `scale(${zoom / 100})`
  zoomReset.textContent = `${Math.round(zoom)}%`
  zoomOut.disabled = zoom <= minZoom
  zoomIn.disabled = zoom >= maxZoom
}

zoomOut.addEventListener('click', () => {
  zoom = Math.max(minZoom, zoom - 25)
  updateZoom()
})
zoomIn.addEventListener('click', () => {
  zoom = Math.min(maxZoom, zoom + 25)
  updateZoom()
})
function resetZoom() {
  zoom = 100
  updateZoom()
}
zoomReset.addEventListener('click', resetZoom)
resetView.addEventListener('click', resetZoom)
viewport.addEventListener(
  'wheel',
  event => {
    if (!event.deltaY) return
    event.preventDefault()
    const delta =
      event.deltaY *
      (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1)
    zoom = Math.max(minZoom, Math.min(maxZoom, zoom - Math.max(-15, Math.min(15, delta * 0.12))))
    if (!framePending) {
      framePending = true
      requestAnimationFrame(() => {
        framePending = false
        updateZoom()
      })
    }
  },
  { passive: false }
)
image.addEventListener('load', updateZoom)
new ResizeObserver(updateZoom).observe(viewport)
updateZoom()
